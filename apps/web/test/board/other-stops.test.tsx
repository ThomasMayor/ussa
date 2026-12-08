import { Reach, type WayOutStop } from '@nearby-departures/core'
import { cleanup, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OtherStopsPanel, OtherStopsToggle } from '../../src/board/other-stops.tsx'
import type { StopInfo } from '../../src/board/departure-times.tsx'
import { t } from '../../src/i18n/t.ts'
import { departure, now } from '../support/board-screen-fixtures.ts'

afterEach(cleanup)

const stops: ReadonlyMap<string, StopInfo> = new Map([
  ['cornavin', { name: 'Genève, gare Cornavin', walkingDistanceMeters: 300 }],
  ['bel-air', { name: 'Genève, Bel-Air', walkingDistanceMeters: 120 }],
  ['coutance', { name: 'Genève, Coutance', walkingDistanceMeters: 220 }],
])

function otherStop(stopId: string): WayOutStop {
  return { stopId, nextDepartures: [departure({ stopId, tripId: `trip-${stopId}` })] }
}

function renderToggle(stopIds: readonly string[]) {
  render(<OtherStopsToggle otherStops={stopIds.map(otherStop)} stops={stops} expanded={false} onToggle={vi.fn()} />)
}

describe('board.otherStops (handoff §4 Lists: the other stops through Intl.ListFormat)', () => {
  it('names one other stop', () => {
    renderToggle(['cornavin'])
    expect(screen.getByRole('button').textContent).toContain(t('board.otherStops', { stops: 'gare Cornavin' }))
  })

  it('joins two other stops with "et"', () => {
    renderToggle(['cornavin', 'bel-air'])
    expect(screen.getByRole('button').textContent).toContain(
      t('board.otherStops', { stops: 'gare Cornavin et Bel-Air' }),
    )
  })

  it('joins three other stops with commas before the "et"', () => {
    renderToggle(['cornavin', 'bel-air', 'coutance'])
    expect(screen.getByRole('button').textContent).toContain(
      t('board.otherStops', { stops: 'gare Cornavin, Bel-Air et Coutance' }),
    )
  })

  it('falls back on the stop id for a stop the board does not list', () => {
    renderToggle(['cornavin', 'unknown-stop'])
    expect(screen.getByRole('button').textContent).toContain(
      t('board.otherStops', { stops: 'gare Cornavin et unknown-stop' }),
    )
  })

  it('names the opened panel with the same list', () => {
    render(
      <OtherStopsPanel
        reach={Reach.FromRider}
        otherStops={['cornavin', 'bel-air'].map(otherStop)}
        stops={stops}
        rowLeading={undefined}
        now={now}
      />,
    )
    expect(
      screen.getByRole('group', { name: t('board.otherStops', { stops: 'gare Cornavin et Bel-Air' }) }),
    ).toBeDefined()
  })
})

describe('the other stops of a row around a place (003 FR-010: no departure is too late there)', () => {
  const soon = departure({ stopId: 'cornavin', tripId: 'soon', timetabledAt: new Date(now + 2 * 60_000).toISOString() })
  const later = departure({
    stopId: 'cornavin',
    tripId: 'later',
    timetabledAt: new Date(now + 15 * 60_000).toISOString(),
  })
  const panel = (reach: Reach) => (
    <OtherStopsPanel
      reach={reach}
      otherStops={[{ stopId: 'cornavin', nextDepartures: [soon, later] }]}
      stops={stops}
      rowLeading={undefined}
      now={now}
    />
  )

  it('draws the walking gate before the first reachable departure around the rider, and none around a place', () => {
    const { rerender } = render(panel(Reach.FromRider))
    expect(document.querySelector('.walk-gate')).not.toBeNull()

    rerender(panel(Reach.NotJudged))
    expect(document.querySelector('.walk-gate')).toBeNull()
  })
})
