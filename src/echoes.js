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
  const banner = $(".echoNotice"),
    dialog = $(".echoRoom"),
    sheet = $(".echoComposer");
  const available = (s) =>
    !!s && !s.stopped && Date.parse(s.authorized_until) > Date.now() && s.spent < s.allowance;
  const visible = (s) => !!s && !s.stopped && Date.parse(s.ends_at) > Date.now();
  const ignored = new Set(),
    sent = new Set(),
    panels = new WeakMap();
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
    const share = offers.find((s) => s.id !== owned?.id && available(s) && !ignored.has(s.id));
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
      const { data, error } = await backend
        .from("sonora_shares")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(80);
      if (error) return;
      const signed = (await backend.auth.getSession()).data.session;
      if (signed && (data.length || owned || supportDialog.open)) {
        const info = await invoke({ op: "mine" });
        owned = info.shares[0] || null;
        info.sent.forEach((id) => sent.add(id));
      } else if (!signed) {
        owned = null;
        sent.clear();
      }
      offers = data;
      present();
      if (currentRoom) {
        const next = offers.find((s) => s.id === currentRoom.id);
        if (!next && !visible(owned?.id === currentRoom.id ? owned : null)) {
          dialog.close();
          return;
        }
        currentRoom = next || owned;
        roomActions();
      }
      if (supportDialog.open) {
        showAccount();
        showRooms();
      }
    })()
      .catch(() => {})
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
    if (event?.new?.id && event.new.stopped && event.new.id === currentRoom?.id) dialog.close();
    if (event?.new?.share_id) {
      if (event.new.share_id === currentRoom?.id) syncRoom();
    } else refresh();
  }
  function selector(parent, balance, updated) {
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
    const buttons = [10, 30, 60, 180].map((minutes) => {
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
    const name = el(panel, "input", "echoName");
    name.placeholder = tr("nickname");
    name.setAttribute("aria-label", name.placeholder);
    name.maxLength = 16;
    name.autocomplete = "off";
    name.spellcheck = false;
    const wording = el(panel, "small", "", tr("cost"));
    const confirm = el(panel, "label", "echoAgree");
    const agree = el(confirm, "input");
    agree.type = "checkbox";
    agree.autocomplete = "off";
    el(confirm, "span", "", tr("agree"));
    name.oninput = () => {
      agree.checked = false;
      updated?.();
    };
    agree.onchange = () => updated?.();
    function update() {
      const left = balance();
      if (amount > left) amount = left >= 600000 ? 600000 : 0;
      for (const btn of buttons) {
        btn.disabled = +btn.dataset.ms > left;
        btn.setAttribute("aria-pressed", String(+btn.dataset.ms === amount));
      }
      rest.textContent = amount ? tr("remain", timeText(left - amount)) : msg("notEnoughTime");
      wording.textContent = tr("cost");
      agree.checked = false;
    }
    update();
    return {
      update,
      active: () => !panel.hidden,
      valid: () =>
        panel.hidden ||
        (!!amount &&
          agree.checked &&
          !/(sk-|ek_|sb_secret_)|[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/i.test(name.value)),
      label: () => tr("confirm", timeText(amount)),
      plan: () => (panel.hidden ? null : { alias: name.value.trim(), ms: amount, lang: locale }),
    };
  }
  async function activate(session, plan, renew = false) {
    await forum.identify();
    const id = renew ? owned.id : crypto.randomUUID();
    const response = await session.sponsor(plan.ms, renew, (credential) =>
      invoke({ ...plan, id, op: renew ? "renew" : "create", ...credential }),
    );
    owned = response;
    await refresh();
    return response;
  }
  function showAccount() {
    const area = $(".echoAccount", supportDialog);
    if (!area || !panels.has(area)) return;
    const { session, release } = panels.get(area);
    if (!owned) {
      area.hidden = true;
      area.replaceChildren();
      return;
    }
    area.hidden = false;
    const s = owned;
    const status = el(document.createDocumentFragment(), "div", "echoOwned");
    el(status, "strong", "", tr("world") + " · " + anonymous(s));
    el(
      status,
      "small",
      "",
      s.stopped ? tr("stopped") : tr("balance", timeText(s.allowance - s.spent), timeText(s.allowance)),
    );
    if (visible(s)) {
      const meter = el(status, "progress", "meter");
      meter.max = s.allowance;
      meter.value = s.allowance - s.spent;
      meter.setAttribute("aria-label", msg("audioRemaining"));
      el(
        status,
        "small",
        "",
        Date.parse(s.authorized_until) <= Date.now()
          ? tr("expired")
          : msg(
              "untilTime",
              new Date(s.authorized_until).toLocaleTimeString(languages[locale].tag, {
                hour: "2-digit",
                minute: "2-digit",
              }),
            ),
      );
      const tools = el(status, "div", "echoActions");
      button(tools, "echoLink", "play", tr("world") + " · " + s.voices + "/100", () => openRoom(s, false));
      if (s.spent < s.allowance && Date.parse(s.authorized_until) - Date.now() < 600000) {
        button(tools, "echoLink", "", tr("renew"), async () => {
          if (!session || session.end <= Date.parse(s.authorized_until) + 10000) {
            window.alert(tr("reconnect"));
            return;
          }
          if (!window.confirm(tr("terms") + "\n" + tr("agree"))) return;
          try {
            await activate(session, { lang: s.lang }, true);
            showAccount();
          } catch (e) {
            window.alert(failText(e));
          }
        });
      }
      button(tools, "echoLink", "", tr("endShare"), async () => {
        if (!window.confirm(tr("stopAsk"))) return;
        try {
          owned = await invoke({ op: "stop", id: s.id });
          await release(owned);
          await refresh();
        } catch (e) {
          window.alert(failText(e));
        }
      });
    }
    area.replaceChildren(status);
  }
  function account(parent, session, release) {
    const area = el(parent, "div", "echoAccount");
    area.hidden = true;
    panels.set(area, { session, release });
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
    hasShare: () => !!owned,
    terms: () => tr("agree"),
  };
})();
