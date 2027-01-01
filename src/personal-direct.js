// Only the short-lived translation grant crosses the isolated field's message port.
const keyFieldHTML = __KEY_FIELD__;
let disconnectField = null,
  grantSession = null,
  clipController = null,
  selectedHours = 1;
const securePage = connectedSite && window.top === window && window.isSecureContext;
function dailyLedger() {
  const storage = window.localStorage;
  return createUsageWindow({ storage, locks: navigator.locks });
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
      if (supportDialog.open) reload();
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
}
function disposeField() {
  disconnectField?.();
  disconnectField = null;
}
function mountField(parent, notice, notify, plan) {
  disposeField();
  const iframe = el(parent, "iframe", "isolatedKey");
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("referrerpolicy", "no-referrer");
  iframe.setAttribute(
    "allow",
    "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'",
  );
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
        data === "failed"
          ? msg("keyFailed")
          : data === "format"
            ? msg("badKeyType")
            : data === "invalidFile"
              ? msg("badKeyFile")
              : "";
      notify(data === "ready", false);
    } else if (waiting && data?.value && data?.expires) {
      waiting = false;
      if (!(await beginDirect(data, iframe, plan()))) {
        if (iframe.isConnected) {
          notice.textContent = msg("quotaUnavailable");
          port1.postMessage("reset");
          notify(false, false);
        }
      }
    }
  };
  iframe.addEventListener(
    "load",
    () => {
      if (retired) return;
      iframe.contentWindow.postMessage(
        { label: msg("projectKeyLabel"), fileLabel: msg("importKey"), language: locale, minutes: 120 },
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
async function beginDirect(credential, source, plan) {
  const accept = () => !linked && securePage && source.isConnected && supportDialog.open;
  if (!accept()) return false;
  try {
    const active = await translationAllowance(dailyLedger(), selectedHours, credential, accept);
    if (!accept()) {
      active.close();
      return false;
    }
    grantSession = active;
  } catch {
    return false;
  }
  disposeField();
  linked = true;
  lastError = "";
  expiresAt = grantSession.end;
  idleAt = Math.min(expiresAt, Date.now() + 900000);
  clockTimer = setInterval(updateClock, 1000);
  if (plan) await shareTime(plan);
  navCopy();
  reload();
  return true;
}
async function shareTime(plan) {
  const session = grantSession;
  busy = true;
  try {
    await worldEchoes.activate(session, plan);
    lastError = "";
  } catch (error) {
    lastError = error.message === "limit" ? "notEnoughTime" : "apiRequestFailed";
    await worldEchoes.refresh();
  } finally {
    if (session === grantSession) {
      session.refresh();
      busy = false;
    }
  }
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
function chooseHours(parent, existing, changed) {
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
      changed();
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
  const setup = el(supportDialog, "div", "directSetup");
  if (!securePage) {
    el(setup, "div", "dialogError", msg("secureRequired"));
    return;
  }
  let existing;
  try {
    existing = dailyLedger().current();
  } catch {
    el(setup, "div", "dialogError", msg("quotaUnavailable"));
    return;
  }
  if (existing && !existing.left && !existing.shared) {
    chooseHours(setup, existing);
    el(setup, "div", "dialogError", msg("audioUsed"));
    return;
  }
  const holder = el(setup, "div", "frameHolder");
  el(setup, "div", "keyPrivacy", msg("directRisk"));
  const allowance = chooseHours(setup, existing, () => {
    sharing?.update();
    enforceLimits();
  });
  let ready = false,
    pendingPlan = null;
  const sharing =
    existing?.shared || worldEchoes.hasShare()
      ? null
      : worldEchoes.selector(setup, () => existing?.left ?? selectedHours * hourMs, enforceLimits,
        existing && existing.until < Date.now() + 2 * hourMs ? existing.until : null);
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
  const guide = el(warning, "details", "guideDisclosure");
  el(guide, "summary", "", msg("guideLabel"));
  guide.addEventListener("toggle", () => {
    if (!guide.open) return;
    if (!guide.querySelector(".keyGuide")) keyGuide(guide);
  });
  const details = el(setup, "div", "apiInfo");
  el(details, "div", "dayTerms", msg("dayTerms"));
  const privateNotice = el(details, "div", "", msg("directConsent"));
  const notice = el(setup, "div", "dialogError", lastError ? msg(lastError) : "");
  notice.setAttribute("role", "alert");
  const submit = button(setup, "pill directSubmit", "", msg("apiActivate"), () => {
    if (!submit.disabled && checks.every((box) => box.checked) && (!sharing || sharing.valid())) {
      pendingPlan = sharing?.plan();
      authorize();
    }
  });
  const authorize = mountField(holder, notice, notify, () => pendingPlan);
  function enforceLimits() {
    privateNotice.hidden = !!sharing?.active();
    submit.disabled = !ready || !checks.every((box) => box.checked) || (sharing && !sharing.valid());
    titleBtn(submit, "", sharing?.active() ? sharing.label() : msg("apiActivate"));
  }
  function notify(valid, waiting) {
    ready = valid;
    for (const control of [...checks, allowance]) control.disabled = waiting;
    const form = $(".echoSelector", setup);
    if (form) form.inert = waiting;
    enforceLimits();
    if (waiting) titleBtn(submit, "", msg("connectingApi"));
  }
  for (const check of checks) check.addEventListener("change", enforceLimits);
  enforceLimits();
}
function directStatus() {
  drawUsage(supportDialog, grantSession);
  if (lastError) el(supportDialog, "div", "dialogError", msg(lastError));
  if (!busy && !worldEchoes.hasShare() && grantSession.left >= 600000) {
    const sharing = worldEchoes.selector(
      supportDialog,
      () => grantSession.left,
      () => {
        submit.hidden = !sharing.active();
        submit.disabled = !sharing.valid();
        submit.textContent = sharing.label();
      },
      grantSession.end,
    );
    const submit = button(supportDialog, "pill directSubmit", "", sharing.label(), async () => {
      if (!sharing.valid() || busy || !sharing.active()) return;
      submit.disabled = true;
      submit.textContent = msg("connectingApi");
      await shareTime(sharing.plan());
      reload();
    });
    submit.hidden = true;
  }
  if (!worldEchoes.hasShare()) el(supportDialog, "p", "apiHelp", msg("directConsent"));
  button(supportDialog, "pill apiConfirm", "", msg("clearGrant"), () => {
    lastError = "";
    forget();
    reload();
  });
  const note = el(
    supportDialog,
    "div",
    "disclaimer",
    msg("dayTerms") + (worldEchoes.hasShare() ? "" : " " + msg("directEnd")),
  );
  platformLink(note, msg("openPlatform"));
}
async function requestDirect(post, output, line) {
  const session = grantSession;

  function write(value) {
    output.hidden = false;
    output.textContent = value;
    if (line.isConnected) fitHeight();
  }
  if (!session || !post.mine || busy) return;
  const duration = files.get(post.id)?.duration ?? stats[post.id]?.[0];
  if (!Number.isFinite(duration) || duration <= 0 || duration > 90) {
    write(msg("apiRequestFailed"));
    return;
  }
  if (session.left < Math.ceil(duration * 1000) || Date.now() + duration * 1000 > session.end) {
    write(msg("notEnoughTime"));
    return;
  }
  if (!window.confirm(msg("sendRecording", Math.ceil(duration)))) return;
  updateClock();
  if (!linked || session !== grantSession || busy) {
    write(msg("notEnoughTime"));
    return;
  }
  busy = true;
  sync();
  const current = (clipController = new AbortController());
  try {
    write(msg("connectingApi"));
    const recording = await decoded(post.id);
    if (current.signal.aborted || !line.isConnected || session !== grantSession) return;
    const allowed = await session.reserve(recording.duration);
    if (!allowed || session !== grantSession || current.signal.aborted || !line.isConnected) {
      write(msg("notEnoughTime"));
      return;
    }
    idleAt = Math.min(session.end, Date.now() + 900000);
    syncPersonalBudget();
    const result = await session.translate(recording, locale, current.signal, write);
    if (!current.signal.aborted && line.isConnected) {
      write(result);
      inviteAfterUse();
    }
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

// Site-wide pledges and this browser's personal allowance are separate clocks.
let quotaRelayout = false;
let quotaExpiry;
const showFlame = createQuotaFlame($(".quotaFlame", personalBudget), reduce);
function syncPersonalBudget() {
  const onStage = view === "list" || view === "thread" || view === "lobby";
  let data = grantSession;
  if (!data && onStage) {
    try { data = dailyLedger().current(); } catch {}
  }
  const personalRow = $(".personalRow", personalBudget);
  const own = !!data && Date.now() < data.until;
  const visible = onStage && (!!backend || own);
  const shared = worldEchoes.quota();
  showFlame(visible, shared);
  const changed = personalBudget.hidden === visible || personalRow.hidden === own;
  personalBudget.hidden = !visible;
  personalRow.hidden = !own;
  scene.classList.toggle("showsUsage", visible);
  scene.classList.toggle("twoQuotas", visible && own);
  if (changed && w && !quotaRelayout) {
    quotaRelayout = true;
    queueMicrotask(() => { quotaRelayout = false; measure(); });
  }
  clearTimeout(quotaExpiry);
  if (!visible) return;
  const names = [];
  function renderMeter(row, label, allowance, total, note = "") {
    const value = allowance ? quotaTime(allowance.left) : "—";
    $("strong", row).textContent = value;
    $(".budgetMax", row).textContent = total ? " / " + total : "";
    const meter = $(".meter", row);
    meter.max = allowance?.maximum || 1;
    meter.value = allowance?.left || 0;
    const text = value + (total ? " / " + total : "");
    meter.setAttribute("aria-label", label);
    meter.setAttribute("aria-valuetext", text);
    names.push([label, text, note].filter(Boolean).join(" · "));
  }
  const sharedRow = $(".sharedRow", personalBudget);
  const label = worldEchoes.quotaLabel();
  $(".sharedTitle", sharedRow).textContent = label;
  renderMeter(sharedRow, label, shared, shared?.maximum ? quotaTime(shared.maximum) : "");
  if (own) {
    if (!grantSession)
      quotaExpiry = setTimeout(syncPersonalBudget, Math.max(10, data.until - Date.now() + 20));
    const tag = $("small", personalRow);
    tag.hidden = !!grantSession;
    tag.textContent = grantSession ? "" : msg("apiUnlinked");
    $(".personalTitle", personalRow).textContent = msg("personalQuota");
    renderMeter(personalRow, msg("personalQuota"), data, msg("apiHours", data.maximum / hourMs), tag.textContent);
    personalRow.classList.toggle("lowQuota", data.left / data.maximum < 0.1);
  }
  personalBudget.title = names.join("\n");
  personalBudget.setAttribute("aria-label", names.join(" · "));
}
personalBudget.addEventListener("click", openPanel);
