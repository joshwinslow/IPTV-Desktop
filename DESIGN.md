---
name: IPTV Desktop
description: An Apple Liquid Glass desktop IPTV client — translucent chrome over live video, not a flat admin-panel look.
colors:
  primary: "#007aff"
  primary-fill: "#0066d6"
  system-red: "#ff3b30"
  live-now-coral: "#ff453a"
  paper-bg: "#f0f2f7"
  ink: "#1d1d1f"
  muted-ink: "#565a66"
  outline: "rgba(20, 25, 45, 0.35)"
  outline-variant: "rgba(15, 20, 40, 0.1)"
  surface-container: "rgba(10, 15, 35, 0.05)"
  surface-container-high: "rgba(10, 15, 35, 0.07)"
  glass-chrome-bg: "rgba(248, 250, 255, 0.78)"
  glass-panel-bg: "rgba(252, 253, 255, 0.62)"
  glass-sheet-bg: "rgba(248, 249, 252, 0.92)"
  glass-border: "rgba(255, 255, 255, 0.55)"
  glass-highlight: "rgba(255, 255, 255, 0.65)"
  ambient-blue: "rgba(0, 122, 255, 0.1)"
  ambient-blue-dark: "rgba(10, 132, 255, 0.14)"
  ambient-indigo: "rgba(88, 86, 214, 0.09)"
  ambient-indigo-dark: "rgba(94, 92, 230, 0.12)"
  ambient-top: "#f4f6fb"
  ambient-bottom: "#eef0f6"
  ambient-top-dark: "#10121a"
  ambient-bottom-dark: "#0a0b10"
typography:
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  scale:
    grid-micro: "10px"
    grid-meta: "11px"
    grid-label: "12px"
    grid-title: "13px"
    body: "14px"
    ui-15: "15px"
    ui-16: "16px"
    ui-17: "17px"
    ui-18: "18px"
    ui-19: "19px"
    ui-20: "20px"
    ui-22: "22px"
    ui-24: "24px"
    ui-26: "26px"
    ui-28: "28px"
rounded:
  sm: "10px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  full: "9999px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#ffffff"
    rounded: "{rounded.md}"
    padding: "0 1rem"
    height: "2.25rem"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 1rem"
    height: "2.25rem"
  card:
    backgroundColor: "rgba(255, 255, 255, 0.72)"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "1.5rem"
---

# Design System: IPTV Desktop

## Overview

**Creative North Star: "Liquid Glass"**

The interface is a stack of translucent panes floating over an ambient, softly-gradiented backdrop — modeled on Apple's Liquid Glass language rather than a flat Material/admin-panel look. Chrome (titlebar, EPG sticky panes) and floating elements (sidebar, player bar, popovers, cards) are frosted, tinted glass, not opaque fills; every hover or panel reads as a translucent layer over whatever is behind it, including live video. The system is unapologetically native-feeling: no browser-chrome leakage, no default HTML controls, custom-built equivalents everywhere the platform default would break the illusion (the player's fully custom controls bar is the clearest example).

Density and tone lean toward **Operate mode**: this is a task surface (browse channels, watch a guide, play a stream), not a marketing surface, so restraint and legibility outrank expressive flourish. The one place the system allows itself real personality is the glass material itself — specular top-edge highlights, soft ambient shadows, blur — used consistently rather than as one-off decoration.

Confirmed rejections: no seek bar on the player (faked scrubbing was tried and rejected — live streams through the ffmpeg proxy genuinely can't be scrubbed); no portaled pickers (they don't paint in fullscreen); no VS Code-style merged titlebar+header (the titlebar is a distinct slim drag strip, Discord-style); no Material 3 / Stitch-generated look (tried first, replaced by Liquid Glass); no CSS container queries or JS-driven `ResizeObserver`/`scale()` sizing (tried for the player controls, replaced by plain Tailwind breakpoints).

**Key Characteristics:**
- Translucent glass surfaces over an ambient gradient backdrop, never opaque flat panels
- Apple system-blue accent, used sparingly against a near-monochrome neutral field
- System font stack — no custom display typeface, hierarchy comes from weight/size only
- Deliberate omissions over fake affordances (no fake seek bar, no portal-broken pickers)
- Five-step responsive scale (`sm`→`2xl`) driving icon/text/padding size, not layout structure

## Colors

A near-monochrome neutral field (translucent whites/blacks layered as alpha, not distinct hues) with one accent color used sparingly, plus one alert red reserved for destructive actions and a second, warmer red reserved only for the EPG's live "now" indicator.

