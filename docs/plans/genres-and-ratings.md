# Plan: genre categories and trustworthy ratings for Movies and Series

Status: proposed (Dec 2026). Not started.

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

## Approach: one pipeline for both kinds

Movies and series take **the same path**: a TMDB discover crawl per kind
(`/discover/movie`, `/discover/tv`) supplies genres *and* vote counts, joined
to our titles by `tmdb_id`. Both kinds need the crawl for ratings anyway, and
using it for genres too keeps the two kinds consistent in code and behavior.

The crawl only reaches well-voted titles, so genres resolve through one shared
fallback chain, applied identically to both kinds:

1. **TMDB `genre_ids`** from the crawl table
2. **The panel's own genre field**, when the title has one. In practice only
   series do (95% of them), so obscure shows the crawl misses keep full
   multi-genre coverage. For movies this step is a no-op unless a panel ever
   adds the field.
3. **The operator category name**, when it matches a genre ("Action",
   "Documentary", "Sci-Fi & Fantasy"…) via a small alias table
4. **Nothing**: the title is reachable only through its operator category,
   exactly as today

Every step yields TMDB genre names. The panel's series `genre` field already
uses TMDB's TV genre names, so steps 1 and 2 agree on naming. Note that TMDB's
movie and TV genre lists differ ("Science Fiction" vs "Sci-Fi & Fantasy",
"Action" vs "Action & Adventure"). Each kind uses its own list; there is no
attempt to merge them.

Without a TMDB key, step 1 is skipped and everything else still runs. Series
get genre categories from step 2, movies from step 3, and sorting is exactly as
today.

## Does this need a TMDB API key?

**The key is optional, never required.** The app must stay fully usable without
one. No key, or a key that fails (invalid, revoked, TMDB unreachable), means
the non-TMDB path: genre categories from steps 2–4 of the chain, and the
current panel-rating sort. Nothing prompts for a key, blocks on one, or shows
an error outside the Settings card. An invalid key is reported only there.

**The crawl itself does need one.** Every TMDB v3 endpoint, including `/discover`, needs
an API key (or the equivalent v4 read-access token). Keys are free for
non-commercial use. Usage terms require attribution: the TMDB logo and the
notice "This product uses the TMDB API but is not endorsed or certified by
TMDB" somewhere visible (Settings → About fits).

**Decision needed: where the key comes from.**

- **A. The user pastes their own key into Settings (recommended).** Stored
  encrypted in main like source credentials (`safeStorage`), never sent to the
  renderer. Nothing secret in the repo or the installer.
- **B. Bundle one key in the build** (CI secret injected at build time). It's
  zero-setup for users, but anyone can extract a key from an Electron bundle,
  and every install shares that one key's standing with TMDB. Fine for a
  private build, poor for a public release.

---

## Part 1: The TMDB service (main process)

Lives in `src/main/tmdbService.ts`, next to `epgService.ts`, as CLAUDE.md
already prescribes for a TMDB layer: key, disk cache and rate limiting stay in
main. One implementation, parameterized by kind (`movie` | `tv`).

### Crawl

- **20 results per page**, `page=1…N`; the first response gives
  `total_pages` and `total_results`.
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
- **Rate limit:** a token bucket at ~30–35 requests/s (TMDB's documented
  ceiling is "around 40/s", per IP), at most ~10 connections at once, and on
  `429` honor `Retry-After`. Pages within a slice are fetched in parallel once
  `total_pages` is known. Both kinds share the one bucket.

**Estimated cost (unverified until we have a key):** a few thousand requests
per kind, about a minute each.

### Cache and refresh

- Written to `userData/tmdb-movie.json` / `tmdb-tv.json` with
  `writeFileAtomic`, including a crawl timestamp and the cutoff used.
- **Refresh weekly** in the background; vote counts and genres move slowly.
  Stale-on-error: a failed refresh keeps serving the last good table, the same
  rule as `epgService`.
- One crawl at a time per kind (in-flight dedup); app start never blocks on it.
- Changing or removing the key clears the tables.

### ID namespaces

TMDB movie ids and TV ids are separate number spaces (`/movie/{id}` vs
`/tv/{id}`), so the tables are kept per kind and a movie's `tmdb_id` is only
ever looked up in the movie table. This mirrors the existing rule that panel
category ids are only unique within one kind.

### IPC

- `tmdb:getTable(kind)` → the whole table for that kind. At tens of thousands
  of entries × a few numbers, that's roughly 1–2 MB, sent once and cached in
  the renderer. Registered through `ipcGuard`'s `handle`, like every channel.
- `tmdb:status` → `{ hasKey, lastCrawl, crawling, coverage }` for the Settings
  card.
- The key never crosses IPC to the renderer. Settings only sends it *to* main
  (save / clear / test).

### Settings

- A "TMDB" card: paste key, Test (one `/configuration` request), Clear, last
  updated, a "Refresh now" button, and the required attribution.

### First step once a key exists: measure

Before building the full service, run a throwaway script (a few dozen
requests) to answer the open numbers, for both kinds:

1. How many TMDB titles clear `vote_count ≥ 50`, i.e. the real crawl size?
2. What share of *this* library's `tmdb_id`s does that cover? This decides
   whether a backfill (Part 2) is needed for movies. Series have the panel
   genre fallback, so for them the question only affects ratings.
3. Do any years exceed 10,000 results at that cutoff (month slicing needed)?

---

## Part 2: Genre categories (both kinds)

