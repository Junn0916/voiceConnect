// World Echoes. Only published fields from Supabase flow into DOM text nodes.
const worldEchoes = (() => {
  const phrases = __ECHO_STRINGS__,
    centers = __COUNTRIES__;
  const tr = (key, ...values) =>
    phrases[key][langKeys.indexOf(locale)].replace(/\{(\d)\}/g, (_, n) => values[n]);
  function timeText(ms) {
    if (ms >= 3600000 && ms % 3600000 === 0) return msg("apiHours", ms / 3600000);
    const seconds = ms > 0 && ms < 60000;
    return new Intl.NumberFormat(languages[locale].tag, {
      style: "unit",
      unit: seconds ? "second" : "minute",
      unitDisplay: "short",
    }).format(Math.floor(ms / (seconds ? 1000 : 60000)));
  }
  const anonymous = (s) => s.alias || tr("anon");
  function deadlineLabel(until) {
    return tr("deadline", new Date(until).toLocaleTimeString(languages[locale].tag, {
      hour: "2-digit", minute: "2-digit",
    }));
  }
  const banner = $(".echoNotice"),
    dialog = $(".echoRoom"),
    sheet = $(".echoComposer");
  const available = (s) =>
    !!s && !s.stopped && Date.parse(s.authorized_until) > Date.now() && s.spent < s.allowance;
  const closedRooms = new Set();
  const visible = (s) => !!s && !s.stopped && !s.room_closed && !closedRooms.has(s.id) &&
    Date.parse(s.ends_at) > Date.now();
  const tally = createSharedQuota();
  let quotaReady = false;
  const ignored = new Set(),
    sent = new Set();
  let deadlineTimer;
  let owned = null,
    offers = [],
    display = "",
    currentRoom = null,
    loading = null,
    again = false;
  const best = (ms = 1) =>
    offers.find((s) => s.id !== owned?.id && available(s) && s.allowance - s.spent >= ms);
  const failText = (e) =>
    ["duplicate", "window", "full", "limit", "expired", "rate", "upstream"].includes(e.message)
      ? tr(e.message)
      : msg("apiRequestFailed");
  async function invoke(data, pcm) {
    if (!backend) throw Error("unavailable");
    await forum.identify();
    const options = pcm
      ? {
          headers: { "x-sonora": JSON.stringify(data), "Content-Type": "application/octet-stream" },
          body: pcm,
        }
      : { body: data };
    const result = await backend.functions.invoke("sonora-echo", options);
    if (!result.error && result.data) return result.data;
    const details = await result.error?.context?.json?.().catch(() => null);
    const code = details?.error;
    throw Object.assign(Error(code || "unavailable"), { rejected: !!code && code !== "unavailable" });
  }
  async function pcmFor(buffer, maximum) {
    if (!buffer || buffer.duration < 0.4 || buffer.duration > maximum + 0.25) throw Error("limit");
    const context = new OfflineAudioContext(
      1,
      Math.min(24000 * maximum, Math.ceil(buffer.duration * 24000)),
      24000,
    );
    const src = context.createBufferSource();
    src.buffer = buffer;
    src.connect(context.destination);
    src.start();
    const samples = (await context.startRendering()).getChannelData(0);
    return Int16Array.from(samples, (v) => round(clamp(v, -1, 1) * 32767)).buffer;
  }
  function present() {
    const share = offers.find((s) => s.id !== owned?.id && available(s) && visible(s) && !ignored.has(s.id));
    const key =
      share && ["home", "list", "thread"].includes(view) && !privateLive.active() && !dialog.open
        ? [share.id, locale, share.voices >= 100, sent.has(share.id)].join("-")
        : "";
    if (display === key) return;
    display = key;
    queueMicrotask(measure);
    banner.hidden = !key;
    banner.replaceChildren();
    if (!key) return;
    const copy = el(banner, "div", "echoCopy");
    copy.setAttribute("role", "status");
    const title = el(copy, "strong", "", tr("notice", anonymous(share), timeText(share.allowance)));
    title.dir = "auto";
    const canSay = share.voices < 100 && !sent.has(share.id);
    el(copy, "small", "", canSay ? tr("ask") : tr("world"));
    const actions = el(banner, "div", "echoActions");
    button(actions, "echoLink", "play", tr("listen"), () => openRoom(share, false));
    if (canSay) button(actions, "pill", "mic", tr("thank"), () => openRoom(share, true));
    button(
      banner,
      "echoX",
      "cross",
      "",
      () => {
        ignored.add(share.id);
        present();
      },
      msg("close"),
    );
    enter(banner, -8, 0, 420);
  }
  async function refresh() {
    if (!backend || document.hidden) return;
    if (loading) {
      again = true;
      return loading;
    }
    loading = (async () => {
      // The library may span several API pages. Do not truncate shared time
      // to the newest eighty pledges or count an overlapping page twice.
      const all = new Map();
      for (let from = 0; ; from += 80) {
        const { data: batch, error } = await backend.from("sonora_shares").select("*")
          .order("created_at", { ascending: false }).order("id")
          .range(from, from + 79).abortSignal(AbortSignal.timeout(10000));
        if (error) throw error;
        for (const s of batch) all.set(s.id, s);
        if (batch.length < 80) break;
      }
      const data = [...all.values()];
      offers = data;
      quotaReady = true;
      personal.sync();
      const signed = (await backend.auth.getSession()).data.session;
      if (signed && (data.length || owned || supportDialog.open)) {
        const info = await invoke({ op: "mine" }).catch(() => null);
        if (info) {
          owned = info.shares[0] || null;
          info.sent.forEach((id) => sent.add(id));
        }
      } else if (!signed) {
        owned = null;
        sent.clear();
      }
      if (owned?.settled) await personal.releaseShare(owned).catch(() => {});
      clearTimeout(deadlineTimer);
      const now = Date.now();
      const deadlines = [...offers, owned].filter(available).map(s => Date.parse(s.authorized_until));
      if (deadlines.length) {
        deadlineTimer = setTimeout(() => {
          personal.sync();
          present();
          if (dialog.open) roomActions();
          if (supportDialog.open) showAccount();
          refresh();
        }, Math.max(0, Math.min(...deadlines) - now) + 50);
      }
      present();
      if (currentRoom) {
        const next = offers.find((s) => s.id === currentRoom.id);
        const room = next || (owned?.id === currentRoom.id ? owned : null);
        if (!visible(room)) {
          dialog.close();
          return;
        }
        currentRoom = room;
        roomActions();
      }
      if (supportDialog.open) {
        showAccount();
        showRooms();
      }
    })()
      .catch(() => { quotaReady = false; personal.sync(); })
      .finally(() => {
        loading = null;
        if (again) {
          again = false;
          setTimeout(refresh, 250);
        }
      });
    return loading;
  }
  function start() {
    if (!backend) return;
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    setInterval(() => {
      if (document.hidden) return;
      present();
      refresh();
      if (dialog.open) syncRoom();
    }, 45000);
  }
  function changed(event) {
    if (event?.new?.id && (event.new.stopped || event.new.room_closed)) {
      closedRooms.add(event.new.id);
      if (event.new.id === currentRoom?.id) dialog.close();
      present();
    }
    if (event?.new?.share_id) {
      if (event.new.share_id === currentRoom?.id) syncRoom();
    } else refresh();
  }
  function selector(parent, balance, updated, deadline) {
    const area = el(parent, "div", "echoSelector");
    const toggle = button(area, "echoShare", "", "Share", () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
      update();
      if (!panel.hidden) {
        enter(panel, 5);
        panel.scrollIntoView({ block: "nearest" });
      }
      updated?.();
    });
    toggle.setAttribute("aria-expanded", "false");
    const panel = el(area, "section", "echoChoice");
    panel.hidden = true;
    el(panel, "strong", "", tr("question"));
    el(panel, "p", "", tr("terms"));
    const group = el(panel, "div", "echoMinutes");
    let amount = 1800000;
    const buttons = [10, 30, 60, 120].map((minutes) => {
      const btn = button(
        group,
        "",
        "",
        minutes >= 60 ? msg("apiHours", minutes / 60) : timeText(minutes * 60000),
        () => {
          amount = minutes * 60000;
          update();
          updated?.();
        },
      );
      btn.dataset.ms = String(minutes * 60000);
      return btn;
    });
    const rest = el(panel, "small", "echoRemaining");
    if (deadline) el(panel, "small", "echoDeadline", deadlineLabel(deadline));
    const name = el(panel, "input", "echoName");
    name.placeholder = tr("nickname");
    name.setAttribute("aria-label", name.placeholder);
    name.maxLength = 16;
    name.autocomplete = "off";
    name.spellcheck = false;
    el(panel, "small", "", tr("cost"));
    el(panel, "small", "echoPolicy", tr("policy"));
    el(panel, "small", "echoPolicy", tr("hostExit"));
    name.oninput = () => updated?.();
    function update() {
      const left = balance();
      if (amount > left) amount = left >= 600000 ? 600000 : 0;
      for (const btn of buttons) {
        btn.disabled = +btn.dataset.ms > left;
        btn.setAttribute("aria-pressed", String(+btn.dataset.ms === amount));
      }
      rest.textContent = amount ? tr("remain", timeText(left - amount)) : msg("notEnoughTime");
    }
    update();
    return {
      update,
      active: () => !panel.hidden,
      valid: () =>
        panel.hidden ||
        (!!amount &&
          (!deadline || Date.now() + 10000 < deadline) &&
          !/(sk-|ek_|sb_secret_)|[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/i.test(name.value)),
      label: () => tr("confirm", timeText(amount)),
      plan: () => (panel.hidden ? null : { alias: name.value.trim(), ms: amount, lang: locale }),
    };
  }
  async function activate(session, plan) {
    await forum.identify();
    const id = crypto.randomUUID();
    const response = await session.sponsor(plan.ms, (credential) =>
      invoke({ ...plan, id, op: "create", ...credential }),
    );
    owned = response;
    if (supportDialog.open && view !== "room") await openRoom(response, false);
    await refresh();
    return response;
  }
  function showAccount() {
    const area = $(".echoAccount", supportDialog);
    if (!area) return;
    if (!owned) {
      area.hidden = true;
      area.replaceChildren();
      return;
    }
    area.hidden = false;
    const s = owned;
    const status = el(document.createDocumentFragment(), "div", "echoOwned");
    el(status, "strong", "", (visible(s) ? tr("world") : tr("sharedTime")) + " · " + anonymous(s));
    el(
      status,
      "small",
      "",
      s.stopped
        ? tr("stopped")
        : available(s)
          ? tr("balance", timeText(s.allowance - s.spent), timeText(s.allowance))
          : tr("ended"),
    );
    if (available(s)) {
      const meter = el(status, "progress", "meter");
      meter.max = s.allowance;
      meter.value = s.allowance - s.spent;
      meter.setAttribute("aria-label", msg("audioRemaining"));
      el(status, "small", "", deadlineLabel(s.authorized_until));
    }
    if (visible(s) || available(s)) {
      const tools = el(status, "div", "echoActions");
      if (visible(s)) button(tools, "echoLink", "play", tr("world") + " · " + s.voices + "/100", () => openRoom(s, false));
      button(tools, "echoLink", "", tr(available(s) ? "endShare" : "removeRoom"), async () => {
        if (!window.confirm(tr(!visible(s) ? "stopOnlyAsk" : available(s) ? "stopAsk" : "removeAsk"))) return;
        try {
          owned = await invoke({ op: "stop", id: s.id });
          await personal.releaseShare(owned);
          await refresh();
        } catch (e) {
          window.alert(failText(e));
        }
      });
    }
    area.replaceChildren(status);
  }
  function account(parent) {
    const area = el(parent, "div", "echoAccount");
    area.hidden = true;
    showAccount();
    el(parent, "details", "echoLibrary");
    showRooms();
  }
  function showRooms() {
    const library = $(".echoLibrary", supportDialog);
    if (!library) return;
    const others = offers.filter((s) => s.id !== owned?.id && visible(s));
    library.hidden = others.length === 0;
    library.replaceChildren();
    el(library, "summary", "", tr("world") + " · " + others.length);
    for (const s of others)
      button(library, "echoRow", "play", anonymous(s) + " · " + s.voices + "/100", () =>
        openRoom(s, false),
      );
  }
  async function translate(post, line, output) {
    const s = best(ceilMs(stats[post.id]?.[0]));
    if (!s) return false;
    if (!window.confirm(tr("use", anonymous(s)))) return true;
    output.hidden = false;
    output.textContent = msg("connectingApi");
    try {
      const clip = await decoded(post.id);
      if (!line.isConnected) return true;
      const result = await invoke({ op: "translate", id: s.id, lang: locale }, await pcmFor(clip, 90));
      output.textContent = result.text;
      inviteAfterUse();
    } catch (error) {
      output.textContent = failText(error);
    } finally {
      if (line.isConnected) fitHeight();
      refresh();
    }
    return true;
  }
  const ceilMs = (s) => Math.ceil((s || 0) * 1000);
  __ECHO_GLOBE__;
  __ECHO_ROOM__;
  return {
    start,
    changed,
    present,
    refresh,
    selector,
    activate,
    account,
    translate,
    failText,
    quota: () => quotaReady ? tally(offers) : null,
    quotaLabel: () => tr("sharedTime"),
    hasShare: () => !!owned,
  };
})();
