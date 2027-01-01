__LANGUAGE_MENU__;
const creatorAction = $(".creatorAction");
const donate = $(".donate", creatorAction);
const followX = $(".followX", creatorAction);
const followMoment = $(".followMoment");
const dismissFollow = $(".followDismiss");
const followKey = "sonora.creator-invite.v1";
let followView = "", followUsed = false;
function alreadyInvited() {
  if (followUsed) return true;
  try { return localStorage.getItem(followKey) === "1"; } catch { return false; }
}
function rememberInvite() {
  // A local dismissal flag only. Do not track visits to X or infer a follow.
  followUsed = true;
  try { localStorage.setItem(followKey, "1"); } catch {}
}
function hideInvite() {
  followView = "";
  $(".voiceMark").before(creatorAction);
  followMoment.hidden = true;
}
function followCopy() {
  donate.setAttribute("aria-description", msg("supportCreator"));
  followX.setAttribute("aria-description", msg("followX", "@Junn0321") + " · X");
  $(".followCopy").textContent = msg(followView === "lobby" ? "enjoyCall" : "enjoySonora");
  titleBtn(dismissFollow, "cross", "");
  dismissFollow.setAttribute("aria-label", msg("close"));
}
function inviteAfterUse() {
  if (!forum || document.hidden || $("dialog[open]") || alreadyInvited() || window.scrollY > 80) return;
  if (!["lobby", "list", "thread"].includes(view)) return;
  followView = view;
  followCopy();
  dismissFollow.before(creatorAction);
  followMoment.hidden = false;
  rememberInvite();
  measure();
  enter(followMoment, -5, 0, 350);
}
dismissFollow.addEventListener("click", () => {
  hideInvite();
  measure();
});
// The first click only changes the local control. Opening X takes a separate click.
donate.addEventListener("click", () => {
  const focused = donate.matches(":focus-visible");
  rememberInvite();
  donate.hidden = true;
  followX.hidden = false;
  if (focused) followX.focus({ preventScroll: true });
  if (!reduce.matches) {
    for (const part of followX.children) enter(part, 5, 0, 240);
  }
});
followX.addEventListener("click", () => {
  if (followMoment.hidden) return;
  hideInvite();
  measure();
});
window.addEventListener("storage", e => {
  if (e.key === followKey && e.newValue === "1" && !followMoment.hidden) {
    hideInvite();
    measure();
  }
});
const supportDialog = $(".support");
const personalBudget = $(".personalBudget");
__PERSONAL__;
function budgetLayout() {
  worldEchoes.present();
  const inLive = view === "lobby";
  if (inLive && personalBudget.parentNode !== $(".liveSearch"))
    $(".liveBoards").after(personalBudget);
  else if (!inLive && personalBudget.parentNode !== scene) scene.insertBefore(personalBudget, aside);
  const onStage = view === "list" || view === "thread";
  personal.sync();
  if (!onStage) return;
  const x = narrow ? w * 0.5 : w * (view === "list" ? 0.222 : 0.2);
  const y =
    view === "list"
      ? orbitBox.y + orbitBox.ry + (narrow ? 24 : Math.max(35, baseHeight * 0.069))
      : narrow
        ? 163
        : baseHeight * 0.644;
  personalBudget.style.left = x + "px";
  personalBudget.style.top = y + "px";
  aside.style.left = x - w * 0.185 + "px";
  aside.style.top = y + personalBudget.offsetHeight + 12 + "px";
}
function openPanel() {
  worldEchoes.refresh();
  if (stream || pendingMic) releaseMic();
  personal.show();
  supportDialog.classList.add("personalDialog");
  supportDialog.replaceChildren();
  const close = button(supportDialog, "dismiss", "cross", "", () => supportDialog.close(), msg("close"));
  personal.render();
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
  followCopy();
  worldEchoes.present();
  landing.setAttribute("aria-label", "Live");
  $(".create").textContent = "＋ " + msg("post");
  syncBoards();
  if (view === "home") note.textContent = forumSync?.message() ?? msg("localOnly");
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
  for (const g of allGroups) if (g.board !== null) g.sub = boardName(g.board);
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
