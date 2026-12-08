import { ApiErrorCode, BoardScreenState, SearchRadius } from '@nearby-departures/core'
import { cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import type { BoardScreenView } from '../../src/board/use-nearby-board.ts'
import { announce } from '../../src/i18n/announce.ts'
import { numberText } from '../../src/i18n/number.ts'
import { t } from '../../src/i18n/t.ts'
import type { FailureContext } from '../../src/states/state-copy.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { board, minute, nearbyChrome, now, stopChrome, viewOf } from '../support/board-screen-fixtures.ts'
import { failureContextOf, heardNext, stateCard } from '../support/board-states.ts'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const retry = t('state.action.retry')
const search = t('search.placeholder')

interface ShownAction {
  label: string
  primary: boolean
}

function cardActions(): ShownAction[] {
  return within(stateCard())
    .queryAllByRole('button')
    .map((button) => ({
      label: button.textContent,
      primary: button.classList.contains('state-action-primary'),
    }))
}

function failingWithout(failureContext: FailureContext, answerNumber = 0): BoardScreenView {
  return viewOf({
    screenState: failureContext.failure.state,
    board: undefined,
    failureContext,
    answerNumber,
    latestAnswerNumber: () => answerNumber,
  })
}

const offline = failureContextOf(BoardScreenState.Offline, { deviceOnline: false })
const unreachable = failureContextOf(BoardScreenState.Offline)
const serverError = failureContextOf(BoardScreenState.ServerError)
const stopIndex = failureContextOf(BoardScreenState.ServerError, { code: ApiErrorCode.StopIndexUnavailable })
const providerDown = failureContextOf(BoardScreenState.ProviderUnavailable)
const quota = failureContextOf(BoardScreenState.QuotaReached, { code: ApiErrorCode.QuotaReached })

describe('the actions of each nearby state card (Round 3, prototype state table)', () => {
  it.each([
    ['offline', offline],
    ['our server unreachable', unreachable],
    ['our server failing', serverError],
    ['the stop list loading', stopIndex],
  ])('offers Réessayer alone when %s', (_case, failureContext) => {
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failingWithout(failureContext)} />)

    expect(cardActions()).toEqual([{ label: retry, primary: true }])
  })

  it('offers Réessayer, then the stop search, when the timetable source is down', () => {
    const chrome = nearbyChrome()
    renderAnnounced(<BoardScreen chrome={chrome} view={failingWithout(providerDown)} />)

    expect(cardActions()).toEqual([
      { label: retry, primary: true },
      { label: search, primary: false },
    ])

    fireEvent.click(within(stateCard()).getByRole('button', { name: search }))

    expect(chrome.onSearch).toHaveBeenCalledExactlyOnceWith({ kind: ReturnTargetKind.StateSearch })
  })

  it('offers no action when the quota is reached, as the board comes back by itself', () => {
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failingWithout(quota)} />)

    expect(cardActions()).toEqual([])
  })

  it('offers Réessayer first, as the primary action, then the stop search, when no position is found (owner, 2026-11-22)', () => {
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ screenState: BoardScreenState.NoPositionFix, board: undefined })}
      />,
    )

    expect(cardActions()).toEqual([
      { label: retry, primary: true },
      { label: search, primary: false },
    ])
  })

  it('offers the stop search, never primary, on an empty board with every mode shown', () => {
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })}
      />,
    )

    expect(cardActions()).toEqual([{ label: search, primary: false }])
  })

  it.each([BoardScreenState.Locating, BoardScreenState.Loading])('offers no action while %s', (screenState) => {
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={viewOf({ screenState, board: undefined })} />)

    expect(cardActions()).toEqual([])
  })
})

describe('the actions of a stop board card (Round 3, prototype state table)', () => {
  it('offers the stop search on a removed stop, which comes back to that action and hides the header search', () => {
    const chrome = stopChrome()
    renderAnnounced(
      <BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.StopNotFound, board: undefined })} />,
    )
    const action = within(stateCard()).getByRole('button', { name: search })

    expect(cardActions()).toEqual([{ label: search, primary: true }])
    expect(action.matches(focusMarkSelector(FocusMark.StateSearch))).toBe(true)
    expect(screen.getAllByRole('button', { name: search })).toEqual([action])

    fireEvent.click(action)

    expect(chrome.onSearch).toHaveBeenCalledExactlyOnceWith({ kind: ReturnTargetKind.StateSearch })
  })

  it.each([
    ['offline', offline],
    ['our server failing', serverError],
    ['the timetable source down', providerDown],
  ])('offers Réessayer when %s, beside the stop header search', (_case, failureContext) => {
    renderAnnounced(<BoardScreen chrome={stopChrome()} view={failingWithout(failureContext)} />)

    expect(cardActions()).toEqual([{ label: retry, primary: true }])
    expect(document.querySelector(`.stop-header ${focusMarkSelector(FocusMark.StopSearch)}`)).not.toBeNull()
  })

  it.each([
    ['empty', viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })],
    ['loading', viewOf({ screenState: BoardScreenState.Loading, board: undefined })],
    ['at its quota', failingWithout(quota)],
  ])('offers no action when %s', (_case, view) => {
    renderAnnounced(<BoardScreen chrome={stopChrome()} view={view} />)

    expect(cardActions()).toEqual([])
  })
})

