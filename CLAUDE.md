# CLAUDE.md

Project-specific instructions for Claude Code when working in this repo.

## Responsive design

Use Tailwind's standard viewport breakpoints (`sm`, `md`, `lg`, `xl`, `2xl`) as the app-wide responsive design system — not CSS container queries (`@container`/`cqh`) and not JS-driven sizing (`ResizeObserver` + `transform: scale()`). Those were tried first for the video player controls and either didn't react correctly in practice or added unneeded complexity; plain Tailwind breakpoints are the documented, reusable pattern (https://tailwindcss.com/docs/responsive-design) and are confirmed working across the player controls and a full app-wide sweep (sidebar, header, breadcrumbs, route pages, error screens).

Pattern: unprefixed/base Tailwind classes act as the `sm`-and-below floor (no separate "true base" tier below that). Then `md:`/`lg:`/`xl:`/`2xl:` each step up icon sizes, text sizes, padding, and gaps — exactly 5 meaningful visual sizes per element. lucide-react icons should use `className` with Tailwind `size-*` utilities (not the `size={n}` prop) so they can take breakpoint-prefixed classes.

Exception: don't apply this to structural/JS-computed pixel values that drive layout math rather than pure visual size — e.g. the EPG grid's virtualized `ROW_HEIGHT`/`CHANNEL_COL_WIDTH` constants in `src/renderer/src/components/guide/Guide.tsx`, or the sidebar width/header height constants in `src/renderer/src/components/Layout.tsx`. Those would need real JS media-query logic to scale safely, not CSS breakpoint classes.

## UI change validation

Don't proactively launch the app and validate UI/frontend changes with Playwright/browser automation. The user tests every change manually themselves regardless, so validating first is redundant. After making a UI change, report it as done and let the user test it — skip the "start the dev server and check it in a browser" step unless explicitly asked to validate.
