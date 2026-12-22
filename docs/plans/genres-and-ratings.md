# Plan: genre categories and TMDB categories for Movies and Series

Status: in progress (Dec 2026). Steps 1–5 built; step 6 (later) open.

## The problem

Two things about the VOD browse experience are limited by what the panel sends:

1. **The Rating sort is dominated by noise.** Both bulk lists (`get_vod_streams`,
   `get_series`) carry `rating` as a whole number 1–10, which is TMDB's
   `vote_average` rounded, with no vote count. A title with one 10-star vote
   ties with _The Godfather_. Measured on the active panel (110,435 movies,
   31,038 series): ~1,600 movies and ~630 series are a perfect 10, and sorting
   the largest movie category by Rating opens with _Braindrainer_ and
   _Cannibal Rollerbabes_. No sort logic fixes this. The missing input is the
   vote count.
2. **Categories are the operator's, one per title.** Each title has exactly
   one `category_id`, genre categories are badly unbalanced, and a multi-genre
   title appears in only one of them.

## Approach

### Without a TMDB key (built: step 1)

The Movies and Series pages work as before, with **key-free genre categories**
(`src/renderer/src/api/vodGenres.ts`):

- A title's genres are the union of its panel `genre` field (series only, TMDB
  TV names, split on commas only because names contain `&`) and its operator
  category, when that category's whole name is a genre (strict alias table).
- Genre categories (`genre:<slug>` ids) replace genre-named operator
  categories in the browse list, in the operator's order. Non-genre operator
  categories stay. Replaced operator ids still resolve in `$categoryId`, so old
  links and Continue Watching entries open.
- Ratings are the panel's, sorted as today.

### With a valid TMDB key: two tabs

The Movies and Series browse pages get two tabs:

- **"TMDB"** (default): categories the user chose from TMDB (charts, genres,
  collections, keywords, companies, networks), each filled with the titles in
  the library that match it, matched by `tmdb_id`, in TMDB's order. Sorted and
  rated with TMDB's data (weighted rating, Part 2).
- **"Your provider"**: exactly the no-key page above, unfiltered. A title can
  appear on both tabs; the TMDB tab is a curated view, not a partition of the
  library.

Rules:

- **The tab is in the URL**: the TMDB tab is the default, so only
  `?tab=provider` is spelled out on `/movies` and `/series`. Back and the
  breadcrumbs return to the tab you were on (a provider category's crumb
  carries `?tab=provider`).
- **Continue Watching** heads both tabs.
- **No key, or a key TMDB rejects (401):** no tab bar, just the provider page.
  A network failure is not an invalid key: the TMDB tab keeps serving cached
  results (stale-on-error).
- **Why not classify the whole library instead** (the earlier plan): measured,
  a discover crawl of titles with ≥ 50 votes covers only ~20% of this library,
  and reaching ~90% takes a ~29,000-request crawl and a ~580,000-entry table
  (numbers in the appendix). Curated categories don't need to cover every
  title, because the provider tab still has all of them.

## The TMDB API key (built: step 2)

- **Each user provides their own key**, pasted into the TMDB card on the
  Settings page. The v3 API key and the v4 read access token both work.
- Stored encrypted with `safeStorage` in main (`userData/tmdb-key.enc`) and
  never sent to the renderer. It's validated with `/3/authentication` before
  it's saved, so a stored key has worked at least once. Only a `401` counts as
  invalid.
- Optional, never required; errors appear only on the Settings card.
- The card carries TMDB's required attribution: logo plus "This product uses
  the TMDB API but is not endorsed or certified by TMDB".
- `api_key=` and Bearer tokens are redacted in the log file.

---

## Part 1: TMDB categories

### What a category is

A saved definition, per kind (`movie` | `series`):

```ts
type TmdbCategory = {
  id: string // stable, e.g. 'tmdb:keyword:9663'; doubles as the route id
  kind: 'movie' | 'series'
  source:
    | { type: 'chart'; chart: 'trending' | 'popular' | 'top_rated' | 'now_playing' | 'on_the_air' }
    | { type: 'genre'; genreId: number }
    | { type: 'collection'; collectionId: number } // movies only
    | { type: 'keyword'; keywordId: number }
    | { type: 'company'; companyId: number }
    | { type: 'network'; networkId: number } // series only
  name: string // display name, from TMDB at add time
}
```

