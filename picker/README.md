# Shuffle Slideshow for Google Photos — Picker API version (PARKED)

> **Status: parked.** The active extension is the scraper at the repo root. This
> folder is the official **Picker API + OAuth** build, kept for a future public
> release. To use it, load *this* `picker/` folder as unpacked.
>
> ⚠️ The OAuth client was registered against the root folder's extension ID
> (`fdilhiljocogpompgmndoomjiimdbeco`). Loading from `picker/` gives a **new**
> extension ID, so update the OAuth client's *Item ID* (Google Cloud → Clients)
> to match — or load this folder from the path the client was registered for.

A Chrome extension (Manifest V3) that plays your Google Photos as a **fullscreen
slideshow in random order** — using Google's **official Photos Picker API**, not
screen scraping.

You click the extension → Google's own photo picker opens → you select photos or
a whole album → the slideshow starts, shuffled. Photos are fetched directly from
Google to your browser and shown locally; **nothing is uploaded anywhere**.

> v2 replaces the old DOM-scraping approach (kept in `legacy/`) with the
> supported API. This is the version that can live in the Chrome Web Store.

---

## One-time setup (Google Cloud)

Because it uses an official Google API, you need your own OAuth client ID. ~10
minutes, once.

### 1. Load the extension to get its ID
1. Open `chrome://extensions`, enable **Developer mode**.
2. **Load unpacked** → select this folder.
3. Copy the extension's **ID** (a long string on its card). You'll need it below.

### 2. Create a Google Cloud project + enable the API
1. Go to the [Google Cloud Console](https://console.cloud.google.com/) and create
   (or pick) a project.
2. **APIs & Services → Library →** search **“Photos Picker API”** → **Enable**.

### 3. Configure the OAuth consent screen
1. **APIs & Services → OAuth consent screen.**
2. User type **External** → fill in app name + your email.
3. **Add scope** `…/auth/photospicker.mediaitems.readonly`.
4. Under **Test users**, add your own Google account.
   *(While in “Testing”, only the test users you add can use it — and no Google
   verification is required. That's all you need for personal use.)*

### 4. Create the OAuth client ID
1. **APIs & Services → Credentials → Create credentials → OAuth client ID.**
2. Application type **Chrome Extension**.
3. Paste the **extension ID** from step 1 as the **Application ID**.
4. Copy the generated **Client ID** (ends in `.apps.googleusercontent.com`).

### 5. Drop the client ID into the extension
1. Open `manifest.json` and replace the placeholder:
   ```json
   "oauth2": {
     "client_id": "PASTE_YOUR_CLIENT_ID.apps.googleusercontent.com",
     "scopes": ["https://www.googleapis.com/auth/photospicker.mediaitems.readonly"]
   }
   ```
2. Back on `chrome://extensions`, click **reload** ⟳ on the extension's card.

> Keep the folder where it is — an unpacked extension's ID is tied to its path.
> If you move it, the ID changes and you'll need to update the OAuth client.

---

## Use

1. Click the extension icon → set seconds-per-photo / options → **▶ Pick photos & start**.
2. A slideshow tab opens and Google's picker opens in another tab. First run, you'll
   approve the `photospicker.mediaitems.readonly` permission (read-only).
3. Pick photos or an album in the picker. The slideshow starts automatically and
   shuffles them.

### Playback controls

| Key | Action | | Key | Action |
| --- | --- | --- | --- | --- |
| `Space` | Play / pause | | `F` | Fullscreen |
| `→` / `←` | Next / previous | | `S` | Reshuffle |
| `↑` / `↓` | Faster / slower | | mouse idle | hides controls |

## How it works

- `popup.js` saves settings and opens `slideshow.html`.
- `slideshow.js` gets an OAuth token via `chrome.identity`, creates a Picker
  **session** (`POST /v1/sessions`), opens the returned `pickerUri`, and polls
  `GET /v1/sessions/{id}` until `mediaItemsSet` is true.
- It lists picked items (`GET /v1/mediaItems`, paginated 100/page), then plays
  them with a Fisher–Yates "bag" (no repeats until all shown). Each photo's
  `mediaFile.baseUrl` is fetched **with an `Authorization: Bearer` header**
  (required by the API) and shown as an object URL.

## Notes & limits

- **Photos only** for now (videos are skipped).
- Picker **base URLs are valid ~60 minutes**. For a marathon slideshow past that,
  restart it (re-pick) to refresh the URLs.
- **Account:** `chrome.identity` uses the Google account your Chrome profile is
  signed into. To use a different account, switch Chrome profiles. (A future
  option: swap the `rawToken()` helper for `chrome.identity.launchWebAuthFlow`,
  which shows an account chooser and also works in Edge.)
- Going **public** (any user, not just test users) requires Google's **OAuth app
  verification** for the sensitive Photos scope — a separate review, no code
  change. Until then it works for accounts added as test users.
- Not affiliated with or endorsed by Google.

## Files

```
manifest.json     MV3 config (identity + Picker host permissions + oauth2)
popup.html/js     launcher + settings
slideshow.html/js/css   the app: OAuth, Picker flow, shuffled player
icons/            16/48/128
legacy/           the old DOM-scraping version (no API setup needed)
PRIVACY.md        privacy policy
```
