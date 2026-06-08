// Popup is just a launcher: save settings, open the slideshow page (which runs
// the OAuth + Picker flow), and close.

const IDS = ["interval", "loop", "crossfade"];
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

function collectOpts() {
  return {
    interval: parseFloat(getVal("interval")) || 4,
    loop: getVal("loop"),
    crossfade: getVal("crossfade"),
  };
}

async function start() {
  const opts = collectOpts();
  await chrome.storage.local.set({ gpssOpts: opts });
  await chrome.tabs.create({ url: chrome.runtime.getURL("slideshow.html") });
  window.close();
}

async function init() {
  const saved = await chrome.storage.local.get("gpssOpts");
  if (saved.gpssOpts) for (const id of IDS) if (id in saved.gpssOpts) setVal(id, saved.gpssOpts[id]);
  for (const id of IDS) {
    $(id).addEventListener("change", () => chrome.storage.local.set({ gpssOpts: collectOpts() }));
  }
  $("start").addEventListener("click", start);
}

init();
