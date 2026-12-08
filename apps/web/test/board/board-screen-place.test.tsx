import { BoardScreenState, type NearbyBoard, Reach, TransportMode } from '@nearby-departures/core'
import { cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NearbyChrome, PlaceChrome } from '../../src/board/board-chrome.ts'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import type { BoardScreenView } from '../../src/board/use-nearby-board.ts'
import { ArrivalKind, type ReturnTarget, ReturnTargetKind } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { createKeptMapView, type MapChrome, MapPlacement, riderOriginKey } from '../../src/map/map-chrome.ts'
import type { PlaceDropNotice } from '../../src/place/place-drop-notice.tsx'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'
import { renderAnnounced } from '../support/announced.tsx'
import { board, departure, minute, nearbyChrome, now, rows, station, viewOf } from '../support/board-screen-fixtures.ts'
import { heardNext, stateCard } from '../support/board-states.ts'

const plainpalais: PlaceChrome = {
  key: '46.19812 6.14098',
  point: { latitude: 46.19812, longitude: 6.14098 },
  name: "Près de l'arrêt Plainpalais",
  onBackToPosition: vi.fn(),
}
const tooLateFromTheRider: NearbyBoard = {
  generatedAt: new Date(now).toISOString(),
  stops: [station],
  departures: [
    departure({
      lineId: 'ojp:910L2:B',
      lineCode: 'L2',
      mode: TransportMode.Train,
      stopId: station.id,
      destination: 'Annecy',
      timetabledAt: new Date(now + 3 * minute).toISOString(),
      tripId: 'l2-soon',
    }),
    departure({
      lineId: 'ojp:910L2:B',
      lineCode: 'L2',
      mode: TransportMode.Train,
      stopId: station.id,
      destination: 'Annecy',
      timetabledAt: new Date(now + 20 * minute).toISOString(),
      tripId: 'l2-later',
    }),
  ],
  hiddenModes: [],
}

function chromeOf(overrides: Partial<NearbyChrome> = {}): NearbyChrome {
  return { ...nearbyChrome(), ...overrides }
}

function aroundThePlace(view: Partial<BoardScreenView> = {}): BoardScreenView {
  return viewOf({ reach: Reach.NotJudged, fix: undefined, ...view })
}

function mapChrome(overrides: Partial<MapChrome> = {}): MapChrome {
  return {
    shown: false,
    notKept: false,
    onShownChange: vi.fn(),
    onOpenStop: vi.fn(),
    api: { mapStops: vi.fn(), accessToken: () => 'token' },
    kept: createKeptMapView(riderOriginKey),
    onDrawn: vi.fn(),
    placement: MapPlacement.UnderHeader,
    ...overrides,
  }
}

function shownActions() {
  return within(stateCard())
    .queryAllByRole('button', { hidden: true })
    .map((button) => ({
      label: button.textContent,
      primary: button.classList.contains('state-action-primary'),
      reachable: button.getAttribute('aria-hidden') !== 'true' && button.tabIndex !== -1,
    }))
}

function droppedNotice(onSeen = vi.fn<() => void>()): PlaceDropNotice {
  return { shown: true, onSeen }
}

