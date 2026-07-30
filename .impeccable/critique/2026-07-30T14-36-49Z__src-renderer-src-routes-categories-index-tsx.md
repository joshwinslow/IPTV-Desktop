---
target: Category Favorites feature (CategoryCard.tsx, categories/index.tsx, favorites.tsx, categoryFavorites.ts)
total_score: 28
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 1
timestamp: 2026-07-30T14-36-49Z
slug: src-renderer-src-routes-categories-index-tsx
---
Method: dual-agent (A: ab573b5700a0f1436 · B: afe9c32f74b72a044)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | Instant reactive badge/list updates; no toast, but matches existing precedent |
| 2 | Match Between System and Real World | 4 | Star = favorite is already an established metaphor in this app |
| 3 | User Control and Freedom | 4 | Fully reversible, no unnecessary confirmation |
| 4 | Consistency and Standards | 1 | Card shares its exact class string with plain-nav cards (Home's `ViewFavoritesCard`/`FavoriteCard`) that have no context menu, while diverging from Guide.tsx's row — the one sibling that already solved this exact "hidden right-click" signaling problem |
| 5 | Error Prevention | 3 | Matches convention; unguarded `localStorage.setItem` in `persist()` is inherited, not new |
| 6 | Recognition Rather Than Recall | 2 | Only teaching surface is the /favorites empty state, gated behind zero total favorites |
| 7 | Flexibility and Efficiency of Use | 2 | Right-click has no visible/keyboard-discoverable equivalent affordance |
| 8 | Aesthetic and Minimalist Design | 4 | Clean, no clutter added |
| 9 | Error Recovery | 2 | No error states exist; the unguarded setItem case would surface as an unhandled exception |
| 10 | Help and Documentation | 3 | Empty-state copy correctly extended to mention categories, but positioned too late to serve as first discovery |
| **Total** | | **28/40** | **Good** |

## Design Specificity Verdict

**LLM assessment:** Design-system-fluent, not generic. `CategoryCard.tsx` explicitly cites DESIGN.md's One Accent Rule and the Home page's `ViewFavoritesCard` precedent for its icon-chip treatment; the store, menu wording, and icon states are faithful structural clones of the working `favorites.ts`/Guide.tsx pattern. But the transplant copied the *semantics* (menu, icon states, badge) without the *affordance layer* Guide.tsx pairs with it (`cursor-context-menu`, `tabIndex`, `aria-haspopup="menu"`, explicit focus ring) — an incomplete port, not a deliberate simplification.

**Deterministic scan:** `detect.mjs` returned zero findings (`[]`, exit 0) on all four feature files — confirmed genuine via a sanity-check injection, not a no-op. No false positives to report. Technical scan found: touch targets clear 44px at every breakpoint (pass); the Five-Size Rule is applied correctly on most sized elements but violated on the favorited-star badge (`size={14}` prop, zero breakpoint steps — also violates the project's own CLAUDE.md rule that lucide icons must use `size-*` className, not the `size` prop); ARIA/keyboard primitives (Radix ContextMenu, real `<a>` via Link) are used correctly with no non-semantic click-handler bypass; the `sr-only`/`aria-hidden` pairing added this session for the favorited badge is correctly implemented.

**Visual overlays:** Not run — no browser automation was used for this critique, per this project's CLAUDE.md instruction against launching the app for routine validation. All findings are from static source review.

## Overall Impression

The feature is a faithful, well-executed clone of the existing channel-favorites system at the data and interaction-semantics layer, but it dropped the one piece of Guide.tsx's design that made right-click actually discoverable: the cursor, ARIA, and focus signaling that says "this element has more than one action." On a full-bleed grid card that's visually identical to plain navigation tiles elsewhere in the app, that gap turns a real feature into one only habit-carryover users will ever find.

## What's Working

1. **Faithful semantic reuse** — store shape, menu wording, icon states, and card idiom are all pulled from proven precedent rather than reinvented.
2. **Correct real-time reactivity** — both /categories and the new /favorites section read the same `useSyncExternalStore` hook, so toggling in one place updates the other instantly with no stale-cache problem.
3. **Empty-state copy was updated in place** rather than duplicated or left channel-only, keeping one canonical "how do I favorite things" message.

## Priority Issues

**[P1] Right-click-to-favorite has zero passive discoverability on the category grid**
*Why it matters:* `CategoryCard.tsx`'s `<Link>` uses the identical `cursor-pointer`/no-ARIA/no-focus-ring treatment as Home's plain-nav cards, while Guide.tsx's channel row — the exact sibling feature this was modeled on — pairs its context menu with `cursor-context-menu`, `aria-haspopup="menu"`, `tabIndex`, and a visible focus ring. A screen-reader user tabbing to a card hears only "CategoryName, link," with no signal a menu exists. A sighted mouse user gets no cursor hint either. The only realistic discovery path is habit-carryover from having already favorited a channel.
*Fix:* Add `cursor-context-menu`, `aria-haspopup="menu"`, and a `focus-visible` ring to the `<Link>` in `CategoryCard.tsx` (~line 79) — the same three attributes Guide.tsx already validated for this exact interaction pattern.
*Suggested command:* `/impeccable harden`

**[P2] Category-name `<span>` is missing `flex-1 min-w-0`, risking text overflow past the card boundary and star-badge overlap**
*Why it matters:* `CategoryCard.tsx` line 84's name span has no `min-w-0`, unlike Guide.tsx's directly analogous span which does. A flex child's default `min-width: auto` can force the row wider than its grid track for a long, unbreakable category name — overflowing the `rounded-2xl` card instead of wrapping. The `Star` badge (`absolute top-2 right-2`) also has no reserved space, so a two-line-wrapping favorited name has no guarantee against running under it.
*Fix:* Add `flex-1 min-w-0` to the name span, matching Guide.tsx's pattern exactly.
*Suggested command:* `/impeccable harden`

**[P2] Favorited-star badge violates the Five-Size Rule and the project's own icon-sizing convention**
*Why it matters:* `CategoryCard.tsx` (and pre-existing Guide.tsx) use `<Star size={14} .../>` — a numeric prop with zero breakpoint steps, at odds with both DESIGN.md's "Do apply the five-step responsive pattern... to icon size... on every sized element" and CLAUDE.md's explicit instruction that lucide icons use `className` with `size-*` utilities, not the `size={n}` prop, specifically so they can take breakpoint prefixes.
*Fix:* Replace `size={14}` with a `size-3.5 md:size-4...` className run (or the nearest five-step equivalent) on both the new `CategoryCard.tsx` badge and the pre-existing Guide.tsx one for consistency.
*Suggested command:* `/impeccable harden`

**[P3] No first-encounter teaching moment lives on the /categories page itself**
*Why it matters:* The only in-product hint that categories are favoritable is the /favorites empty state, gated behind having zero favorites of *either* kind. A user who favorited a channel first (likely, since that feature predates this one) will never see that hint and may never discover categories are favoritable at all.
*Fix:* Consider a one-line hint on the /categories page description, or defer until P1 (the structural affordance fix) ships — that alone may be sufficient signal.
*Suggested command:* `/impeccable onboard`

**[P3] Unguarded `localStorage.setItem` in `categoryFavorites.ts`'s `persist()`**
*Why it matters:* `load()` guards its read with try/catch and degrades to `[]`; `persist()`'s `setItem` call has no equivalent guard, so a quota/storage failure throws uncaught during a menu-click handler with no user-facing message. Inherited unchanged from `favorites.ts`'s identical pattern — not a new regression, low real-world likelihood given Electron's storage limits, but cheap to fix consistently on both files if ever touched.
*Suggested command:* `/impeccable harden`

## Persona Red Flags

**Alex (Power User):** Will likely stumble onto the right-click gesture by habit, but has no confirmation a menu exists until he tries it, and no keyboard shortcut/hotkey to toggle favorite state on a focused card — something he'd expect from prior TiviMate/IPTV-Smarters-style app experience. No way to reorder favorited categories once added (pre-existing gap shared with channel favorites, but Alex is exactly the persona who'd notice).

**Sam (Accessibility-Dependent User):** Tabbing to a card, a screen reader announces only "CategoryName, link" — zero AT-level signal a context menu exists, unlike Guide.tsx's deliberate `aria-haspopup="menu"`. The menu is likely mechanically reachable via Shift+F10/Menu key (Chromium fires `contextmenu` on a focused native `<a>`, and Radix's trigger listens for it), but reachability without any advertised affordance is close to useless for someone who can't visually explore by right-clicking speculatively. No visible focus-ring differentiation compounds this — Sam gets only the bare browser default outline, communicating nothing about a secondary menu.

