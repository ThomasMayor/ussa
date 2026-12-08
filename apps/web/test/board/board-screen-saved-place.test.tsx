import { BoardScreenState, type HiddenLine, TransportMode } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArrivalKind } from '../../src/app/use-screen-history.ts'
import type { NearbyChrome, PlaceChrome } from '../../src/board/board-chrome.ts'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import type { BoardScreenView } from '../../src/board/use-nearby-board.ts'
import { t } from '../../src/i18n/t.ts'
import {
  type PlaceNotice,
  placeSavedNotice,
  placeSaveRefusedNotice,
  positionSavedNotice,
  positionSaveRefusedNotice,
} from '../../src/place/save-place.ts'
import type { PositionFix } from '../../src/position/position-source.ts'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'
import { ScreenMessageProvider } from '../../src/ui/screen-message.tsx'
import { renderAnnounced } from '../support/announced.tsx'
import { board, nearbyChrome, now, type ViewChanges, viewOf } from '../support/board-screen-fixtures.ts'
import { failureContextOf, heardNext, stateCard } from '../support/board-states.ts'
import { maison as savedMaison } from '../support/places.ts'

const maison: PlaceChrome = {
  key: '46.20431 6.14207',
  point: { latitude: 46.20431, longitude: 6.14207 },
  name: 'Maison',
  onBackToPosition: vi.fn(),
}
const aroundMaison = 'Départs autour de «\u00A0Maison\u00A0», pas autour de vous.'
const shortcutName = t('position.save')
const fix: PositionFix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 }

function chromeOf(overrides: Partial<NearbyChrome> = {}): NearbyChrome {
  return { ...nearbyChrome(), ...overrides }
}

function aroundThePlace(view: ViewChanges = {}): BoardScreenView {
  return viewOf({ fix: undefined, ...view })
}

function onScreen(chrome: NearbyChrome, view: BoardScreenView, arrival = ArrivalKind.Initial) {
  return (
    <ScreenMessageProvider screenKey="board">
      <BoardScreen chrome={chrome} view={view} arrival={arrival} />
    </ScreenMessageProvider>
  )
}

const placeName = () => document.querySelector<HTMLElement>(focusMarkSelector(FocusMark.PlaceName))
const strip = () => document.querySelector<HTMLElement>('.message-strip')
const shortcut = () => screen.queryByRole('button', { name: shortcutName })

