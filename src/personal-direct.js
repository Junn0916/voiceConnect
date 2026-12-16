// Only the short-lived translation grant crosses the isolated field's message port.
const keyFieldHTML = __KEY_FIELD__;
let disconnectField = null,
  grantSession = null,
  clipController = null,
  selectedHours = 1,
  autoPreview = false;
const localPairMode = canPair && location.hash === "#local-pairing";
const securePage =
  localMode &&
  window.top === window &&
  window.isSecureContext &&
  (location.protocol === "https:" || ["127.0.0.1", "localhost"].includes(location.hostname));
// Storage is optional for the offline preview. Paid use fails closed if it is unavailable.
const demoMemory = new Map();
function dailyLedger(demo) {
  try {
    if (localMode) {
      const storage = window.localStorage;
      return createUsageWindow({ storage, locks: navigator.locks }, demo);
    }
  } catch {}
  if (!demo) throw Error();
  return createUsageWindow(
    {
      storage: {
        getItem: (name) => demoMemory.get(name),
        setItem: (name, value) => demoMemory.set(name, value),
      },
    },
    true,
  );
}
window.addEventListener("storage", (e) => {
  if (e.key !== null && !e.key.startsWith("voiceconnect.audio-day.")) return;
  if (!grantSession) {
    syncPersonalBudget();
    return;
  }
  try {
    if (grantSession.refresh()) {
      syncPersonalBudget();
      if (supportDialog.open && currentPanel === "personal") reload();
      return;
    }
  } catch {}
  if (busy) return;
  forget();
  lastError = "audioUsed";
  reload();
});
function clearDirect() {
  disposeField();
  clipController?.abort();
  clipController = null;
  grantSession?.close();
  grantSession = null;
  if (autoPreview) {
    autoPreview = preview = false;
    navCopy();
  }
}
function disposeField() {
  disconnectField?.();
  disconnectField = null;
}
function mountField(parent, notice, notify) {
  disposeField();
  const iframe = el(parent, "iframe", "isolatedKey");
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("referrerpolicy", "no-referrer");
  iframe.setAttribute("allow", "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'");
  iframe.title = msg("projectKeyLabel");
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(18)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  const { port1, port2 } = new MessageChannel();
  let retired = false,
    waiting = false;
  disconnectField = () => {
    retired = true;
    port1.postMessage("dispose");
    port1.close();
    iframe.remove();
  };
  port1.onmessage = async ({ data }) => {
    if (retired || !iframe.isConnected || !supportDialog.open) return;
    if (typeof data === "string") {
      if (waiting && data !== "failed") return;
      waiting = false;
      notice.textContent =
        data === "failed" ? msg("apiRequestFailed") : data === "format" ? msg("badKeyType") : "";
      notify(data === "ready", false);
    } else if (waiting && data?.value && data?.expires) {
      waiting = false;
      if (!(await beginDirect(data, iframe))) {
        notice.textContent = msg("apiRequestFailed");
        notify(false, false);
      }
    }
  };
  iframe.addEventListener(
    "load",
    () => {
      if (retired) return;
      iframe.contentWindow.postMessage(
        { label: msg("projectKeyLabel"), language: locale, minutes: 120 },
        "*",
        [port2],
      );
    },
    { once: true },
  );
  iframe.srcdoc = keyFieldHTML.replaceAll("__NONCE__", nonce);
  return () => {
    if (waiting || retired) return;
    waiting = true;
    notify(false, true);
    port1.postMessage("authorize");
  };
}
async function beginDirect(credential, source) {
  const accept = () =>
    !linked &&
    !channel &&
    source.isConnected &&
    supportDialog.open &&
    currentPanel === "personal" &&
    (credential === null || (securePage && initialCredit === 0 && !preview));
  if (!accept()) return false;
  try {
    const active = await translationAllowance(
      dailyLedger(credential === null),
      selectedHours,
      credential,
      accept,
    );
    if (!accept()) {
      active.close();
      return false;
    }
    grantSession = active;
  } catch {
    return false;
  }
  disposeField();
  if (initialCredit > 0 && !preview) {
    autoPreview = true;
    preview = true;
  }
  sandbox = grantSession.demo;
  linked = enabled = true;
  pairingView = false;
  lastError = "";
  expiresAt = grantSession.end;
  idleAt = Math.min(expiresAt, Date.now() + 900000);
  clockTimer = setInterval(updateClock, 1000);
  navCopy();
  reload();
  return true;
}
function drawUsage(parent, quota) {
  const group = el(parent, "div", "usageLimit");
  const label = el(group, "div", "usageLine");
  el(label, "span", "", msg("audioRemaining"));
  el(label, "strong", "", quotaTime(quota.left) + " / " + quotaTime(quota.maximum));
  const meter = el(group, "progress", "meter");
  meter.setAttribute("aria-label", msg("audioRemaining"));
  meter.max = quota.maximum;
  meter.value = quota.left;
}
function chooseHours(parent, existing) {
  const field = el(parent, "fieldset", "pairTime dayChoices");
  el(field, "legend", "", msg("dailyAudio"));
  if (existing) {
    selectedHours = existing.hours;
    drawUsage(field, existing);
    const expires = new Date(existing.until).toLocaleString(languages[locale].tag, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    el(field, "div", "quotaUntil", msg("untilTime", expires));
    return field;
  }
  const group = el(field, "div", "choices");
  // Public price per minute for one gpt-realtime-translate audio stream.
  const rate = 0.034;
  for (const hours of hourLimits) {
    const chip = button(group, "money", "", "", () => {
      selectedHours = hours;
      for (const opt of $$("button", group)) opt.setAttribute("aria-pressed", String(opt === chip));
    });
    el(chip, "span", "", hours === 24 ? msg("fullDay") : msg("apiHours", hours));
    el(chip, "small", "", "≈ $" + (rate * hours * 60).toFixed(2));
    chip.setAttribute("aria-pressed", String(selectedHours === hours));
  }
  const price = el(field, "a", "rateInfo", msg("rateInfo") + " ↗");
  price.href = "https://developers.openai.com/api/docs/models/gpt-realtime-translate";
  price.target = "_blank";
  price.rel = "noopener noreferrer";
  return field;
}
function directSetup() {
  // The $200 demo and the simulated empty balance never accept credentials.
  const demo = initialCredit !== 0 || preview || !securePage;
  const setup = el(supportDialog, "div", "directSetup");
  const warning = el(setup, "section", "keyChecks");
  const title = el(warning, "div", "checkTitle");
  title.append(icon("key"));
  el(title, "strong", "", msg("protectKey"));
  platformLink(title, "OpenAI");
  el(warning, "div", "limitExplanation", msg("limitWarning"));
  const checks = ["confirmExpiry", "confirmCap"].map((caption) => {
    const label = el(warning, "label", "keyCheck");
    const control = el(label, "input");
    control.type = "checkbox";
    control.autocomplete = "off";
    el(label, "span", "", msg(caption));
    return control;
  });
  let existing;
  try {
    existing = dailyLedger(demo).current();
  } catch {
    el(setup, "div", "dialogError", msg("quotaUnavailable"));
    return;
  }
  const allowance = chooseHours(setup, existing);
  if (existing && !existing.left) {
    el(setup, "div", "dialogError", msg("audioUsed"));
    return;
  }
  let ready = false,
    authorize = null;
  function enforceLimits() {
    const agreed = checks.every((box) => box.checked);
    if (!agreed) {
      disposeField();
      authorize = null;
      ready = false;
      notice.textContent = "";
    }
    if (agreed && !demo && !authorize) authorize = mountField(holder, notice, notify);
    submit.disabled = !agreed || (!demo && !ready);
  }
  const details = el(setup, "div", "apiInfo");
  el(details, "div", "dayTerms", msg("dayTerms"));
  el(details, "div", "", msg(demo ? "previewOnly" : "directRisk"));
  if (!demo) el(details, "div", "", msg("directConsent"));
  const holder = el(setup, "div", "frameHolder");
  const notice = el(setup, "div", "dialogError", lastError ? msg(lastError) : "");
  notice.setAttribute("role", "alert");
  const submit = button(
    setup,
    "pill directSubmit",
    "",
    msg(demo ? "startPreview" : "apiActivate"),
    async () => {
      if (submit.disabled || !checks.every((box) => box.checked)) return;
      if (demo) {
        submit.disabled = true;
        if (!(await beginDirect(null, setup))) {
          notice.textContent = msg("quotaUnavailable");
          submit.disabled = false;
        }
      } else authorize?.();
    },
  );
  function notify(valid, waiting) {
    ready = valid;
    for (const control of [...checks, allowance]) control.disabled = waiting;
    submit.disabled = waiting || !valid || !checks.every((box) => box.checked);
    titleBtn(submit, "", msg(waiting ? "connectingApi" : "apiActivate"));
  }
  for (const check of checks) check.addEventListener("change", enforceLimits);
  enforceLimits();
}
function directStatus() {
  drawUsage(supportDialog, grantSession);
  el(supportDialog, "p", "apiHelp", msg(sandbox ? "apiSandbox" : "directConsent"));
  button(supportDialog, "pill apiConfirm", "", msg(sandbox ? "endPreview" : "clearGrant"), () => {
    lastError = "";
    pairingView = false;
    const wasPreview = sandbox;
    forget();
    if (wasPreview) {
      preview = false;
      navCopy();
    }
    reload();
  });
  const note = el(supportDialog, "div", "disclaimer", msg("dayTerms") + " " + msg("directEnd"));
  platformLink(note, msg("openPlatform"));
}
async function requestDirect(post, output, line) {
  const session = grantSession;
  const recording = files.get(post.id);
  function write(value) {
    output.hidden = false;
    output.textContent = value;
    if (line.isConnected) fitHeight();
  }
  if (
    !session ||
    !recording ||
    !Number.isFinite(recording.duration) ||
    recording.duration <= 0 ||
    recording.duration > 90
  ) {
    write(msg("apiRequestFailed"));
    return;
  }
  const seconds = Math.ceil(recording.duration);
  if (
    session.left < Math.ceil(recording.duration * 1000) ||
    Date.now() + recording.duration * 1000 > session.end
  ) {
    write(msg("notEnoughTime"));
    return;
  }
  if (!session.demo && !window.confirm(msg("sendRecording", seconds))) return;
  updateClock();
  if (!linked || !enabled || session !== grantSession || !depleted() || busy) {
    write(msg("notEnoughTime"));
    return;
  }
  busy = true;
  sync();
  const current = (clipController = new AbortController());
  try {
    const allowed = await session.reserve(recording.duration);
    if (!allowed || session !== grantSession || current.signal.aborted || !line.isConnected) {
      write(msg("notEnoughTime"));
      return;
    }
    idleAt = Math.min(session.end, Date.now() + 900000);
    syncPersonalBudget();
    if (session.demo) {
      write(msg("apiSandbox"));
      return;
    }
    write(msg("connectingApi"));
    const result = await session.translate(recording, locale, current.signal, write);
    if (!current.signal.aborted) write(result);
  } catch {
    write(msg(current.signal.aborted ? "apiCancelled" : "apiRequestFailed"));
  } finally {
    if (clipController === current) {
      busy = false;
      clipController = null;
      if (!session.left) {
        write(output.textContent + " · " + msg("audioUsed"));
        forget();
        lastError = "audioUsed";
      }
      reload();
    }
  }
}

// Independent units: operator dollars and the listener's remaining audio time.
let quotaRelayout = false;
let quotaExpiry;
function syncPersonalBudget() {
  const onStage = view === "list" || view === "thread";
  let data = grantSession;
  if (!data && !localPairMode && depleted() && onStage) {
    try {
      data = dailyLedger(initialCredit !== 0 || preview || !securePage).current();
    } catch {}
  }
  const visible = !!data && onStage && Date.now() < data.until;
  const changed = personalBudget.hidden === visible;
  personalBudget.hidden = !visible;
  scene.classList.toggle("showsUsage", visible);
  $(".budgetTitle", budget).textContent = visible ? msg("sharedShort") + " API" : msg("remaining");
  if (changed && w && !quotaRelayout) {
    quotaRelayout = true;
    queueMicrotask(() => {
      quotaRelayout = false;
      measure();
    });
  }
  clearTimeout(quotaExpiry);
  if (!visible) return;
  if (!grantSession) quotaExpiry = setTimeout(syncPersonalBudget, Math.max(10, data.until - Date.now() + 20));
  const time = quotaTime(data.left);
  const limit = msg("apiHours", data.maximum / hourMs);
  const tag = $("small", personalBudget);
  const tagName = grantSession?.demo || preview ? "example" : !grantSession ? "apiUnlinked" : "";
  tag.hidden = !tagName;
  tag.textContent = tagName ? msg(tagName) : "";
  $(".personalTitle", personalBudget).textContent = msg("personalQuota");
  $("strong", personalBudget).textContent = time;
  $(".budgetMax", personalBudget).textContent = " / " + limit;
  const meter = $(".meter", personalBudget);
  meter.max = data.maximum;
  meter.value = data.left;
  meter.setAttribute("aria-label", msg("audioRemaining"));
  meter.setAttribute("aria-valuetext", time + " / " + limit);
  personalBudget.setAttribute(
    "aria-label",
    [msg("personalApi"), msg("audioRemaining"), time + " / " + limit, tag.textContent]
      .filter(Boolean)
      .join(" · "),
  );
  personalBudget.classList.toggle("lowQuota", data.left / data.maximum < 0.1);
}
personalBudget.addEventListener("click", () => {
  if (!linked) pairingView = true;
  openPanel("personal");
});
