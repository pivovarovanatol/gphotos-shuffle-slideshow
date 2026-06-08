// Popup: collect options, inject the content script into the active
// photos.google.com tab on demand, and tell it to start.

const IDS = ["interval", "maxPhotos", "loop", "crossfade"];
const $ = (id) => document.getElementById(id);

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
function save() {
  chrome.storage.local.set({ gpssOpts: collectOpts() });
}

async function start() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/photos\.google\.com\//.test(tab.url || "")) {
    setStatus("Open photos.google.com (an album) in this tab first.");
    return;
  }
  const btn = $("start");
  btn.disabled = true;
  setStatus("");
  const opts = collectOpts();
  save();
  try {
    await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["overlay.css"] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    const res = await chrome.tabs.sendMessage(tab.id, { type: "GP_SHUFFLE_START", options: opts });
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

async function init() {
  const saved = await chrome.storage.local.get("gpssOpts");
  if (saved.gpssOpts) for (const id of IDS) if (id in saved.gpssOpts) setVal(id, saved.gpssOpts[id]);
  for (const id of IDS) $(id).addEventListener("change", save);
  $("start").addEventListener("click", start);
}

init();
