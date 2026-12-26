// Inlined inside the app closure by build.mjs. No payment or billing endpoints.
__LANGUAGE_MENU__;
const creditButton = $(".credits");
const donateButton = $(".donate");
const supportDialog = $(".support");
const budget = $(".budget");
const personalBudget = $(".personalBudget");
// Only the operator's API balance belongs here. Contributions never modify this snapshot.
const initialCredit = Number(document.documentElement.dataset.sharedCredit ?? 200);
const apiCredit = Object.freeze({
  get remainingUSD() {
    return personal.preview ? 0 : initialCredit;
  },
  limitUSD: 200,
});
__PERSONAL__;
function drawBalance(meter) {
  const { remainingUSD, limitUSD } = apiCredit;
  meter.max = limitUSD;
  meter.value = remainingUSD;
  meter.setAttribute("aria-label", msg("credit"));
  meter.setAttribute("aria-valuetext", msg("ratio", Math.round((100 * remainingUSD) / limitUSD)));
}
function budgetLayout() {
  const onStage = view === "list" || view === "thread";
  budget.hidden = !onStage;
  personal.sync();
  creditButton.hidden = onStage || privateLive.active();
  if (!onStage) return;
  const x = narrow ? w * 0.5 : w * (view === "list" ? 0.222 : 0.2);
  const y =
    view === "list"
      ? orbitBox.y + orbitBox.ry + (narrow ? 24 : Math.max(35, baseHeight * 0.069))
      : narrow
        ? 163
        : baseHeight * 0.644;
  budget.style.left = x + "px";
  budget.style.top = y + "px";
  personalBudget.style.left = x + "px";
  personalBudget.style.top = y + 43 + "px";
  aside.style.left = x - w * 0.185 + "px";
  aside.style.top = y + (personalBudget.hidden ? 0 : 43) + Math.max(55, baseHeight * 0.078) + "px";
}
budget.addEventListener("click", () => openPanel("credit"));
const dollar = (value) => "$" + value.toLocaleString("en-US");
const priceOptions = [5, 10, 20];
let donationChoice = 10;

