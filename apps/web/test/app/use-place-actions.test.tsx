import {
  type ClientStore,
  defaultClientStore,
  favouriteOf,
  FavouriteKind,
  type GeoPoint,
  StartChoiceKind,
  type StoredBoard,
  TransportMode,
} from '@nearby-departures/core'
import { cleanup, renderHook } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type PlaceActionsOptions, usePlaceActions } from '../../src/app/use-place-actions.ts'
import {
  Overlay,
  ReturnTargetKind,
  type ReturnTarget,
  type Screen,
  ScreenKind,
  StartScreenWay,
} from '../../src/app/use-screen-history.ts'
import { type PlaceInUse, PlaceInUseKind, type PlaceInUseState, unsavedPlaceAt } from '../../src/place/place-in-use.ts'
import { placeSavedNotice, placeSaveRefusedNotice, positionSaveRefusedNotice } from '../../src/place/save-place.ts'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { board } from '../support/board-screen-fixtures.ts'
import { memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'
import { maison } from '../support/places.ts'

const belAir = favouriteOf({ id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air', modes: [TransportMode.Tram] })
const point: GeoPoint = { latitude: 46.19812, longitude: 6.14098 }
const names = { whileUnsaved: "Près de l'arrêt Plainpalais", onceSaved: "Près de l'arrêt Plainpalais" }
const chosen: PlaceInUse = { kind: PlaceInUseKind.Unsaved, ...point, names }
const boardScreen: Screen = { kind: ScreenKind.Board }

interface World {
  screen: Screen
  overlay: Overlay | undefined
  place: PlaceInUse | undefined
  takesThePoint: boolean
}

function harness(start: Partial<World> = {}, storage: ClientStorage = memoryClientStorage(defaultClientStore())) {
  const world: World = { screen: boardScreen, overlay: undefined, place: chosen, takesThePoint: true, ...start }
  const open = vi.fn<(screen: Screen, returnTo: ReturnTarget) => void>()
  const replace = vi.fn<(screen: Screen) => void>((screen) => {
    world.screen = screen
  })
  const choose = vi.fn<(point: GeoPoint) => boolean>(() => world.takesThePoint)
  const takeSaved = vi.fn<(placeId: string) => void>((placeId) => {
    world.place = { kind: PlaceInUseKind.Saved, placeId }
  })
  const backToPosition = vi.fn<() => void>(() => {
    world.place = undefined
  })
  const answerOnScreen = vi.fn<() => StoredBoard | undefined>(() => undefined)
  const mapStops = vi.fn<NonNullable<PlaceActionsOptions['api']>['mapStops']>(() =>
    Promise.reject(new Error('offline')),
  )
  const placeState = (): PlaceInUseState => {
    const { place } = world
    const unsaved = place?.kind === PlaceInUseKind.Unsaved ? place : undefined
    const savedAt = place?.kind === PlaceInUseKind.Saved ? maison : undefined
    const at = unsaved ?? savedAt

    return {
      place,
      point: at === undefined ? undefined : { latitude: at.latitude, longitude: at.longitude },
      name: savedAt?.name ?? unsaved?.names?.whileUnsaved ?? (unsaved === undefined ? undefined : 'Lieu choisi'),
      savedPlaceId: undefined,
      drops: 0,
      isInUse: () => world.place !== undefined,
      unsavedAt: (at) => unsavedPlaceAt(world.place, at),
      choose,
      takeSaved,
      backToPosition,
    }
  }

  const hook = renderHook(() =>
    usePlaceActions({
      history: { screen: world.screen, overlay: world.overlay, open, replace },
      place: placeState(),
      api: { mapStops },
      update: async (change: (store: ClientStore) => ClientStore) => (await storage.update(change)).kept,
      answerOnScreen,
    }),
  )

  return {
    world,
    storage,
    open,
    replace,
    choose,
    takeSaved,
    backToPosition,
    answerOnScreen,
    mapStops,
    actions: () => hook.result.current,
    render: () => {
      hook.rerender()
    },
  }
}

afterEach(cleanup)

describe('opening an entry of the favourites list (003 G11, AS-3.3, FR-013)', () => {
  it('opens a saved place as the nearby board of that place, with the way to Start of where it was opened from', () => {
    const { actions, open } = harness()

    actions().openEntry(maison, StartScreenWay.OwnControl)

    expect(open).toHaveBeenCalledExactlyOnceWith(
      { kind: ScreenKind.Board, placeId: maison.id, startWay: StartScreenWay.OwnControl },
      { kind: ReturnTargetKind.Place, placeId: maison.id },
    )
  })

  it('opens a favourite stop as its stop board, as 002 does', () => {
    const { actions, open } = harness()

    actions().openEntry(belAir, StartScreenWay.Back)

    expect(open).toHaveBeenCalledExactlyOnceWith(
      {
        kind: ScreenKind.Stop,
        stopId: belAir.id,
        stopName: belAir.name,
        stopModes: belAir.modes,
        startWay: StartScreenWay.Back,
      },
      { kind: ReturnTargetKind.Favourite, stopId: belAir.id },
    )
  })
})

describe('leaving a saved place while staying on its board (edge cases: « Ma position », another point)', () => {
  const maisonBoard: Screen = { kind: ScreenKind.Board, placeId: maison.id, startWay: StartScreenWay.OwnControl }
  const inMaison: PlaceInUse = { kind: PlaceInUseKind.Saved, placeId: maison.id }

  it('goes back to the position and takes the place out of the board entry, keeping its way to Start', () => {
    const { actions, backToPosition, replace } = harness({ screen: maisonBoard, place: inMaison })

    actions().backToPosition()

    expect(backToPosition).toHaveBeenCalledTimes(1)
    expect(replace).toHaveBeenCalledExactlyOnceWith({ kind: ScreenKind.Board, startWay: StartScreenWay.OwnControl })
  })

  it('takes a point chosen on the map and takes the saved place out of the board entry', () => {
    const { actions, choose, replace } = harness({ screen: maisonBoard, place: inMaison })

    actions().choosePoint(point)

    expect(choose).toHaveBeenCalledExactlyOnceWith(point)
    expect(replace).toHaveBeenCalledExactlyOnceWith({ kind: ScreenKind.Board, startWay: StartScreenWay.OwnControl })
  })

  it('keeps the saved place in the board entry when the map refused the point', () => {
    const { actions, choose, replace } = harness({ screen: maisonBoard, place: inMaison, takesThePoint: false })

    actions().choosePoint({ latitude: 52.52, longitude: 13.405 })

    expect(choose).toHaveBeenCalledTimes(1)
    expect(replace).not.toHaveBeenCalled()
  })

  it('touches no history entry on a board that names no place, nor on another screen', () => {
    const onBoard = harness()
    onBoard.actions().backToPosition()
    onBoard.actions().choosePoint(point)
    expect(onBoard.replace).not.toHaveBeenCalled()

    const onStart = harness({ screen: { kind: ScreenKind.Start } })
    onStart.actions().backToPosition()
    expect(onStart.replace).not.toHaveBeenCalled()
    expect(onStart.backToPosition).toHaveBeenCalledTimes(1)
  })
})

describe('saving the place in use (T072, FR-011, FR-013a, AS-3.1)', () => {
  it('is offered for an unsaved place only', () => {
    expect(harness().actions().savePlaceInUse).toBeDefined()
    expect(harness({ place: undefined }).actions().savePlaceInUse).toBeUndefined()
    expect(
      harness({ place: { kind: PlaceInUseKind.Saved, placeId: maison.id } }).actions().savePlaceInUse,
    ).toBeUndefined()
  })

  it('saves it at the end of the list under its name, asks nothing, and tells it', async () => {
    const { actions, storage, mapStops } = harness(
      {},
      memoryClientStorage({ ...defaultClientStore(), favourites: [belAir] }),
    )

    const notice = await actions().savePlaceInUse?.()

    const [, saved] = storage.read().favourites
    expect(saved).toMatchObject({
      kind: FavouriteKind.Place,
      name: names.onceSaved,
      defaultName: names.onceSaved,
      ...point,
    })
    expect(mapStops).not.toHaveBeenCalled()
    expect(notice).toEqual(placeSavedNotice())
  })

  it('makes it the place in use as a saved place, and writes it in the board entry so that a reload opens it', async () => {
    const { actions, storage, takeSaved, replace } = harness({
      screen: { ...boardScreen, startWay: StartScreenWay.Back },
    })

    await actions().savePlaceInUse?.()

    const placeId = storage.read().favourites[0]?.id
    expect(takeSaved).toHaveBeenCalledExactlyOnceWith(placeId)
    expect(replace).toHaveBeenCalledExactlyOnceWith({ kind: ScreenKind.Board, startWay: StartScreenWay.Back, placeId })
  })

  it('makes its board on screen the reopen board at once, without distances', async () => {
    const { actions, storage, answerOnScreen } = harness()
    answerOnScreen.mockReturnValue(board)

    await actions().savePlaceInUse?.()

    const choice = storage.read().startChoice
    expect(choice).toMatchObject({ kind: StartChoiceKind.Place, placeId: storage.read().favourites[0]?.id })
    expect(JSON.stringify(choice)).toContain(board.generatedAt)
    expect(JSON.stringify(choice)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
  })

  it('changes no reopen board when its board has not answered', async () => {
    const { actions, storage } = harness()

    await actions().savePlaceInUse?.()

    expect(storage.read().startChoice).toBeUndefined()
  })

  it('tells a refusal by the name on screen, and claims nothing', async () => {
    const storage = refusingClientStorage(defaultClientStore())
    const { actions, takeSaved, replace } = harness({}, storage)

    const notice = await actions().savePlaceInUse?.()

    expect(notice).toEqual(placeSaveRefusedNotice(names.whileUnsaved))
    expect(storage.read().favourites).toEqual([])
    expect(takeSaved).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
  })

  it('saves the place but leaves the board alone when the rider has moved on to another place meanwhile', async () => {
    const h = harness()
    const saving = h.actions().savePlaceInUse?.()
    h.world.place = { kind: PlaceInUseKind.Unsaved, latitude: 46.21, longitude: 6.15 }
    h.render()

    await saving

    expect(h.storage.read().favourites).toHaveLength(1)
    expect(h.takeSaved).not.toHaveBeenCalled()
    expect(h.replace).not.toHaveBeenCalled()
  })

  it('touches no history entry when another screen is shown by then, and still uses the saved place', async () => {
    const h = harness()
    const saving = h.actions().savePlaceInUse?.()
    h.world.screen = { kind: ScreenKind.Start }
    h.render()

    await saving

    expect(h.takeSaved).toHaveBeenCalledTimes(1)
    expect(h.replace).not.toHaveBeenCalled()
  })

  it('leaves the history entry alone when the menu is open over the board by then (review H)', async () => {
    const h = harness()
    const saving = h.actions().savePlaceInUse?.()
    h.world.overlay = Overlay.Menu
    h.render()

    await saving

    expect(h.takeSaved).toHaveBeenCalledTimes(1)
    expect(h.replace).not.toHaveBeenCalled()
  })

  it('saves once for two taps: the second tells nothing', async () => {
    const { actions, storage } = harness()

    const [first, second] = await Promise.all([actions().savePlaceInUse?.(), actions().savePlaceInUse?.()])

    expect(first).toEqual(placeSavedNotice())
    expect(second).toBeUndefined()
    expect(storage.read().favourites).toHaveLength(1)
  })
})

describe('saving the current position (T074, FR-011a, AS-3.9)', () => {
  const fix = { latitude: 46.204712345, longitude: 6.143049999, accuracyMeters: 12 }

  it('saves the fix as a place, to the metre and without its accuracy, and tells it by its name', async () => {
    const { actions, storage, mapStops } = harness({ place: undefined })
    const notice = await actions().savePosition(fix)

    expect(storage.read().favourites).toEqual([
      {
        kind: FavouriteKind.Place,
        id: storage.read().favourites[0]?.id,
        name: 'Lieu enregistré',
        defaultName: 'Lieu enregistré',
        latitude: 46.20471,
        longitude: 6.14305,
      },
    ])
    expect(mapStops).toHaveBeenCalledTimes(1)
    expect(notice?.message.text).toBe('position enregistrée dans vos favoris · Lieu enregistré')
  })

  it('leaves the board around the rider and the reopen board as they are', async () => {
    const storage = memoryClientStorage({ ...defaultClientStore(), startChoice: { kind: StartChoiceKind.Nearby } })
    const { actions, takeSaved, replace, answerOnScreen } = harness({ place: undefined }, storage)
    answerOnScreen.mockReturnValue(board)

    await actions().savePosition(fix)

    expect(storage.read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
    expect(takeSaved).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
  })

  it('tells a refusal, and keeps nothing', async () => {
    const storage = refusingClientStorage(defaultClientStore())
    const { actions } = harness({ place: undefined }, storage)

    expect(await actions().savePosition(fix)).toEqual(positionSaveRefusedNotice())
    expect(storage.read().favourites).toEqual([])
  })
})
