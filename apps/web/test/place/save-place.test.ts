import {
  AnsweredBoardKind,
  BoardScreenState,
  boxAround,
  boxInCoveredArea,
  type ClientStore,
  defaultClientStore,
  favouriteOf,
  FavouriteKind,
  mapCoveredArea,
  type MapBox,
  type MapStopsResponse,
  StartChoiceKind,
  TransportMode,
  withAnsweredStartBoard,
} from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import { ApiOutcome, type ApiResult } from '../../src/api/api-client.ts'
import {
  placeSavedNotice,
  placeSaveRefusedNotice,
  positionSavedNotice,
  positionSaveRefusedNotice,
  savePlace,
} from '../../src/place/save-place.ts'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { MessageTone } from '../../src/ui/message-strip.tsx'
import { board } from '../support/board-screen-fixtures.ts'
import { memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'
import { belAir as belAirPoint, mapStopOf, pointAt } from '../support/map.ts'
import { maison } from '../support/places.ts'

type MapStopsAsker = (box: MapBox, signal?: AbortSignal) => Promise<ApiResult<MapStopsResponse>>

const newId = '9c0f1a52-7b1e-4c7e-9a43-0d2f6b8e4a33'
const cornavin = favouriteOf({ id: 'ch:1:sloid:87057', name: 'Genève, gare Cornavin', modes: [TransportMode.Bus] })
const nearStops = [
  mapStopOf('far', pointAt(belAirPoint, 0, 800)),
  { ...mapStopOf('near', pointAt(belAirPoint, 40, 0)), name: 'Genève, Bel-Air' },
]

function answering(stops: MapStopsResponse['stops']) {
  return vi.fn<MapStopsAsker>(() => Promise.resolve({ outcome: ApiOutcome.Ok, value: { stops } }))
}

function savingOn(storage: ClientStorage, mapStops: MapStopsAsker = answering(nearStops)) {
  return {
    api: { mapStops },
    update: async (change: (store: ClientStore) => ClientStore) => (await storage.update(change)).kept,
    newPlaceId: () => newId,
  }
}

function storageWith(favourites = [cornavin, maison]) {
  return memoryClientStorage({ ...defaultClientStore(), favourites })
}

describe('saving a place (T072, FR-011, AS-3.1, research R10)', () => {
  it('adds the place at the end of the list under the name it would take once saved, asking nothing more', async () => {
    const storage = storageWith()
    const mapStops = answering(nearStops)

    const saved = await savePlace(savingOn(storage, mapStops), {
      point: belAirPoint,
      nameOnceSaved: "Près de l'arrêt Bel-Air",
    })

    expect(saved).toEqual({
      id: newId,
      name: "Près de l'arrêt Bel-Air",
      defaultName: "Près de l'arrêt Bel-Air",
      ...belAirPoint,
    })
    expect(storage.read().favourites).toEqual([cornavin, maison, { kind: FavouriteKind.Place, ...saved }])
    expect(mapStops).not.toHaveBeenCalled()
  })

  it('asks once for the stops within 1,000 m when the name is not known, and names the place after the nearest', async () => {
    const storage = storageWith([])
    const mapStops = answering(nearStops)

    const saved = await savePlace(savingOn(storage, mapStops), { point: belAirPoint, nameOnceSaved: undefined })

    expect(mapStops).toHaveBeenCalledTimes(1)
    expect(mapStops.mock.calls[0]?.[0]).toEqual(boxInCoveredArea(boxAround(belAirPoint, 1000)))
    expect(saved?.defaultName).toBe("Près de l'arrêt Bel-Air")
    expect(saved?.name).toBe("Près de l'arrêt Bel-Air")
  })

  it('asks for a box cut to the covered area for a place beside its edge, so that it still gets its name (review B)', async () => {
    const atTheEdge = { latitude: 46.2, longitude: mapCoveredArea.west + 0.001 }
    const stop = { ...mapStopOf('x', pointAt(atTheEdge, 60, 0)), name: 'Bellegarde, gare' }
    const mapStops = answering([stop])

    const saved = await savePlace(savingOn(storageWith([]), mapStops), { point: atTheEdge, nameOnceSaved: undefined })

    expect(mapStops.mock.calls[0]?.[0].west).toBe(mapCoveredArea.west)
    expect(saved?.defaultName).toBe("Près de l'arrêt gare")
  })

  it('names the place « Lieu enregistré » when no stop is within 1,000 m, when the stops cannot be had, and with no map', async () => {
    const far = answering([mapStopOf('far', pointAt(belAirPoint, 0, 1200))])
    const failing = vi.fn<MapStopsAsker>(() => Promise.reject(new Error('offline')))
    const refused = vi.fn<MapStopsAsker>(() =>
      Promise.resolve({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline }),
    )

    for (const mapStops of [far, failing, refused]) {
      const saved = await savePlace(savingOn(storageWith([]), mapStops), {
        point: belAirPoint,
        nameOnceSaved: undefined,
      })

      expect(saved?.name).toBe('Lieu enregistré')
    }

    const withoutMap = await savePlace(
      { ...savingOn(storageWith([])), api: undefined },
      { point: belAirPoint, nameOnceSaved: undefined },
    )
    expect(withoutMap?.name).toBe('Lieu enregistré')
  })

  it('keeps the point to the metre', async () => {
    const saved = await savePlace(savingOn(storageWith([])), {
      point: { latitude: 46.204712345, longitude: 6.143049999 },
      nameOnceSaved: 'Lieu enregistré',
    })

    expect(saved).toMatchObject({ latitude: 46.20471, longitude: 6.14305 })
  })

  it('saves the same point twice as two places', async () => {
    const storage = storageWith([])
    let count = 0
    const ids = [newId, maison.id]
    const saving = { ...savingOn(storage), newPlaceId: () => ids[count++] ?? newId }

    await savePlace(saving, { point: belAirPoint, nameOnceSaved: 'Lieu enregistré' })
    await savePlace(saving, { point: belAirPoint, nameOnceSaved: 'Lieu enregistré' })

    expect(storage.read().favourites.map(({ id }) => id)).toEqual(ids)
  })

  it('never claims a place the device refused to keep', async () => {
    const storage = refusingClientStorage({ ...defaultClientStore(), favourites: [cornavin] })

    const saved = await savePlace(savingOn(storage), { point: belAirPoint, nameOnceSaved: 'Lieu enregistré' })

    expect(saved).toBeUndefined()
    expect(storage.read().favourites).toEqual([cornavin])
  })

  it('saves nothing outside the area the map covers', async () => {
    const storage = storageWith([])

    const saved = await savePlace(savingOn(storage), {
      point: { latitude: 52.52, longitude: 13.405 },
      nameOnceSaved: 'Lieu enregistré',
    })

    expect(saved).toBeUndefined()
    expect(storage.read().favourites).toEqual([])
  })

  it('makes the board on screen count at once, in the same write, without distances (FR-013a)', async () => {
    const storage = storageWith([cornavin])
    const updates = vi.spyOn(storage, 'update')

    const saved = await savePlace(savingOn(storage), {
      point: belAirPoint,
      nameOnceSaved: 'Lieu enregistré',
      withItsBoard: (store, { id }) =>
        withAnsweredStartBoard(store, { kind: AnsweredBoardKind.Place, placeId: id, board }),
    })

    expect(updates).toHaveBeenCalledTimes(1)
    expect(storage.read().startChoice).toMatchObject({ kind: StartChoiceKind.Place, placeId: saved?.id })
    expect(JSON.stringify(storage.read().startChoice)).toContain(board.generatedAt)
    expect(JSON.stringify(storage.read().startChoice)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
  })

  it('changes no reopen board when no board is given (the shortcut, FR-011a)', async () => {
    const storage = memoryClientStorage({
      ...defaultClientStore(),
      favourites: [cornavin],
      startChoice: { kind: StartChoiceKind.Nearby },
    })

    await savePlace(savingOn(storage), { point: belAirPoint, nameOnceSaved: 'Lieu enregistré' })

    expect(storage.read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
  })
})

describe('what is told after a save (rule 24, design evaluation "Copy")', () => {
  it('tells a saved place in use with the sentence alone, quietly, under the band', () => {
    expect(placeSavedNotice()).toEqual({
      message: {
        text: 'lieu ajouté aux favoris',
        subject: 'placeSaved',
        tone: MessageTone.Quiet,
        underPlaceBand: true,
      },
      spoken: 'Lieu ajouté aux favoris.',
    })
  })

  it('tells a saved position with the name of the new place, and says a name holding « · » as one', () => {
    const notice = positionSavedNotice({ ...maison, name: 'Bureau · 3e étage' })

    expect(notice.message.text).toBe('position enregistrée dans vos favoris · Bureau · 3e étage')
    expect(notice.message.tone).toBe(MessageTone.Quiet)
    expect(notice.message.underPlaceBand).toBeUndefined()
    expect(notice.spoken).toBe('Position enregistrée dans vos favoris. Bureau, 3e étage.')
  })

  it('tells a refusal as a warning that names what was not kept, never as a save', () => {
    const place = placeSaveRefusedNotice('Lieu choisi')
    const position = positionSaveRefusedNotice()

    expect(place.message.text).toBe(
      "«\u00A0Lieu choisi\u00A0» n'a pas pu être enregistré · le téléphone ne peut pas enregistrer ce changement",
    )
    expect(place.message.tone).toBeUndefined()
    expect(place.spoken).toBe(
      "«\u00A0Lieu choisi\u00A0» n'a pas pu être enregistré. Le téléphone ne peut pas enregistrer ce changement.",
    )
    expect(position.spoken).toBe(
      "Votre position n'a pas pu être enregistrée. Le téléphone ne peut pas enregistrer ce changement.",
    )
    expect(position.message.underPlaceBand).toBeUndefined()
  })
})