How each source is fetched (pure request planning, unit-tested):

| Source                           | Request                                                                                                                                            | Cap                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| chart                            | `/trending/{movie,tv}/week`, `/{movie,tv}/popular`, `/top_rated`, `/movie/now_playing`, `/tv/on_the_air`                                           | 25 pages (500 titles) |
| genre, keyword, company, network | `/discover/{movie,tv}` with `with_genres` / `with_keywords` / `with_companies` / `with_networks`, `sort_by=popularity.desc`, `include_adult=false` | 25 pages (500 titles) |
| collection                       | `/collection/{id}` (one request; its `parts`)                                                                                                      | —                     |

A big category ("Drama") therefore means "the 500 most popular Dramas,
of which you have N", not every Drama: the provider tab covers the rest.
Measured with the presets (Dec 22 2026): 60–85% of a list's titles are in
this library (Action 730 of 874 at 50 pages), so 25 pages still fills a
category with ~300–400 titles, at half the first-load cost (all presets at
50 pages: ~1,900 requests, ~65 s). Popularity order shifts between page
requests, so ~12% of a discover result repeats across pages (deduplicated;
the titles it displaced are skipped). Harmless for a curated list.

Each result keeps `{ id, vote_average, vote_count }` in TMDB order. Every
discover and chart response already carries both vote fields, so weighted
rating costs no extra requests.

### Presets

The first time a valid key is saved, each kind gets presets so the tab isn't
empty: Trending, Popular, Top Rated, then TMDB's genres. Presets are ordinary
categories the user can remove or reorder.

### Managing categories (on the TMDB tab)

- **Add:** a dialog that searches TMDB by type: collections
  (`/search/collection`), keywords (`/search/keyword`), companies
  (`/search/company`); fixed pickers for charts, genres
  (`/genre/{movie,tv}/list`) and networks (TMDB has no network search, so a
  shipped list of the major ones: Netflix, HBO, Disney+, Apple TV+, Prime
  Video, Hulu, BBC…). Picking a result previews how many library titles match
  ("12 in your library") before adding.
- **Remove and reorder:** the row menu offers Move to Top and Remove (the
  provider tab: Move to Top and Hide). Built in step 4, along with "Restore
  defaults" when every category has been removed. Rows on both tabs are also
  dragged into any order by a grip beside the heading (dnd-kit, auto-scroll,
  keyboard too); on the provider tab that order replaced Pin to Top.
- **Stored globally, not per source**: a category doesn't depend on the
  provider, only its matches do. Renderer-side store (localStorage), one list
  per kind, in display order.
- **Categories with no matches** get no row, as empty categories today.

### Main process: `src/main/tmdbService.ts`

The key never leaves main, so every TMDB request runs there.

- **Client:** one token bucket for all requests, ~30 requests/s (TMDB's
  ceiling is "around 40/s" per IP), ≤ 10 concurrent, honors `429`
  `Retry-After`. A `401` marks the key invalid (status → the tab bar hides).
