const stage = $(".we-stage", dialog),
  orb = $(".we-orb", stage),
  card = $(".we-note", stage);
const echoStatus = $(".we-now", dialog),
  headline = $(".we-signal", dialog);
const compose = $(".echoWrite", dialog),
  hint = $(".we-listen", dialog),
  bar = $(".echoComposer canvas", dialog);
const bars = Array.from({ length: 14 }, () => el($(".we-waves", dialog), "i"));
const capture = $(".echoRecord", sheet),
  listen = $(".echoPreview", sheet),
  send = $(".echoSend", sheet);
const privacy = $(".echoPrivacy", sheet),
  recordStatus = $(".echoMessage", sheet);
const region = $(".echoCountry", sheet),
  spoken = $(".echoLanguage", sheet);
let world,
  rows = [],
  player = null,
  turn = 0,
  roomVersion = 0,
  mode = "idle",
  selected = -1,
  next = 0,
  offset = 0,
  trackAt = 0;
let original = [],
  translation = [],
  lastText = "",
  lastTarget = "",
  liveLevels = [],
  samples = new Map(),
  audioQueue = new Map();
let news = [],
  newsTimer,
  holdTimer,
  auto = false,
  syncing = false,
  more = false,
  clip = null,
  preview = null,
  recordTimer,
  recording = false,
  posting = false,
  delivery = null;