const placeName = () => document.querySelector<HTMLElement>(focusMarkSelector(FocusMark.PlaceName))

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('the nearby board around a place (T066, T067, FR-010, AS-2.1, AS-2.2, rules 19 and 22)', () => {
  it('names the place in a band under its header, and has no band around the rider', () => {
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={chromeOf({ place: plainpalais })} view={aroundThePlace()} />,
    )
    const band = document.querySelector('.place-band')

    expect(placeName()?.textContent).toContain("Près de l'arrêt Plainpalais")
    expect(band?.previousElementSibling?.matches('header')).toBe(true)
    expect(screen.getByTestId('board-scroller').contains(band)).toBe(false)

    rerender(<BoardScreen chrome={chromeOf()} view={viewOf({})} />)
    expect(document.querySelector('.place-band')).toBeNull()
  })

  it('marks no departure too late and draws no walking gate around a place, and still shows the distance', () => {
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={chromeOf()} view={viewOf({ board: tooLateFromTheRider })} />,
    )
    expect(document.querySelector('.walk-gate')).not.toBeNull()

    rerender(
      <BoardScreen chrome={chromeOf({ place: plainpalais })} view={aroundThePlace({ board: tooLateFromTheRider })} />,
    )
    expect(document.querySelector('.walk-gate')).toBeNull()
    expect(rows()).toHaveLength(1)
    expect(rows()[0]?.textContent).toContain('730')
  })

  it('never says « autour de vous » on the empty board of a place', () => {
    renderAnnounced(
      <BoardScreen
        chrome={chromeOf({ place: plainpalais })}
        view={aroundThePlace({ screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } })}
      />,
    )

    expect(within(stateCard()).getByRole('heading').textContent).toBe("Aucun départ dans l'heure autour de ce lieu")
    expect(document.body.textContent).not.toContain('autour de vous')
  })

  it('keeps one first-level heading on the screen: under the band the title of a card is a second-level one', () => {
    const empty = { screenState: BoardScreenState.EmptyBoard, board: { ...board, departures: [] } }
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={chromeOf({ place: plainpalais })} view={aroundThePlace(empty)} />,
    )

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(within(stateCard()).getByRole('heading', { level: 2 })).toBeTruthy()

    rerender(<BoardScreen chrome={chromeOf()} view={viewOf(empty)} />)
    expect(within(stateCard()).getByRole('heading', { level: 1 })).toBeTruthy()
  })

  it('goes back to the rider from the band', () => {
    const onBackToPosition = vi.fn()
    renderAnnounced(
      <BoardScreen chrome={chromeOf({ place: { ...plainpalais, onBackToPosition } })} view={aroundThePlace()} />,
    )

    fireEvent.click(screen.getByRole('button', { name: t('place.backToPosition') }))

    expect(onBackToPosition).toHaveBeenCalledTimes(1)
  })
})

