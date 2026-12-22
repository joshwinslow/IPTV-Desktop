# Plan: genre categories and trustworthy ratings for Movies and Series

Status: in progress (Dec 2026). Step 1 (fallback-mode genre categories) is
built: `src/renderer/src/api/vodGenres.ts`. Two changes from the text below,
made while building it:

- A title's key-free genres are the **union** of its panel genre field and its
  operator category's genre, not a first-match chain, so a series in the
  operator's "Comedy" whose genre field says "Drama" stays in Comedy too.
- Operator categories replaced by a genre still **resolve by id** (just not as
  browse rows), so Continue Watching entries and links that point at them keep
  opening. Genre rows take the place of the first operator category that stands
  for them; genres only the genre field names go after the last placed genre.

## The problem

Two things about the VOD browse experience are limited by what the panel sends:

1. **The Rating sort is dominated by noise.** Both bulk lists (`get_vod_streams`,
   `get_series`) carry `rating` as a whole number 1–10, which is TMDB's
   `vote_average` rounded, with no vote count. A title with one 10-star vote
   ties with *The Godfather*'s millions at the top. Measured on the active
   panel (110,435 movies, 31,038 series): ~1,600 movies and ~630 series are a
   perfect 10, and sorting the largest movie category by Rating opens with
   *Braindrainer* and *Cannibal Rollerbabes*. No sort logic fixes this. The
   missing input is the vote count.
2. **Categories are the operator's, one per title.** Each title has exactly
   one `category_id`. Genre categories are badly unbalanced (movies: Comedy
   20,431 vs Science Fiction 635), and a multi-genre title appears in only one
   of them. Series' "Sci-Fi & Fantasy" category holds 76 shows while 4,214
   series list that genre in their own metadata.

What each kind gives us today:

| | Genre in the bulk list | Vote count | `tmdb_id` in the bulk list |
|---|---|---|---|
| Series | yes, `genre` on 95% (TMDB TV genre names, comma-separated) | no | yes, 100% |
| Movies | no (only in per-title `get_vod_info`) | no | yes, 99.95% |

## Approach: two modes, the same for both kinds

Movies and series behave identically. Which mode applies depends only on
whether the user has given the app a working TMDB API key.

### TMDB mode: a valid key is set

The library splits into two groups, shown as **two tabs** on the Movies and
Series browse pages. Every title is in exactly one of them.

- **"Genres" tab: titles TMDB covers** (their `tmdb_id` is in the crawl table).
  TMDB is the only source here: categories are TMDB genres, a title appears
  under every genre TMDB gives it, and ratings are TMDB weighted ratings
  (Part 3). No operator categories appear on this tab.
- **"More from your provider" tab: every other title**, browsed exactly as
  today, by the operator's categories and sorted by panel rating, with the
  covered titles filtered out. That's titles below the crawl's vote cutoff,
  titles with no `tmdb_id` (~60 on the active panel), and ids TMDB doesn't
  know. It's the current implementation, minus whatever moved to "Genres".
- **No backfill for now** (option C, Part 1). The tabs are what make that
  acceptable: titles the crawl misses keep their operator categories instead of
  landing in one flat "Other" grid.
- The two groups never mix in a list, so the two rating scales never meet:
  "Genres" sorts by TMDB weighted rating, "More from your provider" by panel
  rating.

### Fallback mode: no key, or the key doesn't work

The app works fully, as it does today, with genre categories that need no key:

- **Categories: the operator's categories, plus key-free genre categories**,
  using this chain per title:
  1. the panel's own genre field, when the title has one (in practice only
     series, 95% of them)
  2. the operator category name, when it matches a genre ("Action",
     "Documentary", "Sci-Fi & Fantasy"…) via a small alias table
  3. otherwise only its operator category, exactly as today
- **Ratings: the panel's rating**, sorted exactly as today.

How key-free genre categories sit next to the operator's in this mode: the
genre categories replace operator categories whose name is a genre, and the
operator categories that aren't genres stay. That mirrors TMDB mode's genre
list as closely as the data allows, while keeping information only the
operator has.

### Switching between modes

The mode is decided by **whether the key is valid**, not by whether TMDB data
has finished loading.

