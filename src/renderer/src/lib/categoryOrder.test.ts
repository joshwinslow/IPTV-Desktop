import { describe, expect, it } from 'vitest'
import { mergedOrder, movedTo } from './categoryOrder'

const id = (x: string): string => x

describe('movedTo', () => {
  it('drops a row moving down after the row it ends over', () => {
    expect(movedTo(['a', 'b', 'c', 'd'], id, 'a', 'c')).toEqual(['b', 'c', 'a', 'd'])
  })

  it('drops a row moving up before the row it ends over', () => {
    expect(movedTo(['a', 'b', 'c', 'd'], id, 'd', 'b')).toEqual(['a', 'd', 'b', 'c'])
  })

  it('keeps rows that are off screen in place', () => {
    // 'x' is hidden: moving 'c' above 'b' must not shift it.
    expect(movedTo(['a', 'x', 'b', 'c'], id, 'c', 'b')).toEqual(['a', 'x', 'c', 'b'])
  })

  it('leaves the list alone for unknown ids and does not mutate', () => {
    const list = ['a', 'b']
    expect(movedTo(list, id, 'a', 'zz')).toEqual(['a', 'b'])
    movedTo(list, id, 'a', 'b')
    expect(list).toEqual(['a', 'b'])
  })

  it('works on objects by id', () => {
    const list = [{ id: '1' }, { id: '2' }]
    expect(movedTo(list, (c) => c.id, '2', '1').map((c) => c.id)).toEqual(['2', '1'])
  })
})

describe('mergedOrder', () => {
  it('is panel order with nothing saved', () => {
    expect(mergedOrder(['a', 'b', 'c'], [])).toEqual(['a', 'b', 'c'])
  })

  it('applies the saved order and drops ids the panel no longer has', () => {
    expect(mergedOrder(['a', 'b', 'c'], ['c', 'gone', 'a', 'b'])).toEqual(['c', 'a', 'b'])
  })

  it('puts a new category right after its panel predecessor', () => {
    // Panel added 'n' after 'b'; the user had moved 'b' to the top.
    expect(mergedOrder(['a', 'b', 'n', 'c'], ['b', 'c', 'a'])).toEqual(['b', 'n', 'c', 'a'])
  })

  it('puts a new first-in-panel category at the top', () => {
    expect(mergedOrder(['n', 'a', 'b'], ['b', 'a'])).toEqual(['n', 'b', 'a'])
  })

  it('ignores duplicate saved ids', () => {
    expect(mergedOrder(['a', 'b'], ['b', 'a', 'b'])).toEqual(['b', 'a'])
  })
})
