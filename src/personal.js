// Both phone and desktop use the same short-lived grant flow. The optional
// local companion remains accessible to self-hosters at #local-pairing.
const personal = (() => {
  shapes.key =
    "M15.5 3.5a5 5 0 1 1-2 9.58L10 16.5H7.5V19H5v2H2.5v-4.2l8.36-8.35a5 5 0 0 1 4.64-4.95ZM17 7.5h.1";
  __KEY_GUIDE__;
  let pairingView = false;
  const shortcut = $(".personalShortcut");
  const canPair =
    localMode &&
    document.documentElement.dataset.localPairs === "true" &&
    ["http://127.0.0.1:49866", "http://localhost:49866"].includes(location.origin) &&
    window.top === window &&
    !!window.WebSocket;
  let channel = null,
    linked = false,
    sandbox = false,
    enabled = false,
    preview = false,
    busy = false;
  let currentPanel = "",
    lastError = "",
    dropPending = null;
  let sessionMinutes = 15,
    expiresAt = 0,
    idleAt = 0,
    clockTimer;
  __DAY_ALLOWANCE__;
  __DIRECT_TRANSLATION__;
  __PERSONAL_DIRECT__;
  function updateClock() {
    if (!linked) return;
    const now = Date.now();
    const next = Math.min(expiresAt, idleAt);
    if (next <= now) {
      lastError = grantSession ? "directExpired" : "apiExpired";
      pairingView = true;
      forget();
      reload();
      return;
    }
    function remaining(deadline) {
      const seconds = Math.ceil((deadline - now) / 1000);
      return seconds >= 3600 ? quotaTime(seconds * 1000) : timeLabel(seconds).padStart(5, "0");
    }
    const timer = $(".apiClock time", supportDialog);
    if (timer) {
      timer.textContent = grantSession ? quotaTime(grantSession.until - now) : remaining(expiresAt);
      const auth = $(".grantClock time", supportDialog);
      if (auth) auth.textContent = remaining(expiresAt);
      const idle = $(".idleClock", supportDialog);
      idle.hidden = idleAt >= expiresAt;
      $("time", idle).textContent = remaining(idleAt);
    }
    shortcut.title = msg("personalApi") + " · " + msg(status()) + " · " + remaining(next);
  }
  function safetyTip() {
    const tip = el(supportDialog, "div", "keyReminder");
    const ico = el(tip, "i");
    ico.append(icon("key"));
    const text = el(tip, "div");
    el(text, "span", "", msg("keySafety"));
    platformLink(text, "OpenAI · API Keys");
  }
  function pickOptions(form, label, options, selected, onPick) {
    const group = el(form, "fieldset", "pairTime");
    el(group, "legend", "", msg(label));
    const choices = el(group, "div", "choices");
    for (const minutes of options) {
      const choice = button(choices, "money", "", msg("apiMinutes", minutes), () => {
        onPick(minutes);
        for (const opt of $$("button", choices)) opt.setAttribute("aria-pressed", String(opt === choice));
      });
      choice.setAttribute("aria-pressed", String(minutes === selected));
    }
    return group;
  }
  function pickDuration(form, onPick = (value) => (sessionMinutes = value)) {
    return pickOptions(form, "apiTimeout", [15, 30, 60], sessionMinutes, onPick);
  }
  const depleted = () => apiCredit.remainingUSD === 0;
  const eligible = () => linked && depleted() && (!preview || sandbox);
  const status = () =>
    !linked ? "apiUnlinked" : enabled ? "apiEnabled" : depleted() ? "apiPaired" : "apiStandby";
  function sync() {
    syncPersonalBudget();
    titleBtn(shortcut, "key", msg("personalApi"));
    shortcut.title = msg("personalApi") + " · " + msg(status());
    shortcut.setAttribute("aria-label", shortcut.title);
    shortcut.classList.toggle("linked", linked);
    shortcut.classList.toggle("enabled", enabled);
    shortcut.hidden = !["list", "thread"].includes(view);
    for (const control of $$(".requestTranslation")) {
      control.hidden = !depleted();
      control.disabled = busy;
    }
  }
  shortcut.addEventListener("click", () => openPanel("personal"));
  function drawEntry() {
    const row = button(supportDialog, "accountLine", "key", "", () => openPanel("personal"));
    el(row, "strong", "", msg("personalApi"));
    el(row, "small", "", msg(status()));
    row.append(icon("next"));
    if (depleted()) el(supportDialog, "p", "quotaNotice", msg("apiEmpty"));
    if (initialCredit > 0 && (!linked || sandbox)) {
      button(supportDialog, "previewEmpty", "", msg(preview ? "endPreview" : "previewZero"), () => {
        if (grantSession) {
          forget();
          preview = false;
        } else preview = !preview;
        enabled = false;
        navCopy();
        openPanel("credit");
      });
    }
  }
  function reload() {
    sync();
    if (supportDialog.open && ["personal", "credit"].includes(currentPanel)) openPanel(currentPanel);
  }
  function forget() {
    clearInterval(clockTimer);
    expiresAt = idleAt = 0;
    const connection = channel;
    channel = null;
    linked = enabled = sandbox = busy = false;
    clearDirect();
    dropPending?.("cancelled");
    dropPending = null;
    connection?.close();
  }
  function connect(code) {
    if (!canPair || !/^\d{8}$/.test(code) || channel) return;
    const url = new URL("ws://127.0.0.1:49867/personal");
    lastError = "";
    const duration = sessionMinutes;
    let conn;
    try {
      conn = channel = new WebSocket(url);
    } catch {
      lastError = "apiFailed";
      reload();
      return;
    }
    const timer = setTimeout(() => {
      if (channel === conn && !linked) conn.close();
    }, 6000);
    conn.addEventListener("open", () => {
      if (channel === conn) conn.send(code + ":" + duration);
      code = "";
    });
    conn.addEventListener("message", (event) => {
      if (channel !== conn) return;
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        conn.close();
        return;
      }
      if (data.type === "paired" && !linked) {
        clearTimeout(timer);
        if (
          !Number.isSafeInteger(data.expiresAt) ||
          !Number.isSafeInteger(data.idleAt) ||
          (preview && data.demo !== true)
        )
          return conn.close();
        linked = true;
        sandbox = data.demo === true;
        enabled = false;
        expiresAt = Math.min(data.expiresAt, Date.now() + duration * 60000);
        idleAt = Math.min(data.idleAt, expiresAt);
        clockTimer = setInterval(updateClock, 1000);
        reload();
      } else if (data.type === "deadline" && linked && Number.isSafeInteger(data.idleAt)) {
        idleAt = Math.min(data.idleAt, expiresAt);
        updateClock();
      } else if (data.type === "reject") conn.close();
      else if (linked && dropPending) {
        if (data.type === "partial" && typeof data.text === "string") {
          dropPending("partial", data.text);
          return;
        }
        const done = dropPending;
        dropPending = null;
        busy = false;
        done(data.type, data.text);
        sync();
      }
    });
    conn.addEventListener("close", () => {
      clearTimeout(timer);
      if (channel !== conn) return;
      lastError = linked ? "apiExpired" : "apiFailed";
      pairingView = true;
      forget();
      reload();
    });
  }
  function render() {
    const pairing = pairingView && !linked;
    button(supportDialog, "apiBack", "previous", msg(pairing ? "back" : "credit"), () => {
      if (pairing) {
        if (channel) forget();
        pairingView = false;
        lastError = "";
        reload();
      } else openPanel("credit");
    });
    const title = el(supportDialog, "h2", "", msg("personalApi"));
    title.id = "vc-panel-title";
    const provider = el(supportDialog, "div", "apiProvider");
    el(provider, "span", "", msg("openaiOnly"));
    el(provider, "code", "", "gpt-realtime-translate");
    const state = el(supportDialog, "div", "apiState");
    el(state, "i");
    el(state, "span", "", msg(status()));
    if (sandbox) el(state, "small", "", msg("example"));
    el(
      state,
      "strong",
      "",
      dollar(apiCredit.remainingUSD) + " · " + msg("sharedShort") + " · " + msg("example"),
    );
    state.classList.toggle("linked", linked);
    if (!enabled && (!pairing || localPairMode))
      el(supportDialog, "p", "apiPolicy", msg(depleted() ? "apiEmpty" : "apiPriority"));
    if (!linked && !pairing) {
      const actions = keyGuide(supportDialog);
      const next = button(actions, "pill", "", msg(localPairMode ? "localPair" : "useOwnKey"), () => {
        pairingView = true;
        reload();
      });
      next.append(icon("next"));
      return;
    }
    if (linked) {
      const clock = el(supportDialog, "div", "apiClock");
      el(clock, "span", "", msg(grantSession ? "dayLeft" : "sessionRemaining"));
      el(clock, "time");
      if (grantSession) {
        const auth = el(supportDialog, "div", "grantClock");
        el(auth, "span", "", msg("tokenLeft"));
        el(auth, "time");
      }
      const idle = el(supportDialog, "div", "idleClock");
      el(idle, "span", "", msg("idleRemaining"));
      el(idle, "time");
      updateClock();
      if (!linked) return;
      if (grantSession) return directStatus();
      el(supportDialog, "p", "apiHelp", msg(sandbox || preview ? "apiSandbox" : "apiConsent"));
      if (eligible()) {
        button(supportDialog, "pill apiConfirm", "", msg(enabled ? "apiStop" : "apiActivate"), () => {
          if (!eligible()) return;
          if (enabled && busy) forget();
          else enabled = !enabled;
          reload();
        });
      }
      button(supportDialog, "apiDisconnect", "", msg("apiDisconnect"), () => {
        lastError = "";
        pairingView = false;
        forget();
        reload();
      });
      const disclaimer = el(supportDialog, "div", "disclaimer", msg("apiDuration"));
      if (!sandbox) platformLink(disclaimer, msg("openPlatform"));
      return;
    }
    if (!localPairMode) return directSetup();
    safetyTip();
    const form = el(supportDialog, "form", "pairForm");
    el(form, "p", "apiHelp", msg(preview ? "demoInstructions" : "apiHow"));
    el(form, "code", "pairCommand", preview ? "npm run personal:demo" : "npm run personal");
    pickDuration(form);
    const label = el(form, "div", "codeField");
    el(label, "span", "", msg("pairCode"));
    const fields = el(label, "span", "pairFields");
    const code = el(fields, "input");
    code.type = "text";
    code.maxLength = 8;
    code.inputMode = "numeric";
    code.autocomplete = "off";
    code.spellcheck = false;
    code.placeholder = "00000000";
    code.setAttribute("aria-label", msg("pairCode"));
    code.setAttribute("data-1p-ignore", "true");
    const connectButton = button(fields, "pill", "", msg("apiLink"));
    connectButton.type = "submit";
    connectButton.disabled = true;
    code.addEventListener("paste", (e) => {
      if (!/^\d{8}$/.test(e.clipboardData.getData("text").trim())) e.preventDefault();
    });
    code.addEventListener("input", () => {
      code.value = code.value.replace(/[^0-9]/g, "").slice(0, 8);
      connectButton.disabled = !!channel || code.value.length !== 8;
    });
    const alert = el(form, "div", "dialogError", lastError ? msg(lastError) : "");
    alert.setAttribute("role", "alert");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (connectButton.disabled) return;
      const value = code.value;
      code.value = "";
      connectButton.disabled = true;
      alert.textContent = "";
      for (const item of $$("button,input", form)) item.disabled = true;
      connect(value);
    });
    el(supportDialog, "div", "disclaimer", msg(preview ? "apiSandbox" : "apiDuration"));
  }
  function addTranslation(tools, line, post) {
    if (!post.mine || !files.has(post.id)) return;
    const output = el(line, "div", "personalText");
    output.setAttribute("role", "status");
    output.hidden = true;
    const request = button(tools, "tiny requestTranslation", "cc", msg("translateClip"), async () => {
      if (!eligible() || !enabled) {
        openPanel("personal");
        return;
      }
      if (busy) return;
      if (grantSession) return requestDirect(post, output, line);
      busy = true;
      sync();
      const conn = channel,
        lang = locale;
      output.hidden = false;
      output.textContent = msg(sandbox ? "apiSandbox" : "confirmTerminal");
      fitHeight();
      try {
        const audio = files.get(post.id);
        if (!audio || audio.duration > 90) throw Error();
        const n = Math.ceil(audio.duration * 24000);
        const ctx = new OfflineAudioContext(1, n, 24000);
        const source = ctx.createBufferSource();
        source.buffer = audio;
        source.connect(ctx.destination);
        source.start();
        const samples = (await ctx.startRendering()).getChannelData(0);
        if (!enabled || !eligible() || conn !== channel || !line.isConnected) throw Error();
        const packet = new ArrayBuffer(2 + n * 2);
        const bytes = new DataView(packet);
        bytes.setUint8(0, lang.charCodeAt(0));
        bytes.setUint8(1, lang.charCodeAt(1));
        for (let i = 0; i < n; i++)
          bytes.setInt16(2 + i * 2, Math.round(clamp(samples[i], -1, 1) * 32767), true);
        dropPending = (kind, text) => {
          output.textContent =
            (kind === "translated" || kind === "partial") && typeof text === "string"
              ? text
              : msg(
                  kind === "preview"
                    ? "apiSandbox"
                    : kind === "cancelled"
                      ? "apiCancelled"
                      : "apiRequestFailed",
                );
          if (line.isConnected) fitHeight();
        };
        conn.send(packet);
      } catch {
        if (channel === conn) {
          busy = false;
          dropPending = null;
          sync();
        }
        output.textContent = msg("apiRequestFailed");
      }
    });
    request.hidden = !depleted();
    request.disabled = busy;
  }
  supportDialog.addEventListener("close", () => {
    if (supportDialog.open) return;
    disposeField();
    if (!linked && channel) forget();
    currentPanel = "";
    lastError = "";
    pairingView = false;
    $(".codeField input", supportDialog)?.remove();
    $(".keyGuide", supportDialog)?.remove();
  });
  window.addEventListener("pagehide", forget);
  window.addEventListener("pageshow", (event) => {
    sync();
    if (event.persisted && supportDialog.open) reload();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateClock();
    else if (clipController) clipController.abort();
  });
  return {
    sync,
    drawEntry,
    render,
    addTranslation,
    show(kind) {
      disposeField();
      if (kind !== "personal") {
        if (!linked && channel) forget();
        lastError = "";
        pairingView = false;
      }
      currentPanel = kind;
      supportDialog.scrollTop = 0;
    },
    get preview() {
      return preview;
    },
  };
})();
