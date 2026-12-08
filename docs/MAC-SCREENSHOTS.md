# Mac screenshots — unpacked extension

Current popup and HUD chrome uses Studio Neutral (`vest_native`). Images already in `docs/screenshots/` are earlier captures. Recapture on a Mac after this branch is loaded.

## Load unpacked (Chrome, Brave, or Edge)

1. Pull this branch on the Mac checkout.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the folder that contains `manifest.json` (the repo root, not a zip and not `dist/`).
5. If the extension was already installed, click **Reload** on its card.
6. Hard-refresh the Vest tab (`https://next.vestmarkets.com/`). Content CSS applies only after both the extension reload and the page reload.
7. Pin the toolbar icon so the popup is one click away.

Firefox 121+: run `node tools/build-packages.mjs`, then `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → `dist/vest-pro-toolkit-firefox/manifest.json`. Reload the add-on and the Vest tab the same way after CSS changes.

## What to screenshot

Use the default theme (Studio Neutral). zh-HK is the default locale.

1. **Toolbar popup, full height.** Header with the PRO mark, execution status pill (DRY-RUN or LIVE), theme swatches, and the feature groups. If terms are not accepted yet, also capture the next-step card with **Open Vest** — that is the only filled primary action in that state.
2. **Same popup after consent**, with the floating HUD hidden, so **Restore Floating HUD** is the filled primary. Then restore the HUD and capture the calm panel (secondary buttons only).
3. **Vest trade page, collapsed capsule** on the left edge (`KINFX · Vest`).
4. **Expanded HUD.** Header with the PRO badge, then Settings → appearance, including the theme strips.
5. **Copy monitor.** Header mini pill (DRY-RUN or LIVE), then the expanded monitor. Master is a filled dot; followers are an open dot. DRY-RUN stays blue; LIVE stays green.
6. **Theme menu.** Appearance uses a dropdown, not a swatch grid. Capture it open or after a change, then one panel each for Soft Paper (`soft_paper`, 柔光紙本) and Soft Graphite (`soft_graphite`, 低眩石墨). Midnight Slate, Warm Daylight, and OLED Focus remain optional.

Do not publish these captures from this change. They are for a local review.
