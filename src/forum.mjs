// Browser and integration tests use the same Supabase data path. Guests only sign in on a write.
export function createForum(client) {
  const bucket = client.storage.from("sonora-voices");
  let signingIn;
  function unwrap({ data, error }) {
    if (error) throw error;
    return data;
  }
  async function session() {
    return unwrap(await client.auth.getSession()).session;
  }
  async function identify() {
    if (await session()) return;
    signingIn ??= client.auth.signInAnonymously().then(unwrap).finally(() => { signingIn = null; });
    await signingIn;
  }
  async function list() {
    const mine = (await session()) ? ",sonora_authors(post_id),sonora_votes(value)" : "";
    const records = [];
    let after = 0;
    for (;;) {
      const rows = unwrap(await client.from("sonora_posts")
        .select("position,id,parent_id,root_id,board,community,title,duration_ms,wave,created_at,seed,points,is_op" + mine)
        .eq("seed", false).gt("position", after).order("position").limit(500));
      records.push(...rows);
      if (rows.length < 500) return records;
      after = rows.at(-1).position;
    }
  }
  async function publish(record, blob) {
    await identify();
    const key = record.id + ".mp3";
    // Reuse the ID on retry. A response can get lost after the server commits.
    const stored = await bucket.upload(key, blob, { contentType: "audio/mpeg", upsert: false });
    if (stored.error) {
      if (String(stored.error.statusCode) !== "409") throw stored.error;
      const own = unwrap(await client.from("sonora_authors").select("post_id").eq("post_id", record.id));
      if (own.length) return;
    }
    const saved = await client.from("sonora_posts").insert(record);
    if (saved.error) {
      // RLS only permits removing an unpublished object belonging to this identity.
      await bucket.remove([key]);
      throw saved.error;
    }
  }
  async function vote(id, choice) {
    await identify();
    return unwrap(await client.rpc("sonora_vote", { target: id, choice }));
  }
  async function download(id) {
    const { signedUrl } = unwrap(await bucket.createSignedUrl(id + ".mp3", 90));
    const response = await fetch(signedUrl, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok) throw Error("Audio unavailable");
    return response.blob();
  }
  function watch(refresh, offers = () => {}, echoes = () => {}) {
    const channel = client.channel("sonora-forum", { config: { private: true } })
      .on("postgres_changes", { event: "*", schema: "public", table: "sonora_posts" }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "sonora_offers" }, offers)
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "sonora_offers" }, offers)
      .on("postgres_changes", { event: "*", schema: "public", table: "sonora_shares" }, echoes)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "sonora_echoes" }, echoes)
      .subscribe((state) => { if (state === "SUBSCRIBED") { refresh(); offers(); echoes(); } });
    return () => client.removeChannel(channel);
  }
  return { list, publish, vote, download, watch, identify };
}

// Re-encode just the decoded sound. Filenames, tags and cover images stay on this device.
export async function speechMp3(buffer, Encoder) {
  const rate = 24000;
  if (!(buffer.duration > 0 && buffer.duration <= 90)) throw Error("Duration");
  const context = new OfflineAudioContext(1, Math.ceil(buffer.duration * rate), rate);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  const mono = (await context.startRendering()).getChannelData(0);
  const encoder = new Encoder(1, rate, 48);
  const chunks = [];
  for (let start = 0; start < mono.length; start += 1152) {
    const pcm = Int16Array.from(mono.subarray(start, start + 1152),
      (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767));
    chunks.push(encoder.encodeBuffer(pcm));
    if (start && start % (1152 * 100) === 0) await new Promise((done) => setTimeout(done, 0));
  }
  chunks.push(encoder.flush());
  return new Blob(chunks, { type: "audio/mpeg" });
}
