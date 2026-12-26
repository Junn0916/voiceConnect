// No client-supplied TTL, usage, upstream URL, user ID or long-lived credentials.
const TTL = 600;
const MAX_BYTES = 20_000_000_000;
const UUID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const allowOrigin = (origin) => origin === "https://voice.lunapaper.app" ||
  /^http:\/\/(?:127\.0\.0\.1|localhost):\d{1,5}$/.test(origin);

export function relayUsage(data, accountId) {
  // No rows means a new account. Missing datasets or GraphQL errors are not zero usage.
  const accounts = data?.data?.viewer?.accounts;
  if (data?.errors?.length || !Array.isArray(accounts) || accounts.length !== 1 ||
      accounts[0].accountTag !== accountId) throw Error("meter");
  let total = 0;
  for (const name of ["turn", "sfu"]) {
    const groups = accounts[0][name];
    if (!Array.isArray(groups)) throw Error("meter");
    for (const group of groups) {
      const bytes = group?.sum?.egressBytes;
      if (!Number.isSafeInteger(bytes) || bytes < 0) throw Error("meter");
      total += bytes;
    }
  }
  return total;
}

async function usage(get, request) {
  const id = get("SONORA_CF_ACCOUNT_ID"), token = get("SONORA_CF_ANALYTICS_TOKEN");
  if (!/^[0-9a-f]{32}$/.test(id) || !token) throw Error("meter");
  const since = new Date(Date.now() - 86400_000).toISOString().replace(/\.\d+Z$/, "Z");
  const filter = '(limit: 1, filter: {datetime_geq: "' + since + '"}) { sum { egressBytes } }';
  const query = '{viewer {accounts(filter: {accountTag: "' + id + '"}) {accountTag ' +
    'turn: callsTurnUsageAdaptiveGroups' + filter + ' sfu: callsUsageAdaptiveGroups' + filter + '}}}';
  const response = await request("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ query }), signal: AbortSignal.timeout(8000), redirect: "error",
  });
  if (!response.ok) throw Error("meter");
  return relayUsage(await response.json(), id);
}

export async function issueRelay(req, get, request) {
  const origin = req.headers.get("origin");
  const headers = {
    "Cache-Control": "no-store", "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const respond = (status, body) => Response.json(body, { status, headers });
  if (origin && !allowOrigin(origin)) return respond(403, { error: "origin" });
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return respond(405, { error: "method" });
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return respond(401, { error: "auth" });
  if (Number(req.headers.get("content-length")) > 1024) return respond(413, { error: "input" });
  const input = await req.json().catch(() => null);
  if (![input?.instance, input?.ticket, input?.room].every(v => typeof v === "string" && UUID.test(v)))
    return respond(400, { error: "input" });

  let failure = "authUnavailable";
  try {
    const base = get("SUPABASE_URL");
    const api = JSON.parse(get("SUPABASE_PUBLISHABLE_KEYS") || "{}").default ?? get("SUPABASE_ANON_KEY");
    const secret = JSON.parse(get("SUPABASE_SECRET_KEYS") || "{}").default ?? get("SUPABASE_SERVICE_ROLE_KEY");
    if (!base || !api || !secret) throw Error("config");
    const user = await request(base + "/auth/v1/user", {
      headers: { apikey: api, Authorization: auth }, signal: AbortSignal.timeout(6000), redirect: "error",
    });
    if (!user.ok) return respond(401, { error: "auth" });
    const { id } = await user.json();
    if (!UUID.test(id)) return respond(401, { error: "auth" });
    failure = "reservationUnavailable";
    const dbHeaders = { apikey: secret, "Content-Type": "application/json" };
    if (secret.startsWith("eyJ")) dbHeaders.Authorization = "Bearer " + secret;
    const reservation = await request(base + "/rest/v1/rpc/sonora_reserve_turn", {
      method: "POST", headers: dbHeaders, signal: AbortSignal.timeout(5000), redirect: "error",
      body: JSON.stringify({ actor_id: id, tab_id: input.instance, ticket_id: input.ticket, room_id: input.room }),
    });
    if (!reservation.ok) throw Error("db");
    const result = await reservation.json();
    if (result === "not_member") return respond(403, { error: result });
    if (result === "rate" || result === "quota") return respond(429, { error: result });
    if (result !== "reserved") throw Error("reservation");

    failure = "meterUnavailable";
    if (await usage(get, request) >= MAX_BYTES) return respond(429, { error: "quota" });

    failure = "relayUnavailable";
    const key = get("SONORA_TURN_KEY_ID"), token = get("SONORA_TURN_KEY_TOKEN");
    if (!/^[0-9a-f]{32}$/.test(key) || !token) throw Error("config");
    const url = "https://rtc.live.cloudflare.com/v1/turn/keys/" + key + "/credentials/generate-ice-servers";
    const upstream = await request(url, {
      method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(6500), redirect: "error", body: JSON.stringify({ ttl: TTL }),
    });
    if (!upstream.ok) throw Error("relay");
    const { iceServers } = await upstream.json();
    const servers = iceServers.flatMap(({ urls, username, credential }) => {
      if (!Array.isArray(urls) || !username || !credential) return [];
      const safe = urls.filter(url => /^turns?:turn\.cloudflare\.com:(?:80|443|3478|5349)\?transport=(?:tcp|udp)$/.test(url));
      return safe.length ? [{ urls: safe, username, credential }] : [];
    });
    if (!servers.length) throw Error("relay");
    return respond(200, { iceServers: servers, ttl: TTL });
  } catch {
    // Upstream errors may contain headers, credentials or account details.
    return respond(503, { error: failure });
  }
}
