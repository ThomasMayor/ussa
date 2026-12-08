import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInsetsReader, type Insets, insetsOver } from '../../src/layout/insets.ts'

const none: Insets = { top: 0, right: 0, bottom: 0, left: 0 }

function probe(): HTMLElement {
  const element = document.querySelector<HTMLElement>('.insets-probe')
  if (element === null) {
    throw new Error('There is no probe')
  }

  return element
}

function systemGives(top: string, right: string, bottom: string, left: string): void {
  Object.assign(probe().style, { paddingTop: top, paddingRight: right, paddingBottom: bottom, paddingLeft: left })
}

const started: { stop: () => void }[] = []

function startReader() {
  const reader = createInsetsReader(window)
  started.push(reader)

  return reader
}

afterEach(() => {
  for (const reader of started.splice(0)) {
    reader.stop()
  }

  vi.restoreAllMocks()
})

describe('the insets of the screen (006 data-model.md Layout, research R10)', () => {
  it('are read from a hidden element, out of reach of everyone', () => {
    startReader()

    expect(probe().getAttribute('aria-hidden')).toBe('true')
    expect(probe().textContent).toBe('')
  })

  it('are zero where the system gives none', () => {
    expect(startReader().current()).toEqual(none)
  })

  it('are read again at a resize, each on its own side, and told once', () => {
    const reader = startReader()
    const listener = vi.fn<(insets: Insets) => void>()
    reader.onChange(listener)
    systemGives('1px', '47px', '21.5px', '44px')
    expect(reader.current()).toEqual(none)

    window.dispatchEvent(new Event('resize'))

    const given = { top: 1, right: 47, bottom: 21.5, left: 44 }
    expect(reader.current()).toEqual(given)
    expect(listener).toHaveBeenCalledExactlyOnceWith(given)
  })

  it('are read once per resize, whoever asks for them', () => {
    const reader = startReader()
    const computed = vi.spyOn(window, 'getComputedStyle')

    window.dispatchEvent(new Event('resize'))
    reader.current()
    reader.current()

    expect(computed).toHaveBeenCalledTimes(1)
  })

  it.each(['top', 'right', 'bottom', 'left'] as const)('tells a change of the %s alone', (side) => {
    const reader = startReader()
    const listener = vi.fn<(insets: Insets) => void>()
    reader.onChange(listener)

    probe().style.setProperty(`padding-${side}`, '5px')
    window.dispatchEvent(new Event('resize'))

    expect(listener).toHaveBeenCalledExactlyOnceWith({ ...none, [side]: 5 })
  })

  it('tell nothing when a resize leaves them as they were', () => {
    const reader = startReader()
    const listener = vi.fn<(insets: Insets) => void>()
    reader.onChange(listener)

    window.dispatchEvent(new Event('resize'))

    expect(listener).not.toHaveBeenCalled()
  })

  it('tell nothing more to a listener that left, and leave no trace once stopped', () => {
    const reader = startReader()
    const listener = vi.fn<(insets: Insets) => void>()
    const leave = reader.onChange(listener)
    leave()
    systemGives('1px', '2px', '3px', '4px')
    window.dispatchEvent(new Event('resize'))
    expect(listener).not.toHaveBeenCalled()

    reader.onChange(listener)
    reader.stop()
    expect(document.querySelector('.insets-probe')).toBeNull()
    window.dispatchEvent(new Event('resize'))
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('the insets that cover a part of the screen (006 T069, research R13)', () => {
  const insets: Insets = { top: 47, right: 44, bottom: 21, left: 40 }
  const { innerWidth, innerHeight } = window

  it('are those of the edges it touches, and none of the others', () => {
    expect(insetsOver({ top: 0, right: innerWidth, bottom: innerHeight, left: 0 }, window, insets)).toEqual(insets)
    expect(insetsOver({ top: 100, right: innerWidth, bottom: 400, left: 0 }, window, insets)).toEqual({
      ...none,
      left: 40,
      right: 44,
    })
    expect(insetsOver({ top: 100, right: 600, bottom: 400, left: 60 }, window, insets)).toEqual(none)
  })

  it('count only the part that covers it', () => {
    const box = { top: 30, right: innerWidth - 10, bottom: innerHeight - 5, left: 15 }

    expect(insetsOver(box, window, insets)).toEqual({ top: 17, right: 34, bottom: 16, left: 25 })
  })
})
