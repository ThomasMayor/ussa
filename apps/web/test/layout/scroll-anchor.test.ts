import { describe, expect, it } from 'vitest'
import { anchorOf, type RowBox, scrollShiftOf } from '../../src/layout/scroll-anchor.ts'

function rowsFrom(top: number, heights: readonly number[], columns = 1): RowBox[] {
  let nextTop = top

  return heights.map((height, at) => {
    const row = { key: `row ${String(at)}`, top: nextTop, height }
    nextTop += (at + 1) % columns === 0 ? height : 0

    return row
  })
}

describe('the first visible departure (006 T075, FR-039, data-model "Scroll anchor")', () => {
  it('is the first row with a part under the top of the list, with its offset', () => {
    expect(anchorOf(rowsFrom(-150, [70, 70, 70, 70]))).toEqual({ key: 'row 2', index: 2, offset: -10, height: 70 })
    expect(anchorOf(rowsFrom(0, [70, 70]))).toEqual({ key: 'row 0', index: 0, offset: 0, height: 70 })
  })

  it('is not a row that only touches the top, nor the rest of a pixel', () => {
    expect(anchorOf(rowsFrom(-70, [70, 70]))).toEqual({ key: 'row 1', index: 1, offset: 0, height: 70 })
    expect(anchorOf(rowsFrom(-69.6, [70, 70]))?.key).toBe('row 1')
    expect(anchorOf(rowsFrom(-68, [70, 70]))?.key).toBe('row 0')
  })

  it('is the first in the order of the list when two columns show two rows at the same height', () => {
    expect(anchorOf(rowsFrom(-70, [70, 70, 70, 70], 2))).toEqual({ key: 'row 2', index: 2, offset: 0, height: 70 })
  })

  it('does not exist for an empty list, or past its last row', () => {
    expect(anchorOf([])).toBeUndefined()
    expect(anchorOf(rowsFrom(-500, [70, 70]))).toBeUndefined()
  })
})

describe('the scroll that brings it back after a change of size', () => {
  const anchor = { key: 'row 4', index: 4, offset: -10, height: 70 }

  it('puts the row at the same offset', () => {
    expect(scrollShiftOf(anchor, rowsFrom(0, [70, 70, 70, 70, 70, 70]))).toBe(290)
    expect(scrollShiftOf(anchor, rowsFrom(0, [70, 70, 70, 70, 70, 70], 2))).toBe(150)
  })

  it('asks for nothing when the row is already there', () => {
    expect(scrollShiftOf(anchor, rowsFrom(-290, [70, 70, 70, 70, 70, 70]))).toBe(0)
  })

  it('hides the same share of a row that became lower or higher, so that it stays visible', () => {
    const almostHidden = { key: 'row 0', index: 0, offset: -90, height: 100 }

    expect(scrollShiftOf(almostHidden, [{ key: 'row 0', top: 0, height: 50 }])).toBe(45)
    expect(scrollShiftOf(almostHidden, [{ key: 'row 0', top: 0, height: 200 }])).toBe(180)
  })

  it('keeps the room above a row that starts lower than the top', () => {
    expect(
      scrollShiftOf({ key: 'row 0', index: 0, offset: 48, height: 70 }, [{ key: 'row 0', top: 100, height: 35 }]),
    ).toBe(52)
  })

  it('does not know a row that has left the list', () => {
    expect(scrollShiftOf(anchor, rowsFrom(0, [70, 70]))).toBeUndefined()
  })
})
