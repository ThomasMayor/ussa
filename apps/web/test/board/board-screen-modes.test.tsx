import {
  BoardScreenState,
  type KnownTransportMode,
  knownTransportModes,
  type NearbyBoard,
  SearchRadius,
  TransportMode,
} from '@nearby-departures/core'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArrivalKind, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { modesLabel } from '../../src/board/mode-label.ts'
import { announce } from '../../src/i18n/announce.ts'
import { numberText } from '../../src/i18n/number.ts'
import { t } from '../../src/i18n/t.ts'
import { heardNext, stateCard } from '../support/board-states.ts'
import {
  board,
  nearbyChrome,
  now,
  shownModesAfterLastChange,
  stopChrome,
  viewOf,
} from '../support/board-screen-fixtures.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import type { BoardScreenView } from '../../src/board/use-nearby-board.ts'
import type { ShownModesChange } from '../../src/modes/shown-modes-change.ts'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function renderNearby(shownModes: readonly KnownTransportMode[], view: BoardScreenView = viewOf({})) {
  const chrome = { ...nearbyChrome(), shownModes, onShownModesChange: vi.fn<(change: ShownModesChange) => void>() }
  render(<BoardScreen chrome={chrome} view={view} />)
  return chrome
}

function menuControl(): HTMLElement {
  return screen.getByRole('button', { name: t('menu.open') })
}

function noFilterButton(): boolean {
  return screen.queryByRole('button', { name: new RegExp(`^${t('modes.filter')}`) }) === null
}

function notice(): string | null | undefined {
  return document.querySelector('.board-notice')?.textContent
}

const allButTrain = [TransportMode.Bus, TransportMode.Tram, TransportMode.Boat, TransportMode.CableTransport] as const

