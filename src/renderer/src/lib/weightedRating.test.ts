import { describe, expect, it } from 'vitest'
import { meanVote, weightedRating } from './weightedRating'

describe('weightedRating', () => {
  const mean = 6.5

  it('pulls few-vote titles toward the mean', () => {
    const fewVotes = weightedRating({ voteAverage: 10, voteCount: 3 }, mean)!
    const godfather = weightedRating({ voteAverage: 8.7, voteCount: 20000 }, mean)!
    expect(fewVotes).toBeCloseTo(6.7, 1)
    expect(godfather).toBeCloseTo(8.69, 2)
    expect(godfather).toBeGreaterThan(fewVotes)
  })

  it('leaves unrated titles undefined', () => {
    expect(weightedRating({ voteAverage: 0, voteCount: 0 }, mean)).toBeUndefined()
  })

  it('averages only titles with votes', () => {
    expect(
      meanVote([
        { voteAverage: 8, voteCount: 10 },
        { voteAverage: 6, voteCount: 5 },
        { voteAverage: 0, voteCount: 0 }
      ])
    ).toBe(7)
    expect(meanVote([])).toBe(0)
  })
})
