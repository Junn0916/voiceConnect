// A read-only illustration of the public API Keys workflow. Only the separate
// platform link below the guide can leave Voice Connect. No account data here.
const platformKeys = "https://platform.openai.com/api-keys";
function platformLink(parent, caption) {
  const link = el(parent, "a", "platformLink", caption + " ↗");
  link.href = platformKeys;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
}
function keyGuide(parent) {
  const guide = el(parent, "section", "keyGuide");
  const head = el(guide, "div", "keyGuideHead");
  el(head, "span", "", "OpenAI · API Keys");
  el(head, "small", "", msg("example"));
  const playback = button(head, "guidePlayback", "", "", () => {
    if (stopped) show(0, true);
    else {
      paused = !paused;
      guide.classList.toggle("isPaused", paused);
      updateButton();
    }
  });
  const stage = el(guide, "div", "keyGuideStage");
  stage.lang = "en";
  const steps = el(guide, "div", "keyGuideSteps");
  const names = [msg("newProjectKey"), msg("keyExpiry"), msg("keyLimit")];
  const tabs = names.map((name, index) => {
    const tab = button(steps, "", "", "", () => show(index, false));
    el(tab, "span", "", index + 1 + " · " + name);
    return tab;
  });
  let paused = false,
    stopped = false;
  function updateButton() {
    const label = msg(stopped ? "repeatChat" : paused ? "resume" : "pause");
    titleBtn(playback, stopped ? "replay" : paused ? "play" : "pause");
    playback.title = label;
    playback.setAttribute("aria-label", label);
    playback.hidden = reduce.matches;
  }
  function draw(scene, index) {
    if (index === 0) {
      el(scene, "strong", "guideTitle", "API keys");
      const bar = el(scene, "div", "mockBar");
      el(bar, "span", "mockAction ghost", "API Key Usage ↗");
      el(bar, "span", "mockAction mockCreate", "+ Create new secret key");
    } else if (index === 1) {
      el(scene, "strong", "guideTitle", "Create new secret key");
      const field = el(scene, "div", "mockFieldLabel", "Expiration date");
      el(field, "i", "mockClock");
      const date = new Date();
      date.setDate(date.getDate() + 1);
      const value = el(scene, "div", "mockInput mockDate");
      el(
        value,
        "span",
        "",
        date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      );
      value.append(icon("check"));
    } else {
      const name = el(scene, "div", "mockKeyName", "Voice Connect");
      name.append(icon("editKey"));
      el(scene, "strong", "mockFieldLabel", "Monthly spend limit");
      const radio = el(scene, "div", "mockOptions");
      el(radio, "span", "", "No limit");
      el(radio, "span", "mockChoice", "Set hard limit");
      const row = el(scene, "div", "mockBar");
      const amount = el(row, "div", "mockInput mockAmount");
      el(amount, "span", "", "$ 5.00");
      el(amount, "small", "", "USD");
      el(row, "span", "mockAction mockSave", "Save");
    }
    const pointer = el(scene, "div", "guidePointer");
    pointer.append(icon("guideArrow"));
  }
  function show(index, auto) {
    paused = false;
    stopped = !auto || reduce.matches;
    guide.classList.remove("isPaused");
    updateButton();
    stage.replaceChildren();
    const scene = el(stage, "div", "guideScene scene" + index);
    draw(scene, index);
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-pressed", String(index === i));
      tab.querySelector("i")?.remove();
    });
    if (stopped) return;
    const timeline = el(tabs[index], "i", "guideProgress");
    timeline.style.animationDuration = [3200, 3700, 5200][index] + "ms";
    timeline.addEventListener(
      "animationend",
      (e) => {
        if (e.target !== timeline || !timeline.isConnected) return;
        if (index < 2) show(index + 1, true);
        else {
          stopped = true;
          updateButton();
        }
      },
      { once: true },
    );
  }
  shapes.editKey = "M14 6l4 4M4 20l4-1 12-12a1 1 0 0 0 0-1.4l-2.6-2.6a1 1 0 0 0-1.4 0L4 15z";
  shapes.guideArrow = "M3 2l17 10-7 1 4 7-3 1.6-4-7L5 20Z";
  show(0, true);
  const hint = el(parent, "div", "keyGuidance");
  el(hint, "i").append(icon("key"));
  el(hint, "span", "", msg("keySafety"));
  const actions = el(parent, "div", "keyGuideActions");
  platformLink(actions, msg("openPlatform"));
  return actions;
}