describe('Réessayer on a failure card (handoff §2, Réessayer network or server)', () => {
  const loadingTitle = t('state.loading.title')

  it('asks the board again once, shows the loading card, and moves the focus to its title, heard by focus', async () => {
    const view = failingWithout(offline, 3)
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={view} />)
    const heardBefore = await heardNext()
    const button = within(stateCard()).getByRole('button', { name: retry })
    button.focus()

    fireEvent.click(button)

    expect(view.refresh).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: loadingTitle }))
    expect(within(stateCard()).queryAllByRole('button')).toEqual([])
    expect(await heardNext()).toBe(heardBefore)
  })

  it('keeps the focus on the title and says the failure title when the failure remains', async () => {
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={failingWithout(offline, 3)} />)
    await heardNext()
    const before = screen.getByRole('status').textContent
    const button = within(stateCard()).getByRole('button', { name: retry })
    button.focus()
    fireEvent.click(button)
    const title = screen.getByRole('heading', { level: 1 })

    rerender(
      <BoardScreen
        chrome={chrome}
        view={failingWithout(failureContextOf(BoardScreenState.Offline, { deviceOnline: false, failedAt: now + 1 }), 4)}
      />,
    )

    expect(title.textContent).toBe(t('state.offline.title'))
    expect(document.activeElement).toBe(title)
    expect(within(stateCard()).getByRole('button', { name: retry })).toBeDefined()
    expect(await heardNext()).toBe(announce(t('state.offline.title')))
    expect(screen.getByRole('status').textContent).not.toBe(before)
  })

  it('moves the focus to the list "Départs" and says "Mis à jour à l\'instant." when the departures arrive', async () => {
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={failingWithout(serverError, 3)} />)
    const button = within(stateCard()).getByRole('button', { name: retry })
    button.focus()
    fireEvent.click(button)

    rerender(
      <BoardScreen
        chrome={chrome}
        view={viewOf({ board: { ...board, generatedAt: new Date(now + minute).toISOString() }, answerNumber: 4 })}
      />,
    )

    expect(document.activeElement).toBe(screen.getByRole('list', { name: t('board.departures') }))
    expect(await heardNext()).toBe(announce(t('announce.updatedNow')))
  })

  it('keeps the header as it was while the retry waits, with no search appearing on the offline card (review cycle 28)', () => {
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failingWithout(offline, 3)} />)

    fireEvent.click(within(stateCard()).getByRole('button', { name: retry }))

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(loadingTitle)
    expect(screen.queryByRole('button', { name: search })).toBeNull()
  })

  it('waits for the answer after the tap, even when an earlier answer was already in the cache', () => {
    const view = viewOf({
      screenState: BoardScreenState.ServerError,
      board: undefined,
      failureContext: serverError,
      answerNumber: 2,
      latestAnswerNumber: () => 3,
    })
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={view} />)

    fireEvent.click(within(stateCard()).getByRole('button', { name: retry }))
    rerender(<BoardScreen chrome={chrome} view={{ ...view, answerNumber: 3 }} />)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(loadingTitle)
  })

  it('shows the loading card of a stop board, an h2 without the steps of the first open, on a stop retry', () => {
    renderAnnounced(<BoardScreen chrome={stopChrome()} view={failingWithout(providerDown, 1)} />)

    fireEvent.click(within(stateCard()).getByRole('button', { name: retry }))

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(loadingTitle)
    expect(document.querySelector('.loading-steps')).toBeNull()
  })
})

describe('the loading steps and the radius rings on the board screen (Round 3, Components)', () => {
  it.each([
    [BoardScreenState.Locating, [t('state.step.position'), t('state.step.departures')], 0],
    [BoardScreenState.Loading, [t('state.step.position'), t('state.step.departures')], 1],
  ])('shows the steps of the first open while %s', (screenState, names, current) => {
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={viewOf({ screenState, board: undefined })} />)
    const steps = [...document.querySelectorAll('.loading-step')]

    expect(steps.map((step) => step.querySelector('.loading-step-label')?.textContent)).toEqual(names)
    expect(steps.findIndex((step) => step.classList.contains('loading-step-current'))).toBe(current)
  })

  it.each([
    ['a stop board loads', stopChrome(), viewOf({ screenState: BoardScreenState.Loading, board: undefined })],
    [
      'an old board has nothing left to show',
      nearbyChrome(),
      viewOf({ screenState: BoardScreenState.Stale, board: { ...board, departures: [] } }),
    ],
  ])('shows no steps when %s', (_case, chrome, view) => {
    renderAnnounced(<BoardScreen chrome={chrome} view={view} />)

    expect(screen.getByRole('heading', { name: t('state.loading.title') })).toBeDefined()
    expect(document.querySelector('.loading-steps')).toBeNull()
  })

  it('draws the rings of the searched radius on the no-stop card, hidden from screen readers', () => {
    renderAnnounced(
      <BoardScreen
        chrome={{ ...nearbyChrome(), radius: SearchRadius.Wider }}
        view={viewOf({ screenState: BoardScreenState.NoStopNearby, board: { ...board, stops: [], departures: [] } })}
      />,
    )
    const rings = stateCard().querySelector('.radius-rings')

    expect(rings?.getAttribute('aria-hidden')).toBe('true')
    expect(
      [...(rings?.querySelectorAll('.radius-ring') ?? [])].map((ring) =>
        ring.classList.contains('radius-ring-current'),
      ),
    ).toEqual([false, true, false])
    expect(rings?.querySelectorAll('.radius-ring-label')[1]?.textContent).toBe(
      t('state.noStopNearby.ring', { radius: numberText(600) }),
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      t('state.noStopNearby.title', { radius: numberText(600) }),
    )
  })

  it('draws no rings on the other cards', () => {
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })}
      />,
    )

    expect(document.querySelector('.radius-rings')).toBeNull()
  })
})
