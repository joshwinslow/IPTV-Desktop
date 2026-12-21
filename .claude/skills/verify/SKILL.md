---
name: verify
description: Build, launch, and drive the IPTV Desktop Electron app to verify UI changes end-to-end via CDP + playwright-core
---

# Verifying changes in the running app

## Launch

```bash
# ELECTRON_RUN_AS_NODE is set in the Claude Code env and breaks Electron — always unset it
env -u ELECTRON_RUN_AS_NODE npx electron-vite dev -- --remote-debugging-port=9222   # run in background
# Wait for a page target (takes ~10-20s):
curl -s http://localhost:9222/json/list   # poll until a "page" entry appears
```

If the user's own dev server holds port 5173, this instance lands on 5174 — a *different* localStorage origin.

## Drive (playwright-core over CDP)

`npm i --no-save playwright-core` if missing. Import via absolute `file://` URL (scripts live in the scratchpad):

```js
import { chromium } from 'file:///<repo>/node_modules/playwright-core/index.mjs'
const browser = await chromium.connectOverCDP('http://localhost:9222')
// find page whose url starts with http://localhost:517 — retry in a loop, pages appear late
```

- **Seed credentials at the start of every drive script** (they are lost if Electron is killed before flushing localStorage): keys `iptv-desktop-server-url` / `iptv-desktop-username` / `iptv-desktop-password`, then `page.reload()`. Read the test creds from the untracked `.claude/verify-creds.local.json` (`{ "url": …, "username": …, "password": … }`) — never hardcode them in a script or commit them. If that file is missing, ask the user for the values rather than guessing.
- **End the script with `process.exit(0)`** (or `browser.close()`), otherwise the CDP connection keeps node alive forever.
- Navigate by dispatching `new MouseEvent('click', { bubbles: true })` via `page.evaluate` — viewport clicks fail on auto-scrolled content.
- Live TV → first category card → guide (`GuideTable.tsx`). Wait for `[aria-label="Resize Name column"]` (the guide header has rendered), then for `.animate-pulse` skeletons to disappear (the test API can take 10–60s).
- Guide table: one scroll container, found as `document.querySelector('[aria-label="Resize Name column"]').closest('.overflow-auto')`; the sticky name column is `.sticky.left-0.z-20` inside it. Test scroll with `page.mouse.move(...)` + `page.mouse.wheel(dx, dy)` and read that container's `scrollTop/scrollLeft`.

## Cleanup

Kill only your instance: `pgrep -f "remote-debugging-port=9222"` and kill those PIDs. The user's own dev instance (no debug port, port 5173) must survive.
