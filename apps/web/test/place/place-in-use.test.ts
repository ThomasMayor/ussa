import {
  BoardScreenState,
  type FavouriteEntry,
  type MapStopsResponse,
  TransportMode,
  unsavedPlaceBackgroundLimitMilliseconds,
} from '@nearby-departures/core'
import { act, cleanup, renderHook } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiOutcome, type ApiResult } from '../../src/api/api-client.ts'
import { t } from '../../src/i18n/t.ts'
import {
  chosenPlaceOf,
  nameOfPlace,
  type PlaceInUse,
  PlaceInUseKind,
  placeHiddenAt,
  placeKeyOf,
  placeOnReturn,
  pointOfPlace,
  usePlaceInUse,
  withPlaceNames,
} from '../../src/place/place-in-use.ts'
import { belAir, mapStopOf, pointAt } from '../support/map.ts'
import {
  answering,
  answeringWith,
  fakePage,
  type MapStopsAsker,
  nearBelAirNames,
  settled,
} from '../support/place-in-use.ts'
import { maison } from '../support/places.ts'

const chosen: PlaceInUse = { kind: PlaceInUseKind.Unsaved, latitude: 46.2047, longitude: 6.143 }
const entries: FavouriteEntry[] = [maison]
const saved: PlaceInUse = { kind: PlaceInUseKind.Saved, placeId: maison.id }
const halfAnHour = unsavedPlaceBackgroundLimitMilliseconds

function placeInUse(mapStops = answering([])) {
  const page = fakePage()
  const clock = { now: 1_000_000 }
  const hook = renderHook(() => usePlaceInUse({ api: { mapStops }, entries, page, now: () => clock.now }))

  return { page, clock, mapStops, state: () => hook.result.current, unmount: hook.unmount }
}

afterEach(() => {
  cleanup()
})

describe('a place in use (T064, data-model PlaceInUse, FR-010, FR-010a, rule 3)', () => {
  it('is the chosen point, to the metre, and nothing else', () => {
    expect(chosenPlaceOf({ latitude: 46.204712345, longitude: 6.143049999 })).toEqual({
      kind: PlaceInUseKind.Unsaved,
      latitude: 46.20471,
      longitude: 6.14305,
    })
  })

  it('cannot be chosen outside the area the map covers', () => {
    expect(chosenPlaceOf({ latitude: 52.52, longitude: 13.405 })).toBeUndefined()
  })

  it('is called « Lieu choisi » until its name is known, never « Lieu enregistré »', () => {
    expect(nameOfPlace(chosen, entries)).toBe(t('place.chosenName'))
    expect(t('place.chosenName')).toBe('Lieu choisi')
    expect(nameOfPlace(withPlaceNames(chosen, belAir, nearBelAirNames), entries)).toBe("Près de l'arrêt Bel-Air")
  })

  it('takes a name only while it is still the place that was asked about', () => {
    const moved: PlaceInUse = { kind: PlaceInUseKind.Unsaved, latitude: 46.21, longitude: 6.14 }

    expect(withPlaceNames(moved, belAir, nearBelAirNames)).toBe(moved)
    expect(withPlaceNames(undefined, belAir, nearBelAirNames)).toBeUndefined()
    expect(withPlaceNames(saved, belAir, nearBelAirNames)).toBe(saved)
  })

  it('reads the point and the name of a saved place from the favourites list', () => {
    expect(pointOfPlace(saved, entries)).toEqual({ latitude: maison.latitude, longitude: maison.longitude })
    expect(nameOfPlace(saved, entries)).toBe('Maison')
    expect(pointOfPlace(saved, [])).toBeUndefined()
    expect(nameOfPlace(saved, [])).toBeUndefined()
    expect(pointOfPlace(chosen, [])).toEqual(belAir)
    expect(pointOfPlace(undefined, entries)).toBeUndefined()
    expect(nameOfPlace(undefined, entries)).toBeUndefined()
  })

  it('records when the page was hidden, once, for an unsaved place only', () => {
    const hidden = placeHiddenAt(chosen, 500)

    expect(hidden).toEqual({ ...chosen, hiddenSince: 500 })
    expect(placeHiddenAt(hidden, 900)).toBe(hidden)
    expect(placeHiddenAt(saved, 500)).toBe(saved)
    expect(placeHiddenAt(undefined, 500)).toBeUndefined()
  })

  it('is dropped on return after more than 30 minutes away when unsaved, and kept up to 30 minutes', () => {
    const named: PlaceInUse = { ...chosen, names: nearBelAirNames, hiddenSince: 500 }

    expect(placeOnReturn(named, 500 + halfAnHour)).toEqual({ ...chosen, names: nearBelAirNames })
    expect(placeOnReturn(named, 501 + halfAnHour)).toBeUndefined()
    expect(placeOnReturn({ ...chosen, hiddenSince: 500 }, 600)).toEqual(chosen)
    expect(placeOnReturn(chosen, 10 * halfAnHour)).toBe(chosen)
  })

  it('keeps a saved place whatever the time away', () => {
    expect(placeOnReturn(saved, 10 * halfAnHour)).toBe(saved)
  })
})

