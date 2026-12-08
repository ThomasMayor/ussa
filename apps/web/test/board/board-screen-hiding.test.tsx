import { BoardScreenState, BoardView, type HiddenLine, TransportMode } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import type { BoardChrome } from '../../src/board/board-chrome.ts'
import type { BoardScreenView } from '../../src/board/use-nearby-board.ts'
import { t } from '../../src/i18n/t.ts'
import { ScreenMessageProvider } from '../../src/ui/screen-message.tsx'
import { renderAnnounced } from '../support/announced.tsx'
import { board, belAir, nearbyChrome, now, station, stopChrome, viewOf } from '../support/board-screen-fixtures.ts'
import { heardNext, stateCard } from '../support/board-states.ts'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'

const tram14: HiddenLine = { lineIds: ['ojp:91014:_x0020_'], lineCode: '14', mode: TransportMode.Tram }
const bus2: HiddenLine = { lineIds: ['ojp:92002:Q'], lineCode: '2', mode: TransportMode.Bus }
const trainL2: HiddenLine = { lineIds: ['ojp:910L2:B'], lineCode: 'L2', mode: TransportMode.Train }

function without(lines: readonly HiddenLine[]): typeof board {
  const lineIds = lines.flatMap((line) => line.lineIds)

  return { ...board, departures: board.departures.filter((departure) => !lineIds.includes(departure.lineId)) }
}

interface Deferred {
  promise: Promise<boolean>
  resolve: (kept: boolean) => void
}

function deferred(): Deferred {
  let resolve: (kept: boolean) => void = () => undefined
  const promise = new Promise<boolean>((done) => {
    resolve = done
  })

  return { promise, resolve }
}

function hidingChrome(hiddenLinesHere: HiddenLine[] = []) {
  const onHideLine = vi.fn<(line: HiddenLine) => Promise<boolean>>(() => Promise.resolve(true))
  const onShowLines = vi.fn<(lines: readonly HiddenLine[]) => Promise<boolean>>(() => Promise.resolve(true))

  return { ...nearbyChrome(), hiddenLinesHere, onHideLine, onShowLines }
}

function screenOf(chrome: BoardChrome, view: BoardScreenView) {
  return (
    <ScreenMessageProvider screenKey="board">
      <BoardScreen chrome={chrome} view={view} />
    </ScreenMessageProvider>
  )
}

function renderBoard(chrome: BoardChrome, view: BoardScreenView) {
  return renderAnnounced(screenOf(chrome, view))
}

function notice(): string | null | undefined {
  return document.querySelector('.board-notice')?.textContent
}

function messageStrip(): string | null | undefined {
  return document.querySelector('.message-strip')?.textContent
}