### Resolving genres

A pure function `resolveGenres(title, kind, tmdbTable, operatorCategoryName)`
implements the fallback chain above and returns TMDB genre names. Lives in a
renderer module with no Electron or `window` dependency (testable).

- **Panel genre parsing (step 2): split on commas only.** TMDB's TV genre names
  contain `&` ("Sci-Fi & Fantasy", "Action & Adventure", "War & Politics");
  splitting on `&` or `/` breaks them apart. Trim, normalize case, drop
  empties. `titleMetadata.ts` already has `list()` for the detail view; reuse
  or tighten it.
- `tmdb_id` needs adding to the `VodStream` type (it's already sent; we just
  don't declare it). Series summaries carry it too.

### Grouping

- `groupByGenre(titles, resolve) → Map<genreKey, T[]>` next to
  `groupByCategory` in `vodNormalize.ts`, memoized per response array + table
  version (`WeakMap`). A title appears under every genre it resolves to.
- **Genre categories get their own id namespace**, e.g. `genre:Drama`, so they
  can never collide with panel `category_id`s in routes or in the
  `vodCategoryPrefs` stores (which key by string, so pin/hide work unchanged).
- When a TMDB table arrives or refreshes, grouping re-runs once. Titles may
  gain genres; none lose their operator category.

### Browse UI (decision needed)

How do genre categories sit next to the operator's? Options:

- **A. Replace the operator's genre categories with ours, keep the rest
  (recommended).** Operator categories whose name matches a genre ("Drama",
  "Comedy", "Documentary"…) are dropped and ours take their place. Categories
  that aren't genres stay: movies' "2026 Releases", "Bollywood", "Anime Sub",
  "Korean", "Alt Cuts", "Replay | UFC", "Unlabeled Movies"; series' "Netflix",
  "Amazon Prime Video", "Korean Drama", "Anime Sub/Dub", "Bollywood",
  "Replay | …", "Unlabeled Series". These carry information TMDB genres
  don't have.
- **B. Add a separate "Genres" section** below the operator rows. Simpler, but
  shows two "Drama" rows.
- **C. A toggle between the operator's categories and genres.** More UI for
  little gain.

With A, an unmatched operator category is always kept, so a wrong alias only
shows an extra row; nothing is hidden. Titles whose only route in was a
dropped operator category still reach it through step 3 of the chain (the
category's name *is* the genre).

The routes stay `/movies/$categoryId` and `/series/$categoryId`, with
`genre:…` ids resolved against the genre map instead of the panel's category
list. Breadcrumbs, the A–Z grid, sort and filter work unchanged.

### Backfill (movies, decision after measuring)

If the crawl covers too little of the movie library, add a background
per-title backfill: `/movie/{tmdb_id}` for uncovered ids, throttled to ~10–20/s,
cached permanently (genres don't change), with later runs only fetching ids new
since the last run. At this panel's size the first pass could take an hour or
more in the background. Skip it if steps 1 + 3 cover enough. Series shouldn't
need it, thanks to step 2.

---

## Part 3: Ratings (both kinds)

Replace the sort's rating with a **weighted rating** (IMDb-style Bayesian
average) wherever TMDB data exists:

    WR = (v / (v + m)) · R + (m / (v + m)) · C

- `R` = TMDB `vote_average` (decimal, not the panel's rounded integer)
- `v` = `vote_count`
- `m` = the confidence threshold (start at the crawl cutoff, 50)
- `C` = the mean `vote_average` across that kind's table

Titles **not in the table** fell below the vote cutoff, so they're treated as
`v = 0`. Their weighted rating is the mean `C`, and they sort below well-voted
titles that earned a higher score. Among themselves they tie-break on the
panel rating, so the order inside that group is unchanged from today.

- Applies to the A–Z grid's Rating sort (`vodSort.ts`) and the row sampler's
  rating tie-break (`vodRows.ts`).
- Without a key or a table, sorting is exactly as today.
- The detail page can show the decimal TMDB rating and vote count when known
  (optional, small).

---

## Order of work

1. **Genre resolution + grouping + browse UI** (Part 2) for both kinds,
   running on steps 2–4 of the chain. Needs no key: series get real genre
   categories from the panel field, and movies get the operator-name mapping.
   Shippable alone, and it builds the pipeline the TMDB data plugs into.
2. **Key + Settings card + measurement script** (Part 1, first step).
3. **TMDB service: crawl, cache, IPC** for both kinds (Part 1). Plugging the
   tables into step 1 of the chain lights up TMDB genres for both kinds at
   once.
4. **Weighted rating in sorting**, both kinds (Part 3).
5. **Movie backfill**, only if measurement says coverage is too low.

## Testing

Pure, Electron-free modules, per the repo's test convention:

- `resolveGenres` across every step of the chain, for both kinds.
- Panel genre parsing (comma-only split, `&` names intact).
- `groupByGenre` (multi-genre membership, memoization).
- Operator-category ↔ genre alias matching.
- Crawl slice planning (year → month split at the 10k cap).
- Weighted rating, including the `v = 0` / missing-table paths.

`tmdbService.ts` itself is tested with `vi.mock('electron')`, using a fake
fetch that returns paged discover responses (including a `429` with
`Retry-After`).

## Docs

Update CLAUDE.md's VOD section once this lands: the metadata bullet (TMDB is
no longer "considered and deferred"), the Known limitations note on Rating
sort, and the categories description (genre categories alongside the
operator's).
