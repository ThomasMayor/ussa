import { BoardView, type Departure, type NearbyBoard, TransportMode } from '@nearby-departures/core'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { useState } from 'preact/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import {
  belAir,
  board,
  departure,
  minute,
  nearbyChrome,
  now,
  rows,
  station,
  viewOf,
} from '../support/board-screen-fixtures.ts'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import { modeBadgeClasses } from '../../src/board/line-badge.tsx'
import type { BoardScreenView } from '../../src/board/use-nearby-board.ts'
import { attributionLinkName } from '../support/attribution.ts'

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function SwitchableBoardScreen({ view }: { view: BoardScreenView }) {
  const [boardView, setBoardView] = useState(BoardView.ByLine)
  return <BoardScreen chrome={{ ...nearbyChrome(), boardView, onBoardViewChange: setBoardView }} view={view} />
}

describe('BoardScreen by stop (T086, AS-6.1, AS-6.2, FR-026)', () => {
  function byStopButton(): HTMLElement {
    return within(screen.getByRole('group', { name: t('board.view') })).getByRole('button', {
      name: t('board.view.byStop'),
    })
  }

  function byLineButton(): HTMLElement {
    return within(screen.getByRole('group', { name: t('board.view') })).getByRole('button', {
      name: t('board.view.byLine'),
    })
  }

  it('regroups the rows under each stop, nearest first, with the stop named once in its heading', () => {
    render(<SwitchableBoardScreen view={viewOf({})} />)
    fireEvent.click(byStopButton())
    const sections = screen.getAllByRole('region')
    expect(sections.map((section) => section.querySelector('.stop-group-name')?.textContent)).toEqual([
      'Bel-Air',
      'Genève',
    ])
    expect(within(sections[0] ?? document.body).getAllByRole('listitem')).toHaveLength(2)
    expect(within(sections[1] ?? document.body).getAllByRole('listitem')).toHaveLength(1)
    expect(sections[0]?.querySelector('.stop-group-header')?.textContent).toContain(
      t('board.walkingDistance', { meters: 20 }),
    )
    const meta = sections[0]?.querySelector('.way-out-meta')?.textContent ?? ''
    expect(meta).not.toContain('Bel-Air')
    expect(meta).toContain(t('departure.platform', { platform: 'C' }))
  })

  it('shows the modes of each stop in its header as chips in the mode colours, hidden from screen readers', () => {
    render(<SwitchableBoardScreen view={viewOf({})} />)
    fireEvent.click(byStopButton())
    const chips = [...(screen.getAllByRole('region')[0]?.querySelectorAll('.stop-group-mode') ?? [])]

    expect(chips.map((chip) => chip.className)).toEqual([
      `stop-group-mode ${modeBadgeClasses(TransportMode.Bus)}`,
      `stop-group-mode ${modeBadgeClasses(TransportMode.Tram)}`,
    ])
    expect(chips[0]?.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('says a nearby stop has no departure in the hour', () => {
    const quiet = { ...station, id: 'ch:1:sloid:8592', name: 'Genève, Nations', walkingDistanceMeters: 900 }
    render(<SwitchableBoardScreen view={viewOf({ board: { ...board, stops: [belAir, station, quiet] } })} />)
    fireEvent.click(byStopButton())
    const last = screen.getAllByRole('region')[2]
    expect(last?.querySelector('.stop-group-name')?.textContent).toBe('Nations')
    expect(last?.textContent).toContain(t('board.stopEmpty'))
    expect(within(last ?? document.body).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('returns to the line view in one more tap', () => {
    render(<SwitchableBoardScreen view={viewOf({})} />)
    fireEvent.click(byStopButton())
    fireEvent.click(byLineButton())
    expect(screen.queryAllByRole('region')).toHaveLength(0)
    expect(rows()).toHaveLength(3)
    expect(byLineButton().getAttribute('aria-pressed')).toBe('true')
  })

  it('shows each view from its top, with the nearest stop first, whatever the scroll of the other (review cycle 11)', () => {
    render(<SwitchableBoardScreen view={viewOf({})} />)
    const scroller = screen.getByTestId('board-scroller')
    scroller.scrollTop = 400
    fireEvent.click(byStopButton())
    expect(scroller.scrollTop).toBe(0)
    scroller.scrollTop = 250
    fireEvent.click(byLineButton())
    expect(scroller.scrollTop).toBe(0)
  })

  it('keeps the attribution in the stop view', () => {
    render(<SwitchableBoardScreen view={viewOf({})} />)
    fireEvent.click(byStopButton())
    expect(screen.getByRole('link', { name: attributionLinkName })).toBeDefined()
  })
})

describe('BoardScreen other stops (T068, AS-3.2, review cycle 7)', () => {
  function merged(lineId: string, stopId: string, minutes: number): Departure {
    return departure({
      lineId,
      directionId: 'H',
      lineCode: '18',
      destination: 'CERN',
      destinationId: 'ch:1:sloid:87918',
      stopId,
      timetabledAt: new Date(now + minutes * minute).toISOString(),
      tripId: `${lineId}-${stopId}-${String(minutes)}`,
    })
  }

  function boardOf(departures: Departure[]): NearbyBoard {
    return { ...board, departures }
  }

  it('attaches a tied row to the nearest stop of the board, as the server lists them', () => {
    render(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ board: boardOf([merged('ojp:A', station.id, 3), merged('ojp:A', belAir.id, 3)]) })}
      />,
    )
    expect(rows()[0]?.querySelector('.way-out-stop')?.textContent).toBe('Bel-Air')
  })

  it('keeps the other stops revealed when a smaller pair joins the row and changes its key', () => {
    const first = boardOf([merged('ojp:B', belAir.id, 3), merged('ojp:B', station.id, 5)])
    const { rerender } = render(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: first })} />)
    const toggle = () => screen.getByRole('button', { name: new RegExp(t('board.otherStops', { stops: 'Genève' })) })
    fireEvent.click(toggle())
    rerender(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ board: boardOf([merged('ojp:A', belAir.id, 2), ...first.departures]) })}
      />,
    )
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
  })

  it('folds a row of two merged pairs in one tap', () => {
    render(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ board: boardOf([merged('ojp:A', belAir.id, 3), merged('ojp:B', station.id, 5)]) })}
      />,
    )
    const toggle = () => screen.getByRole('button', { name: new RegExp(t('board.otherStops', { stops: 'Genève' })) })
    fireEvent.click(toggle())
    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
  })

  it('closes the panel of a row whose other stops are gone after a refresh (review cycle 8)', () => {
    const first = boardOf([merged('ojp:A', belAir.id, 3), merged('ojp:A', station.id, 5)])
    const { rerender } = render(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: first })} />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('board.otherStops', { stops: 'Genève' })) }))
    const panel = () => screen.queryByRole('group', { name: t('board.otherStops', { stops: 'Genève' }) })
    expect(panel()).not.toBeNull()
    rerender(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: boardOf([merged('ojp:A', belAir.id, 3)]) })} />)
    expect(panel()).toBeNull()
    expect(document.querySelector('.other-stops')).toBeNull()
  })

  function line19(stopId: string, minutes: number): Departure {
    return { ...merged('ojp:C', stopId, minutes), lineCode: '19', destinationId: 'ch:1:sloid:1' }
  }

  const lineA = [merged('ojp:A', belAir.id, 3), merged('ojp:A', station.id, 5)]
  const lineC = [line19(belAir.id, 4), line19(station.id, 6)]

  function toggleOf(lineCode: string): HTMLElement {
    const row = rows().find((item) => item.querySelector('.line-code')?.textContent === lineCode)
    if (row === undefined) {
      throw new Error(`No row for line ${lineCode}`)
    }

    return within(row).getByRole('button', { name: new RegExp(t('board.otherStops', { stops: 'Genève' })) })
  }

  it('keeps another revealed row open when a row is toggled (review cycle 8)', () => {
    render(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: boardOf([...lineA, ...lineC]) })} />)
    fireEvent.click(toggleOf('18'))
    fireEvent.click(toggleOf('19'))
    expect(toggleOf('18').getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(toggleOf('19'))
    expect(toggleOf('18').getAttribute('aria-expanded')).toBe('true')
  })

  it('forgets a revealed row that left the board once another row is revealed (review cycle 8)', () => {
    const { rerender } = render(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: boardOf(lineA) })} />)
    fireEvent.click(toggleOf('18'))
    rerender(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: boardOf(lineC) })} />)
    fireEvent.click(toggleOf('19'))
    rerender(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: boardOf([...lineA, ...lineC]) })} />)
    expect(toggleOf('18').getAttribute('aria-expanded')).toBe('false')
  })

  it('forgets a revealed row that left the board once another row is folded (review cycle 8)', () => {
    const { rerender } = render(
      <BoardScreen chrome={nearbyChrome()} view={viewOf({ board: boardOf([...lineA, ...lineC]) })} />,
    )
    fireEvent.click(toggleOf('18'))
    fireEvent.click(toggleOf('19'))
    rerender(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: boardOf(lineC) })} />)
    fireEvent.click(toggleOf('19'))
    rerender(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: boardOf([...lineA, ...lineC]) })} />)
    expect(toggleOf('18').getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps the other stops of a row revealed after a refresh changes the row key', () => {
    const first = boardOf([merged('ojp:A', belAir.id, 3), merged('ojp:B', station.id, 5)])
    const { rerender } = render(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: first })} />)
    const toggle = () => screen.getByRole('button', { name: new RegExp(t('board.otherStops', { stops: 'Genève' })) })
    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-expanded')).toBe('true')

    const refreshed = boardOf([merged('ojp:B', belAir.id, 4), merged('ojp:B', station.id, 6)])
    rerender(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: refreshed })} />)

    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
  })
})
