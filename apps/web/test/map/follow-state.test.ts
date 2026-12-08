import { describe, expect, it } from 'vitest'
import {
  followAfter,
  followAtOpening,
  FollowEvent,
  FollowState,
  keepsTheZoomOnReturn,
  leavesTheStillZone,
  openingViewOf,
} from '../../src/map/follow-state.ts'
import { type MapOrigin, MapOriginKind } from '../../src/map/map-origin.ts'
import { mapOpeningOf } from '../../src/map/map-view-model.ts'
import { belAir, pointAt } from '../support/map.ts'

const panel = { width: 412, height: 366 }
const rider: MapOrigin = { kind: MapOriginKind.Rider, fix: { ...belAir, accuracyMeters: 12, observedAt: 1000 } }
const place: MapOrigin = { kind: MapOriginKind.Place, point: pointAt(belAir, 500, 0) }
const nowhere: MapOrigin = { kind: MapOriginKind.Nowhere }
const looking: MapOrigin = { kind: MapOriginKind.Looking }

describe('the follow state of the map (006 T068, FR-027 to FR-030, data-model "Follow state")', () => {
  it('opens following a known position, awaiting one otherwise, and has no state around a place', () => {
    expect(followAtOpening(rider)).toBe(FollowState.Following)
    expect(followAtOpening({ ...rider, lastKnown: true })).toBe(FollowState.Following)
    expect(followAtOpening(nowhere)).toBe(FollowState.AwaitingFix)
    expect(followAtOpening(looking)).toBe(FollowState.AwaitingFix)
    expect(followAtOpening(place)).toBeUndefined()
  })

  const { AwaitingFix, Following, Free } = FollowState
  const transitions: [FollowState | undefined, FollowEvent, FollowState | undefined][] = [
    [AwaitingFix, FollowEvent.Position, Following],
    [Following, FollowEvent.Position, Following],
    [Free, FollowEvent.Position, Free],
    [undefined, FollowEvent.Position, undefined],
    [AwaitingFix, FollowEvent.HandMove, Free],
    [Following, FollowEvent.HandMove, Free],
    [Free, FollowEvent.HandMove, Free],
    [undefined, FollowEvent.HandMove, undefined],
    [AwaitingFix, FollowEvent.Return, AwaitingFix],
    [Following, FollowEvent.Return, Following],
    [Free, FollowEvent.Return, Following],
    [undefined, FollowEvent.Return, undefined],
    [AwaitingFix, FollowEvent.PlaceTaken, undefined],
    [Following, FollowEvent.PlaceTaken, undefined],
    [Free, FollowEvent.PlaceTaken, undefined],
    [undefined, FollowEvent.PlaceTaken, undefined],
    [AwaitingFix, FollowEvent.PlaceLeft, AwaitingFix],
    [Following, FollowEvent.PlaceLeft, AwaitingFix],
    [Free, FollowEvent.PlaceLeft, AwaitingFix],
    [undefined, FollowEvent.PlaceLeft, AwaitingFix],
  ]

  for (const [from, event, to] of transitions) {
    it(`goes from ${from ?? 'a place'} to ${to ?? 'a place'} at ${event}`, () => {
      expect(followAfter(from, event)).toBe(to)
    })
  }
})

describe('the zoom of the return control (FR-027)', () => {
  it('is the one of the rider from Free when it shows the stops, and the opening one otherwise', () => {
    expect(keepsTheZoomOnReturn(FollowState.Free, true)).toBe(true)
    expect(keepsTheZoomOnReturn(FollowState.Free, false)).toBe(false)
    expect(keepsTheZoomOnReturn(FollowState.Following, true)).toBe(false)
    expect(keepsTheZoomOnReturn(undefined, true)).toBe(false)
  })
})

describe('the view the map opens on (FR-033, data-model "Kept map view")', () => {
  const kept = { centre: pointAt(belAir, 300, 100), zoom: 16.4, follow: FollowState.Free }

  it('is the opening framing with its follow state when nothing was kept', () => {
    expect(openingViewOf(rider, undefined, panel)).toEqual({
      ...mapOpeningOf(rider, panel),
      follow: FollowState.Following,
    })
    expect(openingViewOf(place, undefined, panel)).toEqual({ ...mapOpeningOf(place, panel), follow: undefined })
  })

  it('is the kept view with its follow state', () => {
    expect(openingViewOf(rider, kept, panel)).toEqual(kept)
    expect(openingViewOf(rider, { ...kept, follow: FollowState.Following }, panel)?.centre).toEqual(kept.centre)
    expect(openingViewOf(place, { ...kept, follow: undefined }, panel)).toEqual({ ...kept, follow: undefined })
    expect(openingViewOf(nowhere, { ...kept, follow: FollowState.AwaitingFix }, panel)?.centre).toEqual(kept.centre)
  })

  it('is around the rider when the position awaited by the kept view came meanwhile', () => {
    expect(openingViewOf(rider, { ...kept, follow: FollowState.AwaitingFix }, panel)).toEqual({
      ...mapOpeningOf(rider, panel),
      follow: FollowState.Following,
    })
  })

  it('waits while the position is looked for and nothing was kept', () => {
    expect(openingViewOf(looking, undefined, panel)).toBeUndefined()
  })
})

describe('the still zone (FR-027, FR-029, SC-007)', () => {
  const metersPerPixel = 600 / 412
  const widePanel = { width: 4000, height: 4000 }

  function leaves(
    { east = 0, north = 0, accuracyMeters = 12 },
    { centredAccuracy = 12, visible = widePanel, scale = metersPerPixel } = {},
  ): boolean {
    return leavesTheStillZone(
      { ...pointAt(belAir, east, north), accuracyMeters },
      { centredOn: { ...belAir, accuracyMeters: centredAccuracy }, visible, metersPerPixel: scale },
    )
  }

  it('holds a position within the larger of the two accuracies, and lets the map move beyond it', () => {
    expect(leaves({ east: 11.9 })).toBe(false)
    expect(leaves({ east: 12.1 })).toBe(true)
    expect(leaves({ east: 29, accuracyMeters: 30 })).toBe(false)
    expect(leaves({ east: 29 }, { centredAccuracy: 30 })).toBe(false)
    expect(leaves({ east: 31, accuracyMeters: 30 }, { centredAccuracy: 20 })).toBe(true)
  })

  it('is never larger than the middle third of the visible area, in its width and in its height', () => {
    const visible = { width: 600, height: 300 }
    const poor = { accuracyMeters: 500 }

    expect(leaves({ east: 99, ...poor }, { visible, scale: 1 })).toBe(false)
    expect(leaves({ east: 101, ...poor }, { visible, scale: 1 })).toBe(true)
    expect(leaves({ east: -101, ...poor }, { visible, scale: 1 })).toBe(true)
    expect(leaves({ north: 49, ...poor }, { visible, scale: 1 })).toBe(false)
    expect(leaves({ north: 51, ...poor }, { visible, scale: 1 })).toBe(true)
    expect(leaves({ north: -51, ...poor }, { visible, scale: 1 })).toBe(true)
    expect(leaves({ north: 51, ...poor }, { visible, scale: 2 })).toBe(false)
  })
})
