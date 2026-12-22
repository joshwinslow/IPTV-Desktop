// IMDb-style weighted rating (docs/plans/genres-and-ratings.md, Part 2):
//
//   WR = (v / (v + m)) · R + (m / (v + m)) · C
//
// R = TMDB vote_average, v = vote_count, m = the votes needed before a
// title's own average outweighs the mean, C = the mean of the titles being
// compared. A 10 from three votes lands near C; a well-voted 8.7 stays ~8.7.
// Pure, used only for TMDB data: the panel's rounded rating has no vote count.

export const MIN_VOTES = 50

export type Votes = { voteAverage: number; voteCount: number }

/** Mean vote_average over titles that have votes; 0 when none do. */
export function meanVote(titles: readonly Votes[]): number {
  let sum = 0
  let n = 0
  for (const t of titles) {
    if (t.voteCount > 0) {
      sum += t.voteAverage
      n++
    }
  }
  return n ? sum / n : 0
}

/** Undefined for a title nobody has rated, so it sorts with the unrated. */
export function weightedRating(
  { voteAverage, voteCount }: Votes,
  mean: number,
  minVotes = MIN_VOTES
): number | undefined {
  if (!(voteCount > 0)) return undefined
  return (
    (voteCount / (voteCount + minVotes)) * voteAverage + (minVotes / (voteCount + minVotes)) * mean
  )
}
