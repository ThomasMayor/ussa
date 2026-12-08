import { fireEvent } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Layout } from '../../src/layout/layout.ts'
import {
  holdTapsFor,
  type ListLayout,
  listMoved,
  mapPanelHeightOf,
  mapPanelShare,
  minimumMapPanelEms,
  returningMapPanelEms,
  sameRoom,
} from '../../src/map/map-room.ts'

afterEach(() => {
  vi.useRealTimers()
})

const emPixels = 16
const screen = { boardHeight: 839, fixedHeight: 60 + 64, leadHeight: 70 }

describe('the room of the map (T059, FR-001, design evaluation rules 6 and 9)', () => {
  it('takes 40 % of the screen when the first row keeps its place', () => {
    expect(mapPanelShare).toBe(0.4)
    expect(mapPanelHeightOf(screen, emPixels, true)).toBeCloseTo(335.6, 1)
  })

  it('gives way to the first row: it takes only the room that the header, the control and that row leave', () => {
    const large = { boardHeight: 839, fixedHeight: 216 + 128, leadHeight: 190 }

    expect(mapPanelHeightOf(large, 32, true)).toBe(839 - 344 - 190)
  })

  it('is not drawn when even its smallest form would push the first row out', () => {
    const aroundAPlace = { boardHeight: 839, fixedHeight: 216 + 228 + 128, leadHeight: 190 }

    expect(minimumMapPanelEms).toBe(6)
    expect(mapPanelHeightOf(aroundAPlace, 32, true)).toBeUndefined()
    expect(mapPanelHeightOf({ boardHeight: 839, fixedHeight: 344, leadHeight: 839 - 344 - 192 }, 32, true)).toBe(192)
    expect(
      mapPanelHeightOf({ boardHeight: 839, fixedHeight: 344, leadHeight: 839 - 344 - 191 }, 32, true),
    ).toBeUndefined()
  })

  it('comes back only with one em to spare, so that it does not come and go as a row changes by a few pixels', () => {
    const roomOf = (pixels: number) => ({ boardHeight: 839, fixedHeight: 344, leadHeight: 839 - 344 - pixels })

    expect(returningMapPanelEms).toBe(7)
    expect(mapPanelHeightOf(roomOf(200), 32, false)).toBeUndefined()
    expect(mapPanelHeightOf(roomOf(200), 32, true)).toBe(200)
    expect(mapPanelHeightOf(roomOf(223), 32, false)).toBeUndefined()
    expect(mapPanelHeightOf(roomOf(224), 32, false)).toBe(224)
  })

  it('gives way to a state card as to a row', () => {
    expect(mapPanelHeightOf({ boardHeight: 839, fixedHeight: 124, leadHeight: 500 }, emPixels, true)).toBe(215)
  })

  it('keeps its usual share where the screen cannot be measured', () => {
    expect(mapPanelHeightOf({ boardHeight: 0, fixedHeight: 0, leadHeight: 0 }, emPixels, false)).toBe(0)
  })
})

describe('the taps after a marker opened its stop (design evaluation rule 13)', () => {
  it('keeps every tap from the screen that follows for the time asked, then lets them through again', () => {
    vi.useFakeTimers()
    const button = document.body.appendChild(document.createElement('button'))
    const tapped = vi.fn()
    button.addEventListener('click', tapped)

    holdTapsFor(200)
    vi.advanceTimersByTime(199)
    expect(fireEvent.click(button)).toBe(false)
    expect(tapped).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(fireEvent.click(button)).toBe(true)
    expect(tapped).toHaveBeenCalledTimes(1)
    button.remove()
  })

  it('keeps the taps of one part of the screen only when it is told which', () => {
    vi.useFakeTimers()
    const inside = document.body.appendChild(document.createElement('div'))
    const held = inside.appendChild(document.createElement('button'))
    const free = document.body.appendChild(document.createElement('button'))

    holdTapsFor(200, inside)

    expect(fireEvent.click(held)).toBe(false)
    expect(fireEvent.click(free)).toBe(true)
    vi.advanceTimersByTime(200)
    expect(fireEvent.click(held)).toBe(true)
    inside.remove()
    free.remove()
  })
})

describe('when the list counts as moved (design evaluation rule 6)', () => {
  const shown: ListLayout = { mapShown: true, panelMoving: false, panelHeight: 336 }

  it('has not moved while nothing about the map changes', () => {
    expect(listMoved(shown, { ...shown })).toBe(false)
  })

  it('moves when the map is shown or hidden, and when its motion starts or ends', () => {
    expect(listMoved({ ...shown, mapShown: false }, shown)).toBe(true)
    expect(listMoved(shown, { ...shown, mapShown: false })).toBe(true)
    expect(listMoved(shown, { ...shown, panelMoving: true })).toBe(true)
    expect(listMoved({ ...shown, panelMoving: true }, shown)).toBe(true)
  })

  it('moves when the panel changes height, gives way or comes back', () => {
    expect(listMoved(shown, { ...shown, panelHeight: 250 })).toBe(true)
    expect(listMoved(shown, { ...shown, panelHeight: undefined })).toBe(true)
    expect(listMoved({ ...shown, panelHeight: undefined }, shown)).toBe(true)
  })

  it('has not moved when the panel is measured for the first time: its room was kept from the first paint', () => {
    expect(listMoved({ ...shown, panelHeight: 0 }, shown)).toBe(false)
  })
})

describe('the room as it was (006 T077)', () => {
  const room = { layout: Layout.Stacked, width: 412, height: 336 }

  it('is the same within half a pixel of height', () => {
    expect(sameRoom(room, { ...room, height: 336.4 })).toBe(true)
    expect(sameRoom(room, { ...room, height: 337 })).toBe(false)
    expect(sameRoom(room, { ...room, height: undefined })).toBe(false)
  })

  it('is another one at another width or beside the list', () => {
    expect(sameRoom(room, { ...room, width: 430 })).toBe(false)
    expect(sameRoom(room, { ...room, layout: Layout.SideBySide })).toBe(false)
  })
})
