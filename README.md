# IPTV Desktop

A desktop IPTV client for Xtream Codes providers — live channel browsing, a full EPG guide, and HLS playback, built with Electron, React, and TypeScript.

The app is deliberately narrow in scope and deliberate in craft: it does live TV well rather than doing everything. The interface uses an Apple "Liquid Glass" design language (translucent chrome layered over live video) instead of the utilitarian look typical of Xtream clients — see [Design](#design) for what that means and why.

---

## Features

- **Channel browsing** — categories, per-category channel grids, sorting and filtering.
- **EPG guide** — a virtualized program grid fed by a single bulk `xmltv.php` fetch for all channels, cached in the main process.
- **HLS playback** — `hls.js` with fully custom player controls (Apple Music-style bar), quality/audio track picker, and container-level fullscreen.
- **Dolby audio support** — AC-3/E-AC-3 streams are transparently re-served through a local ffmpeg proxy, because Chromium can't decode those codecs and would otherwise play them silently.
- **Favorites and channel lists** — favorite channels and categories, plus playlist-style custom channel lists.
- **Multiple sources** — several saved Xtream provider configs (one active at a time), stored encrypted via Electron `safeStorage`.
- **Light / dark / system theming** — including a color-matched Windows titlebar overlay.

- **Movies and series (VOD)** — streaming-service-style browse rows, per-category poster grids, detail pages, and resumable playback (non-MP4 containers go through the ffmpeg proxy).

Out of scope by design: user accounts and global search.

---

## Download and install

Grab the installer for your OS from the [latest release](https://github.com/joshwinslow/IPTV-Desktop/releases/latest). Windows, macOS and Linux (AppImage) builds are all tested and in daily use.

| OS                         | File                               | Notes                                                                                                                                                                                                           |
| -------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows                    | `iptv-desktop-<version>-setup.exe` | Run the installer.                                                                                                                                                                                              |
| macOS                      | `iptv-desktop-<version>.dmg`       | Drag to Applications. The app is not yet signed with an Apple Developer ID, so macOS will refuse to open it at first. Run `xattr -dr com.apple.quarantine "/Applications/IPTV Desktop.app"` once, then open it. |
| Linux (Debian/Ubuntu/Mint) | `iptv-desktop_<version>_amd64.deb` | `sudo apt install ./iptv-desktop_*.deb`. Adds a menu entry and installs `ffmpeg` as a recommended package. Least-tested artifact.                                                                               |
| Linux (other distros)      | `iptv-desktop-<version>.AppImage`  | `chmod +x` it and run. Needs `libfuse2` on some distros.                                                                                                                                                        |

Each release also lists a `SHA256SUMS` file for verifying downloads. Windows and AppImage builds update themselves; the macOS and `.deb` builds do not (download the new release).

**Bring your own provider.** IPTV Desktop is only a player for Xtream Codes accounts. It ships no channels, playlists or streams, and you are responsible for the content you access through your provider.

---

## Building from source

### Requirements

- **Node.js 22+** (CI builds on 22; the `impeccable` tooling requires ≥ 22.12).
- **npm 10+** — the lockfile is sensitive to npm major version; if `npm ci` fails in CI but works locally, regenerate the lockfile with CI's npm major.
- **An Xtream Codes provider account** (server URL, username, password). The app talks to a real provider — there is no mock backend.
- Linux only: a system `ffmpeg` is preferred if present (the bundled static binary can segfault on newer glibc); it is optional otherwise.

---

## Getting started

### 1. Install dependencies

```bash
npm install
```

`postinstall` runs `electron-builder install-app-deps` automatically.

### 2. Install the Impeccable design skill (optional, for contributors using an AI agent)

The repo's design workflow depends on the [Impeccable](https://impeccable.style) skill set, which is vendored into `.claude/skills/impeccable/` rather than committed. Install (or refresh) it with:

```bash
npm run skills:install
```

That runs `impeccable skills install -y --providers=claude --scope=project` from the local devDependency, writing the skill into `.claude/skills/impeccable/` — which is gitignored, so regenerate it rather than committing it. Once installed, an agent working in this repo can run `/impeccable audit`, `/impeccable polish`, etc.

You can also use the CLI directly without the skill:

```bash
npx impeccable detect src/renderer/src        # scan for UI anti-patterns
npx impeccable detect --json src/renderer/src # machine-readable output
```

Skip this step if you're only building or running the app.

### 3. Run in development

```bash
npm run dev
```

On first launch with no configured sources, the app shows a blocking full-screen setup flow: enter the provider URL, username, and password. The connection is tested on submit, credentials are encrypted and stored by the main process, and you land on the Categories page.

> **Note for AI agents / automated environments:** `ELECTRON_RUN_AS_NODE=1` is set inside Claude Code and VSCode terminals, which makes Electron start as plain Node and crash. Launch with `env -u ELECTRON_RUN_AS_NODE npm run dev`.

---

## Scripts

| Script                                  | What it does                                                      |
| --------------------------------------- | ----------------------------------------------------------------- |
| `npm run dev`                           | Start electron-vite in dev mode with HMR.                         |
| `npm start`                             | Preview the last production build (`electron-vite preview`).      |
| `npm run build`                         | Typecheck, then build main/preload/renderer bundles into `out/`.  |
| `npm run build:unpack`                  | Build + `electron-builder --dir` (unpacked app, no installer).    |
| `npm run build:win` / `:mac` / `:linux` | Build + package installers into `dist/`.                          |
| `npm run typecheck`                     | Typecheck both projects (`typecheck:node` + `typecheck:web`).     |
| `npm run lint`                          | ESLint across the repo (cached).                                  |
| `npm test`                              | Vitest unit tests for pure logic (parsing, sorting, ffmpeg args). |
| `npm run format`                        | Prettier write across the repo.                                   |
| `npm run skills:install`                | Vendor the Impeccable agent skill into `.claude/skills/`.         |

---

## Building installers

```bash
npm run build:win     # NSIS installer  -> dist/iptv-desktop-<version>-setup.exe
npm run build:mac     # DMG             -> dist/iptv-desktop-<version>.dmg
npm run build:linux   # AppImage + deb  -> dist/
```

Packaging config lives in [`electron-builder.yml`](electron-builder.yml). `resources/**` and `node_modules/ffmpeg-static/**` are unpacked from the asar because binaries can't execute from inside an archive.

### CI

[`.github/workflows/build.yml`](.github/workflows/build.yml) runs typecheck, lint and tests on every push to `main` and every pull request. Installers build only on `workflow_dispatch`: after the checks pass it fans out to `windows-latest` / `macos-latest` / `ubuntu-latest` and uploads the installers as artifacts (7-day retention).

### Signing

No code-signing certificates are configured (`CSC_IDENTITY_AUTO_DISCOVERY: false`), so installers are unsigned — Windows SmartScreen and macOS Gatekeeper will warn on first run.

If you install a **CI-produced macOS build** and it refuses to launch, clear the quarantine flag:

```bash
xattr -dr com.apple.quarantine "/Applications/IPTV Desktop.app"
```

The DMG install needs only that one command (verified on Apple Silicon, Dec 2026). Older plain-zip artifacts also needed `codesign --force --deep --sign - "/Applications/IPTV Desktop.app"` to repair signatures mangled by zip archiving (a dyld "different Team IDs" crash).

### App size

The installed app is roughly 300 MB — about 254 MB Electron runtime, ~44 MB (macOS) to ~77 MB (Windows) of `ffmpeg-static`, and ~2 MB of app code. That's normal for Electron and has been accepted as-is.

---

## Project layout

```
src/
  main/          Electron main process
    index.ts            window + titlebar setup, THEME_COLORS, app lifecycle
    credentialsStore.ts safeStorage-encrypted Xtream source persistence
    epgService.ts       bulk XMLTV fetch, parse, 12h cache, IPC handler
    mediaProxy.ts       localhost ffmpeg proxy: Dolby audio on live, non-MP4 containers on VOD
    settingsStore.ts    theme, volume, window size, live buffer
    logger.ts           file logging (credential-redacted) + renderer error reporting
    ipcGuard.ts         IPC wrappers that reject senders other than the app page
    ffmpegArgs.ts       pure ffmpeg argument building / probe parsing (unit tested)
    xmltv.ts            pure XMLTV parsing (unit tested)
  preload/       contextBridge API surface (see index.d.ts for the contract)
  renderer/src/
    routes/             file-based TanStack Router routes
    components/         app shell, player, guide, shadcn/ui primitives
    api/xtream-client.ts   shared player_api plumbing: URLs, timeout/retry, response cache
    api/xtream-service.ts  live categories, streams, EPG
    api/vod-service.ts     movies and series
    lib/                favorites, channel lists, sorting, theme, gestures
    styles/globals.css  Tailwind v4 @theme tokens + glass surface classes
```

`src/renderer/src/routeTree.gen.ts` is generated by the TanStack Router plugin — never edit it by hand.

---

## Architecture

### Process model

Anything that needs OS access, secrets, or heavy parsing lives in **main**; the renderer is a pure UI client that reaches main over a narrow `contextBridge` API.

| Concern     | Where                      | Why there                                                                                                                                                                               |
| ----------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Credentials | `main/credentialsStore.ts` | Electron `safeStorage` (OS keychain-backed) is main-only. The renderer never sees them on disk; legacy plaintext `localStorage` keys exist solely as a one-time migration path.         |
| EPG         | `main/epgService.ts`       | The bulk XMLTV payload is ~87 MB raw / ~16 MB gzipped. Parsing it in main means the decompressed XML never crosses IPC — only the requested channels' programs do.                      |
| Dolby audio | `main/mediaProxy.ts`       | Spawning ffmpeg requires child processes. It binds `127.0.0.1` only and requires a per-launch random token (passed to the renderer via preload) so no other local process can drive it. |
| Settings    | `main/settingsStore.ts`    | Window size and `nativeTheme` are main-process state; the initial value is injected synchronously at preload so the renderer never flashes the wrong theme.                             |

The full renderer-visible API is the `window.api` type in [`src/preload/index.d.ts`](src/preload/index.d.ts) — treat that file as the IPC contract.

### Data flow

1. `xtream-service.ts` / `vod-service.ts` call the provider's `player_api.php` through `xtream-client.ts` (30 s timeout, one retry on 502/503/504), cached per source in the shared TanStack Query client: 5 minutes for live lists, 30 minutes for the bulk VOD library and title details.
2. The guide asks main for EPG programs for the visible channels over one `epg:get-programs` IPC call; main serves them from a 12-hour cache of the parsed bulk guide (with in-flight deduplication and stale-on-error fallback).
3. Playback resolves a stream URL and hands it to `hls.js`. If `BUFFER_CODECS` reports no audio track (the AC-3 signature — Chromium drops it silently rather than erroring), the source is swapped to the local ffmpeg proxy URL, which copies video untouched and transcodes audio to stereo AAC in fragmented MP4.

### Provider constraints (measured, not assumed)

These are facts about real Xtream panels that shape the code:

- **Concurrency cap.** Requests succeed reliably at ≤ 12 concurrent; roughly half return 503 at 25. The server negotiates HTTP/2, so Chromium multiplexes unlimited parallel requests over one connection and no browser-side throttle protects the app. Never fan out per-channel requests.
- **Bulk EPG works.** `xmltv.php?username&password` returns the full guide for ~13k channels in one request (~4 s). The XML arrives as a single line — stream-parse it, don't line-parse. This replaced a per-stream `player_api` fan-out that tripped the concurrency cap and left guide rows silently empty.
- **Empty guide rows are real.** Channels with an empty `epg_channel_id` genuinely have no guide data; that's data absence, not a fetch failure.
- Heavy API testing triggers provider-side rate limiting, which surfaces in the renderer as CORS-blocked errors and clears after a few minutes.

---

## Design

The design language is **Apple Liquid Glass**: the interface is a stack of translucent, frosted panes floating over a soft ambient gradient, rather than a flat panel-and-border admin layout.

### Why this direction

The app has one job — showing live video — and video is the loudest thing on screen. A flat opaque UI competes with it; a glass UI sits _over_ it and reads as part of the same surface. The product's stated differentiator is craft, so the interface aims to feel like a native macOS/Windows app rather than a web page in a window: no leaked browser chrome, no default HTML controls, custom-built equivalents anywhere the platform default would break the illusion.

Density and tone are **operate mode**, not marketing: this is a task surface (browse, guide, play), so legibility and restraint outrank flourish. The one place the system permits real personality is the glass material itself — specular top-edge highlights, soft ambient shadow, blur — applied systematically rather than as one-off decoration.

### The material

Three surface classes, all defined in [`src/renderer/src/styles/globals.css`](src/renderer/src/styles/globals.css):

- **`.glass-chrome`** — app chrome (the titlebar). Higher alpha, so it reads as a tint.
- **`.glass-panel`** — floating content surfaces (sidebar, player bar, popovers, pills). Lower alpha, plus the glass shadow and inset highlight.
- **`.glass-card`** — card-grid tiles: the panel look without `backdrop-filter`, since hundreds of blurred tiles over a plain gradient cost GPU for no visible effect.

Depth comes entirely from the material: blur + a 1px light border + an inset top highlight + one soft ambient shadow. There is no Material-style elevation ramp and **no hard directional shadow anywhere** — a crisp drop shadow immediately breaks the glass read.

### Why the EPG guide is flat, not glass

The guide (`GuideTable.tsx`) is a dense, opaque, Apple Music Songs-view-style table on purpose. `backdrop-filter` on an element _inside_ a scroll container never blurs that scroller's own scrolled content — only what's behind the whole scroller (verified in Chromium 142; `will-change` and `translateZ(0)` don't help) — so an earlier grid guide's glass sticky panes let program titles ghost through at any alpha. That guide was removed; don't reintroduce a glass sticky pane over scrolled content without solving that first (a blur underlay outside the scroller, not raised alpha).

### Color and type

- **One accent.** Apple system blue (`#007AFF` light / `#0A84FF` dark) is the only saturated hue. Reds are semantic-only: system red for destructive actions, a separate coral reserved exclusively for the EPG "now" line.
- **Neutral field.** Everything else is a near-monochrome stack of alpha layers (`surface-container-*`), not distinct hues.
- **No webfont.** The OS system stack only. Hierarchy comes from size and weight within one family — an operate-mode utility app doesn't need a display face.
- Tailwind v4 is CSS-variable based here: every token lives in the `@theme inline` block of `globals.css`. There is no `tailwind.config.js`. `THEME_COLORS` in `src/main/index.ts` mirrors those values for the Windows titlebar overlay and must stay in sync.

### Responsive system

Standard Tailwind viewport breakpoints (`sm`…`2xl`) are the app-wide system. The pattern: unprefixed classes are the floor, then `md:`/`lg:`/`xl:`/`2xl:` each step icon size, text size, padding, and gap — five meaningful sizes per element. Icons use `className="size-*"` rather than the `size={n}` prop so they can take breakpoint prefixes.

CSS container queries and JS-driven `ResizeObserver` + `transform: scale()` were both tried first (on the player controls) and rejected: one didn't react correctly in practice, the other added complexity for no gain. Plain breakpoints are confirmed working across the whole app.

The exception is structural pixel math — the EPG grid's `ROW_HEIGHT` / `CHANNEL_COL_WIDTH` and the sidebar/rail widths. Those drive layout calculations, not visual taste, and would need real JS media-query logic to scale safely.

### Shell layout

- **Titlebar** — a slim, distinct OS drag strip above the app page (Discord-style). The VS Code approach of merging app UI into the titlebar was explicitly rejected; no app buttons or branding go in the strip. Height constants are duplicated in `Layout.tsx` and `src/main/index.ts` and must move together.
- **Sidebar** — a standalone floating glass panel inset from every window edge (macOS System Settings style), not docked to the edge. It collapses to an icon-only rail with tooltips and a flyout for channel lists; its toggle lives inside the sidebar itself. There is no app header bar — theming moved to an Appearance card on the Settings page.
- **Icons** — lucide-react only. Heroicons was evaluated and rejected (shadcn/ui already depends on lucide, and lucide covers media icons Heroicons lacks).

### Player: deliberate omissions

The player uses fully custom controls; the native `controls` attribute is removed on purpose. Three things look like gaps but aren't:

- **No seek bar on live.** Live streams proxied through ffmpeg genuinely cannot be scrubbed (VOD has a real seek bar). A fake, non-functional bar was prototyped and rejected — an affordance that lies is worse than an absent one.
- **The quality/audio picker is not portaled.** Portals to `document.body` don't paint when the player container is fullscreened, so the picker renders inline. Fullscreen targets the player container rather than the `<video>` element so glass overlays survive.
- **Dolby detection uses `BUFFER_CODECS`, not the error event.** Chromium drops AC-3 silently; only E-AC-3 raises an error. Listening for errors alone would miss half the affected channels.

One scoped exception to tokenized color: `StreamPlayer.tsx`'s error and "Converting Dolby audio…" overlays hardcode `bg-black/80` / `text-white/80`. They sit directly on raw video with no glass tint beneath, so theme-flipping tokens would render dark ink on black in light mode. This applies only to full-bleed overlays over the video element — the control bar itself stays fully tokenized.

### Rejected approaches (don't re-litigate)

| Rejected                                     | Instead                                                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Material 3 / Stitch-generated look           | Liquid Glass, prototyped in-app (glass over live video can't be judged in static mockups) |
| Raising chrome alpha to stop EPG ghosting    | Blur underlays positioned outside the scroller                                            |
| Container queries / `ResizeObserver` scaling | Tailwind breakpoints                                                                      |
| Merged titlebar + header, docked sidebar     | Separate slim titlebar, floating inset sidebar                                            |
| Fake seek bar, native video controls         | No seek affordance at all                                                                 |
| Portaled player pickers                      | Inline rendering inside the player container                                              |
| A second icon library                        | lucide-react only                                                                         |

The full token-level specification lives in [`DESIGN.md`](DESIGN.md); product scope and principles are in [`PRODUCT.md`](PRODUCT.md).

---

## Conventions

### Dependency placement

`dependencies` must contain **only** packages imported by `src/main` or `src/preload`. Everything renderer-only belongs in `devDependencies` (`npm i -D`).

Vite fully bundles the renderer, while `externalizeDepsPlugin` makes main/preload load `dependencies` from `node_modules` and electron-builder packs all of `dependencies` into the installer. A renderer library placed in `dependencies` therefore ships twice and bloats the app. If you spot a misplaced one, move it and verify with `npm run build`.

### Agent guidance

[`CLAUDE.md`](CLAUDE.md) holds the working instructions for AI agents in this repo (design rules, provider facts, validation policy). `.claude/skills/verify/SKILL.md` documents the launch + CDP-drive recipe for exercising the app end-to-end.

---

## Known limitations

- **Installers are unsigned** — see [Signing](#signing) above.
- Synthetic clicks (`dispatchEvent(new MouseEvent('click'))`) create history entries without user activation, which Chromium's history-manipulation intervention marks skippable, so `history.back()` silently no-ops. This affects automated testing only; use real input events when driving navigation. Real users are unaffected.

---

## Recommended IDE setup

[VSCode](https://code.visualstudio.com/) with [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) and [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode).

---

## License and third-party notices

IPTV Desktop is released under the [MIT License](LICENSE).

Installers bundle a static build of [FFmpeg](https://ffmpeg.org) through the [`ffmpeg-static`](https://github.com/eugeneware/ffmpeg-static) package. That binary is licensed under the **GPL-3.0-or-later** (it includes libx264); the app runs it as a separate process and does not link against it. FFmpeg's source code is available from <https://ffmpeg.org/download.html>, and the exact build is documented at <https://github.com/eugeneware/ffmpeg-static>. On Linux the app prefers a system `ffmpeg` when one is installed.