describe('the place in use of the app (T064, FR-010a, AS-2.3, AS-2.7)', () => {
  it('starts around the rider: no place', () => {
    const { state } = placeInUse()

    expect(state().place).toBeUndefined()
    expect(state().point).toBeUndefined()
    expect(state().name).toBeUndefined()
  })

  it('takes the chosen point at once under the neutral name, then the name of the nearest stop', async () => {
    const stops = [
      mapStopOf('far', pointAt(belAir, 0, 800)),
      { ...mapStopOf('near', pointAt(belAir, 40, 0)), name: 'Genève, Bel-Air' },
    ]
    const { state, mapStops } = placeInUse(answering(stops))

    await act(() => {
      state().choose(belAir)
    })
    expect(state().point).toEqual(belAir)
    expect(state().name).toBe('Lieu choisi')

    await settled()
    expect(state().name).toBe("Près de l'arrêt Bel-Air")
    expect(mapStops).toHaveBeenCalledTimes(1)
    const [box] = mapStops.mock.calls[0] ?? []
    expect(box?.north).toBeGreaterThan(belAir.latitude + 0.008)
    expect(box?.south).toBeLessThan(belAir.latitude - 0.008)
    expect(Object.keys(box ?? {}).sort()).toEqual(['east', 'north', 'south', 'west'])
  })

  it('keeps « Lieu choisi » when no stop is within 1,000 m, or when the stops cannot be had', async () => {
    const nothingNear = placeInUse(answering([mapStopOf('far', pointAt(belAir, 0, 1200))]))
    await act(() => {
      nothingNear.state().choose(belAir)
    })
    await settled()
    expect(nothingNear.state().name).toBe('Lieu choisi')

    const failing = placeInUse(vi.fn<MapStopsAsker>(() => Promise.reject(new Error('offline'))))
    await act(() => {
      failing.state().choose(belAir)
    })
    await settled()
    expect(failing.state().name).toBe('Lieu choisi')

    const refused = placeInUse(answeringWith({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline }))
    await act(() => {
      refused.state().choose(belAir)
    })
    await settled()
    expect(refused.state().name).toBe('Lieu choisi')
  })

  it('never gives a newer place the name asked for an older one', async () => {
    let answerTheFirst: (result: ApiResult<MapStopsResponse>) => void = () => undefined
    const mapStops = vi
      .fn<MapStopsAsker>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answerTheFirst = resolve
          }),
      )
      .mockImplementation(() => Promise.resolve({ outcome: ApiOutcome.Ok, value: { stops: [] } }))
    const { state } = placeInUse(mapStops)
    const elsewhere = pointAt(belAir, 0, 600)

    await act(() => {
      state().choose(belAir)
    })
    await act(() => {
      state().choose(elsewhere)
    })
    answerTheFirst({
      outcome: ApiOutcome.Ok,
      value: { stops: [{ ...mapStopOf('x', belAir), name: 'Genève, Bel-Air', modes: [TransportMode.Tram] }] },
    })
    await settled()

    expect(mapStops.mock.calls[0]?.[1]?.aborted).toBe(true)
    expect(state().name).toBe('Lieu choisi')
    expect(state().point?.latitude).toBeCloseTo(elsewhere.latitude, 5)
  })

  it('chooses nothing outside the covered area', async () => {
    const { state, mapStops } = placeInUse()

    await act(() => {
      state().choose({ latitude: 52.52, longitude: 13.405 })
    })

    expect(state().place).toBeUndefined()
    expect(mapStops).not.toHaveBeenCalled()
  })

  it('says whether it took the point', async () => {
    const { state } = placeInUse()
    const taken: boolean[] = []

    await act(() => {
      taken.push(state().choose({ latitude: 52.52, longitude: 13.405 }))
      taken.push(state().choose(belAir))
    })

    expect(taken).toEqual([false, true])
  })

  it('goes back to the rider on « Ma position »', async () => {
    const { state } = placeInUse()
    await act(() => {
      state().choose(belAir)
    })

    await act(() => {
      state().backToPosition()
    })

    expect(state().place).toBeUndefined()
    expect(state().drops).toBe(0)
  })

  it('drops an unsaved place when the app comes back after more than 30 minutes, and counts it', async () => {
    const { state, page, clock } = placeInUse()
    await act(() => {
      state().choose(belAir)
    })

    await act(() => {
      page.show(false)
    })
    clock.now += halfAnHour
    await act(() => {
      page.show(true)
    })
    expect(state().point).toEqual(belAir)
    expect(state().drops).toBe(0)

    await act(() => {
      page.show(false)
    })
    clock.now += halfAnHour + 1
    await act(() => {
      page.show(true)
    })
    expect(state().place).toBeUndefined()
    expect(state().drops).toBe(1)
  })

  it('knows at once that the place is gone, before the screen is drawn again', async () => {
    const { state, page, clock } = placeInUse()
    const isInUse = state().isInUse
    expect(isInUse()).toBe(false)
    await act(() => {
      state().choose(belAir)
    })
    expect(isInUse()).toBe(true)

    page.show(false)
    clock.now += halfAnHour + 1
    page.show(true)

    expect(isInUse()).toBe(false)
    await settled()
  })

  it('gives each place its own key, for the identity of its board', () => {
    expect(placeKeyOf(belAir)).toBe('46.2047 6.143')
    expect(placeKeyOf(pointAt(belAir, 0, 50))).not.toBe(placeKeyOf(belAir))
  })

  it('counts the time away from the first hiding, not from a later one', async () => {
    const { state, page, clock } = placeInUse()
    await act(() => {
      state().choose(belAir)
    })

    await act(() => {
      page.show(false)
    })
    clock.now += halfAnHour - 1
    await act(() => {
      page.show(false)
    })
    clock.now += 2
    await act(() => {
      page.show(true)
    })

    expect(state().place).toBeUndefined()
  })

  it('stops listening to the page when the app leaves', () => {
    const { page, unmount } = placeInUse()
    expect(page.listeners()).toBe(1)

    unmount()

    expect(page.listeners()).toBe(0)
  })

  it('writes nothing to the device: it has no way to', () => {
    expect(Object.keys(placeInUse().state()).sort()).toEqual([
      'backToPosition',
      'choose',
      'drops',
      'isInUse',
      'name',
      'place',
      'point',
      'savedPlaceId',
      'takeSaved',
      'unsavedAt',
    ])
  })
})
