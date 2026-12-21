# CLAUDE.md

Project-specific instructions for Claude Code when working in this repo.

## Project overview

Electron + React + TypeScript desktop IPTV client (Xtream-codes API). Stack: Electron 45, React 19, TanStack Router (file-based) + TanStack Query, Tailwind v4, shadcn/ui (new-york style), lucide-react icons, hls.js for playback.

- Tailwind v4 is CSS-variable based: all theme tokens live in `src/renderer/src/styles/globals.css` (`@theme inline` block). There is no tailwind.config.js.
- File-based routing auto-generates `src/renderer/src/routeTree.gen.ts` — never edit that file.
- Credentials are stored encrypted via Electron `safeStorage` in the main process (`src/main/credentialsStore.ts`) and fetched over IPC; the old plaintext localStorage keys (`iptv-desktop-server-url` etc.) exist only as a one-time migration path. With zero sources configured, `Layout` renders the blocking `FirstRunSetup` screen instead of the app shell; if loading sources over IPC fails, it shows a retryable error instead.
- The main process hosts services exposed over IPC: `epgService.ts` (bulk EPG, see panel section below) and `mediaProxy.ts` (localhost ffmpeg proxy — Dolby audio on live, and every non-MP4 container on VOD; see the VOD section).
- Scope: do not add account systems or search. **VOD (movies and series) is in scope** — it was out of scope for the original MVP, but is now being built out as a first-class part of the app (see the VOD section below).

## Design system (Liquid Glass)

The app uses an Apple Liquid Glass design language (replaced the earlier Material 3 / Stitch-generated look). Stitch was tried and rejected for redesign work — prototype directly in-app instead, because glass over live video can't be evaluated in static mockups.

