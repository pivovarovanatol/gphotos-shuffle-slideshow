// Runs in the slideshow tab. Handles the whole official flow:
//   OAuth (chrome.identity) -> create Picker session -> user picks in Google
//   Photos -> poll until done -> list picked media items -> shuffled slideshow.
// Picked photos' bytes are fetched with an Authorization header (required by the
// Picker API) and shown as object URLs. Nothing is uploaded anywhere.

(() => {
  "use strict";

  const API = "https://photospicker.googleapis.com/v1";
  const SCOPES = ["https://www.googleapis.com/auth/photospicker.mediaitems.readonly"];

  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  let opts = { interval: 4, loop: true, crossfade: true };
  let token = null;
  let sessionId = null;

  // ---------- tiny UI helpers for the setup card ----------
  function setStep(t) { $("step").textContent = t; }
  function setError(t) {
    $("err").textContent = t;
    $("pick").hidden = false; // expose the reopen button as an escape hatch
  }

  // ---------- OAuth ----------
  function rawToken(interactive) {
    return new Promise((resolve, reject) => {
      chrome.identity.getAuthToken({ interactive, scopes: SCOPES }, (t) => {
        const err = chrome.runtime.lastError;
        if (err || !t) reject(new Error(err ? err.message : "Could not get an access token"));
        else resolve(t);
      });
    });
  }
  async function ensureToken() {
    if (!token) token = await rawToken(true);
    return token;
  }
  async function refreshToken() {
    if (token) await new Promise((r) => chrome.identity.removeCachedAuthToken({ token }, r));
    token = await rawToken(true);
    return token;
  }

  // ---------- Picker REST ----------
  async function api(path, init = {}, allowRetry = true) {
    const t = await ensureToken();
    const res = await fetch(API + path, {
      ...init,
      headers: { Authorization: "Bearer " + t, "Content-Type": "application/json", ...(init.headers || {}) },
    });
    if (res.status === 401 && allowRetry) {
      await refreshToken();
      return api(path, init, false);
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error("API " + path.split("?")[0] + " → " + res.status + (body ? " " + body.slice(0, 300) : ""));
    }
    return res.status === 204 ? {} : res.json();
  }

  const createSession = () => api("/sessions", { method: "POST", body: "{}" });
  const getSession = (id) => api("/sessions/" + encodeURIComponent(id));
  function deleteSession(id) {
    api("/sessions/" + encodeURIComponent(id), { method: "DELETE" }, false).catch(() => {});
  }

  async function listPickedPhotos(id) {
    const items = [];
    let pageToken = "";
    do {
      const qs = new URLSearchParams({ sessionId: id, pageSize: "100" });
      if (pageToken) qs.set("pageToken", pageToken);
      const data = await api("/mediaItems?" + qs.toString());
      for (const it of data.mediaItems || []) {
        if (it.type && it.type !== "PHOTO") continue; // photos only (skip video)
        const mf = it.mediaFile || {};
        if (!mf.baseUrl) continue;
        items.push({ id: it.id, baseUrl: mf.baseUrl, filename: mf.filename || "" });
      }
      pageToken = data.nextPageToken || "";
      setStep("Loading your selected photos… " + items.length);
    } while (pageToken);
    return items;
  }

  // "5s" / "5.0s" -> ms
  function durMs(d, fallback) {
    const m = d && String(d).match(/([\d.]+)s/);
    return m ? Math.round(parseFloat(m[1]) * 1000) : fallback;
  }

  // ---------- flow ----------
  async function run() {
    try {
      const saved = await chrome.storage.local.get("gpssOpts");
      if (saved.gpssOpts) opts = { ...opts, ...saved.gpssOpts };
      if (!opts.crossfade) document.body.classList.add("nofade");

      setStep("Signing in to Google…");
      await ensureToken();

      setStep("Opening the Google Photos picker…");
      const session = await createSession();
      sessionId = session.id;

      const pickerUri = session.pickerUri;
      chrome.tabs.create({ url: pickerUri });
      $("pick").hidden = false;
      setStep("Waiting for you to pick photos…");
      $("reopen").onclick = () => chrome.tabs.create({ url: pickerUri });

      // poll until the user has finished picking
      const interval = Math.max(1500, durMs(session.pollingConfig && session.pollingConfig.pollInterval, 3000));
      const timeout = durMs(session.pollingConfig && session.pollingConfig.timeoutIn, 15 * 60 * 1000);
      const startedAt = Date.now();
      let done = false;
      while (!done) {
        await sleep(interval);
        let s;
        try {
          s = await getSession(sessionId);
        } catch (e) {
          if (Date.now() - startedAt > timeout) throw e;
          continue; // transient; keep polling
        }
        if (s.mediaItemsSet) done = true;
        else if (Date.now() - startedAt > timeout) throw new Error("Timed out waiting for a photo selection.");
      }

      setStep("Loading your selected photos…");
      const photos = await listPickedPhotos(sessionId);
      if (!photos.length) {
        setError("No photos were selected. Click “Reopen picker” to choose some.");
        return;
      }
      startPlayer(photos);
    } catch (e) {
      console.error("[ShuffleSlideshow]", e);
      setError(String(e && e.message ? e.message : e));
    }
  }

  // ---------- the player ----------
  function vsize() {
    const dpr = window.devicePixelRatio || 1;
    return {
      w: Math.round(Math.min(window.innerWidth * dpr, 2560)),
      h: Math.round(Math.min(window.innerHeight * dpr, 2560)),
    };
  }

  // Fetch a picked photo's bytes (auth required) and return an object URL.
  async function fetchObjectUrl(item, allowRetry = true) {
    const t = await ensureToken();
    const { w, h } = vsize();
    const res = await fetch(item.baseUrl + "=w" + w + "-h" + h, {
      headers: { Authorization: "Bearer " + t },
    });
    if (res.status === 401 && allowRetry) {
      await refreshToken();
      return fetchObjectUrl(item, false);
    }
    if (!res.ok) throw new Error("image " + res.status);
    return URL.createObjectURL(await res.blob());
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const range = (n) => Array.from({ length: n }, (_, i) => i);

  function startPlayer(pool) {
    $("setup").hidden = true;
    $("controls").hidden = false;
    $("status").hidden = false;

    const stageA = $("stageA");
    const stageB = $("stageB");
    let front = stageA;
    let back = stageB;

    let bag = shuffle(range(pool.length));
    const history = [];
    let cursor = -1;
    let playing = true;
    let intervalMs = Math.max(500, opts.interval * 1000);
    let timer = null;
    let idleTimer = null;

    // cache of poolIndex -> object URL (bounded; old ones are revoked)
    const cache = new Map();
    const CACHE_MAX = 12;

    async function urlFor(poolIdx) {
      if (cache.has(poolIdx)) return cache.get(poolIdx);
      const url = await fetchObjectUrl(pool[poolIdx]);
      cache.set(poolIdx, url);
      return url;
    }
    function prune(keep) {
      if (cache.size <= CACHE_MAX) return;
      for (const k of cache.keys()) {
        if (cache.size <= CACHE_MAX) break;
        if (keep.has(k)) continue;
        URL.revokeObjectURL(cache.get(k));
        cache.delete(k);
      }
    }

    $("speed").textContent = opts.interval + "s";
    function updateCounter() {
      $("counter").textContent = history.length + " / " + pool.length;
    }
    function setStatus(t) {
      const s = $("status");
      s.textContent = t;
      s.hidden = !t;
    }

    async function show(poolIdx) {
      let url;
      try {
        url = await urlFor(poolIdx);
      } catch (e) {
        console.warn("[ShuffleSlideshow] image failed, skipping", e);
        goNext();
        return;
      }
      back.onload = () => {
        back.classList.add("front");
        front.classList.remove("front");
        const t = front;
        front = back;
        back = t;
        updateCounter();
        prefetchAndPrune(poolIdx);
      };
      back.onerror = () => goNext();
      back.src = url;
    }

    function nextPoolIndex() {
      if (cursor < history.length - 1) return history[cursor + 1];
      if (bag.length === 0) {
        if (opts.loop) bag = shuffle(range(pool.length));
        else return -1;
      }
      return bag.length ? bag[bag.length - 1] : -1;
    }

    function prefetchAndPrune(currentPoolIdx) {
      const upcoming = nextPoolIndex();
      const keep = new Set([currentPoolIdx]);
      if (upcoming >= 0) {
        keep.add(upcoming);
        urlFor(upcoming).catch(() => {}); // warm the cache for the next image
      }
      // keep a little recent history too
      for (let k = Math.max(0, cursor - 1); k <= cursor; k++) if (history[k] != null) keep.add(history[k]);
      prune(keep);
    }

    function goNext() {
      if (cursor < history.length - 1) {
        cursor++;
        show(history[cursor]);
        return;
      }
      if (bag.length === 0) {
        if (opts.loop) {
          bag = shuffle(range(pool.length));
        } else {
          pause();
          setStatus("✓ Shown all " + pool.length + " photos");
          return;
        }
      }
      const idx = bag.pop();
      history.push(idx);
      cursor = history.length - 1;
      if (history.length > 8000) {
        history.shift();
        cursor--;
      }
      show(idx);
    }
    function goPrev() {
      if (cursor > 0) {
        cursor--;
        show(history[cursor]);
      }
    }

    function tick() {
      goNext();
      schedule();
    }
    function schedule() {
      clearTimeout(timer);
      if (playing) timer = setTimeout(tick, intervalMs);
    }
    function play() {
      playing = true;
      setPlayIcon();
      schedule();
    }
    function pause() {
      playing = false;
      setPlayIcon();
      clearTimeout(timer);
    }
    function setPlayIcon() {
      const b = document.querySelector('[data-act="play"]');
      if (b) b.textContent = playing ? "⏸" : "▶";
    }
    function toggle() {
      playing ? pause() : play();
    }
    function setSpeed(sec) {
      sec = Math.min(60, Math.max(0.5, Math.round(sec * 2) / 2));
      intervalMs = sec * 1000;
      $("speed").textContent = sec + "s";
      if (playing) schedule();
    }
    function reshuffleNow() {
      bag = shuffle(range(pool.length));
      const idx = bag.pop();
      history.push(idx);
      cursor = history.length - 1;
      show(idx);
      schedule();
    }
    function toggleFull() {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    }

    // idle hiding of cursor + controls
    function wake() {
      document.body.classList.remove("idle");
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => document.body.classList.add("idle"), 2800);
    }

    // wire controls (event delegation)
    $("controls").addEventListener("click", (e) => {
      const act = e.target.closest("[data-act]");
      if (!act) return;
      switch (act.dataset.act) {
        case "prev": pause(); goPrev(); break;
        case "next": pause(); goNext(); break;
        case "play": toggle(); break;
        case "shuffle": reshuffleNow(); break;
        case "slower": setSpeed(intervalMs / 1000 - 0.5); break;
        case "faster": setSpeed(intervalMs / 1000 + 0.5); break;
        case "full": toggleFull(); break;
      }
      wake();
    });

    document.addEventListener("keydown", (e) => {
      switch (e.key) {
        case " ": e.preventDefault(); toggle(); break;
        case "ArrowRight": e.preventDefault(); pause(); goNext(); break;
        case "ArrowLeft": e.preventDefault(); pause(); goPrev(); break;
        case "ArrowUp": e.preventDefault(); setSpeed(intervalMs / 1000 + 0.5); break;
        case "ArrowDown": e.preventDefault(); setSpeed(intervalMs / 1000 - 0.5); break;
        case "f": case "F": toggleFull(); break;
        case "s": case "S": reshuffleNow(); break;
        default: return;
      }
      wake();
    });

    document.addEventListener("mousemove", wake);
    $("stageWrap").addEventListener("click", toggle);

    setStatus("");
    goNext();
    schedule();
    wake();
  }

  // clean up the session + object URLs when the tab closes
  window.addEventListener("beforeunload", () => {
    if (sessionId) deleteSession(sessionId);
  });

  run();
})();
