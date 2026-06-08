# Shuffle Slideshow for Google Photos

Plays a Google Photos album/view as a **fullscreen slideshow in random order**.

This repo has **two versions**:

| Version | Location | How it gets photos | Publishable? |
| --- | --- | --- | --- |
| **Scraper** (active) | repo root | Reads the album you have open in the tab (DOM + lazy-scroll) | ❌ personal use only |
| **Picker** (parked) | [`picker/`](picker/) | Official Google Photos **Picker API** + OAuth | ✅ store-eligible |

The **scraper** is the active extension (root `manifest.json`). It's the convenient
one — point it at any open album (including shared albums) and hit start, no setup.
It relies on Google's private DOM, so it's personal-use only and can break when
Google changes their UI.

The **Picker** version is fully built and parked in [`picker/`](picker/) for the
future (its setup guide is `picker/README.md`). It's the path to a public Chrome
Web Store release, at the cost of manual photo-picking. See that folder when you're
ready to revisit it.

## Use (scraper)

1. `chrome://extensions` → **Developer mode** → **Load unpacked** → select this
   folder (the repo root).
2. Open an **album** at [photos.google.com](https://photos.google.com).
3. Click the extension icon → set options → **▶ Start slideshow**.

Controls: `Space` play/pause · `←/→` prev/next · `↑/↓` speed · `F` fullscreen ·
`S` reshuffle · `Esc` exit.

## Files (scraper)

```
manifest.json     MV3 (activeTab + scripting + photos.google.com)
popup.html/js     launcher + settings (injects content.js on demand)
content.js        progressive collector + shuffled fullscreen player
overlay.css       slideshow + loading styles
popup.css         popup styles
icons/            16/48/128
picker/           the parked official Picker-API + OAuth version
```

## Status / known issue

Collecting a large album means scrolling Google's **virtualized** grid (the real
scroll container is a tall `c-wiz`). The collector tries several scroll methods
and shows a debug line (`t=` scroll position, `d=` delta, image counts) on the
loading screen so a stuck scroll can be diagnosed.

Not affiliated with or endorsed by Google.
