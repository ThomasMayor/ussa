import {
  BoardView,
  defaultClientStore,
  favouriteOf,
  FavouriteKind,
  type SavedPlace,
  type SavedPlaceEntry,
  TransportMode,
  withFavourite,
} from '@nearby-departures/core'
import { act, cleanup, renderHook } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clientStoreKey } from '../../src/platform/device-store.ts'
import type { DeviceStore } from '../../src/platform/device-store.ts'
import { createClientStorage, openClientStorage } from '../../src/storage/client-store.ts'
import { useClientStore } from '../../src/storage/use-client-store.ts'
import { asksNothing, localClientStorage, memoryClientStorage, refusingDeviceStore } from '../support/client-storage.ts'

const belAir = { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air', modes: [TransportMode.Bus, TransportMode.Tram] }
const maison: SavedPlace = {
  id: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11',
  name: "Près de l'arrêt Bel-Air",
  defaultName: "Près de l'arrêt Bel-Air",
  latitude: 46.20431,
  longitude: 6.14207,
}
const maisonEntry: SavedPlaceEntry = { kind: FavouriteKind.Place, ...maison }

describe('useClientStore (data-model Client store, research R3, FR-007)', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('gives the favourites, the modes shown, the hidden lines and the view of the store', () => {
    const storage = localClientStorage()
    const { result } = renderHook(() => useClientStore(storage))

    expect(result.current.snapshot).toEqual({
      favourites: [],
      shownModes: defaultClientStore().shownModes,
      hiddenLines: [],
      boardView: BoardView.ByLine,
      mapShown: false,
      shownModesNotKept: false,
      boardViewNotKept: false,
      mapShownNotKept: false,
    })
  })

  it('refreshes after its own updates', async () => {
    const storage = localClientStorage()
    const { result } = renderHook(() => useClientStore(storage))

    await act(async () => {
      await result.current.update((store) => ({ ...store, favourites: withFavourite(store.favourites, belAir) }))
    })

    expect(result.current.snapshot.favourites.map(({ id }) => id)).toEqual([belAir.id])
  })

  it('refreshes after a change made in another window', async () => {
    const storage = localClientStorage()
    const { result } = renderHook(() => useClientStore(storage))
    const elsewhere = { ...defaultClientStore(), boardView: BoardView.ByStop }

    await act(async () => {
      window.localStorage.setItem(clientStoreKey, JSON.stringify(elsewhere))
      window.dispatchEvent(new StorageEvent('storage', { key: clientStoreKey }))
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(result.current.snapshot.boardView).toBe(BoardView.ByStop)
  })

  it('chooses the modes shown as a rule on the stored modes, and reports kept', async () => {
    const storage = localClientStorage()
    const { result } = renderHook(() => useClientStore(storage))
    let kept = false

    await act(async () => {
      kept = await result.current.chooseShownModes((modes) => modes.filter((mode) => mode !== TransportMode.Boat))
    })

    expect(kept).toBe(true)
    expect(result.current.snapshot.shownModes).not.toContain(TransportMode.Boat)
    expect(storage.read().shownModes).not.toContain(TransportMode.Boat)
  })

  it('keeps a refused choice of the modes or the view for the session, the stored store unchanged', async () => {
    const storage = await openClientStorage(refusingDeviceStore())
    const { result } = renderHook(() => useClientStore(storage))
    const outcomes: boolean[] = []

    await act(async () => {
      outcomes.push(await result.current.chooseShownModes(() => [TransportMode.Train]))
      outcomes.push(await result.current.chooseBoardView(BoardView.ByStop))
    })

    expect(outcomes).toEqual([false, false])
    expect(result.current.snapshot.shownModes).toEqual([TransportMode.Train])
    expect(result.current.snapshot.boardView).toBe(BoardView.ByStop)
    expect(result.current.snapshot.shownModesNotKept).toBe(true)
    expect(result.current.snapshot.boardViewNotKept).toBe(true)
    expect(storage.read()).toEqual(defaultClientStore())
  })

  it('applies the next choice of the modes to what the rider sees, once the device accepts writes again', async () => {
    let refusing = true
    const device: DeviceStore = {
      load: () => Promise.resolve(undefined),
      save: () => Promise.resolve(!refusing),
      onChangedElsewhere: () => () => undefined,
      keepData: asksNothing,
    }
    const storage = createClientStorage(device, undefined)
    const { result } = renderHook(() => useClientStore(storage))

    await act(async () => {
      await result.current.chooseShownModes(() => [TransportMode.Train])
    })
    refusing = false
    await act(async () => {
      await result.current.chooseShownModes((modes) => [...modes, TransportMode.Boat])
    })

    expect(storage.read().shownModes).toEqual([TransportMode.Train, TransportMode.Boat])
    expect(result.current.snapshot.shownModes).toEqual([TransportMode.Train, TransportMode.Boat])
    expect(result.current.snapshot.shownModesNotKept).toBe(false)
  })

  it('leaves the snapshot unchanged when any other rule is refused', async () => {
    const storage = await openClientStorage(refusingDeviceStore())
    const { result } = renderHook(() => useClientStore(storage))
    let kept = true

    await act(async () => {
      kept = await result.current.update((store) => ({ ...store, favourites: withFavourite(store.favourites, belAir) }))
    })

    expect(kept).toBe(false)
    expect(result.current.snapshot.favourites).toEqual([])
  })
})

describe('useClientStore, the map state and the saved places (003 data-model Client store, FR-002, FR-011, FR-012)', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('gives the entries of both kinds, in their order, and the stored map state', () => {
    const storage = memoryClientStorage({
      ...defaultClientStore(),
      favourites: [maisonEntry, favouriteOf(belAir)],
      mapShown: true,
    })
    const { result } = renderHook(() => useClientStore(storage))

    expect(result.current.snapshot.favourites).toEqual([maisonEntry, favouriteOf(belAir)])
    expect(result.current.snapshot.mapShown).toBe(true)
    expect(result.current.snapshot.mapShownNotKept).toBe(false)
  })

  it('shows and hides the map, kept on the device', async () => {
    const storage = localClientStorage()
    const { result } = renderHook(() => useClientStore(storage))
    const outcomes: boolean[] = []

    await act(async () => {
      outcomes.push(await result.current.chooseMapShown(true))
    })

    expect(result.current.snapshot.mapShown).toBe(true)
    expect(storage.read().mapShown).toBe(true)
    expect(localClientStorage().read().mapShown).toBe(true)

    await act(async () => {
      outcomes.push(await result.current.chooseMapShown(false))
    })

    expect(outcomes).toEqual([true, true])
    expect(result.current.snapshot.mapShown).toBe(false)
    expect(localClientStorage().read().mapShown).toBe(false)
  })

  it('writes nothing about the map but its shown or hidden state', async () => {
    const storage = localClientStorage()
    const { result } = renderHook(() => useClientStore(storage))

    await act(async () => {
      await result.current.chooseMapShown(true)
    })

    expect(window.localStorage.getItem(clientStoreKey)).toBe(
      JSON.stringify({ ...defaultClientStore(), mapShown: true }),
    )
  })

  it('keeps a refused choice of the map state for the session, the stored store unchanged', async () => {
    const storage = await openClientStorage(refusingDeviceStore())
    const { result } = renderHook(() => useClientStore(storage))
    let kept = true

    await act(async () => {
      kept = await result.current.chooseMapShown(true)
    })

    expect(kept).toBe(false)
    expect(result.current.snapshot.mapShown).toBe(true)
    expect(result.current.snapshot.mapShownNotKept).toBe(true)
    expect(storage.read().mapShown).toBe(false)
  })
})