function openPanel(kind) {
  if (stream || pendingMic) releaseMic();
  const donate = kind === "donate";
  personal.show(kind);
  supportDialog.classList.toggle("personalDialog", kind === "personal");
  supportDialog.replaceChildren();
  const close = button(supportDialog, "dismiss", "cross", "", () => supportDialog.close(), msg("close"));
  if (kind !== "personal") {
    const heading = el(supportDialog, "h2", "", msg(donate ? "support" : "credit"));
    heading.id = "vc-panel-title";
  }
  if (kind === "personal") personal.render();
  else if (donate) {
    el(supportDialog, "p", "", msg("purpose"));
    const amounts = el(supportDialog, "fieldset", "amounts");
    el(amounts, "legend", "", msg("amount"));
    const choices = el(amounts, "div", "choices");
    function selectAmount(amount) {
      donationChoice = amount;
      $$("button", choices).forEach((b, i) =>
        b.setAttribute("aria-pressed", String(priceOptions[i] === amount)),
      );
    }
    priceOptions.forEach((amount) =>
      button(choices, "money", "", dollar(amount), () => selectAmount(amount)),
    );
    selectAmount(donationChoice);
    el(supportDialog, "p", "manual", msg("manual"));
    el(supportDialog, "div", "disclaimer", msg("noPayment"));
  } else {
    const balance = el(supportDialog, "div", "balance");
    el(balance, "strong", "", dollar(apiCredit.remainingUSD));
    el(balance, "span", "", msg("example"));
    drawBalance(el(supportDialog, "progress", "meter"));
    const remaining = el(supportDialog, "div", "balanceLegend");
    el(remaining, "span", "", msg("ratio", Math.round((100 * apiCredit.remainingUSD) / apiCredit.limitUSD)));
    el(remaining, "span", "", dollar(apiCredit.remainingUSD) + " / " + dollar(apiCredit.limitUSD));
    el(supportDialog, "p", "", msg("creditDesc"));
    el(supportDialog, "p", "manual", msg("funds"));
    personal.drawEntry();
    el(supportDialog, "div", "disclaimer", msg("offline"));
  }
  if (!supportDialog.open) supportDialog.showModal();
  close.focus({ preventScroll: true });
  if (!reduce.matches)
    supportDialog.animate(
      [
        { opacity: 0, transform: "translateY(6px) scale(.985)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 200, easing: "ease-out" },
    );
}
creditButton.addEventListener("click", () => openPanel("credit"));
donateButton.addEventListener("click", () => openPanel("donate"));
supportDialog.addEventListener("click", (e) => {
  if (e.target !== supportDialog) return;
  const b = supportDialog.getBoundingClientRect();
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
    supportDialog.close();
});
function navCopy() {
  const lang = languages[locale];
  root.lang = lang.tag;
  if (localMode) {
    document.documentElement.lang = lang.tag;
    document.title = "Sonora · " + lang.motto;
  }
  root.setAttribute("aria-label", msg("forum"));
  localizeMenu();
  privateLive.syncPin();
  personal.sync();
  $(".credits strong").textContent = dollar(apiCredit.remainingUSD);
  $(".credits small").textContent = msg("example");
  $(".budgetTitle", budget).textContent = personalBudget.hidden
    ? msg("remaining")
    : msg("sharedShort") + " API";
  $(".budget small").textContent = msg("example");
  $(".budgetValues strong").textContent = dollar(apiCredit.remainingUSD);
  $(".budgetMax").textContent = " / " + dollar(apiCredit.limitUSD);
  drawBalance($(".meter", budget));
  budget.setAttribute(
    "aria-label",
    msg("credit") +
      " · " +
      dollar(apiCredit.remainingUSD) +
      " / " +
      dollar(apiCredit.limitUSD) +
      " · " +
      msg("ratio", Math.round((100 * apiCredit.remainingUSD) / apiCredit.limitUSD)) +
      " · " +
      msg("example"),
  );
  creditButton.setAttribute(
    "aria-label",
    msg("credit") + " " + dollar(apiCredit.remainingUSD) + " · " + msg("example"),
  );
  $(".donate span").textContent = locale === "zh" ? "Donate" : msg("donate");
  donateButton.setAttribute("aria-label", locale === "zh" ? "Donate · " + msg("donate") : msg("donate"));

  landing.setAttribute("aria-label", msg("topics"));
  $(".create").textContent = "＋ " + msg("post");
  syncBoards();
  if (view === "home") note.textContent = forumSync?.message() ?? msg("demo");
}
function changeLanguage(selection, remember) {
  preference = langKeys.includes(selection) ? selection : "auto";
  if (remember && localMode) {
    try {
      if (preference === "auto") localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, preference);
    } catch {}
  }
  const key = listenerLocale(langKeys, preference, preferredLanguages());
  if (remember && !localMode && window.openai?.setWidgetState)
    window.openai
      .setWidgetState({ modelContent: { language: key }, privateContent: { preference } })
      .catch(() => {});
  if (key === locale) {
    navCopy();
    return;
  }
  const restart = playing && !files.has(activeID) ? activeID : "";
  const inThread = view === "thread";
  const sameRecording = files.has(activeID) && playing ? activeID : "";
  if (view !== "editor" && !privateLive.active()) stopAudio();
  locale = key;
  for (const g of allGroups) {
    if (g.example === undefined) {
      if (g.board !== null) g.sub = boardName(g.board);
      continue;
    }
    const translated = translations[locale][g.example];
    g.sub = translated[0];
    g.title = translated[1];
    g.posts.forEach((p, i) => {
      if (!p.mine && !p.cloud) p.txt = translated[i + 2];
    });
  }
  navCopy();
  buildDeck();
  if (privateLive.active()) {
    privateLive.localize();
  } else if (inThread) {
    showGroup(false);
    const row = panelBars.find((p) => p.id === (restart || sameRecording));
    if (row) runClip(row.id, row.line);
  } else if (view === "editor") {
    if (refreshEditor) refreshEditor();
  }
  measure();
  lattice(now());
  pulse(30);
}

if (!localMode)
  window.addEventListener("openai:set_globals", (e) =>
    changeLanguage(e.detail?.globals?.widgetState?.privateContent?.preference ?? preference, false),
  );

window.addEventListener("languagechange", () => changeLanguage(preference, false));
