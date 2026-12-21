// Panel artwork is almost always a TMDB CDN URL at one fixed size (the VOD test panel:
// every poster is `w600_and_h900_bestv2`, ~115 KB, and backdrops `w1280`).
// TMDB serves the same image at other widths by swapping the size segment, so
// a srcset lets Chromium pick the smallest file that's still sharp at the
// displayed size and DPR — a 148px row poster doesn't need a 600px download.
//
// Any other host passes through untouched: operator-hosted art has no size
// variants to offer.

const TMDB_PATH = /^(https?:\/\/image\.tmdb\.org\/t\/p\/)[^/]+(\/.+)$/

/** Widths TMDB actually serves for each artwork kind. */
const POSTER_WIDTHS = [185, 342, 500, 780] as const
const BACKDROP_WIDTHS = [780, 1280] as const

type ImageSource = { src: string; srcSet?: string }

function build(url: string, widths: readonly number[], fallbackWidth: number): ImageSource {
  const match = TMDB_PATH.exec(url)
  if (!match) return { src: url }
  const [, prefix, file] = match
  return {
    src: `${prefix}w${fallbackWidth}${file}`,
    srcSet: widths.map((w) => `${prefix}w${w}${file} ${w}w`).join(', ')
  }
}

export function posterSource(url: string): ImageSource {
  return build(url, POSTER_WIDTHS, 342)
}

export function backdropSource(url: string): ImageSource {
  return build(url, BACKDROP_WIDTHS, 1280)
}
