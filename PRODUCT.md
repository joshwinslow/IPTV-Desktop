# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary user is the developer (Josh Winslow), using the app for personal daily viewing against his own Xtream Codes IPTV subscription. Currently single-user with no account system. The repository may be open-sourced later so others can build/run it for their own personal use, but that is not a current design driver — no multi-tenant, account, or user-management surface is planned.

## Product Purpose

A desktop IPTV client for Xtream Codes providers: live channel browsing, an EPG (electronic program guide), and HLS playback, including Dolby (AC-3/E-AC-3) audio via a local ffmpeg proxy (Chromium can't decode those codecs natively). It exists to give a clean, reliable, native-feeling desktop viewing experience for an existing IPTV subscription.

## Positioning

No specific competitor benchmark (Tivimate, IPTV Smarters, etc. are not targets to beat). The differentiator is craft: a genuinely native-feeling Electron/React app with a deliberate Apple Liquid Glass design language, versus the utilitarian look typical of most Xtream clients.

## Operating Context

Cross-platform desktop app (Windows/Mac/Linux via electron-builder), driven against a real, live Xtream Codes provider (currently provider.example in testing) — not a mock backend. The provider has a measured concurrency cap (~12 concurrent requests, 503s above that) and rate-limits under heavy testing, which constrains how the UI is allowed to fetch data (see Capabilities below).

## Capabilities and Constraints

- Live channel browsing, EPG guide (bulk `xmltv.php` fetch for all channels, 12h in-memory cache, stale-on-error), HLS live playback via hls.js, Dolby audio decode via a local ffmpeg proxy.
- Credentials entered once in Settings, stored encrypted via Electron `safeStorage`.
- VOD (movies and series) — out of scope for the original MVP, now in scope and being built: browse rows, per-category poster grids, detail pages, and progressive playback through the ffmpeg proxy.
- Scope still excludes: account systems and search.
- One Xtream provider connection at a time.
- Provider API constraint: no per-channel/per-item request fan-out (e.g. no per-stream EPG calls) — bulk endpoints only, to stay under the concurrency cap.

## Brand Commitments

App name: "IPTV Desktop". No logo or marketing assets. Design language is the established "Apple Liquid Glass" system (glass-chrome / glass-panel / glass-blur surfaces, Apple-blue accent, system font stack) — an intentional, already-set visual direction, not open for casual redirection.

## Evidence on Hand

No testimonials, case studies, or marketing assets — not applicable, this isn't a marketed product. Real backend evidence: measured provider.example Xtream provider behavior (concurrency limits, EPG endpoint quirks) is documented in the project's engineering notes and should be treated as fact, not assumption.

## Product Principles

- Native-feeling over web-feeling: custom player controls, no leaked browser chrome, deliberate glass/motion treatment.
- Personal daily-use reliability over feature breadth: don't build what the current single user doesn't need (accounts and search are explicitly out of scope; VOD was too, originally, and is now in scope).
- Respect the provider API's real limits over naive convenience — bulk fetches, not per-item fan-out.
- Possible future open-source contributors are a consideration, not a current design driver.

## Accessibility & Inclusion

No accessibility requirement beyond standard desktop app defaults (no screen-reader, high-contrast, or keyboard-only mandate currently).