describe('BoardScreen and the modes shown, chosen in Paramètres (002 AS-5.2, 001 FR-014b)', () => {
  it('carries the menu in place of the mode filter button (002 FR-017)', () => {
    renderNearby(allButTrain)

    expect(noFilterButton()).toBe(true)
    expect(screen.queryByRole('group', { name: t('modes.filter') })).toBeNull()
    expect(menuControl().closest('header')).not.toBeNull()
  })

  it('says in the notice which modes are hidden (FR-014b)', () => {
    renderNearby([TransportMode.Bus, TransportMode.Tram, TransportMode.CableTransport])
    const hidden = `${t('mode.many.train')} et ${t('mode.many.boat')}`
    expect(notice()).toBe(t('board.modesHidden', { modes: hidden }))
  })

  it('shows no notice when every mode is shown, and the notice has no live role of its own', () => {
    renderNearby(knownTransportModes)
    expect(notice()).toBe('')
    expect(document.querySelector('.board-notice')?.getAttribute('role')).toBeNull()
  })

  it('puts the hidden modes and a poor accuracy in one notice', () => {
    renderNearby(allButTrain, viewOf({ fix: { latitude: 46.2047, longitude: 6.143, accuracyMeters: 180 } }))
    expect(notice()).toBe(
      `${t('board.modesHidden', { modes: t('mode.many.train') })} · ${t('board.accuracyPoor', { meters: 180 })}`,
    )
  })

  it('adds to the notice, after the hidden modes, that the view chosen will not be kept (002 FR-007)', () => {
    const chrome = { ...nearbyChrome(), shownModes: allButTrain, viewNotKept: true }
    render(<BoardScreen chrome={chrome} view={viewOf({})} />)

    expect(notice()).toBe(`${t('board.modesHidden', { modes: t('mode.many.train') })} · ${t('board.viewNotKept')}`)
  })

  it('adds to the notice, after the hidden modes, that the modes chosen will not be kept (owner decision of 2026-11-29)', () => {
    const chrome = { ...nearbyChrome(), shownModes: allButTrain, modesNotKept: true }
    render(<BoardScreen chrome={chrome} view={viewOf({})} />)

    expect(notice()).toBe(`${t('board.modesHidden', { modes: t('mode.many.train') })} · ${t('modes.notKept')}`)
  })

  it.each([BoardScreenState.EmptyBoard, BoardScreenState.NoStopNearby])(
    'keeps the header with its menu on %s, so hidden modes can be shown again (owner decision, Phase 10)',
    (screenState) => {
      renderNearby(allButTrain, viewOf({ screenState, board: { ...board, departures: [] } }))
      expect(document.querySelector('.state-title')?.textContent).toBe(
        screenState === BoardScreenState.EmptyBoard
          ? t('state.emptyBoard.titleHidden', { modes: t('mode.many.train') })
          : t('state.noStopNearby.titleHidden', { modes: t('mode.many.train'), radius: 300 }),
      )
      expect(document.querySelector('.board-header .data-age')).not.toBeNull()
      expect(menuControl().closest('.board-header')).not.toBeNull()
    },
  )

  it('names in the empty title the modes missing from the screen, hidden by the rider or by the answer (decision 21)', () => {
    const empty: NearbyBoard = { ...board, departures: [], hiddenModes: [TransportMode.Boat] }
    renderNearby(
      [TransportMode.Bus, TransportMode.Tram, TransportMode.Boat],
      viewOf({ screenState: BoardScreenState.EmptyBoard, board: empty }),
    )
    expect(document.querySelector('.state-title')?.textContent).toBe(
      t('state.emptyBoard.titleShown', { modes: `${t('mode.of.bus')} ou ${t('mode.of.tram')}` }),
    )
  })

  it('says which modes the shown board was asked without, even once they are shown again (review cycle 13)', () => {
    renderNearby(knownTransportModes, viewOf({ board: { ...board, hiddenModes: [TransportMode.Boat] } }))
    expect(notice()).toBe(t('board.modesHidden', { modes: t('mode.many.boat') }))
  })

  it.each([
    BoardScreenState.Offline,
    BoardScreenState.ProviderUnavailable,
    BoardScreenState.QuotaReached,
    BoardScreenState.ServerError,
    BoardScreenState.Stale,
  ])(
    'keeps the menu and the notice on %s when the hidden modes leave nothing of the kept board (review cycle 13)',
    (screenState) => {
      renderNearby(allButTrain, viewOf({ screenState, board: { ...board, departures: [] } }))
      expect(notice()).toBe(t('board.modesHidden', { modes: t('mode.many.train') }))
      expect(menuControl().closest('.board-header')).not.toBeNull()
    },
  )

  it('says the hidden modes on the empty screens they lead to, when the title names the shown modes', () => {
    renderNearby(
      [TransportMode.Bus, TransportMode.Tram],
      viewOf({ screenState: BoardScreenState.NoStopNearby, board: { ...board, stops: [] } }),
    )
    expect(notice()).toBe(
      t('board.modesHidden', {
        modes: modesLabel([TransportMode.Train, TransportMode.Boat, TransportMode.CableTransport]),
      }),
    )
    expect(document.querySelector('.board-header .data-age')?.textContent).toBe(t('board.live'))
  })

  it.each([BoardScreenState.LocationDenied, BoardScreenState.NoPositionFix, BoardScreenState.Loading])(
    'has no filter button on %s, only the menu',
    (screenState) => {
      renderNearby(allButTrain, viewOf({ screenState, board: undefined }))
      expect(noFilterButton()).toBe(true)
      expect(menuControl()).toBeDefined()
    },
  )

  it('has no filter and no hidden-modes notice on the board of a chosen stop (owner decision, Phase 10)', () => {
    render(<BoardScreen chrome={stopChrome()} view={viewOf({})} />)
    expect(noFilterButton()).toBe(true)
    expect(document.querySelector('.board-notice')).toBeNull()
  })
})