describe('the board changing origin (T067, design evaluation "Focus and announcements", rule 1)', () => {
  it('moves the focus to the name of the place and says that the departures are not around the rider', async () => {
    const { rerender } = renderAnnounced(<BoardScreen chrome={chromeOf()} view={viewOf({})} />)
    await heardNext()

    rerender(<BoardScreen chrome={chromeOf({ place: plainpalais })} view={aroundThePlace()} />)

    expect(document.activeElement).toBe(placeName())
    expect(await heardNext()).toBe("Départs autour de «\u00A0Près de l'arrêt Plainpalais\u00A0», pas autour de vous.")
  })

  it('says the loading too when the board of the place is not there yet, and shows no row of the rider', async () => {
    const { rerender } = renderAnnounced(<BoardScreen chrome={chromeOf()} view={viewOf({})} />)
    await heardNext()

    rerender(
      <BoardScreen
        chrome={chromeOf({ place: plainpalais })}
        view={aroundThePlace({ screenState: BoardScreenState.Loading, board: undefined })}
      />,
    )

    expect(screen.queryByRole('list', { name: t('board.departures') })).toBeNull()
    expect(document.activeElement).toBe(placeName())
    expect(await heardNext()).toBe(
      "Départs autour de «\u00A0Près de l'arrêt Plainpalais\u00A0», pas autour de vous. Chargement des départs…",
    )
  })

  it('moves the focus to the list and says « départs autour de vous » on the way back', async () => {
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={chromeOf({ place: plainpalais })} view={aroundThePlace()} />,
    )
    await heardNext()

    rerender(<BoardScreen chrome={chromeOf()} view={viewOf({})} />)

    expect(document.activeElement).toBe(screen.getByRole('list', { name: t('board.departures') }))
    expect(await heardNext()).toBe('Départs autour de vous.')
  })

  it('reads the card of the rider by focus on the way back when the position is being looked for', async () => {
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={chromeOf({ place: plainpalais })} view={aroundThePlace()} />,
    )
    await heardNext()

    rerender(
      <BoardScreen chrome={chromeOf()} view={viewOf({ screenState: BoardScreenState.Locating, board: undefined })} />,
    )

    expect(document.activeElement).toBe(within(stateCard()).getByRole('heading'))
    expect(await heardNext()).toBe('Départs autour de vous.')
  })

  it('says with a strip that an unsaved place was dropped after the time away', async () => {
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={chromeOf({ place: plainpalais })} view={aroundThePlace()} />,
    )
    await heardNext()

    rerender(<BoardScreen chrome={chromeOf({ placeDropNotice: droppedNotice() })} view={viewOf({})} />)

    expect(await heardNext()).toBe('Lieu choisi abandonné. Départs autour de vous.')
    expect(screen.getByText(t('place.dropped'))).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('list', { name: t('board.departures') }))
  })

  it('folds the rows of the list again for the new origin', () => {
    const { rerender } = renderAnnounced(<BoardScreen chrome={chromeOf()} view={viewOf({})} />)
    const scroller = screen.getByTestId('board-scroller')

    rerender(<BoardScreen chrome={chromeOf({ place: plainpalais })} view={aroundThePlace()} />)

    expect(screen.getByTestId('board-scroller')).not.toBe(scroller)
  })

  it('says a name that holds « · » without cutting the sentence there', async () => {
    const { rerender } = renderAnnounced(<BoardScreen chrome={chromeOf()} view={viewOf({})} />)
    await heardNext()

    rerender(
      <BoardScreen
        chrome={chromeOf({ place: { ...plainpalais, name: 'Bureau · 3e étage' } })}
        view={aroundThePlace()}
      />,
    )

    expect(await heardNext()).toBe('Départs autour de «\u00A0Bureau, 3e étage\u00A0», pas autour de vous.')
  })
})

describe('a place dropped while another screen was shown (review G I1, AS-2.7)', () => {
  const dropped = 'Lieu choisi abandonné. Départs autour de vous.'

  it('is shown and said by the board the rider comes back to, in place of « départs autour de vous »', async () => {
    renderAnnounced(
      <BoardScreen
        chrome={chromeOf({ placeDropNotice: droppedNotice() })}
        view={viewOf({})}
        arrival={ArrivalKind.Returned}
        returnTo={undefined}
      />,
    )

    expect(await heardNext()).toBe(dropped)
    expect(screen.getByText(t('place.dropped'))).toBeTruthy()
  })

  it('is said once: what the board says next is said as ever while the strip stays', async () => {
    const chrome = chromeOf({ placeDropNotice: droppedNotice() })
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={viewOf({})} />)
    await heardNext()

    rerender(
      <BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.NoPositionFix, board: undefined })} />,
    )

    expect(await heardNext()).toBe('Position introuvable.')
    expect(screen.getByText(t('place.dropped'))).toBeTruthy()
  })

  it('is said on the way back to a row too, where nothing is said otherwise', async () => {
    const returnTo: ReturnTarget = { kind: ReturnTargetKind.Row, pairs: ['ojp:91014:D|R'], stopId: 'none' }
    const { unmount } = renderAnnounced(
      <BoardScreen chrome={chromeOf()} view={viewOf({})} arrival={ArrivalKind.Returned} returnTo={returnTo} />,
    )
    expect(await heardNext()).toBe('')
    unmount()

    renderAnnounced(
      <BoardScreen
        chrome={chromeOf({ placeDropNotice: droppedNotice() })}
        view={viewOf({})}
        arrival={ArrivalKind.Returned}
        returnTo={returnTo}
      />,
    )
    expect(await heardNext()).toBe(dropped)
  })

  it('is said in place of the card when the position is being looked for again', async () => {
    renderAnnounced(
      <BoardScreen
        chrome={chromeOf({ placeDropNotice: droppedNotice() })}
        view={viewOf({ screenState: BoardScreenState.Locating, board: undefined })}
        arrival={ArrivalKind.Returned}
        returnTo={undefined}
      />,
    )

    expect(await heardNext()).toBe(dropped)
    expect(screen.getByText(t('place.dropped'))).toBeTruthy()
  })

  it('stays until the next tap anywhere on the screen, and is not there once seen', () => {
    const onSeen = vi.fn<() => void>()
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={chromeOf({ placeDropNotice: droppedNotice(onSeen) })} view={viewOf({})} />,
    )
    expect(onSeen).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('board-scroller'))
    expect(onSeen).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('board-scroller'))
    expect(onSeen).toHaveBeenCalledTimes(1)

    rerender(<BoardScreen chrome={chromeOf({ placeDropNotice: { shown: false, onSeen } })} view={viewOf({})} />)
    expect(screen.queryByText(t('place.dropped'))).toBeNull()

    fireEvent.click(screen.getByTestId('board-scroller'))
    expect(onSeen).toHaveBeenCalledTimes(1)
  })

  it('listens to no tap once the board is gone', () => {
    const onSeen = vi.fn<() => void>()
    const { unmount } = renderAnnounced(
      <BoardScreen chrome={chromeOf({ placeDropNotice: droppedNotice(onSeen) })} view={viewOf({})} />,
    )

    unmount()
    fireEvent.click(document.body)

    expect(onSeen).not.toHaveBeenCalled()
  })
})

