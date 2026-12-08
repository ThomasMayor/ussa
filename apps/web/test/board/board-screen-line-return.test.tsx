import { BoardView } from '@nearby-departures/core'
import { cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { useState } from 'preact/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArrivalKind, type ReturnTarget, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import type { KeptList } from '../../src/board/board-list.tsx'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import { t } from '../../src/i18n/t.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { board, departure, minute, nearbyChrome, now, station, viewOf } from '../support/board-screen-fixtures.ts'
import { heardNext } from '../support/board-states.ts'

const tram14Pair = 'ojp:91014:_x0020_|H'
const mergedBoard = {
  ...board,
  departures: [
    ...board.departures,
    departure({
      stopId: station.id,
      tripId: 'tram-14-station',
      timetabledAt: new Date(now + 9 * minute).toISOString(),
    }),
  ],
}
const toTheRow: ReturnTarget = { kind: ReturnTargetKind.Row, pairs: [tram14Pair], stopId: 'ch:1:sloid:87387' }
const opener = () =>
  screen.getByRole('button', { name: t('line.open', { mode: 'Tram', line: '14', destination: 'P+R Bernex' }) })

function renderBoard(arrival: ArrivalKind, returnTo: ReturnTarget | undefined, keptLists: Map<string, KeptList>) {
  renderAnnounced(
    <BoardScreen
      chrome={{ ...nearbyChrome(), onOpenLine: vi.fn() }}
      view={viewOf({ board: mergedBoard })}
      arrival={arrival}
      returnTo={returnTo}
      keptLists={keptLists}
    />,
  )
}

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('back from a line screen to its board (design evaluation rule 41, AS-4.5)', () => {
  it('keeps the place in the list and the unfolded rows while the rider looks at the board', () => {
    const keptLists = new Map<string, KeptList>()
    renderBoard(ArrivalKind.Initial, undefined, keptLists)
    const scroller = screen.getByTestId('board-scroller')

    fireEvent.click(screen.getByRole('button', { name: /aussi à/ }))
    scroller.scrollTop = 140
    fireEvent.scroll(scroller)

    expect(keptLists.get('nearby')).toEqual({ scrollTop: 140, width: 0, expandedPairs: new Set([tram14Pair]) })
  })

  it('keeps the list as it is when the rider opens a line, without a scroll of their own', () => {
    const keptLists = new Map<string, KeptList>()
    renderBoard(ArrivalKind.Initial, undefined, keptLists)
    screen.getByTestId('board-scroller').scrollTop = 140
    fireEvent.click(opener())

    expect(keptLists.get('nearby')).toEqual({ scrollTop: 140, width: 0, expandedPairs: new Set() })
  })

  it('gives the list its place and its unfolded rows back, the focus on the row, and says nothing', async () => {
    const keptLists = new Map<string, KeptList>([
      ['nearby', { scrollTop: 140, width: 0, expandedPairs: new Set([tram14Pair]) }],
    ])
    renderBoard(ArrivalKind.Returned, toTheRow, keptLists)

    expect(screen.getByTestId('board-scroller').scrollTop).toBe(140)
    expect(document.querySelector('.other-stop')).not.toBeNull()
    expect(document.activeElement).toBe(opener())
    expect(await heardNext()).toBe('')
  })

  it('gives nothing back on a return from another screen, which starts the list from its top', () => {
    const keptLists = new Map<string, KeptList>([
      ['nearby', { scrollTop: 140, width: 0, expandedPairs: new Set([tram14Pair]) }],
    ])
    renderBoard(ArrivalKind.Returned, { kind: ReturnTargetKind.HeaderSearch }, keptLists)

    expect(screen.getByTestId('board-scroller').scrollTop).toBe(0)
    expect(document.querySelector('.other-stop')).toBeNull()
  })

  it('folds the unfolded rows when the rider changes the view, as before 003', () => {
    function Switchable() {
      const [boardView, setBoardView] = useState(BoardView.ByLine)

      return (
        <BoardScreen
          chrome={{ ...nearbyChrome(), boardView, onBoardViewChange: setBoardView, onOpenLine: vi.fn() }}
          view={viewOf({ board: mergedBoard })}
        />
      )
    }

    renderAnnounced(<Switchable />)
    const viewButton = (name: string) =>
      within(screen.getByRole('group', { name: t('board.view') })).getByRole('button', { name })

    fireEvent.click(screen.getByRole('button', { name: /aussi à/ }))
    expect(document.querySelector('.other-stop')).not.toBeNull()
    fireEvent.click(viewButton(t('board.view.byStop')))
    fireEvent.click(viewButton(t('board.view.byLine')))

    expect(document.querySelector('.other-stop')).toBeNull()
  })
})
