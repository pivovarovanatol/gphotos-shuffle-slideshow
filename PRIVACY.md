# Privacy Policy — Shuffle Slideshow for Google Photos

_Last updated: 2026-06-01_

**Short version: this extension collects nothing and sends nothing anywhere.**

## What it accesses

With your permission (Google OAuth, scope
`https://www.googleapis.com/auth/photospicker.mediaitems.readonly`), the extension
uses the **Google Photos Picker API** to access **only the photos you explicitly
select** in Google's picker. It cannot see the rest of your library.

## How your data is used

- Selected photos are fetched directly from Google to your browser and displayed
  in the slideshow tab on your device.
- Image data is held in memory only (as temporary object URLs) for display, and
  released when you close the tab.
- Your settings (seconds per photo, loop, crossfade) are stored locally via
  `chrome.storage` on your device.

## What is NOT done

- No photos, image data, or personal information are uploaded, transmitted to, or
  stored on any server operated by the developer or any third party.
- No analytics, tracking, advertising, or fingerprinting.
- No data is sold or shared.

All processing happens locally in your browser. The only network connections are
directly between your browser and Google's own APIs to authenticate and to
retrieve the photos you picked.

## Permissions

- `identity` — to obtain a Google OAuth token for the Photos Picker API.
- `storage` — to remember your slideshow settings locally.
- Host access to `photospicker.googleapis.com` and `*.googleusercontent.com` — to
  call the Picker API and download the photos you selected.

## Contact

Questions: _add your contact email here_
