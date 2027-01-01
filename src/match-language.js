// This is a conversation preference, independent of the display locale.
// Only send it to the queue on an explicit request to start matching.
const chatLanguageKey = "voiceconnect.match-language.v1";
let chatLanguage = null, chatNames, chatNamesLocale;
try {
  const saved = localStorage.getItem(chatLanguageKey);
  if (langKeys.includes(saved)) chatLanguage = saved;
} catch {}
function chatName(key) {
  if (!key) return msg("chatAny");
  if (chatNamesLocale !== locale) {
    chatNamesLocale = locale;
    chatNames = null;
    try { chatNames = new Intl.DisplayNames([languages[locale].tag], {type:"language"}); } catch {}
  }
  return chatNames?.of(key) || languages[key].name;
}
shapes.chatChevron = "M6 9l6 6 6-6";
shapes.chatScript = "M3 5h12M9 2v3m3 0c-.7 4-3.2 8.2-9 11m2.8-8c.7 2 2.8 4.5 5 5.8M12 21l4.8-12h.4L22 21m-8.4-4h6.8";
const chatDialog = $(".chatLanguageDialog");
const chatTriggers = [matchOptions,quickOptions].map(parent => {
  const trigger = button(parent,"chooseChatLanguage","","",openChatLanguages);
  trigger.setAttribute("aria-haspopup","dialog");
  const name = el(trigger,"span","chatLabel");
  const short = el(trigger,"span","chatShort");
  trigger.append(icon("chatChevron"));
  return {trigger,name,short};
});
function syncChatChoice(finding) {
  const label = msg("chatLanguage") + " · " + chatName(chatLanguage);
  const caption = chatLanguage ? chatName(chatLanguage) : msg("chatChoice");
  for (const {trigger,name,short} of chatTriggers) {
    trigger.hidden = finding;
    trigger.title = label;
    trigger.setAttribute("aria-label", label);
    name.textContent = caption;
    short.replaceChildren(chatLanguage ? languages[chatLanguage].short : icon("chatScript"));
    trigger.classList.toggle("useCode",caption.length > 5);
    trigger.classList.toggle("hasLanguage",!!chatLanguage);
  }
}
function openChatLanguages() {
  if (view !== "lobby" || mine || pendingOffer || joining || chatDialog.open) return;
  chatDialog.replaceChildren();
  button(chatDialog, "dismiss", "cross", "", () => chatDialog.close(), msg("close"));
  el(chatDialog, "h2", "", msg("chatLanguage")).id = "vc-chat-language";
  el(chatDialog, "p", "chatHint", msg("chatLanguageHint")).id = "vc-chat-hint";
  const list = el(chatDialog, "div", "languageList chatChoices");
  list.setAttribute("role","listbox");
  list.setAttribute("aria-label",msg("chatLanguage"));
  const choices = [null, ...langKeys].map(code => {
    const option = button(list,"languageOption","","",() => {
      chatLanguage = code;
      try {
        if (code) localStorage.setItem(chatLanguageKey,code);
        else localStorage.removeItem(chatLanguageKey);
      } catch {}
      chatDialog.close();
      syncStartTopic();
      (quickMatch.hidden ? chatTriggers[0] : chatTriggers[1]).trigger.focus({preventScroll:true});
    });
    option.setAttribute("role","option");
    option.setAttribute("aria-selected",String(chatLanguage === code));
    option.tabIndex = code === chatLanguage ? 0 : -1;
    const local = chatName(code);
    const native = code && languages[code].name;
    const different = native && local.toLocaleLowerCase() !== native.toLocaleLowerCase();
    el(option,"span","nativeName",local);
    if (code) {
      const secondary = el(option,"span","languageHint",different ? native : code.toUpperCase());
      secondary.lang = languages[code].tag;
    }
    const check = el(option,"span","currentLanguage");
    check.append(icon("check"));
    return option;
  });
  list.addEventListener("keydown", event => {
    const i = choices.indexOf(document.activeElement);
    const next = {ArrowDown:i+2,ArrowUp:i-2,ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:choices.length-1}[event.key];
    if (typeof next !== "number" || i < 0) return;
    event.preventDefault();
    const focused = choices[clamp(next,0,choices.length-1)];
    choices[i].tabIndex = -1;
    focused.tabIndex = 0;
    focused.focus();
  });
  chatDialog.showModal();
  choices.find(o => o.tabIndex === 0).focus();
  if (motion()) enter(chatDialog, 7, 0, 200);
}
chatDialog.addEventListener("keydown", e => e.stopPropagation());
chatDialog.addEventListener("click", e => {
  if (e.target !== chatDialog) return;
  const r = chatDialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    chatDialog.close();
});