const codeName = (kind, code) => {
  if (!code) return tr("anon");
  try {
    return new Intl.DisplayNames([languages[locale].tag], { type: kind }).of(code) || code;
  } catch {
    return code;
  }
};
const regionName = (r) => (r.country && centers[r.country] ? codeName("region", r.country) : tr("anon"));
function flashNews() {
  const label = news.shift();
  headline.textContent = label || anonymous(currentRoom);
  enter(headline, 9, 0, 410);
  newsTimer = label ? setTimeout(flashNews, 2160) : null;
}
function roomActions() {
  if (!currentRoom) return;
  compose.hidden =
    !sheet.hidden ||
    currentRoom.id === owned?.id ||
    !available(currentRoom) ||
    sent.has(currentRoom.id) ||
    currentRoom.voices >= 100;
  titleBtn(compose, "mic", tr("thank"));
  $(".we-count", dialog).textContent = max(currentRoom.voices, rows.length) + " / 100";
}
function announceRoom(label, action) {
  echoStatus.textContent = label;
  hint.textContent = action;
  orb.setAttribute("aria-label", action);
  dialog.dataset.state = mode;
}
function setText(fraction) {
  const a = original.slice(0, Math.ceil(original.length * fraction)).join("");
  const b = translation.slice(0, Math.ceil(translation.length * clamp((fraction - 0.065) * 1.08))).join("");
  if (a !== lastText) {
    $(".we-caption", card).textContent = a;
    lastText = a;
  }
  if (b !== lastTarget) {
    $(".we-trans", card).textContent = b;
    lastTarget = b;
  }
}
function textParts(text) {
  return Intl.Segmenter
    ? Array.from(new Intl.Segmenter().segment(text), (s) => s.segment)
    : Array.from(text);
}
function tick() {
  if (!player) return 0;
  const t = max(0, actx.currentTime - trackAt);
  const pos = floor(t * 40);
  setText(reduce.matches ? 1 : clamp(t / max(0.18, player.buffer.duration - 0.32)));
  bars.forEach(
    (b, i) =>
      (b.style.transform =
        "scaleY(" + (1 + (reduce.matches ? 0 : liveLevels[max(0, pos - 13 + i)] || 0) * 4.6) + ")"),
  );
  return liveLevels[pos] || 0;
}
function levels(buffer) {
  const data = buffer.getChannelData(0),
    step = round(buffer.sampleRate / 40);
  const wave = [];
  for (let i = 0; i < data.length; i += step) {
    let sum = 0;
    for (let j = i; j < min(i + step, data.length); j++) sum += data[j] ** 2;
    wave.push(sqrt(sum / step));
  }
  const peak = max(0.01, ...wave);
  return wave.map((x) => sqrt(x / peak));
}
function stopPlayer() {
  turn++;
  clearTimeout(holdTimer);
  world?.halt();
  if (player) {
    player.onended = null;
    try {
      player.stop();
    } catch {}
    player.disconnect();
    player = null;
  }
}
function pauseRoom() {
  if (mode !== "playing" && mode !== "turn" && mode !== "hold") return;
  if (player) offset = clamp(actx.currentTime - trackAt, 0, max(0, player.buffer.duration - 0.05));
  stopPlayer();
  mode = "paused";
  auto = false;
  announceRoom(msg("pause"), msg("resume"));
}
async function loadVoice(row) {
  if (audioQueue.has(row.id)) return audioQueue.get(row.id);
  const pending = (async () => {
    const { data, error } = await backend
      .from("sonora_echo_audio")
      .select("audio")
      .eq("id", row.id)
      .single();
    if (error || !data?.audio) throw Error("missing");
    const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
    return actx.decodeAudioData(bytes.buffer);
  })();
  const cache = audioQueue;
  cache.set(row.id, pending);
  if (cache.size > 5) cache.delete(cache.keys().next().value);
  try {
    return await pending;
  } catch (e) {
    cache.delete(row.id);
    throw e;
  }
}
function complete() {
  if (!currentRoom || !rows.length) return;
  mode = "ended";
  auto = true;
  offset = 0;
  const languagesHeard = [...new Set(rows.filter((r) => samples.has(r.id)).map((r) => r.lang))];
  const labels = languagesHeard
    .map((language) => phrases.thanks[langKeys.indexOf(language)])
    .filter(Boolean);
  world.end(
    rows.flatMap((r) => samples.get(r.id) || []),
    labels,
  );
  announceRoom(rows.length === 100 ? tr("hundred") : tr("caughtUp"), tr("replay"));
}
async function playVoice(i, seek = 0) {
  if (!rows[i] || !dialog.open || !sheet.hidden) return;
  stopPlayer();
  selected = i;
  offset = seek;
  mode = "turn";
  auto = true;
  const version = turn,
    row = rows[i];
  announceRoom(regionName(row), msg("pause"));
  try {
    context();
    const [arrived, buffer] = await Promise.all([world.waitAt(i, row), loadVoice(row)]);
    if (!arrived || version !== turn || !dialog.open || document.hidden) return;
    const output = actx.createBufferSource();
    output.buffer = buffer;
    output.connect(actx.destination);
    player = output;
    liveLevels = samples.get(row.id) || levels(buffer);
    samples.set(row.id, liveLevels);
    $(".we-meta b", card).textContent = regionName(row);
    $(".we-meta span", card).textContent = codeName("language", row.lang);
    $(".we-meta time", card).textContent = timeLabel(buffer.duration);
    $(".we-caption", card).lang = row.lang;
    $(".we-trans", card).lang = currentRoom.lang;
    $(".we-trans", card).hidden = row.original.trim() === row.translated.trim();
    original = textParts(row.original);
    translation = textParts(row.translated);
    card.hidden = false;
    setText(seek / buffer.duration);
    mode = "playing";
    announceRoom(tr("speaking", regionName(row)), msg("pause"));
    output.onended = () => {
      if (turn !== version || player !== output) return;
      output.disconnect();
      player = null;
      offset = 0;
      setText(1);
      mode = "hold";
      world.halt();
      holdTimer = setTimeout(() => {
        if (turn === version) advance();
      }, 530);
    };
    trackAt = actx.currentTime - seek;
    output.start(0, seek);
    world.start();
  } catch {
    if (version !== turn) return;
    stopPlayer();
    mode = "paused";
    auto = false;
    announceRoom(msg("playbackFailed"), msg("retry"));
  }
}
function advance() {
  if (!dialog.open || !auto || !sheet.hidden || document.hidden) return;
  if (world.dragging()) {
    holdTimer = setTimeout(advance, 320);
    return;
  }
  if (next < rows.length) playVoice(next++);
  else if (rows.length) complete();
}
function tapRoom(hit = -1) {
  if (!sheet.hidden || !rows.length) return;
  context();
  if (hit >= 0) {
    const same = rows.map((r, i) => (r.country === rows[hit]?.country ? i : -1)).filter((i) => i >= 0);
    const target = same[(same.indexOf(selected) + 1) % same.length];
    playVoice(target);
    return;
  }
  if (mode === "paused") playVoice(selected, offset);
  else if (mode === "ended" || mode === "idle") {
    next = 0;
    auto = true;
    advance();
  } else pauseRoom();
}
async function syncRoom() {
  if (!dialog.open || !currentRoom || document.hidden) return;
  if (syncing) {
    more = true;
    return;
  }
  syncing = true;
  const version = roomVersion;
  try {
    const { data, error } = await backend
      .from("sonora_echoes")
      .select("id,slot,country,lang,original,translated,ms")
      .eq("share_id", currentRoom.id)
      .order("slot")
      .limit(100);
    if (error) throw error;
    if (version !== roomVersion || !dialog.open) return;
    const count = rows.length;
    rows = data;
    roomActions();
    world.setPoints(rows);
    if (!count && !rows.length) {
      announceRoom(tr("waiting"), tr("drag"));
      return;
    }
    if (rows.length > count && count) {
      for (const r of rows.slice(count)) news.push(tr("arrived", regionName(r)));
      if (!newsTimer) flashNews();
    }
    if (delivery && sheet.hidden) {
      const i = rows.findIndex((r) => r.id === delivery);
      if (i >= 0) {
        delivery = null;
        next = i + 1;
        playVoice(i);
        return;
      }
    }
    if (["ended", "idle"].includes(mode) && rows.length > count && sheet.hidden) {
      if (auto) advance();
      else announceRoom(msg("playAll"), msg("play"));
    }
  } catch {
    if (dialog.open && version === roomVersion && !rows.length) announceRoom(msg("forumUnavailable"), "");
  } finally {
    syncing = false;
    if (more) {
      more = false;
      syncRoom();
    }
  }
}
function stopCapture() {
  clearInterval(recordTimer);
  recording = false;
  if (preview) {
    preview.onended = null;
    try {
      preview.stop();
    } catch {}
    preview.disconnect();
    preview = null;
  }
  if (stream || pendingMic || recorder) stopRecord();
}
function resetCapture() {
  stopCapture();
  clip = null;
  bar.hidden = true;
  posting = false;
  capture.disabled = false;
  listen.hidden = send.hidden = true;
  titleBtn(capture, "mic", msg("record"));
  recordStatus.textContent = "";
  send.textContent = msg("send");
  send.disabled = false;
}
function closeComposer() {
  if (sheet.hidden) return;
  resetCapture();
  sheet.hidden = true;
  roomActions();
  if (mode === "idle" && rows.length) announceRoom(msg("playAll"), msg("play"));
}
function startComposer() {
  if (compose.hidden) return;
  pauseRoom();
  resetCapture();
  sheet.hidden = false;
  compose.hidden = true;
  $(".echoPrompt", sheet).textContent = tr("ask");
  $(".echoCancel", sheet).textContent = msg("cancel");
  privacy.textContent = tr("voiceTerms");
  region.value = "";
  spoken.value = locale;
  delete region.dataset.manual;
  const version = roomVersion;
  // Only the country code leaves this browser. The visitor can withhold or change it.
  if (location.hostname === "voice.lunapaper.app")
    fetch("/cdn-cgi/trace", { cache: "no-store", credentials: "omit", redirect: "error" })
      .then((r) => (r.ok ? r.text() : ""))
      .then((trace) => {
        const code = trace.match(/^loc=([A-Z]{2})$/m)?.[1];
        if (
          version === roomVersion &&
          !sheet.hidden &&
          !region.value &&
          !region.dataset.manual &&
          centers[code]
        )
          region.value = code;
      })
      .catch(() => {});
  enter(sheet, 6);
}
capture.onclick = () => {
  if (recording) {
    if (recorder?.state === "recording") recorder.stop();
    clearInterval(recordTimer);
    capture.disabled = true;
    return;
  }
  resetCapture();
  capture.disabled = true;
  const version = roomVersion;
  recordBegin(
    (buffer) => {
      if (version !== roomVersion || sheet.hidden) return;
      stopCapture();
      bar.hidden = true;
      capture.disabled = false;
      if (buffer.duration < 0.4) {
        resetCapture();
        recordStatus.textContent = msg("retry");
        return;
      }
      if (buffer.duration > 8) {
        const cropped = actx.createBuffer(1, buffer.sampleRate * 8, buffer.sampleRate);
        cropped.copyToChannel(buffer.getChannelData(0).subarray(0, buffer.sampleRate * 8), 0);
        buffer = cropped;
      }
      clip = buffer;
      titleBtn(capture, "mic", msg("redo"));
      titleBtn(listen, "play", msg("preview"));
      listen.hidden = send.hidden = false;
      recordStatus.textContent = timeLabel(clip.duration);
    },
    (state) => {
      if (version !== roomVersion || sheet.hidden) return;
      if (state === "recording") {
        const start = Date.now();
        recording = true;
        bar.hidden = false;
        capture.disabled = false;
        titleBtn(capture, "stop", msg("stop"));
        recordTimer = setInterval(() => {
          recordStatus.textContent = timeLabel(min(8, (Date.now() - start) / 1000)) + " / 0:08";
        }, 150);
      } else if (state === "permission") recordStatus.textContent = msg(state);
      else {
        resetCapture();
        recordStatus.textContent = msg(state === "fileHint" ? "retry" : state);
      }
    },
    bar,
    8000,
  );
};
listen.onclick = () => {
  if (!clip || posting) return;
  if (preview) {
    stopCapture();
    titleBtn(listen, "play", msg("preview"));
    return;
  }
  preview = context().createBufferSource();
  preview.buffer = clip;
  preview.connect(actx.destination);
  preview.onended = () => {
    stopCapture();
    titleBtn(listen, "play", msg("preview"));
  };
  titleBtn(listen, "stop", msg("stop"));
  preview.start();
};
send.onclick = async () => {
  if (!clip || posting || !currentRoom) return;
  if (!window.confirm(tr("voiceTerms"))) return;
  const version = roomVersion,
    id = currentRoom.id;
  context();
  stopCapture();
  posting = true;
  capture.disabled = listen.disabled = send.disabled = true;
  recordStatus.textContent = msg("publishing");
  try {
    const result = await invoke(
      { op: "thank", id, lang: spoken.value, country: region.value || null },
      await pcmFor(clip, 8),
    );
    sent.add(id);
    if (version !== roomVersion) return;
    delivery = result.id;
    closeComposer();
    await syncRoom();
    refresh();
  } catch (e) {
    if (version !== roomVersion) return;
    if (e.message === "duplicate") sent.add(id);
    posting = false;
    recordStatus.textContent = failText(e);
    refresh();
    capture.disabled = listen.disabled = send.disabled = false;
  }
};
$(".echoCancel", sheet).onclick = closeComposer;
compose.onclick = startComposer;
$(".echoBack", dialog).onclick = () => dialog.close();
let hostRoom = null, openingRoom = false, hostTimer;
async function hostAction(host, operation) {
  const { data, error } = await backend.rpc("sonora_echo_room", {
    operation, target: host.id, instance: host.instance,
  }).abortSignal(AbortSignal.timeout(9000));
  if (error) throw error;
  return data;
}
async function renewRoom() {
  const host = hostRoom;
  if (!host || !dialog.open || host.pending) return;
  host.pending = true;
  try {
    const state = await hostAction(host, "pulse");
    if (host === hostRoom && state !== "open") {
      hostRoom = null;
      if (state === "closed") closedRooms.add(host.id);
      dialog.close();
      refresh();
    }
  } catch {
    // Only renew while this tab still hosts the room. The server expires
    // the lease if the tab disappears or cannot reconnect in time.
  } finally {
    host.pending = false;
    if (host !== hostRoom) echoRequests.clear(host.instance);
  }
}
function leaveHostedRoom() {
  clearInterval(hostTimer);
  const host = hostRoom;
  hostRoom = null;
  if (!host) return;
  if (closedRooms.has(host.id)) {
    echoRequests.clear(host.instance);
    return;
  }
  closedRooms.add(host.id);
  // Start the authenticated keepalive request synchronously during pagehide.
  // A normal exit can retry via the SDK. Neither path stops the pledge.
  (async () => {
    try {
      const response = await echoRequests.cancel(host.instance, host.id);
      if (response?.ok) return;
    } catch {}
    await hostAction(host, "leave");
  })().catch(() => {}).finally(refresh);
}
async function openRoom(s, write) {
  if (openingRoom || dialog.open || !visible(s) || view === "room" || view === "editor") return;
  if (owned?.id === s.id) {
    openingRoom = true;
    const host = { id: s.id, instance: crypto.randomUUID() };
    try {
      const state = await hostAction(host, "enter");
      if (state !== "open") {
        if (state === "closed") closedRooms.add(s.id);
        if (state === "busy") window.alert(tr("hostBusy"));
        refresh();
        return;
      }
      hostRoom = host;
      if (!supportDialog.open || !visible(s) || view === "room") {
        leaveHostedRoom();
        return;
      }
      hostTimer = setInterval(renewRoom, 22000);
    } catch {
      if (supportDialog.open) window.alert(msg("forumUnavailable"));
      return;
    } finally {
      if (host !== hostRoom) echoRequests.clear(host.instance);
      openingRoom = false;
    }
  }
  if (supportDialog.open) supportDialog.close();
  stopAudio();
  seqRun = false;
  context();
  roomVersion++;
  currentRoom = s;
  next = 0;
  selected = -1;
  mode = "idle";
  auto = !write;
  rows = [];
  samples = new Map();
  audioQueue = new Map();
  card.hidden = sheet.hidden = true;
  dialog.showModal();
  dialog.scrollTop = 0;
  $(".echoBack", dialog).setAttribute("aria-label", msg(hostRoom ? "leave" : "back"));
  const policy = $(".we-host-policy", dialog);
  policy.hidden = !hostRoom;
  policy.textContent = hostRoom ? tr("hostExit") : "";
  $(".echoTitle", dialog).textContent = tr("world");
  headline.textContent = anonymous(s);
  roomActions();
  present();
  world ??= echoGlobe(dialog, tapRoom, pauseRoom, tick);
  world.reset();
  spoken.setAttribute("aria-label", msg("language"));
  spoken.replaceChildren(...langKeys.map((code) => new Option(languages[code].name, code)));
  region.replaceChildren(new Option(tr("noCountry"), ""));
  region.setAttribute("aria-label", tr("noCountry"));
  for (const code of Object.keys(centers).sort((a, b) =>
    codeName("region", a).localeCompare(codeName("region", b)),
  ))
    region.add(new Option(codeName("region", code), code));
  delete region.dataset.manual;
  region.onchange = () => (region.dataset.manual = "1");
  announceRoom(msg("playAll"), tr("drag"));
  if (write) startComposer();
  syncRoom();
}
function exitRoom() {
  leaveHostedRoom();
  delivery = null;
  stopPlayer();
  stopCapture();
  clearTimeout(newsTimer);
  newsTimer = null;
  news = [];
  roomVersion++;
  rows = [];
  original = [];
  translation = [];
  lastText = lastTarget = "";
  $(".we-caption", card).textContent = $(".we-trans", card).textContent = "";
  card.hidden = true;
  world?.setPoints([]);
  currentRoom = null;
  clip = null;
  audioQueue.clear();
  samples.clear();
  present();
  pulse();
}
dialog.addEventListener("close", exitRoom);
dialog.addEventListener("keydown", (e) => e.stopPropagation());
document.addEventListener("visibilitychange", () => {
  if (!dialog.open) return;
  if (document.hidden) {
    pauseRoom();
    if (recording || pendingMic) resetCapture();
    else stopCapture();
  } else {
    renewRoom();
    syncRoom();
    world.layout();
  }
});
window.addEventListener("pagehide", () => {
  leaveHostedRoom();
  if (dialog.open) dialog.close();
});
