# 🔀 Shuffle Slideshow for Google Photos

A Chrome extension (Manifest V3) that plays your Google Photos as a **fullscreen
slideshow in random order** — the one thing Google Photos itself won't do (its
built-in slideshow is always chronological).

It has **two modes**, switchable right in the popup:

| Mode | How it gets photos | Setup | Best for |
| --- | --- | --- | --- |
| **Open album** (scraper) | Reads the album you have open in a Google Photos tab (DOM + lazy-scroll) | **None** | Any album, including shared ones |
| **Pick photos** (picker) | Google's official **Photos Picker API** + OAuth | One-time [OAuth setup](OAUTH_SETUP.md) | A clean, sanctioned flow |

> **Heads up on publishing:** the **Open album** mode reads Google's private,
> undocumented DOM, so this extension is **personal-use** and not Chrome Web
> Store-eligible as-is. The **Pick photos** mode is the store-eligible path — to
> publish, you'd ship *only* that mode (and pass Google's OAuth verification).

## Features

- 🔀 **True random order** — a Fisher–Yates "bag": no repeats until every photo has shown.
- 🖼️ Fullscreen player with **crossfade** transitions.
- ⏯️ Keyboard **and** on-screen controls; live speed adjust; reshuffle on the fly.
- 📥 **Progressive loading** (scraper) — starts on the first photo while it reads the rest in the background.
- 🔁 Loop forever, or stop after one pass.
- 🔒 **100% local** — nothing is uploaded anywhere.

## Install

1. **Get the code:** `git clone https://github.com/pivovarovanatol/gphotos-shuffle-slideshow.git`
   (or **Code → Download ZIP** and unzip).
2. Open `chrome://extensions`, enable **Developer mode** (top-right).
3. **Load unpacked** → select the repo folder.
4. (Optional) Pin the extension.

**Open album** mode works immediately. **Pick photos** mode needs the one-time
[OAuth setup](OAUTH_SETUP.md) (create a Google OAuth client and paste its ID into
`manifest.json`).

## Use

Click the extension icon and choose a mode at the top:

- **Open album:** open an album at [photos.google.com](https://photos.google.com),
  set options, then **▶ Start slideshow**. It scrolls the album to gather photos,
  shuffles, and plays fullscreen.
- **Pick photos:** **▶ Pick photos & start** opens a slideshow tab and Google's
  picker. Select photos/an album; the slideshow starts automatically.

### Controls

| Key | Action | | Key | Action |
| --- | --- | --- | --- | --- |
| `Space` | Play / pause | | `F` | Fullscreen |
| `→` / `←` | Next / previous | | `S` | Reshuffle |
| `↑` / `↓` | Faster / slower | | `Esc` | Exit (scraper) |

### Options

- **Seconds per photo** — display time (live-adjustable with `↑`/`↓`).
- **Max photos** *(Open album only)* — cap how many to gather; `0` = the whole album.
- **Loop forever** — restart (reshuffled) after the last photo.
- **Crossfade transition** — fade vs. instant cut.

## How it works

- **Open album:** Google Photos virtualizes its grid (only on-screen thumbnails
  exist in the DOM), so `content.js` scrolls the album in the background,
  harvesting unique `googleusercontent.com` URLs as they render — waiting for each
  batch to load before moving on — then shuffles and plays them.
- **Pick photos:** `slideshow.js` gets an OAuth token via `chrome.identity`,
  creates a Picker session, polls until you've picked, lists the items
  (`/v1/mediaItems`), and plays them — fetching each with an `Authorization`
  header (required by the Picker API).

## Project layout

```
manifest.json          MV3 (union of both modes' permissions + oauth2)
popup.html/js/css      launcher with the mode switch
content.js             Open-album scraper: progressive collector + player
overlay.css            scraper slideshow/loading styles
slideshow.html/js/css  Pick-photos app: OAuth + Picker flow + player
OAUTH_SETUP.md         one-time setup for Pick-photos mode
PRIVACY.md             privacy policy
icons/                 16 / 48 / 128 px
```

## Why two modes?

Google **removed the API to list/read your existing library in 2025**, so the only
way to shuffle a whole album automatically is to read the open tab (scraper). The
Picker API is the only sanctioned access, but it requires you to pick photos
manually. Two modes, two trade-offs.

## License

[MIT](LICENSE). Not affiliated with or endorsed by Google.
