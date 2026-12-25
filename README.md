# Reddit Sign-in Popup Blocker

![The toolbar popup, listing blocked Google sign-in prompts and sign-up popups with a total count](docs/screenshot.png)

<img src="icons/icon128.png" alt="" width="64" align="right">

A small Chrome extension (Manifest V3) that removes Reddit's sign-in and sign-up nag popups, plus Google One Tap prompts, while you browse reddit.com logged out. The toolbar icon shows how many it blocked, and clicking it lists what was removed.

## What it blocks

- The "Join the most real place on the internet" sign-up popup
- Reddit's login and sign-up modals and drawers
- "Open in app" promo bottom sheets
- Google's "Sign in with Google" One Tap prompt
- Any other large fixed overlay or dialog that asks you to log in, sign up or create an account

When it removes a popup, it also gives the page back: it closes open dialogs, removes the `inert` lock that makes the page unclickable, and turns scrolling back on.

It leaves the site header and navigation alone, but it can't tell a login window you opened yourself from a nag popup. To log in to Reddit, switch blocking off first (see below).

## Install

The extension isn't on the Chrome Web Store, so you load it unpacked:

1. Download the zip from the [Releases](../../releases) page and extract it to a folder you'll keep, or clone this repository.
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the extracted (or cloned) folder.
5. Pin the extension so you can see its badge.

To update, replace the files with the new release (or pull the latest changes) and click the reload button on the extension's card.

## Using it

- **Badge:** the number on the icon is how many popups were blocked on the current page. It resets when the page loads again.
- **Popup:** click the icon for a table of blocked popups: time, page and type. Expand a row to see the exact elements removed. **Clear list** resets the list and the all-time total.
- **Logging in:** click the icon and turn off the **Blocking** switch. The badge shows `OFF`. Log in, then turn it back on. If the login window doesn't open, refresh the page.
- **Console:** open DevTools (F12) on Reddit and filter for `[PopupBlocker]`. Every removal is logged with the element, along with sign-in scripts the page loaded (Google, Apple, `/login`, `/auth`).

## How it works

| File | Role |
| --- | --- |
| `open-shadows.js` | Runs in the page before Reddit's code and forces every shadow root to be `open`. Reddit builds its UI from web components, and closed shadow roots would hide the popup from the extension. |
| `content.js` | Scans the document and every nested shadow root for popups: known selectors, marker elements such as the `desktop-dynamic-upsell` headline, and a fallback rule for large fixed overlays with login text. Runs on DOM changes and every second, because changes inside shadow roots aren't seen by the observer. |
| `background.js` | Service worker that counts blocks per tab and in total, sets the badge, and keeps the last 200 entries in `chrome.storage`. Removals within 1.5 seconds of each other count as one popup. |
| `popup.html`, `popup.js` | The toolbar popup with the block list. Updates live while open. |
| `tools/make-icons.ps1` | Generates the icons in `icons/` with Windows PowerShell and System.Drawing. |

### Permissions

- `storage`, to keep the counts, the block list and the on/off setting.
- Content scripts run only on `https://*.reddit.com/*`.

Nothing is sent anywhere; all data stays in your browser.

## Development

After you edit a file, click reload on the extension's card in `chrome://extensions`, then refresh the Reddit tab.

To regenerate the icons:

```powershell
powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
```

**Releases:** set `version` in `manifest.json`, commit, then push a matching tag like `v1.3.0`. That runs `.github/workflows/release.yml`, which checks the version and scripts and publishes the zipped extension. The workflow can also be run by hand with an existing tag.

If Reddit changes its markup and a popup gets through, find the element in DevTools and add its selector to `KNOWN_SELECTORS` (or `MARKER_SELECTORS`) in `content.js`.

## Caveats

- Reddit changes its frontend often, so selectors can break.
- Forcing shadow roots open changes how the page's web components behave. This is deliberate, but it could cause side effects.
- The text-matching fallback could in theory remove an unrelated fixed overlay that mentions logging in.

This is an unofficial project and isn't affiliated with or endorsed by Reddit.
