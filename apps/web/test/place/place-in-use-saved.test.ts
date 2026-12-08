import { type FavouriteEntry, unsavedPlaceBackgroundLimitMilliseconds } from '@nearby-departures/core'
import { act, cleanup, renderHook } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlaceInUseKind, usePlaceInUse } from '../../src/place/place-in-use.ts'
import { belAir, mapStopOf, pointAt } from '../support/map.ts'
import { answering, fakePage, type MapStopsAsker, nearBelAirNames, settled } from '../support/place-in-use.ts'
import { bureau, maison } from '../support/places.ts'

const entries: FavouriteEntry[] = [maison]
const halfAnHour = unsavedPlaceBackgroundLimitMilliseconds

function placeInUse(mapStops = answering([])) {
  const hook = renderHook(() => usePlaceInUse({ api: { mapStops }, entries, page: fakePage() }))

  return { state: () => hook.result.current }
}

afterEach(cleanup)

describe('a saved place in use (003 G11, FR-013a, AS-3.3, AS-3.8, data-model PlaceInUse)', () => {
  function savedPlaceInUse(shownSavedPlaceId: string | undefined, listed: FavouriteEntry[] = [maison, bureau]) {
    const mapStops = answering([])
    const seen: (string | undefined)[] = []
    const hook = renderHook(
      ({ placeId, places }: { placeId: string | undefined; places: FavouriteEntry[] }) => {
        const state = usePlaceInUse({
          api: { mapStops },
          entries: places,
          shownSavedPlaceId: placeId,
          page: fakePage(),
        })
        seen.push(state.name)

        return state
      },
      { initialProps: { placeId: shownSavedPlaceId, places: listed } },
    )

    return {
      mapStops,
      seen,
      state: () => hook.result.current,
      show: (placeId: string | undefined, places: FavouriteEntry[] = listed) => {
        hook.rerender({ placeId, places })
      },
    }
  }

  it('is in use from the first render when the board entry names it: its point, its name, its id', () => {
    const { state, seen, mapStops } = savedPlaceInUse(maison.id)

    expect(seen).toEqual(['Maison'])
    expect(state().place).toEqual({ kind: PlaceInUseKind.Saved, placeId: maison.id })
    expect(state().point).toEqual({ latitude: maison.latitude, longitude: maison.longitude })
    expect(state().savedPlaceId).toBe(maison.id)
    expect(state().isInUse()).toBe(true)
    expect(mapStops).not.toHaveBeenCalled()
  })

  it('follows the board entry to another saved place without ever showing the former one', () => {
    const { state, seen, show } = savedPlaceInUse(maison.id)
    seen.length = 0

    show(bureau.id)

    expect(seen).not.toContain('Maison')
    expect(state().name).toBe(bureau.name)
    expect(state().savedPlaceId).toBe(bureau.id)
  })

  it('takes the place of an unsaved place when the board entry names a saved one', async () => {
    const { state, show } = savedPlaceInUse(undefined)
    await act(() => {
      state().choose(belAir)
    })

    show(maison.id)

    expect(state().place).toEqual({ kind: PlaceInUseKind.Saved, placeId: maison.id })
  })

  it('stays in use when the screen changes: a board entry without a place takes nothing away', () => {
    const { state, show } = savedPlaceInUse(maison.id)

    show(undefined)

    expect(state().savedPlaceId).toBe(maison.id)
    expect(state().name).toBe('Maison')
  })

  it('leaves on « Ma position », and is not taken again while the same entry is shown', async () => {
    const { state, show } = savedPlaceInUse(maison.id)

    await act(() => {
      state().backToPosition()
    })
    show(maison.id)

    expect(state().place).toBeUndefined()

    show(undefined)
    show(maison.id)
    expect(state().savedPlaceId).toBe(maison.id)
  })

  it('gives way to a point chosen on the map, and the saved place is untouched', async () => {
    const { state } = savedPlaceInUse(maison.id)

    await act(() => {
      state().choose(belAir)
    })

    expect(state().place).toMatchObject({ kind: PlaceInUseKind.Unsaved, ...belAir })
    expect(state().savedPlaceId).toBeUndefined()
    expect(state().unsavedAt(belAir)).toBe(state().place)
    expect(state().unsavedAt(pointAt(belAir, 50, 0))).toBeUndefined()
  })

  it('becomes the place in use once the unsaved place is saved', async () => {
    const { state } = savedPlaceInUse(undefined)
    await act(() => {
      state().choose(belAir)
    })

    await act(() => {
      state().takeSaved(bureau.id)
    })

    expect(state().place).toEqual({ kind: PlaceInUseKind.Saved, placeId: bureau.id })
    expect(state().unsavedAt(belAir)).toBeUndefined()
  })

  it("has no point, no name and no id once it is removed from the list: the board is the rider's again", () => {
    const { state, show } = savedPlaceInUse(maison.id)

    show(maison.id, [bureau])

    expect(state().point).toBeUndefined()
    expect(state().name).toBeUndefined()
    expect(state().savedPlaceId).toBeUndefined()
  })

  it('is never dropped by the time away', async () => {
    const page = fakePage()
    const clock = { now: 0 }
    const hook = renderHook(() =>
      usePlaceInUse({ api: undefined, entries, shownSavedPlaceId: maison.id, page, now: () => clock.now }),
    )

    await act(() => {
      page.show(false)
    })
    clock.now = 10 * halfAnHour
    await act(() => {
      page.show(true)
    })

    expect(hook.result.current.savedPlaceId).toBe(maison.id)
    expect(hook.result.current.drops).toBe(0)
  })
})

describe('the two names of an unsaved place (rule 3: « Lieu choisi » while unsaved, « Lieu enregistré » once saved)', () => {
  it("keeps both names from one answer: the stop's when one is near", async () => {
    const { state } = placeInUse(answering([{ ...mapStopOf('near', pointAt(belAir, 40, 0)), name: 'Genève, Bel-Air' }]))
    await act(() => {
      state().choose(belAir)
    })
    await settled()

    expect(state().unsavedAt(belAir)?.names).toEqual(nearBelAirNames)
  })

  it('keeps the generic name of each state when no stop is near', async () => {
    const { state } = placeInUse(answering([mapStopOf('far', pointAt(belAir, 0, 1200))]))
    await act(() => {
      state().choose(belAir)
    })
    await settled()

    expect(state().unsavedAt(belAir)?.names).toEqual({ whileUnsaved: 'Lieu choisi', onceSaved: 'Lieu enregistré' })
  })

  it('knows no name while the stops are not known', async () => {
    const { state } = placeInUse(vi.fn<MapStopsAsker>(() => Promise.reject(new Error('offline'))))
    await act(() => {
      state().choose(belAir)
    })
    await settled()

    expect(state().unsavedAt(belAir)?.names).toBeUndefined()
  })
})