## Minor Observations

- `categories/index.tsx:47` (no-results text) and the pending-state strings in both `categories/index.tsx:82` and `favorites.tsx:134` only apply 1-2 of the mandated five breakpoint steps — pre-existing gaps in the touched files, not introduced by this feature.
- The raw `rgba()` box-shadow on the "Browse Live TV" button (`favorites.tsx:26`) and the hardcoded `yellow-400` favorited-star color are both exact copies of pre-existing app-wide idioms (confirmed via grep against `lists/$listId.tsx`, `NoCredentials.tsx`, `settings.tsx`, and Guide.tsx) — not new deviations.
- The synthetic `Category` object built for favorited categories in `favorites.tsx` (`{ category_id, category_name }`) only populates two fields — fine today, worth a type check if `Category` ever grows required fields.

## Questions to Consider

1. Guide.tsx already solved "how do we signal a hidden right-click menu on an item that also looks clickable" with `cursor-context-menu` + `aria-haspopup` + a focus ring — was omitting that from `CategoryCard.tsx` a conscious tradeoff ("cards are different from rows"), or just missed in the port?
2. The same `glass-panel hover:-translate-y-0.5 ... cursor-pointer` class string now silently means three different interaction contracts across the app (pure-nav, nav+hidden-menu, and the Guide.tsx row's differently-signaled version). Worth formalizing this template's contract in DESIGN.md before a fourth variant makes the ambiguity worse?
3. What's the actual expected discovery path for a user who already has channel favorites but has never right-clicked a category — is silent non-adoption of half the feature acceptable, or does /categories need its own hint?
