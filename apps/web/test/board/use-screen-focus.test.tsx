import { BoardScreenState, TransportMode } from '@nearby-departures/core'
import { cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArrivalKind, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import {
  arrivalFocusOf,
  changeFocusOf,
  FocusTarget,
  type ScreenCopy,
  ScreenBody,
  type ScreenSnapshot,
} from '../../src/board/use-screen-focus.ts'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { advanceFrame } from '../support/frames.ts'
import { board, nearbyChrome, now, stopChrome, viewOf } from '../support/board-screen-fixtures.ts'

const nearbyCopy: ScreenCopy = {
  arrival: announce(t('announce.board')),
  shown: announce(t('announce.updatedNow')),
}

const live: ScreenSnapshot = {
  state: BoardScreenState.Live,
  body: ScreenBody.List,
  title: '',
  text: '',
  reason: 'Live',
  reasonMessage: '',
  dataAt: '2026-11-19T06:31:56.000Z',
  answerNumber: 0,
}

const stale: ScreenSnapshot = {
  ...live,
  state: BoardScreenState.Stale,
  reason: 'Stale',
  reasonMessage: announce(t('board.banner.stale')),
}

const noStop: ScreenSnapshot = {
  state: BoardScreenState.NoStopNearby,
  body: ScreenBody.Card,
  title: t('state.noStopNearby.title', { radius: '300' }),
  text: t('state.noStopNearby.text'),
  reason: 'NoStopNearby',
  reasonMessage: '',
  dataAt: live.dataAt,
  answerNumber: 0,
}

const unchanged = { focusRemoved: false, toggleMessage: undefined, refreshAsked: false }
const removed = { ...unchanged, focusRemoved: true }

describe('changeFocusOf: the automatic swaps (handoff §2, Round 3)', () => {
  const offline: ScreenSnapshot = {
    ...live,
    state: BoardScreenState.Offline,
    reason: 'Offline',
    reasonMessage: announce(t('board.banner.offline', { age: '2\u00A0min' })),
  }

  it('moves the focus to the list when the focus was in a part of the board that left, such as a failure banner', () => {
    expect(changeFocusOf(offline, { ...live, answerNumber: 1 }, removed, nearbyCopy)).toEqual({
      target: FocusTarget.List,
      message: "Mis à jour à l'instant.",
    })
  })

  it('says the reason again after a refresh that was asked for and keeps it, such as a retry that fails again', () => {
    expect(
      changeFocusOf(offline, { ...offline, answerNumber: 1 }, { ...unchanged, refreshAsked: true }, nearbyCopy),
    ).toEqual({
      target: undefined,
      message: offline.reasonMessage,
    })
  })

  it('stays silent until the answer to an asked refresh arrives, and on an answer nobody asked for', () => {
    expect(changeFocusOf(offline, offline, { ...unchanged, refreshAsked: true }, nearbyCopy).message).toBe('')
    expect(changeFocusOf(offline, { ...offline, answerNumber: 1 }, unchanged, nearbyCopy).message).toBe('')
  })

  it('moves the focus to the state title when the board turns into a card and the focus was in what left', () => {
    expect(changeFocusOf(live, noStop, removed, nearbyCopy)).toEqual({ target: FocusTarget.Title, message: '' })
  })

  it('leaves the focus where it is otherwise, and sends the title through the status region', () => {
    expect(changeFocusOf(live, noStop, unchanged, nearbyCopy)).toEqual({
      target: undefined,
      message: 'Aucun arrêt à moins de 300 m.',
    })
  })

  it('moves the focus to the list when a card turns into the board and the focus was in the card', () => {
    expect(changeFocusOf(noStop, live, removed, nearbyCopy)).toEqual({
      target: FocusTarget.List,
      message: "Mis à jour à l'instant.",
    })
    expect(changeFocusOf(noStop, live, unchanged, nearbyCopy)).toEqual({
      target: undefined,
      message: "Mis à jour à l'instant.",
    })
  })

  it('says the new title of a card, by focus when its action left, otherwise through the status region', () => {
    const wider = { ...noStop, title: t('state.noStopNearby.title', { radius: '600' }) }
    const loading = { ...noStop, title: t('state.loading.title'), reason: 'Loading' }

    expect(changeFocusOf(noStop, loading, removed, nearbyCopy)).toEqual({ target: FocusTarget.Title, message: '' })
    expect(changeFocusOf(loading, wider, unchanged, nearbyCopy)).toEqual({
      target: undefined,
      message: 'Aucun arrêt à moins de 600 m.',
    })
    expect(changeFocusOf(wider, wider, unchanged, nearbyCopy)).toEqual({ target: undefined, message: '' })
  })

  it('says "Mis à jour à l\'instant." for an asked refresh that brings fresh data to the same card (owner, 2026-11-22)', () => {
    const empty = { ...noStop, title: t('state.emptyStopBoard.title'), text: t('state.emptyStopBoard.text') }
    const refreshed = { ...empty, dataAt: '2026-11-19T06:32:26.000Z', answerNumber: 1 }
    const asked = { ...unchanged, refreshAsked: true }

    expect(changeFocusOf(empty, refreshed, asked, nearbyCopy)).toEqual({
      target: undefined,
      message: "Mis à jour à l'instant.",
    })
    expect(changeFocusOf(empty, empty, asked, nearbyCopy).message).toBe('')
    expect(changeFocusOf(empty, refreshed, unchanged, nearbyCopy).message).toBe('')
  })

  it('says the title and text again for an asked refresh that leaves a failure or quota card as it was', () => {
    const quota = {
      ...noStop,
      title: 'Quota de données atteint',
      text: 'Disponible à nouveau vers 07:48.',
      reason: 'Quota|07:48',
      dataAt: '',
    }

    expect(
      changeFocusOf(quota, { ...quota, answerNumber: 1 }, { ...unchanged, refreshAsked: true }, nearbyCopy).message,
    ).toBe('Quota de données atteint. Disponible à nouveau vers 07:48.')
  })

  it('says the title and text again when a card keeps its title but its reason changes, such as a new quota time', () => {
    const quota = {
      ...noStop,
      title: 'Quota de données atteint',
      text: 'Disponible à nouveau vers 07:48.',
      reason: 'Quota|07:48',
    }
    const later = { ...quota, text: 'Disponible à nouveau vers 07:49.', reason: 'Quota|07:49' }

    expect(changeFocusOf(quota, later, unchanged, nearbyCopy).message).toBe(
      'Quota de données atteint. Disponible à nouveau vers 07:49.',
    )
    expect(changeFocusOf(quota, { ...quota }, unchanged, nearbyCopy).message).toBe('')
  })

  it('says a new reason of the board once, and stays silent on a refresh that keeps it', () => {
    expect(changeFocusOf(live, stale, unchanged, nearbyCopy).message).toBe('Données anciennes. Tirer pour actualiser.')
    expect(changeFocusOf(stale, live, unchanged, nearbyCopy).message).toBe("Mis à jour à l'instant.")
    expect(changeFocusOf(live, { ...live, dataAt: '2026-11-19T06:32:26.000Z' }, unchanged, nearbyCopy).message).toBe('')
    expect(changeFocusOf(stale, stale, unchanged, nearbyCopy).message).toBe('')
  })

  it('says the fresh data that a tap or a pull asked for', () => {
    const fresher = { ...live, dataAt: '2026-11-19T06:32:26.000Z', answerNumber: 1 }

    expect(changeFocusOf(live, fresher, { ...unchanged, refreshAsked: true }, nearbyCopy).message).toBe(
      "Mis à jour à l'instant.",
    )
    expect(changeFocusOf(live, live, { ...unchanged, refreshAsked: true }, nearbyCopy).message).toBe('')
  })

  it('says what a mode toggle did, and nothing else, with the focus left on the toggle', () => {
    const toggled = { ...unchanged, toggleMessage: 'Trains masqués.' }

    expect(changeFocusOf(live, live, toggled, nearbyCopy)).toEqual({ target: undefined, message: 'Trains masqués.' })
    expect(changeFocusOf(live, noStop, toggled, nearbyCopy)).toEqual({
      target: undefined,
      message: 'Trains masqués.',
    })
  })
})

describe('changeFocusOf: "Afficher tous les modes", a toggle whose button leaves (handoff §2)', () => {
  const allShown = announce(t('announce.allModes'))
  const toggledAway = { ...removed, toggleMessage: allShown }

  it('moves the focus to the state title when the board stays empty, and says the toggle message', () => {
    const plain = { ...noStop, title: t('state.noStopNearby.title', { radius: '300' }), answerNumber: 1 }

    expect(
      changeFocusOf(
        { ...noStop, title: t('state.noStopNearby.titleHidden', { modes: t('mode.many.train'), radius: '300' }) },
        plain,
        toggledAway,
        nearbyCopy,
      ),
    ).toEqual({ target: FocusTarget.Title, message: allShown })
    expect(changeFocusOf(noStop, noStop, toggledAway, nearbyCopy)).toEqual({
      target: FocusTarget.Title,
      message: allShown,
    })
  })

  it('moves the focus to the list "Départs" when the board fills again, and says the toggle message', () => {
    expect(changeFocusOf(noStop, live, toggledAway, nearbyCopy)).toEqual({
      target: FocusTarget.List,
      message: allShown,
    })
  })
})

describe('arrivalFocusOf: a screen shown on open, after a pick, or on Retour', () => {
  it('moves nothing on the first open, and says the card or the reason of the board', () => {
    expect(arrivalFocusOf(ArrivalKind.Initial, noStop, nearbyCopy, undefined)).toEqual({
      target: undefined,
      message: 'Aucun arrêt à moins de 300 m.',
    })
    expect(arrivalFocusOf(ArrivalKind.Initial, live, nearbyCopy, undefined)).toEqual({ target: undefined, message: '' })
  })

  it('moves the focus to the stop name of a picked stop, and says it loads', () => {
    const loading = { ...noStop, title: t('state.loading.title'), reason: 'Loading' }
    const stopCopy = { arrival: announce(t('announce.stopBoard', { stop: 'Bel-Air' })), shown: 'Départs affichés.' }

    expect(arrivalFocusOf(ArrivalKind.Opened, loading, stopCopy, undefined)).toEqual({
      target: FocusTarget.Heading,
      message: 'Chargement des départs…',
    })
  })

  it('remembers the last reason heard: on Retour, the stale clause is added only when the reason changed meanwhile', () => {
    expect(arrivalFocusOf(ArrivalKind.Returned, live, nearbyCopy, 'Live')).toEqual({
      target: FocusTarget.Opener,
      message: 'Départs autour de vous.',
    })
    expect(arrivalFocusOf(ArrivalKind.Returned, stale, nearbyCopy, 'Stale').message).toBe('Départs autour de vous.')
    expect(arrivalFocusOf(ArrivalKind.Returned, stale, nearbyCopy, 'Live').message).toBe(
      'Départs autour de vous. Données anciennes. Tirer pour actualiser.',
    )
    expect(arrivalFocusOf(ArrivalKind.Returned, live, nearbyCopy, 'Stale').message).toBe('Départs autour de vous.')
  })

  it('never adds the stale clause on Retour to a card, such as a removed or an empty stop board', () => {
    const removedStop = { ...noStop, title: t('state.stopNotFound.title'), reason: 'StopNotFound' }
    const emptyStop = { ...noStop, title: t('state.emptyStopBoard.title'), reason: 'EmptyBoard' }

    expect(arrivalFocusOf(ArrivalKind.Returned, removedStop, nearbyCopy, 'Live')).toEqual({
      target: FocusTarget.Opener,
      message: "Cet arrêt n'est plus dans la liste.",
    })
    expect(arrivalFocusOf(ArrivalKind.Returned, emptyStop, nearbyCopy, 'Stale').message).toBe(
      "Aucun départ dans l'heure à cet arrêt.",
    )
  })
})

describe('useScreenFocus in the board screen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('focuses the list of the nearby board opened from the start screen, which has no heading, and says « Départs autour de vous. »', async () => {
    renderAnnounced(<BoardScreen view={viewOf({})} chrome={nearbyChrome()} arrival={ArrivalKind.Opened} />)
    await advanceFrame()

    expect(document.activeElement).toBe(screen.getByRole('list', { name: t('board.departures') }))
    expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('announce.board')))
  })

  it('focuses the card title of the nearby board opened on a card, which says itself by focus', async () => {
    renderAnnounced(
      <BoardScreen
        view={viewOf({ screenState: BoardScreenState.Locating, board: undefined })}
        chrome={nearbyChrome()}
        arrival={ArrivalKind.Opened}
      />,
    )
    await advanceFrame()

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
    expect(screen.getByRole('status').textContent).toBe('')
  })

  function renderNearby(view = viewOf({})) {
    const chrome = nearbyChrome()
    const result = renderAnnounced(<BoardScreen view={view} chrome={chrome} />)
    const swap = (next: typeof view) => {
      result.rerender(<BoardScreen view={next} chrome={chrome} />)
    }

    return { chrome, swap }
  }

  function renderStop(view: ReturnType<typeof viewOf>) {
    const chrome = stopChrome()
    const result = renderAnnounced(<BoardScreen view={view} chrome={chrome} arrival={ArrivalKind.Opened} />)
    const swap = (next: typeof view) => {
      result.rerender(<BoardScreen view={next} chrome={chrome} arrival={ArrivalKind.Opened} />)
    }

    return { swap }
  }

  const emptied = viewOf({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })

  it('moves the focus from the list to the state title, which says it, and sends nothing', async () => {
    const { swap } = renderNearby()
    screen.getByRole('list', { name: t('board.departures') }).focus()

    swap(emptied)
    await advanceFrame()

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: t('state.emptyBoard.title') }))
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('moves the focus from a view-switch segment, which the card removes, to the state title', () => {
    const { swap } = renderNearby()
    screen.getByRole('button', { name: t('board.view.byStop') }).focus()

    swap(emptied)

    expect(screen.queryByRole('group', { name: t('board.view') })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })

  it('leaves the focus on a header control the card keeps, and sends the title on the next frame', async () => {
    const { swap } = renderNearby()
    const menu = screen.getByRole('button', { name: t('menu.open') })
    menu.focus()

    swap(emptied)

    expect(document.activeElement).toBe(menu)
    expect(screen.getByRole('status').textContent).toBe('')

    await advanceFrame()

    expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('state.emptyBoard.title')))
  })

  it('keeps the header, its data age, its menu and its notice mounted when the board turns into a card', () => {
    const { swap } = renderNearby(viewOf({ board: { ...board, hiddenModes: [TransportMode.Boat] } }))
    const header = document.querySelector('.board-header')
    const notice = document.querySelector('.board-notice')
    const dataAge = document.querySelector('.data-age')
    const menu = screen.getByRole('button', { name: t('menu.open') })

    swap(
      viewOf({
        screenState: BoardScreenState.EmptyBoard,
        board: { ...board, departures: [], hiddenModes: [TransportMode.Boat] },
      }),
    )

    expect(document.querySelector('.board-header')).toBe(header)
    expect(document.querySelector('.board-notice')).toBe(notice)
    expect(document.querySelector('.data-age')).toBe(dataAge)
    expect(screen.getByRole('button', { name: t('menu.open') })).toBe(menu)
  })

  it('moves the focus to the list when the board comes back while the focus was on the card', () => {
    const { swap } = renderNearby(emptied)
    screen.getByRole('heading', { level: 1 }).focus()

    swap(viewOf({}))

    expect(document.activeElement).toBe(screen.getByRole('list', { name: t('board.departures') }))
  })

  it('remembers the reason heard by a nearby board, for the stale clause on Retour', async () => {
    const heardReasons = new Map<string, string>()
    const first = renderAnnounced(<BoardScreen view={viewOf({})} chrome={nearbyChrome()} heardReasons={heardReasons} />)
    first.unmount()

    renderAnnounced(
      <BoardScreen
        view={viewOf({ screenState: BoardScreenState.Stale })}
        chrome={nearbyChrome()}
        arrival={ArrivalKind.Returned}
        returnTo={{ kind: ReturnTargetKind.HeaderSearch }}
        heardReasons={heardReasons}
      />,
    )
    await advanceFrame()

    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('search.placeholder') }))
    expect(screen.getByRole('status').textContent.trim()).toBe(
      'Départs autour de vous. Données anciennes. Tirer pour actualiser.',
    )
  })

  it('gives the focus to the stop header search on Retour from the search it opened (decision 37)', async () => {
    renderAnnounced(
      <BoardScreen
        view={viewOf({})}
        chrome={stopChrome()}
        arrival={ArrivalKind.Returned}
        returnTo={{ kind: ReturnTargetKind.StopSearch }}
      />,
    )
    await advanceFrame()

    expect(document.activeElement).toBe(screen.getByRole('button', { name: t('search.placeholder') }))
    expect(document.activeElement?.closest('.stop-header')).not.toBeNull()
    expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('announce.stopBoard', { stop: 'Bel-Air' })))
  })

  it('records the focus it gives on Retour, so a later automatic change that removes it moves the focus on', async () => {
    const noStopNearby = viewOf({ screenState: BoardScreenState.NoStopNearby, board: { ...board, departures: [] } })
    const result = renderAnnounced(
      <BoardScreen
        view={noStopNearby}
        chrome={nearbyChrome()}
        arrival={ArrivalKind.Returned}
        returnTo={{ kind: ReturnTargetKind.StateSearch }}
      />,
    )

    expect(document.activeElement).toBe(screen.getAllByRole('button', { name: t('search.placeholder') }).at(-1))

    result.rerender(<BoardScreen view={viewOf({})} chrome={nearbyChrome()} arrival={ArrivalKind.Returned} />)
    await advanceFrame()

    expect(document.activeElement).toBe(screen.getByRole('list', { name: t('board.departures') }))
  })

  it('falls back on the state title when the control that opened the search is gone, heard by focus only', async () => {
    renderAnnounced(
      <BoardScreen
        view={viewOf({ screenState: BoardScreenState.LocationDenied, board: undefined })}
        chrome={nearbyChrome()}
        arrival={ArrivalKind.Returned}
        returnTo={{ kind: ReturnTargetKind.HeaderSearch }}
      />,
    )
    await advanceFrame()

    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: t('state.locationDenied.title') }),
    )
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('on a picked stop, keeps the focus on its name while an empty answer is said', async () => {
    const { swap } = renderStop(viewOf({ screenState: BoardScreenState.Loading, board: undefined }))
    const name = screen.getByRole('heading', { level: 1, name: 'Bel-Air' })

    expect(document.activeElement).toBe(name)

    swap(viewOf({ screenState: BoardScreenState.EmptyBoard, board: undefined }))
    await advanceFrame()

    expect(document.activeElement).toBe(name)
    expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('state.emptyStopBoard.title')))
  })

  it('says "Départs affichés." for the first departures of a picked stop only, then "Mis à jour à l\'instant."', async () => {
    const { swap } = renderStop(viewOf({ screenState: BoardScreenState.Loading, board: undefined }))

    swap(viewOf({}))
    await advanceFrame()
    const first = screen.getByRole('status').textContent.trim()

    swap(viewOf({ screenState: BoardScreenState.EmptyBoard, board: undefined }))
    await advanceFrame()
    swap(viewOf({}))
    await advanceFrame()

    expect(first).toBe(announce(t('announce.departuresShown')))
    expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('announce.updatedNow')))
  })

  it('says the fresh data a tap on the data age asked for, and stays silent on the 60 s refresh', async () => {
    const { swap } = renderNearby()
    const refreshed = (seconds: number) =>
      viewOf({ board: { ...board, generatedAt: new Date(now + seconds * 1000).toISOString() }, answerNumber: seconds })

    swap(refreshed(30))
    await advanceFrame()

    expect(screen.getByRole('status').textContent).toBe('')

    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('board.refresh', { status: '' }).trim()) }))
    swap(refreshed(45))
    await advanceFrame()

    expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('announce.updatedNow')))
  })
})