- **Validation:** saving a key (or pressing Test) calls `/3/authentication`, one
  request that returns `success: true` for a valid key and `401` for an invalid
  one. Valid → **switch to TMDB mode immediately** and start the crawl. Invalid →
  stay in fallback mode, with the error shown on the Settings card only.
- **The first crawl (~1 minute):** until the first table arrives, the Movies and
  Series pages show a "Building categories from TMDB…" state with progress,
  rather than an empty "Genres" tab and an everything "More from your
  provider" tab.
- **Later launches:** a key that validated before, plus cached tables, means
  TMDB mode right away, with no wait. The key is re-validated in the
  background.
- **Network failure is not an invalid key.** If TMDB is unreachable (timeout,
  DNS, 5xx), the app stays in TMDB mode on the cached tables (stale-on-error).
  Only a `401` from TMDB, at validation or on any later request, drops the app
  to fallback mode and reports the key as invalid on the card. With no cache and
  no network, the "Building categories" state says TMDB is unreachable and
  offers to retry.
- Removing the key returns to fallback mode and clears the tables.
- Pin/hide preferences are kept separately per mode (genre ids live in their
  own namespace, see Part 2), so switching modes never loses either set.

## The TMDB API key

**Each user generates and provides their own key.** The app ships with no key;
nothing secret lives in the repo or the installer. Keys are free for
non-commercial use from themoviedb.org (Settings → API).

- Pasted into a TMDB card on the Settings page and stored encrypted in main
  via `safeStorage`, like source credentials. It never crosses IPC to the
  renderer; Settings only sends it *to* main (save / clear / test).
- **Optional, never required.** Nothing prompts for a key or blocks on one,
  and nothing outside the Settings card mentions it. An invalid key is
  reported only on that card.
- Every TMDB v3 endpoint, including `/discover`, needs the key (or the
  equivalent v4 read-access token).
- TMDB's terms require attribution: the TMDB logo and the notice "This product
  uses the TMDB API but is not endorsed or certified by TMDB", shown on the
  TMDB card.

---

## Part 1: The TMDB service (main process)

Lives in `src/main/tmdbService.ts`, next to `epgService.ts`, as CLAUDE.md
already prescribes for a TMDB layer: key, disk cache and rate limiting stay in
main. One implementation, parameterized by kind (`movie` | `tv`).

The service fills its table with a cheap **discover crawl** of the well-voted
titles. Library titles the crawl misses are shown on the "More from your
provider" tab rather than looked up one by one (see "Coverage" below).

### Pass 1: discover crawl

- `/discover/movie` and `/discover/tv`. **20 results per page**, `page=1…N`;
  the first response gives `total_pages` and `total_results`.
- **A query stops at 500 pages (10,000 results).** Split the crawl by
  release-date slices (`primary_release_date.gte/.lte` for movies,
  `first_air_date.gte/.lte` for TV): one slice per year, and a year still over
  10,000 results is split into months. Slice planning is pure logic in its own
  module, so it can be unit-tested.
- **Stable order within a slice:** `sort_by=vote_count.desc`. Popularity
  reshuffles daily and would duplicate or skip titles across pages mid-crawl;
  vote counts barely move over a few minutes.
- **Cutoff:** `vote_count.gte=50` (tunable, see the measurement step).
  `include_adult=false`; `include_video=false` for movies.
- **Keep per result:** `id → { genre_ids, vote_count, vote_average }`. Genre
  names come from `/genre/movie/list` and `/genre/tv/list` (one request each).

**Estimated cost (unverified until we have a key):** a few thousand requests
per kind, about a minute each.

### Coverage: titles the crawl misses (decided: option C)

**No per-title backfill for now.** Titles the crawl doesn't reach go on the
"More from your provider" tab, browsed by operator category. The options
considered were:

- (A) a per-title backfill (`/movie/{id}`, `/tv/{id}`, one request per uncovered
  title; tens of thousands the first time on this panel)
- (B) a deeper crawl with a lower vote cutoff (20 titles per request, but mostly
  titles not in the library)
- **(C) none: uncovered titles on the second tab (chosen)**
- (D) for series, the panel's `genre` field for uncovered titles

