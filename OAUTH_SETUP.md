# Pick-photos mode — one-time OAuth setup

The **Open album** mode needs no setup. The **Pick photos** mode uses the official
Google Photos Picker API, so it needs your own OAuth client ID (~10 minutes, once).

## 1. Load the extension to get its ID
1. `chrome://extensions` → **Developer mode** → **Load unpacked** → select this folder.
2. Copy the extension's **ID** from its card.

## 2. Create a project + enable the API
1. [Google Cloud Console](https://console.cloud.google.com/) → create/select a project.
2. **APIs & Services → Library** → search **"Photos Picker API"** → **Enable**.

## 3. Configure the consent screen
1. **APIs & Services → OAuth consent screen** → **External**.
2. Add the scope `https://www.googleapis.com/auth/photospicker.mediaitems.readonly`.
3. Add your Google account under **Test users** (keep publishing status on
   **Testing** — no Google verification needed for personal use).

## 4. Create the OAuth client
1. **Credentials → Create credentials → OAuth client ID**.
2. Application type **Chrome Extension**; paste the **extension ID** from step 1.
3. Copy the generated **Client ID** (ends in `.apps.googleusercontent.com`).

## 5. Add it to the extension
1. In `manifest.json`, replace the placeholder:
   ```json
   "oauth2": {
     "client_id": "PASTE_YOUR_CLIENT_ID.apps.googleusercontent.com",
     "scopes": ["https://www.googleapis.com/auth/photospicker.mediaitems.readonly"]
   }
   ```
2. `chrome://extensions` → **reload** the extension.

Now pick **Pick photos** in the popup → **▶ Pick photos & start**.

> The OAuth client is tied to the extension **ID**, which for an unpacked
> extension depends on the folder path — keep the folder put, or update the
> client's Item ID if you move it.
>
> **Going public** (any user, not just your test users) requires Google's OAuth
> **app verification** for this sensitive scope — a review process, no code change.
