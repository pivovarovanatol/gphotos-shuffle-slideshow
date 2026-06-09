// Popup with a mode switch:
//   "scraper" — inject content.js into the open photos.google.com tab
//   "picker"  — open slideshow.html, which runs the official Picker + OAuth flow
// Shared options (interval/loop/crossfade) persist; maxPhotos is scraper-only.

const IDS = ["interval", "maxPhotos", "loop", "crossfade"];
const $ = (id) => document.getElementById(id);

let mode = "scraper";

function getVal(id) {
  const e = $(id);
  return e.type === "checkbox" ? e.checked : e.value;
}
function setVal(id, v) {
  const e = $(id);
  if (e.type === "checkbox") e.checked = !!v;
  else e.value = v;
}
function setStatus(t) {
  $("status").textContent = t || "";
}

function collectOpts() {
  return {
    interval: parseFloat(getVal("interval")) || 4,
    maxPhotos: parseInt(getVal("maxPhotos"), 10) || 0,
    loop: getVal("loop"),
    crossfade: getVal("crossfade"),
  };
}
function persist() {
  chrome.storage.local.set({ gpssOpts: collectOpts(), gpssMode: mode });
}

function renderMode() {
  for (const b of document.querySelectorAll(".mode")) {
    b.classList.toggle("active", b.dataset.mode === mode);
  }
  const scraper = mode === "scraper";
  $("maxRow").style.display = scraper ? "" : "none";
  $("modeDesc").textContent = scraper
    ? "Plays the album you have open in a Google Photos tab. No setup."
    : "Pick photos in Google's official picker (needs a one-time OAuth setup — see README).";
  $("start").textContent = scraper ? "▶ Start slideshow" : "▶ Pick photos & start";
  $("hint").innerHTML = scraper
    ? "Open an album at <b>photos.google.com</b>, then Start. Controls: <b>Space</b> play/pause · <b>←/→</b> · <b>↑/↓</b> speed · <b>F</b> · <b>S</b> · <b>Esc</b>."
    : "Opens a slideshow tab and Google's picker. First run asks for permission.";
}
function setMode(m) {
  mode = m;
  renderMode();
  persist();
}

async function startScraper() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/photos\.google\.com\//.test(tab.url || "")) {
    setStatus("Open photos.google.com (an album) in this tab first.");
    return;
  }
  const btn = $("start");
  btn.disabled = true;
  setStatus("");
  try {
    await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["overlay.css"] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    const res = await chrome.tabs.sendMessage(tab.id, { type: "GP_SHUFFLE_START", options: collectOpts() });
    if (res && res.ok) window.close();
    else {
      setStatus("Could not start slideshow.");
      btn.disabled = false;
    }
  } catch (e) {
    setStatus("Error: " + (e && e.message ? e.message : e) + " — try refreshing the Photos tab.");
    btn.disabled = false;
  }
}

async function startPicker() {
  await chrome.tabs.create({ url: chrome.runtime.getURL("slideshow.html") });
  window.close();
}

async function start() {
  persist();
  if (mode === "scraper") await startScraper();
  else await startPicker();
}

async function init() {
  const s = await chrome.storage.local.get(["gpssOpts", "gpssMode"]);
  if (s.gpssOpts) for (const id of IDS) if (id in s.gpssOpts) setVal(id, s.gpssOpts[id]);
  if (s.gpssMode === "scraper" || s.gpssMode === "picker") mode = s.gpssMode;
  renderMode();
  for (const b of document.querySelectorAll(".mode")) {
    b.addEventListener("click", () => setMode(b.dataset.mode));
  }
  for (const id of IDS) $(id).addEventListener("change", persist);
  $("start").addEventListener("click", start);
}

init();
