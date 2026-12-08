import { cleanup, render } from '@testing-library/preact'
import type { RefObject } from 'preact'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rowKeyOf } from '../../src/board/row-key.ts'
import type { KeptScroll, ScrollHold } from '../../src/board/scroll-hold.ts'
import { useScrollHold } from '../../src/board/use-scroll-hold.ts'

const rowHeight = 70
const portrait = { width: 412, height: 280, columns: 1 }
const lowerPortrait = { ...portrait, height: 250 }
const landscape = { width: 915, height: 210, columns: 2 }
const highLandscape = { ...landscape, height: 400 }

let shown = portrait
let keys: string[] = []
let heights = new Map<string, number>()
let scrollTop = 0
let resized: () => void = () => undefined
let hold: RefObject<ScrollHold | undefined> = { current: undefined }

class ObservedSize {
  constructor(callback: () => void) {
    resized = callback
  }

  observe = vi.fn()
  disconnect = vi.fn()
}

function linesOfRows(): { keys: string[]; top: number; height: number }[] {
  let top = 0

  return Array.from({ length: Math.ceil(keys.length / shown.columns) }, (_line, at) => {
    const lineKeys = keys.slice(at * shown.columns, (at + 1) * shown.columns)
    const height = Math.max(...lineKeys.map((key) => heights.get(key) ?? rowHeight))
    const line = { keys: lineKeys, top, height }
    top += height

    return line
  })
}

function longestScroll(): number {
  return Math.max(0, linesOfRows().reduce((sum, { height }) => sum + height, 0) - shown.height)
}

function List({ restored }: { restored?: KeptScroll | undefined }) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const holdRef = useScrollHold(scrollerRef, restored)

  useLayoutEffect(() => {
    hold = holdRef
  }, [holdRef])

  return (
    <div
      data-testid="scroller"
      ref={scrollerRef}
      onScroll={() => {
        holdRef.current?.scrolled()
      }}
    >
      {keys.map((key) => (
        <p key={key} {...rowKeyOf('stop', key)} />
      ))}
    </div>
  )
}

function scroller(): HTMLElement {
  const element = document.querySelector<HTMLElement>('[data-testid="scroller"]')
  if (element === null) {
    throw new Error('There is no list')
  }

  return element
}

function scrollTo(top: number): void {
  scroller().scrollTop = top
  scroller().dispatchEvent(new Event('scroll'))
}

function turnTo(size: typeof portrait): void {
  shown = size
  resized()
  scroller().dispatchEvent(new Event('scroll'))
}

function heldKey(): string | undefined {
  return hold.current?.kept().anchor?.key
}

function moveRow(key: string, at: number): void {
  const others = keys.filter((other) => other !== key)
  keys = [...others.slice(0, at), key, ...others.slice(at)]
}

function renderList(restored?: KeptScroll) {
  const rendered = render(<List restored={restored} />)
  resized()
  const renderAgain = () => {
    rendered.rerender(<List restored={restored} />)
  }

  return { ...rendered, renderAgain }
}

beforeEach(() => {
  shown = portrait
  scrollTop = 0
  heights = new Map()
  keys = Array.from({ length: 12 }, (_row, at) => `row ${String(at)}`)
  vi.stubGlobal('ResizeObserver', ObservedSize)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => shown.width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => shown.height)
  vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => Math.min(scrollTop, longestScroll()))
  vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation((top) => {
    scrollTop = Math.max(0, Math.min(top, longestScroll()))
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const key = this.getAttribute('data-row-key')?.replace('stop ', '')
    const line = linesOfRows().find((each) => key !== undefined && each.keys.includes(key))

    return line === undefined
      ? new DOMRect(0, 0, 100, 0)
      : new DOMRect(0, line.top - Math.min(scrollTop, longestScroll()), 100, line.height)
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the first visible departure held through a rotation (006 T076, FR-039)', () => {
  it('holds nothing at the top of the list, which stays there', () => {
    renderList()
    expect(heldKey()).toBeUndefined()
    turnTo(landscape)
    expect(scroller().scrollTop).toBe(0)
  })

  it('keeps the same row first, then the same scroll back in the first orientation', () => {
    renderList()
    scrollTo(290)
    expect(hold.current?.kept()).toEqual({
      scrollTop: 290,
      width: portrait.width,
      anchor: { key: 'stop row 4', index: 4, offset: -10, height: rowHeight },
    })

    turnTo(landscape)
    expect(scroller().scrollTop).toBe(150)
    turnTo(portrait)
    expect(scroller().scrollTop).toBe(290)
  })

  it('keeps the row of the rider through a layout too short to show it first, even refreshed there', () => {
    const { renderAgain } = renderList()
    scrollTo(490)
    turnTo(highLandscape)
    expect(scroller().scrollTop).toBe(20)
    renderAgain()
    expect(heldKey()).toBe('stop row 7')

    turnTo(portrait)
    expect(scroller().scrollTop).toBe(490)
  })

  it('reaches its row when the width changes first and the height after', () => {
    renderList()
    scrollTo(490)
    turnTo(highLandscape)
    turnTo(landscape)

    expect(scroller().scrollTop).toBe(210)
  })

  it('keeps the exact scroll back when only the rows after the held one changed', () => {
    const { renderAgain } = renderList()
    scrollTo(290)
    turnTo(landscape)
    moveRow('row 10', 7)
    renderAgain()
    turnTo(portrait)

    expect(scroller().scrollTop).toBe(290)
  })

  it('holds the row of a new scroll made meanwhile', () => {
    renderList()
    scrollTo(290)
    turnTo(landscape)
    scrollTo(0)
    turnTo(portrait)
    expect(scroller().scrollTop).toBe(0)
  })

  it('ignores the scroll the browser makes before the new size was seen', () => {
    renderList()
    scrollTo(490)
    shown = landscape
    scroller().dispatchEvent(new Event('scroll'))
    expect(heldKey()).toBe('stop row 7')
  })
})

