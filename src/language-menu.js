// The trigger stays small. The menu shows every language by its native name,
// with a second label in the current interface language for recognition.
const languagePicker = $(".language");
const languagePanel = $(".languagePanel");
const languageList = $(".languageList");
const languageClose = $(".languageClose");
const menuKeys = ["auto", "en", "zh", "ja", "ko", "es", "pt", "fr", "de", "it", "ru", "hi", "id", "vi"];
const langOptions = menuKeys.map((key) => {
  const option = button(languageList, "languageOption", "", "", () => {
    changeLanguage(key, true);
    closeLanguages(true);
  });
  option.setAttribute("role", "option");
  option.tabIndex = -1;
  const main = el(option, "span", "nativeName");
  const hint = el(option, "span", "languageHint");
  hint.setAttribute("aria-hidden", "true");
  if (key !== "auto") main.lang = languages[key].tag;
  const mark = el(option, "span", "currentLanguage");
  mark.setAttribute("aria-hidden", "true");
  mark.append(icon("check"));
  return { option, key, main, hint };
});
function localizeMenu() {
  const current = languages[locale],
    detected = browserLocale(langKeys, preferredLanguages());
  $(".lgLong").textContent = current.name;
  $(".lgShort").textContent = current.short;
  languagePicker.setAttribute("aria-label", msg("language") + " · " + current.name);
  $(".languageTitle").textContent = msg("language");
  languageList.setAttribute("aria-label", msg("language"));
  languageClose.setAttribute("aria-label", msg("close"));
  let names;
  try {
    names = new Intl.DisplayNames([current.tag], { type: "language" });
  } catch {}
  for (const { option, key, main, hint } of langOptions) {
    const auto = key === "auto";
    const name = auto ? msg("auto") : languages[key].name;
    const nativeHint = auto ? languages[detected].name : names?.of(key);
    const translated =
      nativeHint && nativeHint.toLocaleLowerCase(current.tag) !== name.toLocaleLowerCase(current.tag);
    main.textContent = name;
    hint.textContent = translated ? nativeHint : key.toUpperCase();
    option.setAttribute("aria-label", auto ? msg("auto") + " · " + languages[detected].name : name);
    option.setAttribute("aria-selected", String(key === preference));
  }
}
function positionLanguages() {
  if (languagePanel.hidden) return;
  const bounds = $(".navigation").getBoundingClientRect(),
    trigger = languagePicker.getBoundingClientRect();
  const margin = 12;
  const x = Math.min(bounds.width - languagePanel.offsetWidth - margin, trigger.left - bounds.left);
  languagePanel.style.left = Math.max(margin, x) + "px";
  languagePanel.style.top = trigger.bottom - bounds.top + 9 + "px";
  languagePanel.style.maxHeight = Math.max(125, window.innerHeight - trigger.bottom - 22) + "px";
}
function focusLanguage(i) {
  const { option } = langOptions[(i + langOptions.length) % langOptions.length];
  option.focus({ preventScroll: true });
  const r = option.getBoundingClientRect(),
    p = languageList.getBoundingClientRect();
  if (r.bottom > p.bottom) languageList.scrollTop += r.bottom - p.bottom;
  if (r.top < p.top) languageList.scrollTop -= p.top - r.top;
}
function closeLanguages(restore = false) {
  if (languagePanel.hidden) return;
  languagePanel.hidden = true;
  languagePicker.setAttribute("aria-expanded", "false");
  if (restore) languagePicker.focus({ preventScroll: true });
}
function openLanguages() {
  languagePanel.hidden = false;
  languagePicker.setAttribute("aria-expanded", "true");
  positionLanguages();
  focusLanguage(menuKeys.indexOf(preference));
  if (!reduce.matches)
    languagePanel.animate(
      [
        { opacity: 0, scale: 0.975, translate: "0 -4px" },
        { opacity: 1, scale: 1, translate: "0 0" },
      ],
      { duration: 180, easing: "cubic-bezier(.19,.78,.19,1)" },
    );
}
languagePicker.addEventListener("click", () =>
  languagePanel.hidden ? openLanguages() : closeLanguages(true),
);
languagePicker.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    openLanguages();
  } else if (e.key === "Escape" && !languagePanel.hidden) {
    e.stopPropagation();
    closeLanguages(true);
  }
});
languageClose.addEventListener("click", () => closeLanguages(true));
languagePanel.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    closeLanguages(true);
    return;
  }
  const i = langOptions.findIndex(({ option }) => option === e.target);
  if (i < 0) return;
  const keys = {
    ArrowDown: i + 2,
    ArrowUp: i - 2,
    ArrowLeft: i - 1,
    ArrowRight: i + 1,
    Home: 0,
    End: menuKeys.length - 1,
  };
  if (Object.hasOwn(keys, e.key)) {
    e.preventDefault();
    focusLanguage(keys[e.key]);
    return;
  }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== " ") {
    const key = e.key.toLowerCase();
    for (let n = 1; n <= menuKeys.length; n++) {
      const slot = (i + n) % menuKeys.length;
      const entry = langOptions[slot];
      if (
        [entry.main.textContent, entry.hint.textContent, entry.key].some((name) =>
          name.toLowerCase().startsWith(key),
        )
      ) {
        e.preventDefault();
        focusLanguage(slot);
        break;
      }
    }
  }
});
function outsideLanguages(e) {
  if (!languagePanel.hidden && !languagePanel.contains(e.target) && !languagePicker.contains(e.target))
    closeLanguages();
}
document.addEventListener("pointerdown", outsideLanguages, true);
document.addEventListener("focusin", outsideLanguages, true);
window.addEventListener("resize", positionLanguages);