describe('« Choisir un lieu sur la carte » on the cards without a position (AS-2.5, design evaluation rule 23)', () => {
  const choose = t('state.action.chooseOnMap')
  const search = t('search.placeholder')
  const retry = t('state.action.retry')
  const denied = viewOf({ screenState: BoardScreenState.LocationDenied, board: undefined, fix: undefined })
  const noFix = viewOf({ screenState: BoardScreenState.NoPositionFix, board: undefined, fix: undefined })

  it('comes first on the location-denied card, hidden from screen readers and the keyboard, before the search', () => {
    renderAnnounced(<BoardScreen chrome={chromeOf({ map: mapChrome() })} view={denied} />)

    expect(shownActions()).toEqual([
      { label: choose, primary: true, reachable: false },
      { label: search, primary: false, reachable: true },
      { label: retry, primary: false, reachable: true },
    ])
    expect(within(stateCard()).getByRole('heading').textContent).toBe(t('state.locationDenied.title'))
    expect(stateCard().textContent).toContain(t('state.locationDenied.text'))
  })

  it('comes after « Réessayer » and before the search on the no-position card', () => {
    renderAnnounced(<BoardScreen chrome={chromeOf({ map: mapChrome() })} view={noFix} />)

    expect(shownActions()).toEqual([
      { label: retry, primary: true, reachable: true },
      { label: choose, primary: false, reachable: false },
      { label: search, primary: false, reachable: true },
    ])
  })

  it('shows the map, and says nothing', () => {
    const map = mapChrome()
    renderAnnounced(<BoardScreen chrome={chromeOf({ map })} view={denied} />)

    fireEvent.click(within(stateCard()).getByText(choose))

    expect(map.onShownChange).toHaveBeenCalledExactlyOnceWith(true)
  })

  it('is not offered once the map is shown, nor in an app without the map: the search leads again', () => {
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={chromeOf({ map: mapChrome({ shown: true }) })} view={denied} />,
    )
    expect(shownActions().map(({ label }) => label)).toEqual([search, retry])

    rerender(<BoardScreen chrome={chromeOf()} view={denied} />)
    expect(shownActions()).toEqual([
      { label: search, primary: true, reachable: true },
      { label: retry, primary: false, reachable: true },
    ])
  })
})