describe('the list when a departure moves in it (006 Review I, I1)', () => {
  it('stays where it is when the height changes, before and after the move', () => {
    const { renderAgain } = renderList()
    scrollTo(290)
    turnTo(lowerPortrait)
    moveRow('row 4', 11)
    renderAgain()
    expect(scroller().scrollTop).toBe(290)

    turnTo(portrait)
    expect(scroller().scrollTop).toBe(290)
    turnTo(lowerPortrait)
    expect(scroller().scrollTop).toBe(290)
  })

  it('turns around the row shown first after the move, not around the one that left', () => {
    const { renderAgain } = renderList()
    scrollTo(290)
    turnTo(landscape)
    moveRow('row 4', 11)
    renderAgain()
    expect(heldKey()).toBe('stop row 5')

    turnTo(portrait)
    expect(scroller().scrollTop).toBe(290)
  })

  it('stays where it is when one refresh moves the row and changes the height, as with a banner', () => {
    const { renderAgain } = renderList()
    scrollTo(290)
    shown = lowerPortrait
    moveRow('row 4', 11)
    renderAgain()
    resized()

    expect(scroller().scrollTop).toBe(290)
    expect(heldKey()).toBe('stop row 5')
  })

  it('follows a row that moves during the rotation itself, refreshed afterwards', () => {
    const { renderAgain } = renderList()
    scrollTo(490)
    shown = highLandscape
    moveRow('row 7', 5)
    renderAgain()
    resized()
    renderAgain()
    turnTo(portrait)

    expect(scroller().scrollTop).toBe(350)
  })

  it('holds the row that higher rows above it pushed to the top', () => {
    const { renderAgain } = renderList()
    scrollTo(290)
    heights.set('row 0', 140)
    renderAgain()

    expect(heldKey()).toBe('stop row 3')
  })

  it('takes another row when its own has left the list', () => {
    const { renderAgain } = renderList()
    scrollTo(290)
    turnTo(landscape)
    keys = keys.filter((key) => key !== 'row 4')
    renderAgain()

    expect(heldKey()).toBe('stop row 5')
  })

  it('holds the row that order and heights changed together put first', () => {
    const { renderAgain } = renderList()
    scrollTo(290)
    moveRow('row 4', 0)
    heights.set('row 0', 140)
    renderAgain()
    expect(heldKey()).toBe('stop row 2')

    turnTo(landscape)
    expect(scroller().scrollTop).toBe(150)
  })
})

describe('the list given back to the rider who returns to the board (design evaluation rule 41)', () => {
  const kept: KeptScroll = {
    scrollTop: 290,
    width: portrait.width,
    anchor: { key: 'stop row 4', index: 4, offset: -10, height: rowHeight },
  }

  it('is at the scroll it had at the same width, even when its first row moved meanwhile', () => {
    moveRow('row 4', 11)
    renderList(kept)

    expect(scroller().scrollTop).toBe(290)
    expect(heldKey()).toBe('stop row 5')
  })

  it('shows the same row first at another width', () => {
    shown = landscape
    renderList(kept)

    expect(scroller().scrollTop).toBe(150)
  })

  it('is at the scroll it had when the width it was kept at comes just after the first drawing', () => {
    moveRow('row 4', 0)
    shown = landscape
    render(<List restored={kept} />)
    expect(scroller().scrollTop).toBe(10)

    shown = portrait
    resized()
    expect(scroller().scrollTop).toBe(290)
  })

  it('is at the scroll it had when the first drawing was too high to reach it', () => {
    shown = { ...portrait, height: 700 }
    render(<List restored={kept} />)
    expect(scroller().scrollTop).toBe(140)

    shown = portrait
    resized()
    expect(scroller().scrollTop).toBe(290)
  })

  it('is given back once: a later rotation starts from what the rider sees', () => {
    renderList(kept)
    scrollTo(70)
    turnTo(landscape)
    turnTo(portrait)

    expect(scroller().scrollTop).toBe(70)
  })

  it('is forgotten with the view of the board', () => {
    renderList()
    scrollTo(490)
    turnTo(highLandscape)
    scroller().scrollTop = 0
    hold.current?.forget()
    turnTo(portrait)

    expect(scroller().scrollTop).toBe(0)
    expect(heldKey()).toBeUndefined()
  })
})