- Three glass surface classes in globals.css: `.glass-chrome` (titlebar), `.glass-panel` (floating sidebar, player bar, popovers, pills), and `.glass-card` (card-grid tiles — same look minus `backdrop-filter`, since hundreds of blurred tiles over a plain gradient cost GPU for no visible effect); `.app-ambient` gradient backdrop on the Layout root.
- **The EPG guide (`GuideTable.tsx`) is deliberately flat/opaque, not glass** — a dense Apple Music Songs-view-style table, by design (see its own file comment). An earlier grid-style guide *did* use glass on its sticky header/channel-column panes, and hit a real Chromium limitation doing it — `backdrop-filter` on an element *inside* a scroll container never blurs that scroller's own scrolled content, only what's behind the whole scroller, so program titles ghosted legibly through the sticky panes at any alpha (verified empirically, July 2026, Chromium 142; `will-change`/`translateZ(0)` didn't fix it). That grid guide (and the Apple-Music-style floating-bar/video-modal view built alongside it) was removed entirely once the current table-style guide + inline resizable split player (`PlayerGuideSplit.tsx`) covered what each did well — so this is history, not a live workaround; don't reintroduce a glass sticky pane over live-scrolled content without solving that same problem again (an outside-the-scroller blur underlay, not raised alpha).
- Accent is Apple blue (#007AFF light / #0A84FF dark); system font stack.
- `THEME_COLORS` in `src/main/index.ts` must stay synced to the palette (the Windows titlebar overlay needs opaque colors).

### Titlebar

The OS titlebar is a distinct slim drag strip above the app page (Discord-style), NOT the app header merged into the titlebar (VS Code-style) — that approach was explicitly rejected. Don't move app UI (buttons, branding) into the titlebar strip or overlay OS controls onto app content. Keep the titlebar height constants in sync between `Layout.tsx` and `src/main/index.ts` if either changes.

### Sidebar

The sidebar is a standalone floating glass panel (macOS System Settings style) inset from every edge — don't reattach it to the window edges. It collapses to an icon-only rail (tooltips on the right, channel lists as a dropdown flyout); the toggle button (PanelLeftClose/PanelLeftOpen) lives at the top of the sidebar itself. There is no app header bar — it was removed with the hamburger/title, and the theme control moved to an Appearance card on the Settings page (Light/Dark/System; `nativeTheme` + Windows titlebar colors resolve via `shouldUseDarkColors` in main, renderer theme lives in `src/renderer/src/lib/theme.ts`).

### Icons

lucide-react only. Heroicons was considered and rejected (shadcn/ui already depends on lucide; lucide's catalog covers media icons Heroicons lacks). Don't introduce another icon library.

### Player

The player uses fully custom controls (`PlayerControls.tsx`, Apple Music-style bar) — the native `controls` attribute is deliberately removed. Intentional omissions, don't "fix" them:

- No seek bar **on live**: live scrubbing through the ffmpeg proxy is impossible; a fake one was rejected. This rule is live-only — `PlayerControls` takes an optional `timeline` prop that turns the middle of the bar into a real seek bar for VOD, where scrubbing is the whole point. Absent the prop, live behavior is exactly as before.
- The quality/audio picker is deliberately NOT portaled — portals to document.body don't paint when the player container is fullscreened. Fullscreen targets the player container (not the video) so glass overlays render in fullscreen.
- Dolby detection uses the hls.js `BUFFER_CODECS` event with no audio track, not the ERROR event — AC-3 is dropped silently by Chromium; only E-AC-3 errors.
- The same proxy also rescues HEVC video. Chromium has no software HEVC decoder — it only decodes through an OS decoder (VideoToolbox / Media Foundation), so **on Linux every HEVC channel is audio-only over a black frame** (verified Sept 2026: `MediaSource.isTypeSupported` returns false for `hvc1.*`/`hev1.*`). `proxyStreamUrl()` always sends `hevcok=0|1` (from `canDecodeVideo()`), and `buildArgs()` re-encodes HEVC to H.264 (libx264 veryfast; live adds `zerolatency` + 2s forced keyframes) instead of copying when the client can't decode it — measured ~2.8x realtime on 1080p60 with tone mapping, ~6x without. This applies to proxied VOD too. HEVC IPTV channels are usually Main 10 HDR, so HDR sources (PQ/HLG, detected by `parseProbe`) get a zscale/tonemap HDR→SDR pass, skipped if the ffmpeg build lacks zscale; without it the 8-bit conversion looks flat and grey. A live `hevc=1` hint with `hevcok=0` still probes (for HDR), deliberately.

### Guide (EPG)

One guide UI, not a selectable mode: `PlayerGuideSplit.tsx` is a resizable split pane (inline `StreamPlayer` on top, `GuideTable.tsx` below; drag the divider or use arrow keys to resize, collapsing to a grab bar past a threshold) with `GuideTable.tsx`'s dense, flat, Apple Music Songs-view-style table as the guide itself (sortable by clicking the Name header or the star/favorites column; `EpgOptions.tsx`'s sort dropdown covers Channel Number sorting, which has no column of its own). `StreamPlayer` supplies its own scoped control bar, confined to its own box — nothing here floats over the sidebar or the rest of the app.

This replaced two earlier, now-deleted views, kept alongside each other and this one for comparison before being cut once this one covered what each did well:
- A grid-style guide (`Guide.tsx`) — per-channel chip cards instead of a flat table, paired with the same resizable split pane. Its guide styling lost out to the table's.
- An Apple-Music-style table view (`StreamModal.tsx` + a persistent floating `PlayerControls` bar, no split pane) — the table styling this kept, but the floating bar had to fight the collapsible sidebar for horizontal space (tested `fixed`-to-viewport centering: it overlapped the sidebar outright; tested mirroring the sidebar's width as a symmetric inset on both the bar and the video modal: technically alignable, but not worth the added complexity once the split-pane approach made the whole floating-bar/modal shape unnecessary) and offered nothing useful with no stream selected.

Don't reintroduce a floating/`fixed`-to-viewport control bar or a chip-grid guide layout without a real reason — both were deliberately tried and removed, not merely unfinished.

### VOD (movies + series)

Three browse roots share the sidebar: **Live TV** (`/categories`), **Movies** (`/movies`), **Series** (`/series`). The sidebar item for live is labelled "Live TV", not "Categories" — all three are category-based, so the old label stopped distinguishing anything.

Shape, identical for movies and series: browse rows (`VodBrowsePage` + `PosterRow`) → full A–Z category grid (`PosterGridPage`, reached from a row heading or its "See all" tile) → detail page (`VodDetail`, plus `SeasonEpisodeList` for series) → `VodPlayer`. The detail view is a `?open=<id>` search param on the category route, mirroring live's existing `?openStream=`. Filtering is per-category and client-side (`FilterInput`) on the A–Z grid — there is still no library-wide search.

- **The landing page is streaming-service rows, not Live TV's category-card grid** (Sep 2026, modeled on Netflix/Hulu/Disney+). A live category leads to a guide; a VOD category leads to more posters, so showing some up front is the point. Order: Continue Watching (movies: per title; series: one poster per show, using the show's 2:3 cover) → pinned categories (newest pin first) → the rest in panel order. Hidden categories drop out and are restored from a "Hidden categories" disclosure at the bottom of the page. Empty categories get no row.
- **A row shows 20 titles, newest year first, then rating** (`lib/vodRows.ts` `sampleRow`). Panel order is effectively alphabetical and `added` is the panel's import time (a whole 28k library stamped within 30 minutes), so neither can pick what leads a row. Tiles are portrait posters because that's the only artwork the list endpoints reliably carry — landscape backdrops need a per-title `get_vod_info` for movies.
- **Every poster tile is the bare poster — no card, no title, year or rating** — in the rows and the A–Z grid alike (one shared `PosterTile`) (the key art carries the title, as on the streaming services; the name reaches screen readers via the link's `aria-label` and hover via `title`). Portrait for series too: series lists do carry landscape `backdrop_path`, but TMDB backdrops are textless cast/scene stills, so a caption-free landscape row can't be identified at a glance — compared side by side and rejected (Sep 2026). A started title gets a progress bar inset along the bottom of its poster and a faint "Continue Watching" caption under it, in every row. Only titles with no usable artwork show their name, inside the tile. The grid's filter box is how you find a specific title by name.
- **Artwork is requested at the displayed size** (`lib/tmdbImage.ts`): panel art is a fixed-size TMDB URL (the VOD test panel: every poster `w600_and_h900_bestv2`, ~115 KB), and TMDB serves other widths by swapping the path's size segment, so posters and backdrops get a `srcset` (posters w185–w780, backdrops w780/w1280). Non-TMDB URLs pass through untouched.
- **The detail page is a full-strength backdrop hero with the info over its lower left** (`VodDetail`), not a washed-out backdrop fading into the page — the old 25%-opacity-fade-halfway-down version was explicitly rejected. Left + bottom black scrims carry white text in both themes. A blurred blow-up of the poster sits underneath so the hero is never empty while a movie's backdrop (only available from `get_vod_info`) loads; a title with no backdrop keeps the blur and shows its poster beside the text.
- **Pin/hide lives in `vodCategoryPrefs.ts`, one store per kind** (`movie` / `series`), never keyed by bare `category_id` across kinds — see the namespace note under Known limitations.
- Deliberately not built (v1): a hero banner (series lists already carry `backdrop_path` ~98%, so a series hero would be cheap later; movies would need `get_vod_info` calls), a Recently Added row (see `added` above), and a category jump menu (row headings are the only way into a category).

- **API**: `vod-service.ts` (`get_vod_*`, `get_series*`). **The library is fetched in bulk** — `get_vod_streams` / `get_series` with no `category_id` return every title with its category, grouped client-side (`groupByCategory`, memoized per response). Measured on a 27.9k-movie / 8k-series panel: 9.8 MB in ~300 ms and 6.7 MB in ~120 ms, versus one request per category for the rows page against a panel that 503s past ~12 concurrent. The per-category grids (`getVodStreams(id)` / `getSeriesList(id)`) filter the same response, so they cost no request. Don't switch the rows page back to per-category fetches. `xtream-client.ts` holds the credential/URL/cache plumbing shared with live's `xtream-service.ts` — one TTL cache with in-flight dedup, keyed `sourceId:key`, invalidated through the existing `registerSourceMutationHandler`. Don't add a second cache.
- **`get_series_info` is the least consistent endpoint the panel serves**: `episodes` comes back keyed by season on most panels and as a bare array on others, `seasons` is sometimes missing, and `episode_num`/`season` are strings about half the time. All of that is normalized in `vod-service.ts`'s `normalizeSeriesInfo` — nothing downstream should branch on raw shapes.
- **Metadata comes from the panel, not a third party.** `titleMetadata.ts` is the single normalization seam (`TitleMetadata`); `VodDetail`/`PosterTile` read only that, never raw panel JSON. It absorbs the field-name drift (`releasedate`/`releaseDate`, `tmdb_id`/`tmdb`, `plot`/`description`, `cast`/`actors`) and treats `""`/`0`/`"n/a"` as absent. Many panels leave `year` empty and bake it into the name ("Title (2026)"); `splitTitleYear` strips a *trailing* `(YYYY)` into the year. **Every field but `title` is optional and the layout must survive all of them being missing** — operator-scraped metadata makes that a routine case, not an edge case. A TMDB enrichment layer was considered and deferred; if it's ever added it fills this same shape and belongs in the main process next to `epgService.ts` (disk cache, API key, rate limiting). IMDb has no public API — TMDB is the one to build.

#### Playback: why VOD needed a different player

Live is `/live/…/{id}.m3u8` → hls.js. VOD is a progressive file at `/movie/{u}/{p}/{id}.{ext}` (episodes: `/series/…`) — no manifest, no hls.js. `VodPlayer.tsx` is deliberately **not** a mode inside `StreamPlayer`: that component is live-specific end to end (hls.js config, live-edge buffering, exponential reconnect, `BUFFER_CODECS` Dolby detection). They share `PlayerControls` and `playerSettings`' session volume; nothing else.

- **Chromium cannot demux Matroska at all**, and Xtream libraries are heavily `.mkv`, so the proxy is the main path for much of the library rather than a Dolby edge case. `needsProxy()` in `lib/mediaProxy.ts` decides: `mp4`/`m4v`/`mov` with a non-Dolby audio codec plays direct, everything else is proxied. A failed direct attempt falls back and is remembered per URL (`proxiedUrls`), mirroring `StreamPlayer`'s `proxiedStreams`.
- **AC-3 inside an MP4 plays silently with no error event** — the same trap live hits. There's no hls.js on this path to raise `BUFFER_CODECS`, so `get_vod_info`'s ffprobe fields (`info.audio.codec_name`) are the only pre-playback detection available. That's why the detail call gates playback config.
- **Seeking a proxied title means restarting ffmpeg**, not byte-ranging: a fragmented-MP4 pipe has no Content-Length, reports `duration === Infinity`, and has no byte↔time map. `useVodTimeline.ts` presents one interface over both transports — `native` (real `currentTime` seeking) and `offset` (position = `seekBase + currentTime`, duration from metadata). `PlayerControls` never branches on transport. The seek is committed on pointer release, never per change event: each commit respawns ffmpeg.
- `mediaProxy.ts` gained `?t=` (start offset via `-ss` *before* `-i`, so output timestamps rebase to 0 — don't add `-copyts`; seeks also use `-noaccurate_seek` + `delay_moov` — without them a copied video's keyframe pre-roll desyncs transcoded audio by up to a GOP, because Chromium ignores the stretched first audio sample empty_moov falls back to), `?session=` (a new request kills that session's previous child, which is what stops scrubbing from piling up encoders), `?mode=vod`, and a `/probe` endpoint returning ffprobe'd codecs + duration. Its codec handling is deliberately conservative: an *unknown* codec is copied, matching long-standing live behavior, so a flaky probe can never silently turn a cheap remux into a full transcode.
- **VOD video transcodes are paced to playback speed** (`-readrate 1`, a 10s `-readrate_initial_burst`, `-readrate_catchup 1.5` when the build has it — FFmpeg 8+, not the bundled 7.0) and thread-capped at half the cores (floor 4). Unpaced, a file input has no natural pace: an HEVC→H.264 re-encode ran ~13 of 16 cores in bursts until Chromium's buffer filled, a 30°C CPU jump in 6s (measured Dec 2026, Linux). Remuxes and live are untouched. `-noaccurate_seek` stretches the burst by up to one GOP of pre-roll — harmless.
- **VOD video transcodes use a hardware H.264 encoder when one works** (`videoEncoder.ts`, Linux only — macOS/Windows decode HEVC natively, and the recipes are only verified on Linux). Detection at proxy start runs each candidate's real filter chain (`encoderTestArgs`) on one generated second: NVENC first (plus libplacebo/Vulkan GPU HDR tone mapping if that chain also passes), then VA-API per `/dev/dri/renderD*` (NVIDIA's node fails VA-API encode and is skipped by the test, not by name), then libx264. Frames are GPU-decoded *without* `-hwaccel_output_format`, so an unsupported codec silently falls back to CPU decode and one filter chain covers both. VA-API output is capped at 1920 wide — an iGPU did 4K60 at 0.65x real time, 1.45x scaled. VA-API HDR tone-maps on the CPU (`tonemap_vaapi`: "driver doesn't support HDR" on Mesa; the libplacebo→VA-API handoff fails). A hardware run's response headers wait for its first byte, so one that dies before output is retried on libx264 within the same request; after 3 consecutive failures hardware is dropped for the session. Measured per 20s of 1080p HEVC: libx264 35 CPU-s, NVENC 0.6, VA-API 0.5; HDR10 58 → 1.5 with libplacebo. Live HEVC re-encodes still use libx264 (follow-up).
- **The live path must keep its pre-VOD ffmpeg behavior** when `t`/`session`/`mode` are absent: video copied, audio *always* transcoded to stereo AAC. Live never copies audio even when the probe says `aac` — the renderer also proxies channels whose ADTS AAC Main (mp4a.40.1) MSE rejects, and copying that would reproduce the failure. When the renderer passes `hevc=1|0` (from hls.js `BUFFER_CODECS`), live skips the probe — except HEVC with `hevcok=0`, which probes for HDR before re-encoding. It's the highest-risk regression in this area — test a Dolby live channel after touching `mediaProxy.ts`.

#### Known limitations (deliberate, not unfinished)

- **VOD categories have no favorite star — pin-to-top covers that job.** `categoryFavorites.ts` keys by bare `category_id`, which is only unique *within* one of the panel's three category namespaces — live, VOD, and series all number from 1 — so it stays live-only. The kind-scoped `vodCategoryPrefs.ts` stores are where a VOD category favorite would go if one is ever wanted.
- The A–Z category grids sort by **Title / Newest / Top Rated** (`lib/vodSort.ts`, one remembered choice per kind, a `SortDropdown` pill next to the filter box). Each mode has one fixed direction — no asc/desc toggle — and titles missing the sort field go last. There is no "Recently added" / "Recently updated" mode: movies' `added` and series' `last_modified` are both the panel's import time on the VOD test panel (Sep 24 2026: 8,049 of 8,050 series stamped within 40 minutes of each other). Re-probe before building one.
- No subtitle support — the proxy drops subtitle streams (`-map` covers video + audio only).
- `PlayerControls` pulls hls.js into its chunk (it uses `Hls.Events` for the quality picker), so VOD routes load it too despite never using it. Extracting the picker into a lazily-imported child would fix it; not worth destabilizing the fullscreen-portal constraint for.

## Security and process model (Nov 2026 audit)

- **The window is locked to the app's own page** (`will-navigate` in `index.ts`), and every IPC channel goes through `src/main/ipcGuard.ts` (`handle` / `handleSync`), which rejects any sender frame that isn't the app page. Register new channels through those wrappers, never `ipcMain.handle` directly. `setWindowOpenHandler` only hands `http(s)` URLs to the OS browser.
- Only the `fullscreen` permission is granted. ffmpeg runs with `-protocol_whitelist http,https,tcp,tls,crypto` before every `-i`.
- `sources:save` is validated in main (`validateSources`). A blob that won't decrypt is copied to `credentials.enc.bak` before the app treats it as empty; secure storage being unavailable is an error, not "no sources".
- The log file is redacted (`logger.ts` `redact`): stream-path credentials and `username=`/`password=` values are masked. Route main-process errors through `logError`, not `console.error` (invisible in packaged builds).
- **Single-instance lock applies to packaged builds only** — dev is exempt because the verify workflow runs a second instance next to the user's.
- Stream URLs are built with `buildStreamUrl` (`xtream-client.ts`), which percent-encodes credentials. Every panel-derived query key lives under `['source', sourceId, …]` so the source mutation handler clears it.
- The guide's EPG query refetches hourly (`useEpgTimeline.ts`); each refetch is one IPC call served from main's 12h cache.
- **`safeStorage` uses the async API** (`isAsyncEncryptionAvailable`/`encryptStringAsync`/`decryptStringAsync`; the sync one is removed in Electron 46). Async decrypt reads blobs written by the old sync encrypt, but Electron doesn't document the reverse: a build from before this switch may not read a file saved after it, and old builds treat an unreadable blob as "no sources" and overwrite it. A `shouldReEncrypt` result triggers a re-save.

## Tests

`npm test` runs Vitest over pure logic only (no Electron, no DOM); CI runs typecheck, lint, tests and an `electron-vite build` on pushes to `main` and on PRs, and builds installers only on manual dispatch. Keep testable logic in Electron-/`window`-free modules: `src/main/ffmpegArgs.ts` (ffmpeg args + probe parsing — snapshot-tested, so a live-argument change shows up as a snapshot diff), `src/main/xmltv.ts` (XMLTV parsing), `src/renderer/src/api/vodNormalize.ts` (series/grouping normalization). Modules that read `localStorage` at import are tested with `vi.stubGlobal` + dynamic import; ones importing `electron` with `vi.mock('electron')`.

## Responsive design

Use Tailwind's standard viewport breakpoints (`sm`, `md`, `lg`, `xl`, `2xl`) as the app-wide responsive design system — not CSS container queries (`@container`/`cqh`) and not JS-driven sizing (`ResizeObserver` + `transform: scale()`). Those were tried first for the video player controls and either didn't react correctly in practice or added unneeded complexity; plain Tailwind breakpoints are the documented, reusable pattern (https://tailwindcss.com/docs/responsive-design) and are confirmed working across the player controls and a full app-wide sweep (sidebar, header, breadcrumbs, route pages, error screens).

Pattern: unprefixed/base Tailwind classes act as the `sm`-and-below floor (no separate "true base" tier below that). Then `md:`/`lg:`/`xl:`/`2xl:` each step up icon sizes, text sizes, padding, and gaps — exactly 5 meaningful visual sizes per element. lucide-react icons should use `className` with Tailwind `size-*` utilities (not the `size={n}` prop) so they can take breakpoint-prefixed classes.

Exception: don't apply this to structural/JS-computed pixel values that drive layout math rather than pure visual size — e.g. the EPG guide's virtualized `ROW_HEIGHT`/`NAME_COL_WIDTH` constants in `src/renderer/src/components/guide/GuideTable.tsx`, or the sidebar/rail width constants in `src/renderer/src/components/Layout.tsx`. Those would need real JS media-query logic to scale safely, not CSS breakpoint classes.

## Dependencies convention

`dependencies` in package.json must contain ONLY packages imported by `src/main` or `src/preload`. Everything renderer-only goes in `devDependencies` (install with `npm i -D`). The renderer is fully bundled by Vite, while `externalizeDepsPlugin` makes main/preload load `dependencies` from node_modules and electron-builder packages all of `dependencies` into the installer — so renderer libs in `dependencies` ship twice and bloat the app. If a misplaced dep is spotted, move it proactively and verify with `npm run build`.

## IPTV panel (primary test provider) measured behavior

Probed July 2026 — these are server-side facts, not code bugs:

- **Concurrency cap causes 503s**: player_api requests succeed reliably at ≤12 concurrent, but ~half return 503 at 25-at-once. The server negotiates HTTP/2, so Chromium multiplexes unlimited parallel requests over one connection — no browser-side 6-connection throttle protects the app.
- **Bulk EPG via `xmltv.php?username&password`** is supported: the full guide for all ~13k channels in one request (~87 MB raw, ~16 MB gzipped, ~4s download). The XML is a single line — stream-parse, don't line-parse. Titles are plain UTF-8 (the player_api EPG actions are base64). `src/main/epgService.ts` streams+parses this with a 12h in-memory cache, in-flight dedup, and stale-on-error. **Don't reintroduce per-stream player_api EPG fan-out** — that's what tripped the concurrency cap and made guide rows silently empty.
- `get_short_epg&stream_id&limit=N` works (base64-encoded) — fine for now/next only.
- Channels with an empty `epg_channel_id` genuinely have no guide data (verified against both endpoints) — empty guide rows are data absence, not a fetch failure.
- The provider rate-limits after heavy API testing (errors surface as CORS-blocked; recovers after a few minutes).
- The primary test panel's streams are single-rendition (separate SD/HD/FHD channels), so the quality picker rarely shows on this panel; test multi-quality behavior against the Mux test stream instead.

## Running and driving the app

The full launch + CDP-drive recipe (selectors, credential seeding, test creds) lives in `.claude/skills/verify/SKILL.md` — use that. Cross-cutting gotchas worth knowing everywhere:

- **`ELECTRON_RUN_AS_NODE=1` is set in Claude Code/VSCode environments** and makes Electron run as plain Node, crashing with `Cannot read properties of undefined (reading 'isPackaged')`. Always launch with `env -u ELECTRON_RUN_AS_NODE`.
- **Synthetic clicks break history testing**: navigating via `el.dispatchEvent(new MouseEvent('click'))` creates history entries without user activation, which Chromium's history-manipulation intervention marks skippable — `history.back()` silently no-ops even though `history.length` looks right. Real users are unaffected. When testing back/forward navigation, use real input (`page.mouse.click(x, y)`); synthetic clicks are fine otherwise. Diagnose with CDP `Page.getNavigationHistory`.
- The production build works locally: `npx electron-vite build`, then launch the Electron binary (`node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .`) with `--remote-debugging-port=9222` and/or `--inspect=9229` (main process). Launch the binary directly rather than via `node_modules/.bin/electron` when scripting — killing that wrapper leaves the real app running. Since Electron 42 the npm package no longer downloads its binary at install, so the `postinstall` script runs `install-electron` to fetch it — a fresh `npm install`/`npm ci` gets a working `dist/` with no extra step. If it's ever missing (e.g. installed with `--ignore-scripts`), `env -u ELECTRON_RUN_AS_NODE npx electron --version` fetches it (`npm run dev` does too). The router uses hash history, so `file://` loads resolve routes (a browser-history "Not Found" issue here was fixed). The prod renderer has its own `file://` localStorage origin, so favorites/lists/active source from dev don't carry over; credentials (main-process safeStorage) do.
- **macOS installs of CI builds** are unsigned, so clear the quarantine flag before first launch: `xattr -dr com.apple.quarantine "/Applications/IPTV Desktop.app"`. The workflow now ships a DMG; the old plain-zip artifact also needed `codesign --force --deep --sign - "/Applications/IPTV Desktop.app"` (zip mangled symlinks/signatures → dyld "different Team IDs" crash). A DMG install does not need that step: `xattr` alone was enough (verified Dec 2026, Apple Silicon, v0.1.1).

## App size

The installed app measures ~300MB (254MB Electron runtime, ~44MB ffmpeg-static on mac / ~77MB on Windows, ~2.3MB app code). This was analyzed in July 2026 and accepted as normal for Electron — **don't re-suggest size optimizations**. If size ever becomes a priority, the ranked levers are: a slim custom ffmpeg build, `compression: maximum`, `electronLanguages: ['en-US']`, and avoiding universal mac binaries.

## UI change validation

Don't proactively launch the app and validate UI/frontend changes with Playwright/browser automation. The user tests every change manually themselves regardless, so validating first is redundant. After making a UI change, report it as done and let the user test it — skip the "start the dev server and check it in a browser" step unless explicitly asked to validate.

### Impeccable audit after UI changes (required step)

After completing any UI/UX change, run `/impeccable audit` scoped to the changed surface(s) as a standard finishing step — the user should not have to ask. This is a code-level audit (no app launch), so it doesn't conflict with the no-browser-validation rule above. The workflow:

1. Run the audit on the files/components the change touched (not the whole app every time).
2. Fix every P0 and P1 finding, and P2 findings that are within the scope of the change. P3 polish items and out-of-scope findings get listed for the user, not auto-fixed.
3. Re-run the audit once after fixes to confirm the score; don't loop beyond that second pass.
4. Report the final Audit Health Score (x/20 + rating band) and any findings deliberately left unfixed in the completion summary.
