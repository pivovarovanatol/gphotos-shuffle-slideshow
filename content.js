// Injected into photos.google.com on demand. Progressively enumerates the photos
// in the currently open album/view by scrolling it in the background, and plays
// them back as a shuffled fullscreen slideshow. Playback starts as soon as a
// handful of photos are found; the rest stream into the random pool as they are
// discovered. Runs entirely client-side using the image URLs Google already
// serves to your logged-in browser.

(function () {
  "use strict";

  // Guard against double-injection: keep a single message listener alive.
  if (window.__gpShuffleInstalled) return;
  window.__gpShuffleInstalled = true;

  let active = null; // current slideshow controller, if any

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "GP_SHUFFLE_START") {
      try {
        startSlideshow(msg.options || {});
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: String(e) });
      }
    }
    return false; // synchronous response
  });

  // ---------- helpers ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function el(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function range(n) {
    const a = new Array(n);
    for (let i = 0; i < n; i++) a[i] = i;
    return a;
  }

  // Google serves photo thumbnails from these image hosts.
  const HOST_RE = /(?:googleusercontent|ggpht)\.com/;

  // Pull the URL out of a value that may be a bare src or a CSS
  // background-image like: url("https://lh3.googleusercontent.com/...").
  function extractUrl(raw) {
    if (!raw) return "";
    const m = raw.match(/url\((['"]?)(.*?)\1\)/);
    return m ? m[2] : raw;
  }

  // Strip the trailing "=w200-h200-c-no" sizing options so the same photo at
  // different thumbnail sizes dedupes to one base URL.
  function baseUrl(src) {
    return src.split("?")[0].replace(/=[^/=]*$/, "");
  }

  // Re-attach sizing options to request a large, uncropped version.
  function upgrade(base) {
    const dpr = window.devicePixelRatio || 1;
    const cap = 2560;
    const w = Math.round(Math.min(window.innerWidth * dpr, cap));
    const h = Math.round(Math.min(window.innerHeight * dpr, cap));
    return base + "=w" + w + "-h" + h;
  }

  function findScroller() {
    let best = null;
    let bestScore = 0;
    for (const node of document.querySelectorAll("div, c-wiz, main, section")) {
      const oy = getComputedStyle(node).overflowY;
      if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") continue;
      const score = node.scrollHeight - node.clientHeight;
      if (score > bestScore && node.clientHeight > 200) {
        best = node;
        bestScore = score;
      }
    }
    if (best && bestScore > 400) return best;
    return document.scrollingElement || document.documentElement;
  }

  // Snapshot of what the page looks like, for when collection comes up empty.
  function diagnostics() {
    const imgs = document.querySelectorAll("img");
    let host = 0;
    let sample = "";
    for (const img of imgs) {
      const s = img.currentSrc || img.src || "";
      if (HOST_RE.test(s)) {
        host++;
        if (!sample) sample = s.slice(0, 90);
      }
    }
    const bg = document.querySelectorAll("[style*='background-image']").length;
    const sc = findScroller();
    const scName = sc ? sc.tagName + "." + String(sc.className || "").trim().slice(0, 30) : "none";
    return [
      "<img> total: " + imgs.length,
      "photo-host <img>: " + host,
      "bg-image elements: " + bg,
      "scroller: " + scName + " (scrollHeight " + (sc ? sc.scrollHeight : 0) + ")",
      sample ? "sample src: " + sample : "no photo-host image URLs in the DOM",
    ].join("\n");
  }

  // ---------- progressive collector ----------
  // Continuously scrolls the album in the background, harvesting unique photo
  // URLs and reporting each new one via onAdd(), until the bottom is reached,
  // the maxPhotos cap is hit, or stop() is called. maxPhotos = 0 means "all".
  function startCollector(maxPhotos, onAdd, onProgress) {
    const seen = new Set();
    const list = [];
    let stopped = false;

    function consider(raw) {
      const s = extractUrl(raw);
      if (!s || !HOST_RE.test(s)) return;
      const base = baseUrl(s);
      if (seen.has(base)) return;
      seen.add(base);
      list.push(base);
      onAdd(base);
      if (maxPhotos && seen.size >= maxPhotos) stopped = true;
    }

    function harvest() {
      // <img> tags. Use the largest known dimension so we only skip things we
      // *know* are small (icons/avatars); not-yet-laid-out tiles report 0 and
      // are kept.
      for (const img of document.querySelectorAll("img")) {
        const s = img.currentSrc || img.getAttribute("src") || img.getAttribute("data-src");
        if (!s) continue;
        const size = Math.max(img.naturalWidth || 0, img.clientWidth || 0, img.width || 0);
        if (size && size < 60) continue;
        consider(s);
      }
      // Elements whose photo is set as an inline background-image.
      for (const node of document.querySelectorAll("[style*='background-image']")) {
        if (node.clientWidth && node.clientWidth < 60) continue;
        consider(node.style && node.style.backgroundImage);
      }
    }

    const winScroll = document.scrollingElement || document.documentElement;

    // All plausible scroll containers, tallest scrollable first.
    function scrollCandidates() {
      const out = [];
      for (const node of document.querySelectorAll("div, c-wiz, main, section")) {
        const oy = getComputedStyle(node).overflowY;
        if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") continue;
        if (node.scrollHeight - node.clientHeight > 400 && node.clientHeight > 200) out.push(node);
      }
      out.sort((a, b) => b.scrollHeight - b.clientHeight - (a.scrollHeight - a.clientHeight));
      return out;
    }

    let scrollers = scrollCandidates();
    let idx = 0;
    let inner = scrollers[0] || null;
    let dbgT = 0;
    let dbgDelta = 0;

    function debugLine() {
      const ic = inner ? inner.tagName + "." + String(inner.className || "").trim().split(/\s+/)[0].slice(0, 14) : "none";
      const imgs = document.querySelectorAll("img");
      let big = 0;
      const hosts = {};
      for (const im of imgs) {
        const s = im.currentSrc || im.src || "";
        if (!s) continue;
        const sz = Math.max(im.naturalWidth || 0, im.clientWidth || 0, im.width || 0);
        if (sz && sz < 60) continue;
        big++;
        try {
          hosts[new URL(s).hostname] = (hosts[new URL(s).hostname] || 0) + 1;
        } catch (e) {}
      }
      const hostList = Object.keys(hosts)
        .map((h) => h.replace("googleusercontent.com", "*.guc") + "×" + hosts[h])
        .join(" ")
        .slice(0, 70);
      return (
        "inner=" + ic + (inner ? " sh=" + inner.scrollHeight : "") +
        " t=" + Math.round(dbgT) + " d=" + Math.round(dbgDelta) +
        " sc#" + scrollers.length + "/" + idx +
        " | imgs=" + imgs.length + " big=" + big +
        "\nhosts: " + (hostList || "(none)")
      );
    }

    // Step the active scroller forward. Gentle by default — overshooting races
    // past thumbnails before they render. Extra scroll methods are only stacked
    // on as a fallback if plain scrollTop turns out not to move this container.
    let useFallback = false;
    function advance() {
      if (inner) {
        const target = inner.scrollTop + inner.clientHeight * 0.7;
        inner.scrollTop = target;
        try { inner.scrollTo({ top: target }); } catch (e) {}
        if (useFallback) {
          try {
            inner.dispatchEvent(new WheelEvent("wheel", { deltaY: inner.clientHeight * 0.7, bubbles: true, cancelable: true }));
          } catch (e) {}
          const imgs = document.querySelectorAll("img");
          if (imgs.length) {
            try { imgs[imgs.length - 1].scrollIntoView({ block: "end" }); } catch (e) {}
          }
        }
      } else {
        window.scrollBy(0, window.innerHeight * 0.7);
      }
    }

    // After moving, wait for the lazily-loaded thumbnails at this position to
    // render before stepping again — harvest repeatedly until no new photos show
    // up for a couple of checks. This is what keeps us from skipping rows.
    async function settle() {
      let calm = 0;
      for (let i = 0; i < 6; i++) {
        const before = seen.size;
        await sleep(260);
        harvest();
        if (seen.size === before) {
          if (++calm >= 2) break;
        } else {
          calm = 0;
        }
      }
    }

    (async () => {
      let stagnant = 0;
      let noMove = 0;
      harvest();
      onProgress(seen.size, false, debugLine());

      for (let step = 0; step < 30000 && !stopped; step++) {
        const beforeN = seen.size;
        const posBefore = inner ? inner.scrollTop : window.scrollY;

        advance();
        await settle(); // let this batch render + be harvested before moving on

        const posAfter = inner ? inner.scrollTop : window.scrollY;
        dbgDelta = posAfter - posBefore;
        dbgT = posAfter;
        const moved = Math.abs(dbgDelta) > 2;
        onProgress(seen.size, false, debugLine());

        // If the active container won't budge, switch on fallback scrolling, then
        // rotate to another candidate container.
        if (!moved) {
          useFallback = true;
          if (++noMove >= 3 && scrollers.length > 1) {
            scrollers = scrollCandidates();
            idx = (idx + 1) % Math.max(1, scrollers.length);
            inner = scrollers[idx] || inner;
            noMove = 0;
          }
        } else {
          noMove = 0;
        }

        if (seen.size === beforeN && !moved) {
          if (++stagnant >= 8) break; // nothing new and at the bottom => done
        } else {
          stagnant = 0;
        }
      }

      stopped = true;
      onProgress(seen.size, true, debugLine());
    })();

    return {
      stop: () => {
        stopped = true;
      },
      done: () => stopped,
      size: () => seen.size,
      snapshot: () => list.slice(),
    };
  }

  // ---------- entry point ----------
  async function startSlideshow(options) {
    if (active) {
      active.close();
      active = null;
    }

    const opts = {
      interval: Math.max(0.5, parseFloat(options.interval) || 4),
      maxPhotos: Math.max(0, parseInt(options.maxPhotos, 10) || 0), // 0 = entire album
      loop: options.loop !== false,
      crossfade: options.crossfade !== false,
    };

    // Brief loading overlay with a live count + cancel.
    let cancelled = false;
    const load = el("div", "gpss-loading");
    const spin = el("div", "gpss-spinner");
    const txt = el("div", "gpss-loading-text", "Finding photos… 0");
    const dbg = el("div", "gpss-loading-dbg", "");
    const cancelBtn = el("button", "gpss-btn", "Cancel");
    load.append(spin, txt, dbg, cancelBtn);
    document.body.appendChild(load);

    let show = null; // slideshow controller (set once started)
    let started = false;

    const collector = startCollector(
      opts.maxPhotos,
      (base) => {
        if (started && show) show.addPhotos([base]);
      },
      (size, done, debug) => {
        // Before playback starts, drive the loading screen; after, drive the
        // in-slideshow "reading album…" status so collection keeps streaming in.
        if (show) {
          show.setStatus(size, done, debug);
        } else if (load.isConnected) {
          txt.textContent = "Finding photos… " + size;
          dbg.textContent = debug || "";
        }
      }
    );

    cancelBtn.onclick = () => {
      cancelled = true;
      collector.stop();
      load.remove();
    };

    // Start playing as soon as the first photo is found; the rest stream in.
    const MIN_START = 1;
    while (!cancelled && collector.size() < MIN_START && !collector.done()) {
      await sleep(80);
    }
    if (cancelled) return;
    load.remove();

    const initial = collector.snapshot();
    if (!initial.length) {
      collector.stop();
      const diag = diagnostics();
      console.log("[ShuffleSlideshow] No photos collected.\n" + diag);
      alert(
        "Shuffle Slideshow: no photos found on this page.\n\n" +
          diag +
          "\n\nTip: open an album with thumbnails visible, then try again.\n" +
          "(These details are also in the DevTools console.)"
      );
      return;
    }

    console.log("[ShuffleSlideshow] Starting with " + initial.length + " photos (collecting the rest in the background).");
    show = buildSlideshow(initial, opts, collector);
    started = true; // collector's onAdd now streams new photos into the pool
    active = show;
  }

  // ---------- the slideshow ----------
  function buildSlideshow(initial, opts, collector) {
    const pool = initial.slice(); // every known photo (base URLs), grows over time
    let bag = shuffle(range(pool.length)); // unshown indices in the current cycle
    const history = []; // pool indices in the order they were shown
    let cursor = -1; // position within history
    let playing = true;
    let intervalMs = opts.interval * 1000;
    let timer = null;
    let idleTimer = null;
    let closed = false;

    const root = el("div", "gpss-root");
    if (!opts.crossfade) root.classList.add("gpss-nofade");
    const stageA = el("img", "gpss-stage gpss-front");
    const stageB = el("img", "gpss-stage");
    let front = stageA;
    let back = stageB;
    root.append(stageA, stageB);

    const sep = () => el("span", "gpss-sep");

    const bar = el("div", "gpss-controls");
    const bPrev = el("button", "gpss-btn", "⏮");
    const bPlay = el("button", "gpss-btn", "⏸");
    const bNext = el("button", "gpss-btn", "⏭");
    const bShuf = el("button", "gpss-btn", "🔀");
    const bMinus = el("button", "gpss-btn", "−");
    const lenLabel = el("span", "gpss-label", opts.interval + "s");
    const bPlus = el("button", "gpss-btn", "+");
    const counter = el("span", "gpss-counter", "");
    const bFull = el("button", "gpss-btn", "⛶");
    const bClose = el("button", "gpss-btn", "✕");
    bar.append(
      bPrev, bPlay, bNext, sep(),
      bShuf, sep(),
      bMinus, lenLabel, bPlus, sep(),
      counter, sep(),
      bFull, bClose
    );
    root.append(bar);

    // "Reading album…" status shown while background collection is still running.
    const status = el("div", "gpss-status");
    const statusMain = el("div", "gpss-status-main", "");
    const statusDbg = el("div", "gpss-status-dbg", "");
    status.append(statusMain, statusDbg);
    root.append(status);

    document.body.appendChild(root);

    let statusHideTimer = null;
    function setStatus(size, done, debug) {
      if (closed) return;
      statusDbg.textContent = debug || "";
      if (done) {
        statusMain.textContent = "✓ " + pool.length + " photos";
        clearTimeout(statusHideTimer);
        statusHideTimer = setTimeout(() => status.classList.add("gpss-status-hide"), 1800);
      } else {
        status.classList.remove("gpss-status-hide");
        statusMain.textContent = "📥 Reading album… " + pool.length + " photos";
      }
      updateCounter();
    }

    function updateCounter() {
      const plus = collector.done() ? "" : "+";
      counter.textContent = history.length + " · " + pool.length + plus;
    }

    function setSpeed(sec) {
      sec = Math.min(60, Math.max(0.5, Math.round(sec * 2) / 2));
      intervalMs = sec * 1000;
      lenLabel.textContent = sec + "s";
      if (playing) schedule();
    }

    // Add freshly discovered photos into the live pool and current cycle.
    function addPhotos(newBases) {
      if (closed) return;
      for (const b of newBases) {
        const i = pool.length;
        pool.push(b);
        // Insert at a random spot in the remaining bag so it can appear now.
        bag.splice(Math.floor(Math.random() * (bag.length + 1)), 0, i);
      }
      updateCounter();
    }

    function preloadNext() {
      let nextIdx = -1;
      if (cursor < history.length - 1) nextIdx = history[cursor + 1];
      else if (bag.length) nextIdx = bag[bag.length - 1];
      if (nextIdx >= 0 && pool[nextIdx]) {
        const im = new Image();
        im.src = upgrade(pool[nextIdx]);
      }
    }

    function show(url) {
      back.onload = () => {
        back.classList.add("gpss-front");
        front.classList.remove("gpss-front");
        const t = front;
        front = back;
        back = t;
        updateCounter();
        preloadNext();
      };
      back.onerror = () => goNext(); // skip dead URLs
      back.src = upgrade(url);
    }

    function pickNextIndex() {
      if (bag.length === 0) {
        if (opts.loop) bag = shuffle(range(pool.length));
        else return -1; // each photo once: wait for more, or stop
      }
      return bag.length ? bag.pop() : -1;
    }

    function goNext() {
      if (cursor < history.length - 1) {
        cursor++;
        show(pool[history[cursor]]);
        return;
      }
      const i = pickNextIndex();
      if (i < 0) {
        if (!opts.loop && collector.done()) pause(); // genuinely finished
        return; // else stall on current frame; next tick retries as pool grows
      }
      history.push(i);
      cursor = history.length - 1;
      if (history.length > 6000) {
        history.shift();
        cursor--;
      }
      show(pool[history[cursor]]);
    }

    function goPrev() {
      if (cursor > 0) {
        cursor--;
        show(pool[history[cursor]]);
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
      bPlay.textContent = "⏸";
      schedule();
    }
    function pause() {
      playing = false;
      bPlay.textContent = "▶";
      clearTimeout(timer);
    }
    function toggle() {
      playing ? pause() : play();
    }

    function reshuffleNow() {
      bag = shuffle(range(pool.length));
      const i = bag.pop();
      history.push(i);
      cursor = history.length - 1;
      show(pool[i]);
      schedule();
    }

    function toggleFull() {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
    }

    function wake() {
      root.classList.remove("gpss-idle");
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => root.classList.add("gpss-idle"), 2800);
    }

    function close() {
      closed = true;
      collector.stop();
      clearTimeout(timer);
      clearTimeout(idleTimer);
      clearTimeout(statusHideTimer);
      document.removeEventListener("keydown", onKey, true);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      root.remove();
      active = null;
    }

    function onKey(e) {
      switch (e.key) {
        case " ":
          e.preventDefault();
          toggle();
          break;
        case "ArrowRight":
          e.preventDefault();
          pause();
          goNext();
          break;
        case "ArrowLeft":
          e.preventDefault();
          pause();
          goPrev();
          break;
        case "ArrowUp":
          e.preventDefault();
          setSpeed(intervalMs / 1000 + 0.5);
          break;
        case "ArrowDown":
          e.preventDefault();
          setSpeed(intervalMs / 1000 - 0.5);
          break;
        case "f":
        case "F":
          toggleFull();
          break;
        case "s":
        case "S":
          reshuffleNow();
          break;
        case "Escape":
          e.preventDefault();
          close();
          break;
        default:
          return;
      }
      wake();
    }

    bPrev.onclick = () => {
      pause();
      goPrev();
    };
    bNext.onclick = () => {
      pause();
      goNext();
    };
    bPlay.onclick = toggle;
    bShuf.onclick = reshuffleNow;
    bMinus.onclick = () => setSpeed(intervalMs / 1000 - 0.5);
    bPlus.onclick = () => setSpeed(intervalMs / 1000 + 0.5);
    bFull.onclick = toggleFull;
    bClose.onclick = close;
    root.addEventListener("mousemove", wake);
    root.addEventListener("click", (e) => {
      if (e.target === root || e.target.classList.contains("gpss-stage")) toggle();
    });
    document.addEventListener("keydown", onKey, true);

    // go
    goNext();
    schedule();
    wake();

    return { close, addPhotos, setStatus };
  }
})();