### Primary
- **Apple System Blue** (`#007aff` light / `#0a84ff` dark): the only saturated color in the system. Accent, focus rings, primary buttons, active/selected states, sidebar active item. Every token has a dark-mode counterpart defined in `.dark` in `globals.css` — this file documents light-mode values as canonical; treat the dark values as the same role at adjusted lightness, not a separate palette.
- **Primary Ink** (`#0040dd` light / `#409cff` dark, `text-primary-ink`): System Blue for *text* on a primary tint (`bg-primary/12`–`/20`): the sidebar's active row, the update row, Settings' selected option, the selected season pill. Plain System Blue on that tint is 3.3:1 and fails AA; these are Apple's own increased-contrast systemBlue values (6.2:1 light, 5.7:1 dark). It's the same hue, so the One Accent Rule holds. Icon-only chips may stay `text-primary` (3:1 non-text minimum).

### Neutral
- **Paper Grey** (`#f0f2f7` bg / `#0d0e13` dark): app background, beneath the ambient gradient.
- **Ambient Backdrop** (`--ambient-bg`, on the non-scrolling app root via `.app-ambient`): a near-neutral vertical wash (`#f4f6fb` → `#eef0f6` light / `#10121a` → `#0a0b10` dark) with two faint corner glows: System Blue top-right (`rgba(0, 122, 255, 0.1)` / `rgba(10, 132, 255, 0.14)` dark) and System Indigo bottom-left (`rgba(88, 86, 214, 0.09)` / `rgba(94, 92, 230, 0.12)` dark). This is the only place indigo appears, always at ≤14% alpha as a light source *behind* the glass, never on a surface, control, or text; it does not break the One Accent Rule. Don't reuse these stops anywhere else.
- **Near-Black Ink** (`#1d1d1f` light / `#f2f3f7` dark): primary text.
- **Muted Ink** (`#565a66` light / `#a3a8b5` dark): secondary/label text.
- **Outline** (`rgba(20, 25, 45, 0.35)`): default border/divider strength.
- **Outline Variant** (`rgba(15, 20, 40, 0.1)`): faint dividers, card borders.
- **Surface Container** family (`surface-container-lowest` through `-highest`, `rgba(10, 15, 35, 0.03–0.1)` in light): stacked near-black alpha layers used for nested surface depth (e.g. hover states inside a card). Not distinct colors — a single hue at five opacity steps.

### Semantic
- **System Red** (`#ff3b30` light / `#ff453a` dark): destructive actions only (e.g. remove credentials).
- **Live Now Coral** (`#ff453a`, same in both themes): reserved exclusively for the EPG's "now" time-indicator line. Do not reuse for destructive actions or vice versa — they're deliberately distinct tokens (`--destructive` vs `--now-line`) even though the light-mode destructive value is close to it.

### Glass material
- **Chrome Glass** (`rgba(248, 250, 255, 0.78)` light / `rgba(16, 18, 26, 0.8)` dark): titlebar, EPG sticky panes. Higher alpha than panel glass — chrome needs to read as a tint, not let content ghost through legibly (raised from 0.55 for exactly this reason; see Named Rule below).
- **Panel Glass** (`rgba(252, 253, 255, 0.62)` light / `rgba(20, 22, 30, 0.55)` dark): floating sidebar, player bar, popovers, cards.
- **Glass Edge Highlight** (`rgba(255, 255, 255, 0.55)` border / `0.65` inset highlight): the specular top-edge line and border that sell the "glass" read; see Elevation & Depth.

### Video scrim exception (StreamPlayer only)

`StreamPlayer.tsx`'s error and "Converting Dolby audio…" overlays hardcode `bg-black/80` and `text-white/80` instead of `--foreground`/`--on-surface-variant`. This is deliberate, not drift: those overlays sit directly on raw video with no `.glass-panel`/`.glass-chrome` tint beneath them, so a theme-flipping token would render dark ink on black in light mode. The scrim is theme-invariant because the video behind it is theme-invariant. Don't extend this to any token-backed surface (the player control bar itself stays fully tokenized — see Player Controls below); this exception is scoped to full-bleed overlays painted directly over the video element.

### Named Rules
**The Tint-Not-Ghost Rule.** Glass chrome must read as an opaque-feeling tint, never let scrolled content legibly ghost through it. Chromium cannot blur an element's own scroll container, so this is solved architecturally (blur-only underlay strips positioned outside the scroller), never by raising alpha alone — alpha increases already hit a ceiling on the EPG header before the architectural fix.

**The One Accent Rule.** System Blue is the only saturated hue in the interface. Reds are semantic-only (destructive, live-now), never decorative.

## Typography

**Body/UI Font:** `-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif` — the OS-native system stack on every platform, no webfont.

**Character:** Deliberately invisible typography. There is no separate display/headline face — this is an Operate-mode utility app, not editorial or marketing, so hierarchy is carried by size and weight steps within one family, not by font pairing.

