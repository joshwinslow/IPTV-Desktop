import { describe, expect, it } from 'vitest'
import { groupByCategory, normalizeSeriesInfo, toNumber } from './vodNormalize'

describe('normalizeSeriesInfo', () => {
  it('handles episodes keyed by season, with string numbers', () => {
    const result = normalizeSeriesInfo({
      info: { series_id: 1, name: 'Show' },
      seasons: [{ season_number: '1', name: 'Season One' }],
      episodes: {
        '1': [
          { id: '12', episode_num: '2', title: 'Two', season: '1', container_extension: 'mkv' },
          { id: 11, episode_num: 1, title: 'One', season: 1 }
        ]
      }
    })
    expect(result.seasons).toEqual([{ season_number: 1, name: 'Season One' }])
    expect(result.episodes['1'].map((e) => e.id)).toEqual(['11', '12'])
    expect(result.episodes['1'][0].container_extension).toBe('mp4')
    expect(result.episodes['1'][1].container_extension).toBe('mkv')
  })

  it('handles episodes as a bare array of season arrays, and missing seasons', () => {
    const result = normalizeSeriesInfo({
      episodes: [
        [{ id: 'a', episode_num: 1, season: 2 }],
        [{ id: 'b', episode_num: 1, season: '1' }]
      ]
    })
    expect(result.info).toBeNull()
    expect(result.seasons).toEqual([{ season_number: 1 }, { season_number: 2 }])
    expect(result.episodes['2'][0].title).toBe('Episode a')
  })

  it('drops id-less episodes and seasons with no playable episodes', () => {
    const result = normalizeSeriesInfo({
      seasons: [{ season_number: 1 }, { season_number: 2 }],
      episodes: {
        '1': [
          { episode_num: 1, season: 1 },
          { id: '', season: 1 }
        ],
        '2': [{ id: 'x', season: 2 }]
      }
    })
    expect(result.episodes['1']).toBeUndefined()
    expect(result.seasons.map((s) => s.season_number)).toEqual([2])
  })

  it('survives garbage', () => {
    expect(normalizeSeriesInfo(null)).toEqual({ info: null, seasons: [], episodes: {} })
    expect(normalizeSeriesInfo({ episodes: 'x' }).seasons).toEqual([])
  })
})

describe('toNumber', () => {
  it('coerces numeric strings and rejects junk', () => {
    expect(toNumber('3')).toBe(3)
    expect(toNumber(4)).toBe(4)
    expect(toNumber(' ')).toBeUndefined()
    expect(toNumber('abc')).toBeUndefined()
    expect(toNumber(Infinity)).toBeUndefined()
    expect(toNumber(null)).toBeUndefined()
  })
})

describe('groupByCategory', () => {
  it('puts a multi-category title in each category, once each', () => {
    const titles = [
      { id: 1, category_id: '5', category_ids: [5, 7] },
      { id: 2, category_id: '7' },
      { id: 3 }
    ]
    const groups = groupByCategory(titles)
    expect(groups.get('5')!.map((t) => t.id)).toEqual([1])
    expect(groups.get('7')!.map((t) => t.id)).toEqual([1, 2])
    expect(groups.size).toBe(2)
  })

  it('memoizes per response array', () => {
    const titles = [{ category_id: '1' }]
    expect(groupByCategory(titles)).toBe(groupByCategory(titles))
  })
})