C costs nothing, and the second tab keeps those titles as browsable as they
are today. The measurement step still reports coverage. If too much of the
library ends up on the second tab, A or B can be added later: either one only
moves titles from "More from your provider" to "Genres", so nothing else
changes.

### Rate limiting

A single token bucket shared by both kinds: ~30–35 requests/s (TMDB's
documented ceiling is "around 40/s", per IP). At most ~10 connections at once. On `429`, honor
`Retry-After`.

### Cache and refresh

- Written to `userData/tmdb-movie.json` / `tmdb-tv.json` with
  `writeFileAtomic`: the table, a crawl timestamp, and the cutoff used.
- **The crawl refreshes weekly** in the background; vote counts and genres
  move slowly. Stale-on-error: a failed refresh keeps serving the last good
  table, the same rule as `epgService`.
- One crawl at a time per kind (in-flight dedup); app start never blocks on it.
- Changing or removing the key clears the tables.

### ID namespaces

TMDB movie ids and TV ids are separate number spaces (`/movie/{id}` vs
`/tv/{id}`), so the tables are kept per kind and a movie's `tmdb_id` is only
ever looked up in the movie table. This mirrors the existing rule that panel
category ids are only unique within one kind.

### IPC

All channels registered through `ipcGuard`'s `handle`.

- `tmdb:getTable(kind)` → the whole table for that kind. Roughly 1–2 MB per
  kind at this library's size, sent once and cached in the renderer.
- `tmdb:status` → `{ hasKey, keyValid, lastCrawl, crawling, crawlProgress }`
  for the Settings card, the mode switch and the "Building categories" state.
- A change notification when a crawl finishes, so the renderer re-groups once
  without polling.

### Settings card

Paste key, Test (one `/3/authentication` request), Clear, crawl last updated,
coverage ("41,200 of 110,435 movies have TMDB genres"), "Refresh now", and the
required attribution.

### First step once a key exists: measure

Before building the full service, run a throwaway script (a few dozen
requests) to answer the open numbers, for both kinds:

1. How many TMDB titles clear `vote_count ≥ 50`, i.e. the real crawl size?
2. What share of *this* library's `tmdb_id`s does that cover, i.e. how the
   library splits between the two tabs?
3. Do any years exceed 10,000 results at that cutoff (month slicing needed)?

---

## Part 2: Genre categories (both kinds, both modes)

### Resolving genres

A pure function `resolveGenres(title, kind, mode, tmdbTable,
operatorCategoryName)` returns TMDB-style genre names:

- **TMDB mode:** the title's `genre_ids` from the table, mapped to names. No
  entry (or no `tmdb_id`) → not a "Genres" title; it goes to the "More from
  your provider" tab.
- **Fallback mode:** the key-free chain (panel genre field → operator category
  name match → none).

Lives in a renderer module with no Electron or `window` dependency (testable).

- **Panel genre parsing: split on commas only.** TMDB's TV genre names contain
  `&` ("Sci-Fi & Fantasy", "Action & Adventure", "War & Politics"); splitting
  on `&` or `/` breaks them apart. Trim, normalize case, drop empties.
  `titleMetadata.ts` already has `list()` for the detail view; reuse or tighten
  it.
- `tmdb_id` needs adding to the `VodStream` type (it's already sent; we just
  don't declare it). Series summaries carry it too.
- TMDB's movie and TV genre lists differ ("Science Fiction" vs
  "Sci-Fi & Fantasy", "Action" vs "Action & Adventure"); each kind uses its own
  list, never merged. The panel's series `genre` field already uses TMDB's TV
  names.

### Grouping

- `groupByGenre(titles, resolve) → Map<genreKey, T[]>` next to
  `groupByCategory` in `vodNormalize.ts`, memoized per response array + mode +
  table version (`WeakMap`). A title appears under every genre it resolves to.
- **Genre categories get their own id namespace**, e.g. `genre:Drama`, so they can never collide with panel `category_id`s in routes
  or in the `vodCategoryPrefs` stores (which key by string, so pin/hide work
  unchanged).

### Browse UI