### Hierarchy
Hierarchy is expressed through literal pixel values (`text-[15px]`, not Tailwind's named `text-sm`/`text-lg`/etc. classes), stepped by the app-wide responsive breakpoint system — not a bespoke display/headline/title/body/label ramp. Base UI text sits at 13–15px depending on the element, stepping up per breakpoint (`md:`/`lg:`/`xl:`/`2xl:`) for icons, headings, and padding alongside it — exactly five sizes per element, unprefixed classes as the floor. Different elements pick their own five-value run from the shared 13–28px UI range depending on hierarchy level (e.g. a body row runs 13→17px, a page heading runs 20→28px) — there is no single global five-step ramp all elements share. See Layout for the breakpoint mechanics.

### Named Rules
**The Five-Size Rule.** Every sized element (icon, text, padding, gap) gets exactly five visual sizes: an unprefixed base plus `md:`/`lg:`/`xl:`/`2xl:` steps. No ad-hoc sixth size, no skipped step.

### Compact Data Grid scale (EPG only)

The EPG's virtualized program grid (`Guide.tsx`) is exempt from the Five-Size Rule for the same reason its `ROW_HEIGHT`/`CHANNEL_COL_WIDTH` constants are exempt from the Layout breakpoint system (see Layout below): the row height is a fixed 64px JS constant that three stacked text lines (title / description / start–end time) must fit inside without clipping, so the type sizes are load-bearing layout math, not visual-taste choices. This surface uses a second, fixed (non-breakpoint-responsive) scale instead: `grid-micro` (10px — channel-icon fallback initials, corner label), `grid-meta` (11px — program start/end time line), `grid-label` (12px — timeline hour labels, program description line), `grid-title` (13px — program title, channel name). Don't extend this scale to any other surface; a non-grid component needing a size in the 13–28px range uses the ordinary UI scale (`ui-15`…`ui-28` in the typography scale above) instead.

## Layout

Standard Tailwind viewport breakpoints (`sm`, `md`, `lg`, `xl`, `2xl`) are the app-wide responsive system — not CSS container queries, not JS-driven `ResizeObserver`/`scale()` sizing (both tried for the player controls and rejected). Unprefixed/base classes act as the `sm`-and-below floor; each breakpoint step up is a deliberate, matched size increase across icon size, text size, padding, and gap for that element.

**Exception:** structural, JS-computed pixel values that drive layout math rather than pure visual size are out of this system — the EPG grid's virtualized `ROW_HEIGHT`/`CHANNEL_COL_WIDTH` constants, and the sidebar/rail width constants. Those need real JS media-query logic, not CSS breakpoint classes, and should not be forced into the five-step pattern.

The sidebar is a standalone floating panel inset from every window edge (macOS System Settings style), not attached to the window edge; it collapses to an icon-only rail with a flyout for channel lists. The titlebar is a slim, separate drag strip above the app page, not merged with app chrome.

## Elevation & Depth

Hybrid: flat, opaque-feeling color fields for base content, with glass surfaces doing all the depth work via blur + a thin light border + an inset top highlight + a soft ambient shadow — never a hard drop shadow. No Material-style tonal elevation ramp; depth comes from the glass material stack, not from stepped surface darkness/lightness alone (the `surface-container-*` steps exist for internal nesting inside a surface, not for signaling elevation of the surface itself).

### Shadow Vocabulary
- **Glass Shadow** (`0 8px 32px rgba(15, 20, 40, 0.14)` light / `rgba(0, 0, 0, 0.45)` dark): the only shadow in the system, applied to every `.glass-panel` surface (sidebar, player bar, popovers), to `.glass-sheet` dialogs, and to `.glass-card` grid tiles. Soft and diffuse, ambient rather than directional.
- **Glass Highlight** (`inset 0 1px 0 0 rgba(255, 255, 255, 0.65)` light / `0.09` dark): a specular top-edge line on glass panels and horizontal glass bars, simulating a light catching a physical edge.

### Named Rules
**The No Hard Shadow Rule.** Nothing in the system uses a crisp, directional `box-shadow`. Depth reads through blur, translucency, and the specular top highlight — never a conventional drop shadow.

## Shapes

Rounded corners throughout, scaling from a `0.75rem` (12px) base radius: `sm` 10px, `md` 12px (default — buttons, inputs), `lg` 16px, `xl` 20px (cards), `2xl` 24px (larger floating panels). No sharp corners. Fully rounded (`full`, `rounded-full`) is reserved for capsule controls: icon-only buttons, the filter/sort pills, primary CTAs, the player bar's round buttons, and the scrollbar thumb. Never use it on cards or panels. Glass panels carry a 1px light border (`glass-border`) in addition to radius — the border is part of the material, not a generic outline.

## Components

### Buttons
- **Shape:** `rounded-md` (12px), default height `h-9` (2.25rem), `sm`/`lg` size variants at `h-8`/`h-10`.
- **Primary:** solid `primary` background, white text.
- **Outline/Secondary/Ghost:** transparent or faint background, border on outline variant, `hover:bg-accent` tint on interaction — standard shadcn/ui "new-york" variant set, not custom-restyled.
- **Hover/Focus:** `focus-visible:ring-ring/50` 3px ring; no custom glow or scale transform.

### Cards
- **Corner:** `rounded-xl` (20px).
- **Background:** `rgba(255, 255, 255, 0.72)` light / `rgba(255, 255, 255, 0.06)` dark — translucent, not opaque white/black.
- **Shadow:** none by default (cards are flat unless explicitly given `.glass-panel`, in which case they follow the Elevation section above).
- **Grid tiles** (category / favorite / channel-list cards) use `.glass-card`: `.glass-panel`'s tint, border, highlight and shadow without `backdrop-filter`. A grid can hold hundreds of tiles, each blur is its own compositing layer, and the only thing behind them is the smooth ambient gradient, where blur is visually a no-op. Anything floating over real content (video, text) still uses `.glass-panel`.

### Sidebar
- Standalone floating `.glass-panel` surface, inset from window edges, not a docked full-height bar. Collapses to icon rail with tooltips (expanded: labels; collapsed: flyout for nested lists). Toggle control lives inside the sidebar itself, not in a header.

### Titlebar
- `.glass-chrome` surface, a slim OS-style drag strip, visually and structurally separate from the app's own content — never merged with app branding/controls.

### Player Controls
- Fully custom-built (`PlayerControls.tsx`), Apple Music-style bar; the native `<video controls>` attribute is deliberately removed and never reintroduced. No seek bar (intentional — see Overview). Quality/audio picker renders inline in the player container, never portaled to `document.body`, so it survives container fullscreen.

### EPG Guide
- `GuideTable.tsx` is deliberately flat and opaque (`bg-background` sticky header and channel column), not glass — a dense Apple Music Songs-view-style table. Chromium cannot blur an element's own scroll container, so a glass sticky pane over live-scrolled content would need an outside-the-scroller blur underlay; the earlier grid guide that did this was removed (see CLAUDE.md).

## Do's and Don'ts

### Do:
- **Do** use `.glass-chrome` for app chrome (titlebar), `.glass-panel` for floating content surfaces (sidebar, player bar, popovers), `.glass-sheet` for dialogs, and `.glass-card` for card-grid tiles — they're different surfaces for a reason, not interchangeable.
- **Do** give dialogs `.glass-sheet` (the thick material: `--glass-sheet-bg`, 92% light / 90% dark, 40px blur) over an overlay that dims *and* blurs the page (`bg-black/35 backdrop-blur-[6px]`, in `ui/dialog.tsx`). `.glass-panel`'s 55–62% alpha reads as a tint on a pill, but across a dialog-sized surface the page behind ghosts through as blotches of poster colour — the Tint-Not-Ghost Rule (seen Dec 2026 on the Add category and Add Source dialogs).
- **Do** put white text only on `primary-fill` (`#0066d6` light / `#0071e3` dark: 5.4:1 / 4.7:1): buttons, the active segment, badges, the Play button. White on plain System Blue is 4.0:1 / 3.6:1 and fails WCAG AA at UI text sizes; `#007aff` stays for links, focus rings, tints and progress bars.
- **Do** keep System Blue (`#007aff` / `#0a84ff`) as the only saturated accent; express emphasis through the neutral alpha-layer scale (`surface-container-*`) instead of introducing new hues.
- **Do** apply the five-step responsive pattern (base + `md:`/`lg:`/`xl:`/`2xl:`) to icon size, text size, padding, and gap on every sized element.
- **Do** use the soft glass shadow + inset top highlight combination for all elevated glass surfaces; keep it as the system's only depth language.

### Don't:
- **Don't** use a hard, directional `box-shadow` anywhere — it breaks the glass material language.
- **Don't** raise `.glass-chrome` alpha to fight content ghosting through it inside a scroll container; that's an architectural problem (Chromium can't blur same-scroller content), solved with an outside-the-scroller blur underlay, not more opacity.
- **Don't** reintroduce CSS container queries or `ResizeObserver`/`transform: scale()` for responsive sizing — both were tried for the player controls and replaced by the Tailwind breakpoint system.
- **Don't** portal the quality/audio picker or any player overlay to `document.body` — portals don't paint when the player container is fullscreened.
- **Don't** add a seek bar, native video controls, or other affordance the live ffmpeg-proxied stream can't actually support.
- **Don't** merge the titlebar with app header content, or dock the sidebar to the window edge — both were explicitly tried and rejected in favor of the current floating-panel, separate-titlebar layout.
