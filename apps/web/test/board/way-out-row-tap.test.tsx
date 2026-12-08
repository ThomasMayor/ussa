import { type Departure, Reach, TransportMode, type WayOut } from '@nearby-departures/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rowOpenerOf } from '../../src/board/row-opener.ts'
import { WayOutRow } from '../../src/board/way-out-row.tsx'
import { t } from '../../src/i18n/t.ts'
import type { LineOpening } from '../../src/line/line-opening.ts'
import { cssRuleOf } from '../support/css-rules.ts'
import { wayOutIdentity } from '../support/way-outs.ts'

const stylesheets = import.meta.glob<string>('../../src/styles/rows.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const now = Date.parse('2026-11-19T07:31:56+01:00')
const minute = 60_000
const rowWidth = 400
const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'

function departure(minutes: number, stopId = belAir, destination = 'Bernex-Vailly'): Departure {
  const at = new Date(now + minutes * minute).toISOString()

  return {
    destinationId: `test:${destination}`,
    stopId,
    platform: 'B',
    lineId: 'ojp:91014:D',
    directionId: 'R',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination,
    timetabledAt: at,
    estimatedAt: at,
    cancelled: false,
    extraTrip: false,
    tripId: `trip-${String(minutes)}`,
    situationIds: [],
  }
}

const wayOut: WayOut = {
  ...wayOutIdentity('ojp:91014:D|R', belAir, TransportMode.Tram, '14'),
  pairs: ['ojp:91014:D|R', 'ojp:91014:E|R'],
  nextDepartures: [departure(3), departure(8)],
  otherStops: [{ stopId: cornavin, nextDepartures: [departure(6, cornavin)] }],
}

const tram14Opening: LineOpening = {
  mode: TransportMode.Tram,
  lineCode: '14',
  lineColour: undefined,
  pairs: ['ojp:91014:D|R', 'ojp:91014:E|R'],
  stopIds: [belAir, cornavin],
  rowStopId: belAir,
  title: 'Bernex-Vailly',
  titleDestinationId: 'test:Bernex-Vailly',
}

interface Handlers {
  onOpenLine: ReturnType<typeof vi.fn<(opening: LineOpening) => void>>
  onToggleOtherStops: ReturnType<typeof vi.fn<() => void>>
}

function renderRow(
  shown: WayOut = wayOut,
  { expanded = false, hides = true }: { expanded?: boolean; hides?: boolean } = {},
): Handlers {
  const handlers: Handlers = { onOpenLine: vi.fn(), onToggleOtherStops: vi.fn() }
  render(
    <ul>
      <WayOutRow
        reach={Reach.FromRider}
        wayOut={shown}
        stops={
          new Map([
            [belAir, { name: 'Genève, Bel-Air', walkingDistanceMeters: 20 }],
            [cornavin, { name: 'Genève, gare Cornavin', walkingDistanceMeters: 370 }],
          ])
        }
        now={now}
        expanded={expanded}
        onToggleOtherStops={handlers.onToggleOtherStops}
        onHideLine={hides ? () => Promise.resolve(true) : undefined}
        onOpenLine={handlers.onOpenLine}
      />
    </ul>,
  )

  return handlers
}

function item(): HTMLElement {
  return screen.getByRole('listitem')
}

function part(selector: string): HTMLElement {
  const found = item().querySelector<HTMLElement>(selector)
  if (found === null) {
    throw new Error(`No ${selector}`)
  }

  return found
}

function pointer(type: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number): void {
  fireEvent[type](item(), { clientX: x, clientY: 300, pointerId: 1, isPrimary: true })
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 0, y: 0, width: rowWidth, height: 70 }),
  )
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(rowWidth)
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value: () => ({ finished: Promise.resolve(), cancel: () => undefined }),
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('a row opens the departures of its line (FR-016, AS-4.1, AS-4.6, design evaluation rules 36 and 37)', () => {
  it('opens on a tap anywhere on the row outside its own controls, with every stop of the row', () => {
    const { onOpenLine } = renderRow()

    fireEvent.click(part('.way-out-meta'))
    fireEvent.click(part('.way-out-times'))

    expect(onOpenLine).toHaveBeenCalledTimes(2)
    expect(onOpenLine).toHaveBeenLastCalledWith(tram14Opening)
  })

  it('makes the destination the control that opens it, named with the line, the direction and « tous les départs »', () => {
    const { onOpenLine } = renderRow()
    const opener = screen.getByRole('button', {
      name: t('line.open', { mode: 'Tram', line: '14', destination: 'Bernex-Vailly' }),
    })

    fireEvent.click(opener)

    expect(opener.textContent).toBe('Bernex-Vailly')
    expect(onOpenLine).toHaveBeenCalledOnce()
    expect(onOpenLine).toHaveBeenCalledWith(tram14Opening)
  })

  it('never opens from the badge, from « +n » or from the open « Masquer la ligne » strip', () => {
    const { onOpenLine, onToggleOtherStops } = renderRow()

    fireEvent.click(screen.getByRole('button', { name: t('board.line.actions', { mode: 'Tram', line: '14' }) }))
    fireEvent.click(part('.line-actions-hide'))
    fireEvent.click(part('button.other-stops-toggle'))

    expect(onToggleOtherStops).toHaveBeenCalledOnce()
    expect(onOpenLine).not.toHaveBeenCalled()
  })

  it('never opens after a swipe, whose click is held back', () => {
    const { onOpenLine } = renderRow()
    pointer('pointerDown', 100)
    pointer('pointerMove', 112)
    pointer('pointerMove', 140)
    pointer('pointerUp', 140)

    fireEvent.click(part('.way-out-meta'))

    expect(onOpenLine).not.toHaveBeenCalled()
  })

  it('opens the line of its parent row from an unfolded « aussi à » row', () => {
    const { onOpenLine } = renderRow(wayOut, { expanded: true })

    fireEvent.click(part('.other-stop'))

    expect(onOpenLine).toHaveBeenCalledWith(tram14Opening)
  })

  it('takes the row stop alone for a row with no other stop ("par arrêt" and stop boards)', () => {
    const { onOpenLine } = renderRow({ ...wayOut, attachedStopId: cornavin, otherStops: [] }, { hides: false })

    fireEvent.click(part('.line-badge'))

    expect(onOpenLine).toHaveBeenCalledWith({ ...tram14Opening, stopIds: [cornavin], rowStopId: cornavin })
  })

  it('marks its destination with its stop and its pairs, so that back finds the row of the right stop', () => {
    const stops = new Map([
      [belAir, { name: 'Genève, Bel-Air' }],
      [cornavin, { name: 'Genève, gare Cornavin' }],
    ])
    render(
      <ul>
        {[belAir, cornavin].map((stopId) => (
          <WayOutRow
            reach={Reach.FromRider}
            key={stopId}
            wayOut={{ ...wayOut, attachedStopId: stopId, otherStops: [] }}
            stops={stops}
            now={now}
            expanded={false}
            onToggleOtherStops={() => undefined}
            onOpenLine={() => undefined}
          />
        ))}
      </ul>,
    )
    const list = screen.getByRole('list')
    const [atBelAir, atCornavin] = list.querySelectorAll('.way-out-open')

    expect(rowOpenerOf(list, ['ojp:91014:E|R'], cornavin)).toBe(atCornavin)
    expect(rowOpenerOf(list, ['ojp:91014:D|R'], belAir)).toBe(atBelAir)
  })

  it('has no chevron and no sign that it opens, only a pressed state', () => {
    renderRow({ ...wayOut, otherStops: [] })

    expect(item().innerHTML).not.toContain('M6 9l6 6 6-6')
    expect(item().innerHTML).not.toContain('M9 6l6 6-6 6')
    expect(part('.way-out-row').classList.contains('way-out-row-opens')).toBe(true)
    expect(cssRuleOf(stylesheets, '.way-out-row-opens:active:not(:has(button:active))')).toMatch(/background:/)
  })

  it('starts the hit area of « +n » under the destination line (owner decision of 2026-12-01)', () => {
    const before = cssRuleOf(stylesheets, '.other-stops-toggle::before')
    const heading = cssRuleOf(stylesheets, '.way-out-heading')

    expect(before).toMatch(/top: anchor\(--way-out-heading bottom\)/)
    expect(before).toMatch(/bottom: 0/)
    expect(heading).toMatch(/anchor-name: --way-out-heading/)
  })
})