- **TMDB mode:** two tabs at the top of the Movies and Series browse pages.
  - **"Genres"** (default): Continue Watching, then TMDB genre categories.
  - **"More from your provider"**: today's operator-category rows, each
    category filtered to titles not on the "Genres" tab. Categories left empty
    by the filter drop out, the same as empty categories today.
  - **Continue Watching appears on "Genres" only, but includes titles from both
    groups**: what you're watching shouldn't depend on TMDB coverage.
  - **The second tab hides itself when it would be empty** (every title
    covered), so a fully covered library looks like a single genre view.
  - **The tab lives in the URL** (`?tab=genres` / `?tab=provider` on `/movies`
    and `/series`), so back and the breadcrumbs return to the tab you were on.
  - **Pin/hide stay per tab:** genre ids on "Genres", the existing
    operator-category prefs on "More from your provider".
- **Fallback mode:** key-free genre categories in place of operator categories
  whose name is a genre, plus the operator categories that aren't genres.
  An operator category whose name doesn't match an alias is kept, so a wrong
  alias only shows an extra row; nothing is hidden.
- In both modes the routes stay `/movies/$categoryId` and
  `/series/$categoryId`, with `genre:…` ids resolved against the genre map
  instead of the panel's category list. Breadcrumbs, the A–Z grid, sort and
  filter work unchanged.

**Later addition (TMDB mode): more categories, including user-defined ones.**
TMDB mode drops the operator's non-genre categories (accepted). Later, we can
add categories built from TMDB data, with the user choosing which to show.
A category is a saved discover filter matched against the library: genre
combinations ("Sci-Fi + Horror"), original language (Korean, Hindi, Japanese),
decade, a rating floor, or streaming provider (Netflix, Prime; region-specific).
Built-in presets can recreate the most useful lost operator categories; a
category editor lets the user define their own. Replays and sub-vs-dub can't
be rebuilt this way; they exist only in the operator's data.

---

## Part 3: Ratings (both kinds)

**TMDB mode** sorts by a **weighted rating** (IMDb-style Bayesian average):

    WR = (v / (v + m)) · R + (m / (v + m)) · C

- `R` = TMDB `vote_average` (decimal, not the panel's rounded integer)
- `v` = `vote_count`
- `m` = the confidence threshold (start at the crawl cutoff, 50)
- `C` = the mean `vote_average` across that kind's table

A title with few votes is pulled toward the mean, so a 10 from three votes
lands near `C` and well-voted favorites rise to the top.

- Applies to the A–Z grid's Rating sort (`vodSort.ts`) and the row sampler's
  rating tie-break (`vodRows.ts`).
- **The "More from your provider" tab and fallback mode** sort by the panel
  rating, exactly as today. Those lists hold no TMDB-covered titles, so the two
  scales never mix.
- The detail page can show the decimal TMDB rating and vote count in TMDB mode
  (optional, small).

---

## Order of work

1. **Genre resolution + grouping + browse UI in fallback mode** (Part 2), both
   kinds. Needs no key: series get real genre categories from the panel field,
   movies from the operator-name mapping. Shippable alone, and it builds the
   pipeline TMDB mode plugs into.
2. **Key + Settings card + measurement script** (Part 1, first step).
3. **TMDB service: crawl, cache, IPC** for both kinds (Part 1).
4. **TMDB mode: the mode switch, the two tabs, weighted rating** (Parts 2–3).
5. **Later, if coverage is too low:** a backfill or deeper crawl (option A/B).

## Testing

Pure, Electron-free modules, per the repo's test convention:

- `resolveGenres` in both modes, for both kinds, including titles with no
  table entry or no `tmdb_id`.
- The tab split: every title in exactly one tab; operator categories on the
  second tab filtered to uncovered titles, empty ones dropped.
- Panel genre parsing (comma-only split, `&` names intact).
- `groupByGenre` (multi-genre membership, memoization per mode/table version).
- Operator-category ↔ genre alias matching (fallback mode).
- Crawl slice planning (year → month split at the 10k cap).
- Weighted rating, including no-entry titles.

`tmdbService.ts` itself is tested with `vi.mock('electron')`, using a fake
fetch that returns paged discover responses, a `401`, and a `429` with
`Retry-After`.

## Docs

Update CLAUDE.md's VOD section once this lands: the metadata bullet (TMDB is
no longer "considered and deferred"), the two modes and what triggers each,
the Known limitations note on Rating sort, and the categories description.