async function resolved(): Promise<void> {
  await act(async () => {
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

describe('arriving on the board of a place (003 G11, AS-3.3, AS-3.8, focus table)', () => {
  it('puts the focus on the name of the place and says the departures are around it, when opened from a list', async () => {
    renderAnnounced(onScreen(chromeOf({ place: maison }), aroundThePlace(), ArrivalKind.Opened))

    expect(document.activeElement).toBe(placeName())
    expect(await heardNext()).toBe(aroundMaison)
  })

  it('does the same at launch on the reopen place', async () => {
    renderAnnounced(onScreen(chromeOf({ place: maison }), aroundThePlace(), ArrivalKind.Initial))

    expect(document.activeElement).toBe(placeName())
    expect(await heardNext()).toBe(aroundMaison)
  })

  it('says the place and then the card when the board has not answered yet', async () => {
    const loading = aroundThePlace({ screenState: BoardScreenState.Loading, board: undefined })
    renderAnnounced(onScreen(chromeOf({ place: maison }), loading, ArrivalKind.Opened))

    expect(document.activeElement).toBe(placeName())
    expect(await heardNext()).toBe(`${aroundMaison} Chargement des départs…`)
  })

  it('says the place and the offline card of a place opened offline with no kept board', async () => {
    const offline = aroundThePlace({
      screenState: BoardScreenState.Offline,
      board: undefined,
      failureContext: failureContextOf(BoardScreenState.Offline, { deviceOnline: false }),
    })
    renderAnnounced(onScreen(chromeOf({ place: maison }), offline, ArrivalKind.Initial))

    expect(document.activeElement).toBe(placeName())
    expect(await heardNext()).toBe(`${aroundMaison} ${within(stateCard()).getByRole('heading').textContent}.`)
  })

  it('moves no focus at the launch of the board around the rider, as before', () => {
    renderAnnounced(onScreen(chromeOf(), viewOf({}), ArrivalKind.Initial))

    expect(document.activeElement).toBe(document.body)
  })
})

describe('saving the place in use from its band (T072, FR-011, AS-3.1, rule 24)', () => {
  function unsaved(onSave: () => Promise<PlaceNotice | undefined>): PlaceChrome {
    return { ...maison, name: "Près de l'arrêt Bel-Air", onSave }
  }

  it('saves in one tap, then shows the sentence alone directly under the band, quietly, and says it', async () => {
    const onSave = vi.fn(() => Promise.resolve(placeSavedNotice()))
    renderAnnounced(onScreen(chromeOf({ place: unsaved(onSave) }), aroundThePlace()))
    await heardNext()

    fireEvent.click(screen.getByRole('button', { name: t('place.save') }))
    await resolved()

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(document.querySelectorAll('.message-strip')).toHaveLength(1)
    expect(strip()?.textContent).toBe('lieu ajouté aux favoris')
    expect(strip()?.classList.contains('message-strip-quiet')).toBe(true)
    expect(strip()?.previousElementSibling?.classList.contains('place-band')).toBe(true)
    expect(strip()?.querySelector('button')).toBeNull()
    expect(await heardNext()).toBe('Lieu ajouté aux favoris.')
  })

  it('says it is busy while the save goes on, and saves once for two taps', async () => {
    let finish: (notice: PlaceNotice) => void = () => undefined
    const onSave = vi.fn(
      () =>
        new Promise<PlaceNotice>((resolve) => {
          finish = resolve
        }),
    )
    renderAnnounced(onScreen(chromeOf({ place: unsaved(onSave) }), aroundThePlace()))
    const save = screen.getByRole('button', { name: t('place.save') })

    fireEvent.click(save)
    await resolved()
    fireEvent.click(save)

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(save.getAttribute('aria-busy')).toBe('true')

    finish(placeSavedNotice())
    await resolved()
    expect(save.getAttribute('aria-busy')).toBe('false')
    expect(strip()?.textContent).toBe('lieu ajouté aux favoris')
  })

  it('gives the focus to the name of the place when its save control leaves', async () => {
    const onSave = vi.fn(() => Promise.resolve(placeSavedNotice()))
    const place = unsaved(onSave)
    const { rerender } = renderAnnounced(onScreen(chromeOf({ place }), aroundThePlace()))
    const save = screen.getByRole('button', { name: t('place.save') })
    save.focus()

    fireEvent.click(save)
    await resolved()
    rerender(onScreen(chromeOf({ place: { ...place, onSave: undefined } }), aroundThePlace()))

    expect(screen.queryByRole('button', { name: t('place.save') })).toBeNull()
    expect(document.activeElement).toBe(placeName())
  })

  it('shows and says a refusal as a warning under the band, and keeps the save control', async () => {
    const onSave = vi.fn(() => Promise.resolve(placeSaveRefusedNotice("Près de l'arrêt Bel-Air")))
    renderAnnounced(onScreen(chromeOf({ place: unsaved(onSave) }), aroundThePlace()))
    await heardNext()

    fireEvent.click(screen.getByRole('button', { name: t('place.save') }))
    await resolved()

    expect(strip()?.textContent).toContain("n'a pas pu être enregistré")
    expect(strip()?.classList.contains('message-strip-quiet')).toBe(false)
    expect(strip()?.previousElementSibling?.classList.contains('place-band')).toBe(true)
    expect(screen.getByRole('button', { name: t('place.save') })).toBeTruthy()
    expect(await heardNext()).toBe(
      "«\u00A0Près de l'arrêt Bel-Air\u00A0» n'a pas pu être enregistré. Le téléphone ne peut pas enregistrer ce changement.",
    )
  })

  it('says and shows nothing for a second tap that saved nothing', async () => {
    const onSave = vi.fn(() => Promise.resolve(undefined))
    renderAnnounced(onScreen(chromeOf({ place: unsaved(onSave) }), aroundThePlace()))
    const before = await heardNext()

    fireEvent.click(screen.getByRole('button', { name: t('place.save') }))
    await resolved()

    expect(strip()).toBeNull()
    expect(await heardNext()).toBe(before)
  })

  it('offers no save control on the band of a saved place', () => {
    renderAnnounced(onScreen(chromeOf({ place: maison }), aroundThePlace()))

    expect(screen.queryByRole('button', { name: t('place.save') })).toBeNull()
    expect(screen.getByRole('button', { name: t('place.backToPosition') })).toBeTruthy()
  })
})

describe('where « Enregistrer ma position actuelle » is offered (T074, FR-011a, AS-3.9, AS-3.10, rule 25)', () => {
  const saving = () => ({
    onSave: vi.fn<(fix: PositionFix) => Promise<PlaceNotice>>(() => Promise.resolve(positionSavedNotice(savedMaison))),
  })

  it('stands at the end of the departures list, after the rows and before the data credit', () => {
    renderAnnounced(onScreen(chromeOf({ positionSaving: saving() }), viewOf({ fix })))
    const scroller = screen.getByTestId('board-scroller')
    const offered = shortcut()

    expect(offered).not.toBeNull()
    expect(scroller.contains(offered)).toBe(true)
    expect(
      screen.getByRole('list', { name: t('board.departures') }).compareDocumentPosition(offered ?? scroller) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      (offered ?? scroller).compareDocumentPosition(scroller.querySelector('.attribution') ?? scroller) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('saves the last position, leaves the board as it is, and tells the new place by name', async () => {
    const positionSaving = saving()
    renderAnnounced(onScreen(chromeOf({ positionSaving }), viewOf({ fix })))
    await heardNext()
    const rowsBefore = screen.getByRole('list', { name: t('board.departures') }).textContent

    fireEvent.click(shortcut() ?? document.body)
    await resolved()

    expect(positionSaving.onSave).toHaveBeenCalledExactlyOnceWith({ ...fix, observedAt: now })
    expect(screen.getByRole('list', { name: t('board.departures') }).textContent).toBe(rowsBefore)
    expect(document.querySelector('.place-band')).toBeNull()
    expect(strip()?.textContent).toBe('position enregistrée dans vos favoris · Maison')
    expect(await heardNext()).toBe('Position enregistrée dans vos favoris. Maison.')
  })

  it('tells a refusal, and never a save', async () => {
    const positionSaving = { onSave: vi.fn(() => Promise.resolve(positionSaveRefusedNotice())) }
    renderAnnounced(onScreen(chromeOf({ positionSaving }), viewOf({ fix })))
    await heardNext()

    fireEvent.click(shortcut() ?? document.body)
    await resolved()

    expect(strip()?.textContent).toContain("votre position n'a pas pu être enregistrée")
    expect(await heardNext()).toBe(
      "Votre position n'a pas pu être enregistrée. Le téléphone ne peut pas enregistrer ce changement.",
    )
  })

  it('asks before saving a poor position, saying its accuracy, wherever the shortcut is', () => {
    const positionSaving = saving()
    const poor = { ...fix, accuracyMeters: 180 }
    renderAnnounced(onScreen(chromeOf({ positionSaving }), viewOf({ fix: poor })))

    fireEvent.click(shortcut() ?? document.body)

    expect(positionSaving.onSave).not.toHaveBeenCalled()
    expect(document.activeElement?.textContent).toBe('Position imprécise\u00A0: à 180\u00A0m près')
    expect(screen.getByTestId('board-scroller').contains(document.activeElement)).toBe(true)
  })

  it('is not offered with a place in use, without a position, nor while the position is looked for', () => {
    const { rerender } = renderAnnounced(
      onScreen(chromeOf({ place: maison, positionSaving: saving() }), aroundThePlace({ fix })),
    )
    expect(shortcut()).toBeNull()

    rerender(onScreen(chromeOf({ positionSaving: saving() }), viewOf({ fix: undefined })))
    expect(shortcut()).toBeNull()

    rerender(onScreen(chromeOf({ positionSaving: saving() }), viewOf({ fix, screenState: BoardScreenState.Locating })))
    expect(shortcut()).toBeNull()
  })

  it('is not offered where the app gives no way to save: a board without the saving', () => {
    renderAnnounced(onScreen(chromeOf(), viewOf({ fix })))

    expect(shortcut()).toBeNull()
  })

  it('is offered on the state cards that hold a position, under their actions', () => {
    const cards = [
      BoardScreenState.NoStopNearby,
      BoardScreenState.EmptyBoard,
      BoardScreenState.ProviderUnavailable,
      BoardScreenState.QuotaReached,
      BoardScreenState.ServerError,
    ]

    for (const screenState of cards) {
      const view = viewOf({
        fix,
        screenState,
        board: screenState === BoardScreenState.EmptyBoard ? { ...board, departures: [] } : undefined,
      })
      renderAnnounced(onScreen(chromeOf({ positionSaving: saving() }), view))

      expect(within(stateCard()).queryByRole('button', { name: shortcutName }), screenState).not.toBeNull()
      cleanup()
    }
  })

  it('is offered on the card that says every line here is hidden, where a position is held too (review H)', () => {
    const hiddenLinesHere: HiddenLine[] = [{ lineIds: ['ojp:91014:D'], lineCode: '14', mode: TransportMode.Tram }]
    const view = viewOf({ fix, board: { ...board, departures: [] } })
    renderAnnounced(onScreen(chromeOf({ positionSaving: saving(), hiddenLinesHere }), view))

    expect(screen.queryByRole('list', { name: t('board.departures') })).toBeNull()
    expect(within(stateCard()).queryByRole('button', { name: shortcutName })).not.toBeNull()
  })

  it('is not offered on the cards without a position, nor on the loading card', () => {
    const cards = [
      BoardScreenState.LocationDenied,
      BoardScreenState.NoPositionFix,
      BoardScreenState.Loading,
      BoardScreenState.Locating,
      BoardScreenState.Offline,
    ]

    for (const screenState of cards) {
      renderAnnounced(onScreen(chromeOf({ positionSaving: saving() }), viewOf({ fix, screenState, board: undefined })))

      expect(shortcut(), screenState).toBeNull()
      cleanup()
    }
  })
})
