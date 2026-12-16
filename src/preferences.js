// Match the listener's preferred BCP 47 language before looking at later preferences.
// The source recording is independent of this choice.
function browserLocale(supported, preferences, fallback = "en") {
  for (const item of preferences) {
    const lang = String(item || "")
      .toLowerCase()
      .replaceAll("_", "-")
      .split("-")[0];
    const key = { in: "id", cmn: "zh", yue: "zh" }[lang] || lang;
    if (supported.includes(key)) return key;
  }
  return fallback;
}
function listenerLocale(supported, explicit, preferences) {
  return supported.includes(explicit) ? explicit : browserLocale(supported, preferences);
}
