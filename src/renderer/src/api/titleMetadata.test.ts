import { describe, expect, it } from 'vitest'
import { fromSeriesInfo, fromSeriesSummary, fromVodInfo, fromVodStream } from './titleMetadata'

describe('fromVodStream', () => {
  it('splits a trailing (YYYY) off the name', () => {
    expect(fromVodStream({ stream_id: 1, name: 'The Bone Temple (2026)' })).toMatchObject({
      title: 'The Bone Temple',
      year: 2026
    })
  })

  it('leaves a mid-title year alone', () => {
    expect(fromVodStream({ stream_id: 1, name: '2012 (2009)' })).toMatchObject({
      title: '2012',
      year: 2009
    })
    expect(fromVodStream({ stream_id: 1, name: '2012' })).toMatchObject({ title: '2012' })
    expect(fromVodStream({ stream_id: 1, name: '2012' }).year).toBeUndefined()
  })

  it('prefers the explicit year field', () => {
    expect(fromVodStream({ stream_id: 1, name: 'X (2020)', year: '2019' }).year).toBe(2019)
  })

  it('treats "", 0 and "n/a" as absent', () => {
    const meta = fromVodStream({ stream_id: 1, name: 'X', year: '', rating: 0, stream_icon: 'n/a' })
    expect(meta.year).toBeUndefined()
    expect(meta.rating).toBeUndefined()
    expect(meta.posterUrl).toBeUndefined()
  })

  it('rescales rating_5based and falls back to Untitled', () => {
    expect(fromVodStream({ stream_id: 1, name: '', rating_5based: '4' })).toMatchObject({
      title: 'Untitled',
      rating: 8
    })
  })
})

describe('fromVodInfo', () => {
  it('absorbs field-name drift', () => {
    const meta = fromVodInfo({
      info: {
        description: 'A plot',
        actors: 'A, B / C',
        releaseDate: '2021-03-04',
        tmdb: '99',
        duration: '01:30:00',
        youtube_trailer: 'dQw4w9WgXcQ',
        backdrop_path: ['', 'https://img/b.jpg']
      },
      movie_data: { name: 'Film' }
    })
    expect(meta).toMatchObject({
      title: 'Film',
      plot: 'A plot',
      cast: ['A', 'B', 'C'],
      year: 2021,
      tmdbId: 99,
      runtimeSecs: 5400,
      trailerUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      backdropUrl: 'https://img/b.jpg'
    })
  })

  it('survives an empty response', () => {
    expect(fromVodInfo({})).toEqual(expect.objectContaining({ title: 'Untitled' }))
  })
})

describe('fromSeriesInfo', () => {
  it('does not let a sparse detail blank out list fields', () => {
    const summary = { series_id: 1, name: 'Show (2020)', plot: 'From list', cover: 'c.jpg' }
    const meta = fromSeriesInfo(
      { info: { series_id: 1, name: 'Show', plot: '' }, seasons: [], episodes: {} },
      summary
    )
    expect(meta).toMatchObject({ title: 'Show', plot: 'From list', posterUrl: 'c.jpg', year: 2020 })
  })

  it('converts episode_run_time minutes to seconds', () => {
    expect(fromSeriesSummary({ series_id: 1, name: 'S', episode_run_time: '45' }).runtimeSecs).toBe(
      2700
    )
  })
})
