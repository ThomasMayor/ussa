import { afterEach, describe, expect, it } from 'vitest'
import { returnTargetElement, screenArrivalElement } from '../../src/app/return-target.ts'
import { ArrivalKind, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { rowOpenerAttributes } from '../../src/board/row-opener.ts'
import { FocusMark } from '../../src/ui/dom-marks.ts'
import { focusMarkMarkup } from '../support/dom-marks.ts'

function screenWith(markup: string): HTMLElement {
  const container = document.createElement('main')
  container.innerHTML = markup
  document.body.append(container)
  return container
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('returnTargetElement (research R6: one lookup for every return target)', () => {
  const markup = [
    `<button ${focusMarkMarkup(FocusMark.HeaderSearch)}>header</button>`,
    `<button ${focusMarkMarkup(FocusMark.StateSearch)}>card</button>`,
    `<button ${focusMarkMarkup(FocusMark.StopSearch)}>stop</button>`,
    `<button ${focusMarkMarkup(FocusMark.Menu)}>menu</button>`,
    '<button data-stop-id="ch:1:sloid:7">Bel-Air</button>',
    '<button data-stop-id="ch:1:sloid:87907">Plainpalais</button>',
    `<button ${focusMarkMarkup(FocusMark.NearbyChoice)}>nearby</button>`,
    '<button data-favourite-id="ch:1:sloid:7">favourite Bel-Air</button>',
    '<button data-favourite-id="ch:1:sloid:87907">favourite Plainpalais</button>',
    '<button data-favourite-id="5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11">place Maison</button>',
  ].join('')

  it('finds the control each target names', () => {
    const container = screenWith(markup)

    expect(returnTargetElement(container, { kind: ReturnTargetKind.HeaderSearch })?.textContent).toBe('header')
    expect(returnTargetElement(container, { kind: ReturnTargetKind.StateSearch })?.textContent).toBe('card')
    expect(returnTargetElement(container, { kind: ReturnTargetKind.StopSearch })?.textContent).toBe('stop')
    expect(returnTargetElement(container, { kind: ReturnTargetKind.Menu })?.textContent).toBe('menu')
    expect(
      returnTargetElement(container, { kind: ReturnTargetKind.Result, stopId: 'ch:1:sloid:87907' })?.textContent,
    ).toBe('Plainpalais')
    expect(returnTargetElement(container, { kind: ReturnTargetKind.NearbyChoice })?.textContent).toBe('nearby')
    expect(
      returnTargetElement(container, { kind: ReturnTargetKind.Favourite, stopId: 'ch:1:sloid:87907' })?.textContent,
    ).toBe('favourite Plainpalais')
    expect(
      returnTargetElement(container, { kind: ReturnTargetKind.Place, placeId: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11' })
        ?.textContent,
    ).toBe('place Maison')
  })

  it('finds nothing without a target, or when the screen lacks it', () => {
    const container = screenWith(`<button ${focusMarkMarkup(FocusMark.Heading)}>h</button>`)

    expect(returnTargetElement(container, undefined)).toBeNull()
    expect(returnTargetElement(container, { kind: ReturnTargetKind.Menu })).toBeNull()
    expect(returnTargetElement(container, { kind: ReturnTargetKind.Result, stopId: 'ch:1:sloid:7' })).toBeNull()
    expect(
      returnTargetElement(container, { kind: ReturnTargetKind.Place, placeId: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11' }),
    ).toBeNull()
  })
})

describe('the row a line screen returns to (data-model.md ReturnTargetKind.Row, design evaluation rule 41)', () => {
  const belAir = 'ch:1:sloid:87387'
  const cornavin = 'ch:1:sloid:87057'

  function opener(pairs: string[], stopId: string, text: string): string {
    const attributes = Object.entries(rowOpenerAttributes(pairs, stopId))
      .map(([name, value]) => `${name}='${value}'`)
      .join(' ')

    return `<button ${attributes}>${text}</button>`
  }

  it('finds the row of the same stop holding one of its pairs, though the row gained or lost a pair', () => {
    const container = screenWith(
      [
        opener(['ojp:91014:D|R'], cornavin, '14 at Cornavin'),
        opener(['ojp:91014:D|R', 'ojp:91018:D|R'], belAir, '14 at Bel-Air'),
        opener(['ojp:91012:D|R'], belAir, '12 at Bel-Air'),
      ].join(''),
    )

    expect(
      returnTargetElement(container, { kind: ReturnTargetKind.Row, pairs: ['ojp:91014:D|R'], stopId: belAir })
        ?.textContent,
    ).toBe('14 at Bel-Air')
    expect(
      returnTargetElement(container, { kind: ReturnTargetKind.Row, pairs: ['ojp:91014:D|R'], stopId: cornavin })
        ?.textContent,
    ).toBe('14 at Cornavin')
  })

  it('takes the row holding one of its pairs at another stop when its stop no longer has it', () => {
    const container = screenWith(opener(['ojp:91014:D|R'], cornavin, '14 at Cornavin'))

    expect(
      returnTargetElement(container, { kind: ReturnTargetKind.Row, pairs: ['ojp:91014:D|R'], stopId: belAir })
        ?.textContent,
    ).toBe('14 at Cornavin')
  })

  it('finds nothing when no row holds one of its pairs', () => {
    const container = screenWith(opener(['ojp:91012:D|R'], belAir, '12 at Bel-Air'))

    expect(
      returnTargetElement(container, { kind: ReturnTargetKind.Row, pairs: ['ojp:91014:D|R'], stopId: belAir }),
    ).toBeNull()
  })
})

describe('screenArrivalElement (focus table: a screen opened from the menu takes the focus on its h1)', () => {
  const markup = `<h1 ${focusMarkMarkup(FocusMark.Heading)} tabindex="-1">Paramètres</h1><button ${focusMarkMarkup(FocusMark.Menu)}>menu</button>`

  it('focuses the heading on an opening, and nothing on a reload', () => {
    const container = screenWith(markup)

    expect(screenArrivalElement(container, ArrivalKind.Opened, undefined)?.tagName).toBe('H1')
    expect(screenArrivalElement(container, ArrivalKind.Initial, { kind: ReturnTargetKind.Menu })).toBeNull()
  })

  it('focuses the control it came back to, or the heading when that control is gone', () => {
    const container = screenWith(markup)

    expect(screenArrivalElement(container, ArrivalKind.Returned, { kind: ReturnTargetKind.Menu })?.textContent).toBe(
      'menu',
    )
    expect(
      screenArrivalElement(container, ArrivalKind.Returned, { kind: ReturnTargetKind.HeaderSearch })?.tagName,
    ).toBe('H1')
  })
})