function departuresList(): HTMLElement {
  const found = document.querySelector<HTMLElement>(focusMarkSelector(FocusMark.List))
  if (found === null) {
    throw new Error('No departures list')
  }

  return found
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('BoardScreen notice of the hidden lines (T099, FR-023, research R13)', () => {
  it('names one hidden line whose departures it removes from this board', () => {
    renderBoard({ ...nearbyChrome(), hiddenLinesHere: [tram14] }, viewOf({ board: without([tram14]) }))

    expect(notice()).toBe('ligne 14 masquée')
  })

  it('names two hidden lines, then gives the count from three', () => {
    const { rerender } = renderBoard(
      { ...nearbyChrome(), hiddenLinesHere: [tram14, bus2] },
      viewOf({ board: without([tram14, bus2]) }),
    )

    expect(notice()).toBe('lignes 14 et 2 masquées')

    rerender(screenOf({ ...nearbyChrome(), hiddenLinesHere: [tram14, bus2, trainL2] }, viewOf({ board: without([]) })))

    expect(notice()).toBe('3 lignes masquées')
  })

  it('puts the hidden lines after the hidden modes', () => {
    renderBoard(
      {
        ...nearbyChrome(),
        shownModes: [TransportMode.Bus, TransportMode.Tram, TransportMode.Boat, TransportMode.CableTransport],
        hiddenLinesHere: [tram14],
      },
      viewOf({ board: without([tram14, trainL2]) }),
    )

    expect(notice()).toBe(`${t('board.modesHidden', { modes: t('mode.many.train') })} · ligne 14 masquée`)
  })

  it('names no hidden line on a stop board, which shows every line', () => {
    renderBoard(stopChrome(), viewOf({}))

    expect(notice() ?? '').not.toContain('masquée')
    expect(document.querySelectorAll('.way-out')).toHaveLength(3)
  })
})

describe('BoardScreen when every departure is of a hidden line (T099, FR-023)', () => {
  const emptied = () => viewOf({ screenState: BoardScreenState.EmptyBoard, board: without([tram14, bus2, trainL2]) })

  it('shows the sand card naming the lines, with « Afficher ces lignes »', () => {
    renderBoard({ ...nearbyChrome(), hiddenLinesHere: [tram14, bus2] }, emptied())

    expect(within(stateCard()).getByText('Tous les départs sont de lignes masquées')).toBeDefined()
    expect(within(stateCard()).getByText('Les lignes 14 et 2 sont masquées.')).toBeDefined()
    expect(screen.getByRole('button', { name: t('state.action.showLines') })).toBeDefined()
  })

  it('shows the lines again, then focuses the list and says which lines came back', async () => {
    const shown = deferred()
    const chrome = hidingChrome([tram14, bus2])
    chrome.onShowLines.mockReturnValue(shown.promise)
    const { rerender } = renderBoard(chrome, emptied())
    const action = screen.getByRole('button', { name: t('state.action.showLines') })
    action.focus()
    fireEvent.click(action)

    expect(chrome.onShowLines).toHaveBeenCalledExactlyOnceWith([tram14, bus2])

    rerender(screenOf({ ...chrome, hiddenLinesHere: [] }, viewOf({})))
    shown.resolve(true)
    await settle()

    expect(document.activeElement).toBe(departuresList())
    expect(await heardNext()).toBe('2 lignes réaffichées.')
  })

  it('shows the same card, not the loading card, on a stale board whose shown lines are all hidden', () => {
    renderBoard(
      hidingChrome([tram14, bus2, trainL2]),
      viewOf({ screenState: BoardScreenState.Stale, board: without([tram14, bus2, trainL2]) }),
    )

    expect(within(stateCard()).getByText('Tous les départs sont de lignes masquées')).toBeDefined()
    expect(screen.getByRole('button', { name: t('state.action.showLines') })).toBeDefined()
  })

  it('keeps the card and says so, heard and shown, when the phone refuses (FR-007)', async () => {
    const chrome = hidingChrome([tram14])
    chrome.onShowLines.mockResolvedValue(false)
    renderBoard(chrome, viewOf({ screenState: BoardScreenState.EmptyBoard, board: without([tram14, bus2, trainL2]) }))
    const action = screen.getByRole('button', { name: t('state.action.showLines') })
    action.focus()
    fireEvent.click(action)
    await settle()

    const refusal = "la ligne 14 n'a pas pu être réaffichée · le téléphone ne peut pas enregistrer ce changement"
    expect(messageStrip()).toBe(refusal)
    expect(document.activeElement).toBe(action)
    expect(await heardNext()).toBe(
      "La ligne 14 n'a pas pu être réaffichée. Le téléphone ne peut pas enregistrer ce changement.",
    )
  })
})

describe('BoardScreen by stop with hidden lines (T099, design evaluation rule 11)', () => {
  it('says a stop shows only hidden lines, and keeps the plain empty text for another stop', () => {
    const chrome = { ...nearbyChrome(), boardView: BoardView.ByStop, stopsOnlyHidden: [station.id] }
    renderBoard(chrome, viewOf({ board: without([trainL2]) }))

    const stationGroup = screen.getByRole('region', { name: new RegExp(`^${station.name}`) })
    expect(within(stationGroup).getByText(t('board.stopOnlyHiddenLines'))).toBeDefined()

    const belAirGroup = screen.getByRole('region', { name: new RegExp(`^${belAir.name.replace('Genève, ', '')}`) })
    expect(belAirGroup.querySelector('.stop-empty')).toBeNull()
  })

  it('swipes and unfolds the badge in the "by stop" view too', () => {
    const chrome = { ...nearbyChrome(), boardView: BoardView.ByStop }
    renderBoard(chrome, viewOf({}))

    expect(document.querySelectorAll('.way-out-swipeable')).toHaveLength(3)
    expect(screen.getByRole('button', { name: t('board.line.actions', { mode: 'Tram', line: '14' }) })).toBeDefined()
  })
})

describe('BoardScreen hiding a line from its badge (T099, AS-6.1, AS-6.3, design focus rule 3)', () => {
  function hideTram14(chrome: ReturnType<typeof hidingChrome>): void {
    fireEvent.click(screen.getByRole('button', { name: t('board.line.actions', { mode: 'Tram', line: '14' }) }))
    const hide = screen.getByRole('button', { name: t('board.line.hide', { line: '14' }) })
    hide.focus()
    fireEvent.click(hide)

    expect(chrome.onHideLine).toHaveBeenCalledExactlyOnceWith(tram14)
  }

  it('hides the line, sends the focus to the list and says how to show it again', async () => {
    const hidden = deferred()
    const chrome = hidingChrome()
    chrome.onHideLine.mockReturnValue(hidden.promise)
    const { rerender } = renderBoard(chrome, viewOf({}))
    hideTram14(chrome)

    rerender(screenOf({ ...chrome, hiddenLinesHere: [tram14] }, viewOf({ board: without([tram14]) })))
    hidden.resolve(true)
    await settle()

    expect(document.activeElement).toBe(departuresList())
    expect(notice()).toBe('ligne 14 masquée')
    expect(await heardNext()).toBe('Ligne 14 masquée. Pour la réafficher : menu, Paramètres.')
  })

  it('sends the focus to the card title when the board empties', async () => {
    const hidden = deferred()
    const chrome = hidingChrome()
    chrome.onHideLine.mockReturnValue(hidden.promise)
    const onlyTram14 = { ...board, departures: board.departures.filter(({ lineCode }) => lineCode === '14') }
    const { rerender } = renderBoard(chrome, viewOf({ board: onlyTram14 }))
    hideTram14(chrome)

    rerender(
      screenOf(
        { ...chrome, hiddenLinesHere: [tram14] },
        viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...onlyTram14, departures: [] } }),
      ),
    )
    hidden.resolve(true)
    await settle()

    expect(document.activeElement).toBe(stateCard().querySelector(focusMarkSelector(FocusMark.Title)))
    expect(await heardNext()).toBe('Ligne 14 masquée. Pour la réafficher : menu, Paramètres.')
  })

  it('sends the focus to the card title when a hiding made away from the focus, as by a swipe, empties the board', async () => {
    const hidden = deferred()
    const chrome = hidingChrome()
    chrome.onHideLine.mockReturnValue(hidden.promise)
    const onlyTram14 = { ...board, departures: board.departures.filter(({ lineCode }) => lineCode === '14') }
    const { rerender } = renderBoard(chrome, viewOf({ board: onlyTram14 }))
    fireEvent.click(screen.getByRole('button', { name: t('board.line.actions', { mode: 'Tram', line: '14' }) }))
    fireEvent.click(screen.getByRole('button', { name: t('board.line.hide', { line: '14' }) }))

    rerender(
      screenOf(
        { ...chrome, hiddenLinesHere: [tram14] },
        viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...onlyTram14, departures: [] } }),
      ),
    )
    hidden.resolve(true)
    await settle()

    expect(document.activeElement).toBe(stateCard().querySelector(focusMarkSelector(FocusMark.Title)))
    expect(await heardNext()).toBe('Ligne 14 masquée. Pour la réafficher\u00A0: menu, Paramètres.')
  })

  it('keeps the line and the focus, and says so, heard and shown, when the phone refuses (FR-007)', async () => {
    const chrome = hidingChrome()
    chrome.onHideLine.mockResolvedValue(false)
    renderBoard(chrome, viewOf({}))
    hideTram14(chrome)
    await settle()

    expect(messageStrip()).toBe(
      "la ligne 14 n'a pas pu être masquée · le téléphone ne peut pas enregistrer ce changement",
    )
    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('board.line.hide', { line: '14' }) }))
    expect(await heardNext()).toBe(
      "La ligne 14 n'a pas pu être masquée. Le téléphone ne peut pas enregistrer ce changement.",
    )
  })
})