describe('"Afficher tous les modes" on the cards the filter emptied (AS-9.6, decisions 2 and 21)', () => {
  const showAll = t('state.action.showAllModes')
  const search = t('search.placeholder')
  const emptied = viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })
  const noStop = viewOf({ screenState: BoardScreenState.NoStopNearby, board: { ...board, stops: [], departures: [] } })

  function cardActions(): [string, boolean][] {
    return within(stateCard())
      .queryAllByRole('button')
      .map((button) => [button.textContent, button.classList.contains('state-action-primary')])
  }

  it('offers it first, as the primary action, then the stop search, on the empty board', () => {
    renderNearby(allButTrain, emptied)

    expect(cardActions()).toEqual([
      [showAll, true],
      [search, false],
    ])
  })

  it('offers it first, then the widening and the stop search, when no stop is nearby', () => {
    renderNearby(allButTrain, noStop)

    expect(cardActions()).toEqual([
      [showAll, true],
      [t('state.action.widen', { radius: numberText(600) }), false],
      [search, false],
    ])
  })

  it('offers it before the stop search alone once the radius is at its widest', () => {
    const chrome = {
      ...nearbyChrome(),
      shownModes: allButTrain,
      radius: SearchRadius.Widest,
      onWidenRadius: undefined,
    }
    render(<BoardScreen chrome={chrome} view={noStop} />)

    expect(cardActions()).toEqual([
      [showAll, true],
      [search, false],
    ])
  })

  it('shows every mode again, through the same change as a toggle (FR-014a store)', () => {
    const chrome = renderNearby(allButTrain, emptied)

    fireEvent.click(within(stateCard()).getByRole('button', { name: showAll }))

    expect(chrome.onShownModesChange).toHaveBeenCalledOnce()
    expect(shownModesAfterLastChange(chrome)).toEqual([...knownTransportModes])
  })

  it('stays offered while the answer still lacks a mode the rider shows, as the title names it (review cycle 28)', () => {
    renderNearby(
      knownTransportModes,
      viewOf({ ...emptied, board: { ...board, departures: [], hiddenModes: [TransportMode.Boat] } }),
    )

    expect(within(stateCard()).getByRole('button', { name: showAll })).toBeDefined()
  })

  it('is not offered once no mode is missing from the screen', () => {
    renderNearby(knownTransportModes, emptied)

    expect(within(stateCard()).queryByRole('button', { name: showAll })).toBeNull()
  })

  it('keeps the focus on the action while the answer still lacks the modes, then gives it to the state title once an answer stays empty, heard once (review cycle 28)', async () => {
    const chrome = {
      ...nearbyChrome(),
      shownModes: allButTrain,
      onShownModesChange: vi.fn<(change: ShownModesChange) => void>(),
    }
    const askedWithoutTrains = viewOf({
      ...emptied,
      board: { ...board, departures: [], hiddenModes: [TransportMode.Train] },
    })
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={askedWithoutTrains} />)
    const heardBefore = await heardNext()
    const button = within(stateCard()).getByRole('button', { name: showAll })
    button.focus()

    fireEvent.click(button)
    rerender(<BoardScreen chrome={{ ...chrome, shownModes: knownTransportModes }} view={askedWithoutTrains} />)

    expect(document.activeElement).toBe(button)
    expect(await heardNext()).toBe(heardBefore)

    rerender(
      <BoardScreen
        chrome={{ ...chrome, shownModes: knownTransportModes }}
        view={viewOf({ ...emptied, board: { ...board, departures: [] }, answerNumber: 1 })}
      />,
    )

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: t('state.emptyBoard.title') }))
    expect(await heardNext()).toBe(announce(t('announce.allModes')))
  })

  it('gives the focus to the list "Départs" once the answer for all modes fills the board, heard once (review cycle 28)', async () => {
    const chrome = {
      ...nearbyChrome(),
      shownModes: allButTrain,
      onShownModesChange: vi.fn<(change: ShownModesChange) => void>(),
    }
    const askedWithoutTrains = viewOf({
      ...emptied,
      board: { ...board, departures: [], hiddenModes: [TransportMode.Train] },
    })
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={askedWithoutTrains} />)
    await heardNext()
    const button = within(stateCard()).getByRole('button', { name: showAll })
    button.focus()
    fireEvent.click(button)
    rerender(<BoardScreen chrome={{ ...chrome, shownModes: knownTransportModes }} view={askedWithoutTrains} />)
    await heardNext()
    const sent: string[] = []

    rerender(<BoardScreen chrome={{ ...chrome, shownModes: knownTransportModes }} view={viewOf({ answerNumber: 1 })} />)
    sent.push(await heardNext())
    sent.push(await heardNext())

    expect(document.activeElement).toBe(screen.getByRole('list', { name: t('board.departures') }))
    expect(sent).toEqual([announce(t('announce.allModes')), announce(t('announce.allModes'))])
  })

  it('says after "Tous les modes sont affichés." that the choice will not be kept when the phone refused it (FR-007)', async () => {
    const chrome = {
      ...nearbyChrome(),
      shownModes: allButTrain,
      onShownModesChange: vi.fn<(change: ShownModesChange) => void>(),
    }
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={emptied} />)
    await heardNext()

    fireEvent.click(within(stateCard()).getByRole('button', { name: showAll }))
    rerender(
      <BoardScreen
        chrome={{ ...chrome, shownModes: knownTransportModes, modesNotKept: true }}
        view={viewOf({ answerNumber: 1 })}
      />,
    )

    expect(await heardNext()).toBe(announce(t('announce.allModes'), t('modes.notKept')))
    expect(notice()).toBe(t('modes.notKept'))
  })

  it('moves the focus to the list "Départs" when the board fills again, and says that every mode is shown', async () => {
    const chrome = {
      ...nearbyChrome(),
      shownModes: allButTrain,
      onShownModesChange: vi.fn<(change: ShownModesChange) => void>(),
    }
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={emptied} />)
    await heardNext()
    const button = within(stateCard()).getByRole('button', { name: showAll })
    button.focus()

    fireEvent.click(button)
    rerender(<BoardScreen chrome={{ ...chrome, shownModes: knownTransportModes }} view={viewOf({ answerNumber: 1 })} />)

    expect(document.activeElement).toBe(screen.getByRole('list', { name: t('board.departures') }))
    expect(await heardNext()).toBe(announce(t('announce.allModes')))
  })
})