- **IPC** (through `ipcGuard`'s `handle`):
  - `tmdb:get-category(definition)` → ordered `{ id, voteAverage, voteCount }[]`
  - `tmdb:search(type, query)` → `{ id, name, detail? }[]`
  - `tmdb:get-genres(kind)` → genre list (cached a day in memory)
- Built as `tmdbPlan.ts` (pure planning/parsing), `tmdbClient.ts` (pacing,
  retries; fetch injected) and `tmdbService.ts` (key, cache, IPC).
- **Cache:** results per category in `userData/tmdb-categories.json` via
  `writeFileAtomic`, served stale-while-revalidate (an entry older than a day
  is returned at once and refreshed in the background), stale-on-error,
  in-flight dedup per category, entries unused for 30 days pruned. Removing
  the key clears it.

### Renderer

- **Matching** (pure): an index `tmdb_id → titles` per library response
  (`WeakMap`-memoized like `groupByCategory`), applied to a category's ordered
  results. Several panel entries can share one `tmdb_id` (HD and 4K copies,
  "ALT:" alternate cuts); the TMDB tab shows one per title, the first that
  isn't an alternate cut. The provider tab still lists them all.
- **Routes:** `/movies/$categoryId` and `/series/$categoryId` resolve
  `tmdb:…` ids by fetching the category (cached) and matching it, alongside
  `genre:…` and panel ids. Breadcrumbs, the A–Z grid, sort and filter work
  unchanged.
- **Rows:** a TMDB category's row is the first 20 titles of its grid, in the
  grid's sort (highest weighted rating first by default), so opening a
  category leads with what its row showed. Provider rows keep their
  newest-first sample.
- `tmdb_id` is already declared on `VodStream` (step 1); series carry it too.

## Part 2: Ratings on the TMDB tab

A **weighted rating** (IMDb-style Bayesian average):

    WR = (v / (v + m)) · R + (m / (v + m)) · C

- `R` = TMDB `vote_average` (decimal), `v` = `vote_count`
- `m` = 50 votes
- `C` = the mean `vote_average` of the results being sorted

A 10 from three votes lands near `C`; well-voted favorites rise to the top.

- Applies to the A–Z grid's Rating sort on TMDB categories.
- The provider tab keeps the panel rating, so the two scales never mix.
- Decided: TMDB grids default to Rating, highest first (no TMDB-order mode).
  Their sort choice is remembered per kind, separately from provider grids,
  which keep defaulting to A to Z.

---

## Order of work

1. ✅ **Key-free genre categories** for both kinds (`vodGenres.ts`).
2. ✅ **Key storage, Settings card, measurement.**
3. ✅ **Main: TMDB client** (rate limit, 429/401 handling, cache), category fetch,
   search, genre-list IPC. Pure request planning and weighted rating with tests.
4. ✅ **Renderer: the two tabs**, presets, TMDB rows, `tmdb:` route ids,
   matching, weighted rating; Move to Top, Remove, Restore defaults
   (`lib/tmdbCategories.ts`, `api/tmdbMatch.ts`, `api/vodCategory.ts`,
   `TmdbBrowsePage`, `VodTabs`).
5. ✅ **Category management:** add dialog (`AddTmdbCategoryDialog`): genres,
   charts and 34 networks (ids checked against `/network/{id}`) as lists;
   collections, keywords and studios by search; "N in your library" preview
   (the category's real fetch, cached for its row); Add disabled at zero
   matches.
6. **Later:** people (`/search/person`, `with_people`), pasted TMDB list
   URLs (`/list/{id}`; lists have no search), combined filters ("Sci-Fi +
   Horror", "A24 Horror", a language, a decade), streaming providers
   (`with_watch_providers`, region-specific), richer detail pages (decimal
   rating, vote count, trailers).

## Testing

Pure, Electron-free modules, per the repo's test convention:

- Request planning per source type (endpoint, params, page caps, kind limits).
- Matching: TMDB order kept, duplicate `tmdb_id`s, unmatched results dropped.
- Weighted rating, including titles with no vote data.
- Category store: presets seeded once, add, remove, move to top.
- `tmdbService.ts` with `vi.mock('electron')` and a fake fetch: paged
  responses, `401`, `429` with `Retry-After`, stale-on-error.

## Docs

Update CLAUDE.md's VOD section when the TMDB tab lands: the metadata bullet
(TMDB is no longer "considered and deferred"), the two tabs and when the tab
bar shows, and the Rating sort note under Known limitations.

---

## Appendix: measurements (Dec 22 2026, active panel)

Library: 109,725 unique movie `tmdb_id`s, 30,922 series. Every one of a
random 400 per kind exists on TMDB.

Share of the library at or above a vote count (400-title samples, ±~4%), and
what a discover crawl down to that count costs (20 results per page):

| Votes ≥ | Movie pages | Movies covered | TV pages | Series covered |
| ------- | ----------- | -------------- | -------- | -------------- |
| 50      | 1,943       | 19.5%          | 400      | 20.5%          |
| 20      | 3,462       | 35.5%          | 696      | 33.5%          |
| 10      | 5,471       | 51.8%          | 1,053    | 47.5%          |
| 1       | 24,667      | 94.5%          | 4,516    | 88.5%          |

At ≥ 1 vote, 13 movie years exceed discover's 10,000-result cap (largest
15,755). TMDB's movie and TV genre lists match `vodGenres.ts`.
