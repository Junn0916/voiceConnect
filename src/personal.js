// Only the session grant is retained, and only while this page is active.
const personal = (() => {
  shapes.key =
    "M15.5 3.5a5 5 0 1 1-2 9.58L10 16.5H7.5V19H5v2H2.5v-4.2l8.36-8.35a5 5 0 0 1 4.64-4.95ZM17 7.5h.1";
  __KEY_GUIDE__;
  const shortcut = $(".personalShortcut");
  let linked = false,
    busy = false,
    lastError = "",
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
      lastError = "directExpired";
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
      timer.textContent = quotaTime(grantSession.until - now);
      const auth = $(".grantClock time", supportDialog);
      if (auth) auth.textContent = remaining(expiresAt);
      const idle = $(".idleClock", supportDialog);
      idle.hidden = idleAt >= expiresAt;
      $("time", idle).textContent = remaining(idleAt);
    }
    shortcut.title = msg("personalApi") + " · " + msg(status()) + " · " + remaining(next);
  }
  const status = () => (linked ? "apiEnabled" : "apiUnlinked");
  function sync() {
    syncPersonalBudget();
    titleBtn(shortcut, "key", msg("personalApi"));
    shortcut.title = msg("personalApi") + " · " + msg(status());
    shortcut.setAttribute("aria-label", shortcut.title);
    shortcut.classList.toggle("linked", linked);
    shortcut.classList.toggle("enabled", linked);
    shortcut.hidden = privateLive.active();
    for (const control of $$(".requestTranslation")) control.disabled = busy;
  }
  shortcut.addEventListener("click", openPanel);
  function reload() {
    sync();
    if (supportDialog.open) openPanel();
  }
  function forget() {
    clearInterval(clockTimer);
    expiresAt = idleAt = 0;
    linked = busy = false;
    clearDirect();
  }
  // Settle the original browser's reservation once. Expiry preserves the public recordings.
  async function releaseShare(share) {
    if (!securePage) return;
    const released = await dailyLedger().release(Date.parse(share.ends_at), share.allowance, share.spent);
    if (!released) return;
    if (grantSession && !grantSession.refresh()) forget();
    reload();
  }
  function render() {
    const title = el(supportDialog, "h2", "", msg("personalApi"));
    title.id = "vc-panel-title";
    const provider = el(supportDialog, "div", "apiProvider");
    el(provider, "span", "", msg("openaiOnly"));
    el(provider, "code", "", "gpt-realtime-translate");
    if (securePage) worldEchoes.account(supportDialog);
    if (!linked) return directSetup();
    const state = el(supportDialog, "div", "apiState linked");
    el(state, "i");
    el(state, "span", "", msg(status()));
    if (linked) {
      const clock = el(supportDialog, "div", "apiClock");
      el(clock, "span", "", msg("dayLeft"));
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
      directStatus();
    }
  }
  function addTranslation(tools, line, post) {
    if (!post.mine || (!post.cloud && !files.has(post.id))) return;
    const output = el(line, "div", "personalText");
    output.setAttribute("role", "status");
    output.hidden = true;
    const request = button(tools, "tiny requestTranslation", "cc", msg("translateClip"), async () => {
      updateClock();
      if (!grantSession || !grantSession.left) {
        if (busy) return;
        busy = true;
        sync();
        try {
          if (!(await worldEchoes.translate(post, line, output))) openPanel();
        } finally {
          busy = false;
          sync();
        }
        return;
      }
      if (!busy) requestDirect(post, output, line);
    });
    request.disabled = busy;
  }
  supportDialog.addEventListener("close", () => {
    disposeField();
    lastError = "";
    supportDialog.replaceChildren();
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
    render,
    releaseShare,
    addTranslation,
    show() {
      disposeField();
      supportDialog.scrollTop = 0;
    },
  };
})();