describe('back from Paramètres on a board the choice emptied (002 AS-5.2, T059)', () => {
  const emptied = viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })

  it('says the hidden modes, then the card that names the modes shown', async () => {
    renderAnnounced(
      <BoardScreen
        chrome={{ ...nearbyChrome(), shownModes: [TransportMode.Bus, TransportMode.Tram] }}
        view={emptied}
        arrival={ArrivalKind.Returned}
        returnTo={{ kind: ReturnTargetKind.Menu }}
      />,
    )
    const hidden = modesLabel([TransportMode.Train, TransportMode.Boat, TransportMode.CableTransport])

    expect(await heardNext()).toBe(
      announce(t('board.modesHidden', { modes: hidden }), document.querySelector('.state-title')?.textContent ?? ''),
    )
  })

  it('says the card title alone when it came back from another screen, as in 001', async () => {
    renderAnnounced(
      <BoardScreen
        chrome={{ ...nearbyChrome(), shownModes: [TransportMode.Bus, TransportMode.Tram] }}
        view={emptied}
        arrival={ArrivalKind.Returned}
        returnTo={{ kind: ReturnTargetKind.StateSearch }}
      />,
    )

    expect(document.activeElement?.matches(focusMarkSelector(FocusMark.StateSearch))).toBe(true)
    expect(await heardNext()).toBe(announce(document.querySelector('.state-title')?.textContent ?? ''))
  })
})

describe('the notice beside a title that names the hidden modes (decision 33)', () => {
  const emptied = viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })
  const noStop = viewOf({ screenState: BoardScreenState.NoStopNearby, board: { ...board, stops: [], departures: [] } })

  it.each([
    ['the empty board', emptied],
    ['no stop nearby', noStop],
  ])(
    'drops "… masqués" from the notice on %s when 3 or more modes are shown, keeping its slot mounted',
    (_case, view) => {
      renderNearby(allButTrain, view)

      expect(document.querySelector('.state-title')?.textContent).toContain(t('mode.many.train'))
      expect(document.querySelector('.board-notice')).not.toBeNull()
      expect(notice()).toBe('')
    },
  )

  it('keeps the rest of the notice, such as a poor accuracy', () => {
    renderNearby(allButTrain, viewOf({ ...emptied, fix: { latitude: 46.2047, longitude: 6.143, accuracyMeters: 180 } }))

    expect(notice()).toBe(t('board.accuracyPoor', { meters: 180 }))
  })

  it('keeps the hidden modes in the notice when the title names the shown modes instead (1 or 2 shown)', () => {
    renderNearby([TransportMode.Bus, TransportMode.Tram], emptied)

    expect(notice()).toBe(
      t('board.modesHidden', {
        modes: modesLabel([TransportMode.Train, TransportMode.Boat, TransportMode.CableTransport]),
      }),
    )
  })

  it('keeps the hidden modes in the notice of a board that still has rows', () => {
    renderNearby(allButTrain)

    expect(notice()).toBe(t('board.modesHidden', { modes: t('mode.many.train') }))
  })
})
