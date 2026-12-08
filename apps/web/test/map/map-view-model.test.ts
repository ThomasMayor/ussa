import {
  genevaCentre,
  isMapStopsBoxAllowed,
  mapClosestViewMeters,
  mapCoveredArea,
  mapMinimumZoom,
  mapOpeningViewMeters,
  mapStopsViewMeters,
} from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import {
  accuracyCirclePixelsOf,
  closestZoomOf,
  mapOpeningOf,
  metersPerPixelAt,
  riderDotOf,
  showsStopsAt,
  stopsBoxOf,
  tileZoomOf,
} from '../../src/map/map-view-model.ts'
import { MapOriginKind, mapOriginOf, type RiderOrigin } from '../../src/map/map-origin.ts'
import { PositionContinuity } from '../../src/position/position-source.ts'
import { belAir, pointAt } from '../support/map.ts'

const panel = { width: 412, height: 337 }
const observedAt = 1_000_000
const fix = { ...belAir, accuracyMeters: 12, observedAt }
const place = pointAt(belAir, 800, 300)
const viewAcross = (zoom: number, width = panel.width) => metersPerPixelAt(zoom, belAir.latitude) * width

function boundsAround(centre = belAir, widthMeters = 600, heightMeters = 490) {
  const southWest = pointAt(centre, -widthMeters / 2, -heightMeters / 2)
  const northEast = pointAt(centre, widthMeters / 2, heightMeters / 2)

  return { south: southWest.latitude, west: southWest.longitude, north: northEast.latitude, east: northEast.longitude }
}

describe('where the map opens (T058, FR-007, design evaluation rules 2, 17, 18 and 30)', () => {
  it('has three cases for its centre, and a fourth while the position is still looked for', () => {
    expect(mapOriginOf({ place, fix, locating: false })).toEqual({ kind: MapOriginKind.Place, point: place })
    expect(mapOriginOf({ place: undefined, fix, locating: true })).toEqual({ kind: MapOriginKind.Rider, fix })
    expect(mapOriginOf({ place: undefined, fix, continuity: PositionContinuity.Current, locating: true })).toEqual({
      kind: MapOriginKind.Rider,
      fix,
    })
    expect(mapOriginOf({ place: undefined, fix, continuity: PositionContinuity.LastKnown, locating: true })).toEqual({
      kind: MapOriginKind.Rider,
      fix,
      lastKnown: true,
    })
    expect(mapOriginOf({ place: undefined, fix: undefined, locating: true })).toEqual({ kind: MapOriginKind.Looking })
    expect(mapOriginOf({ place: undefined, fix: undefined, locating: false })).toEqual({ kind: MapOriginKind.Nowhere })
  })

  it('opens a 412 px map on 600 m around the rider, within 5 %', () => {
    const opening = mapOpeningOf({ kind: MapOriginKind.Rider, fix }, panel)

    expect(opening?.centre).toEqual(belAir)
    expect(viewAcross(opening?.zoom ?? 0)).toBeGreaterThan(mapOpeningViewMeters * 0.95)
    expect(viewAcross(opening?.zoom ?? 0)).toBeLessThan(mapOpeningViewMeters * 1.05)
    expect(opening?.zoom).toBeCloseTo(15.2, 1)
  })

  it('opens on the same view around a place in use', () => {
    const around = mapOpeningOf({ kind: MapOriginKind.Place, point: place }, panel)

    expect(around?.centre).toEqual(place)
    expect(metersPerPixelAt(around?.zoom ?? 0, place.latitude) * panel.width).toBeCloseTo(mapOpeningViewMeters, 0)
  })

  it('opens on the centre of Geneva, one level farther, when no position can be had', () => {
    const nowhere = mapOpeningOf({ kind: MapOriginKind.Nowhere }, panel)

    expect(nowhere?.centre).toEqual(genevaCentre)
    expect(viewAcross(nowhere?.zoom ?? 0)).toBeCloseTo(2 * mapOpeningViewMeters, 0)
  })

  it('does not open at all while the position is still looked for: never on Geneva by default', () => {
    expect(mapOpeningOf({ kind: MapOriginKind.Looking }, panel)).toBeUndefined()
  })

  it('keeps the same scale on every panel, so that a wider one shows more ground and a rotation keeps the zoom (006 R16)', () => {
    const origins = [
      { kind: MapOriginKind.Rider, fix } as const,
      { kind: MapOriginKind.Place, point: place } as const,
      { kind: MapOriginKind.Nowhere } as const,
    ]

    for (const origin of origins) {
      const portrait = mapOpeningOf(origin, panel)
      expect(mapOpeningOf(origin, { width: 457, height: 412 })).toEqual(portrait)
      expect(mapOpeningOf(origin, { width: 576, height: 900 })).toEqual(portrait)
    }
  })

  it('zooms out so that the whole circle of a poor position fits the panel', () => {
    const poor = mapOpeningOf({ kind: MapOriginKind.Rider, fix: { ...belAir, accuracyMeters: 400, observedAt } }, panel)
    const fair = mapOpeningOf({ kind: MapOriginKind.Rider, fix: { ...belAir, accuracyMeters: 150, observedAt } }, panel)
    const circle = accuracyCirclePixelsOf(400, poor?.zoom ?? 0, belAir.latitude)

    expect(fair?.zoom).toBe(mapOpeningOf({ kind: MapOriginKind.Rider, fix }, panel)?.zoom)
    expect(2 * circle).toBeLessThanOrEqual(panel.height + 0.01)
    expect(2 * circle).toBeGreaterThan(panel.height * 0.98)
  })

  it('never opens farther than the farthest view, however poor the position', () => {
    const lost = mapOpeningOf(
      { kind: MapOriginKind.Rider, fix: { ...belAir, accuracyMeters: 500_000, observedAt } },
      panel,
    )

    expect(lost?.zoom).toBe(mapMinimumZoom)
  })

  it('goes no closer than the scale of 150 m across the reference phone', () => {
    expect(viewAcross(closestZoomOf(belAir.latitude))).toBeCloseTo(mapClosestViewMeters, 0)
    expect(closestZoomOf(belAir.latitude)).toBeCloseTo(17.2, 1)
  })

  it('reads the pieces of the zoom at or under the view, 14 at most', () => {
    expect(tileZoomOf(15.2)).toBe(14)
    expect(tileZoomOf(14)).toBe(14)
    expect(tileZoomOf(13.99)).toBe(13)
    expect(tileZoomOf(9)).toBe(9)
  })
})

describe('the stops of a view (FR-005, research R7)', () => {
  it('draws stops from street level: a view 1,200 m across or closer', () => {
    const streetLevel = mapOpeningOf({ kind: MapOriginKind.Rider, fix }, panel)?.zoom ?? 0

    expect(showsStopsAt(streetLevel, belAir.latitude)).toBe(true)
    expect(showsStopsAt(streetLevel - 1, belAir.latitude)).toBe(true)
    expect(viewAcross(streetLevel - 1)).toBeCloseTo(mapStopsViewMeters, 0)
    expect(showsStopsAt(streetLevel - 1.05, belAir.latitude)).toBe(false)
  })

  it('asks for a box that holds the view and that the server accepts', () => {
    const bounds = boundsAround()
    const box = stopsBoxOf(bounds)

    expect(box).toBeDefined()
    expect(box?.south).toBeLessThanOrEqual(bounds.south)
    expect(box?.west).toBeLessThanOrEqual(bounds.west)
    expect(box?.north).toBeGreaterThanOrEqual(bounds.north)
    expect(box?.east).toBeGreaterThanOrEqual(bounds.east)
    expect(box === undefined ? false : isMapStopsBoxAllowed(box)).toBe(true)
  })

  it('snaps the box to a grid, so a small move of the view asks for the same box', () => {
    const box = stopsBoxOf(boundsAround(belAir))

    expect(stopsBoxOf(boundsAround(pointAt(belAir, 15, -10)))).toEqual(box)
    expect(stopsBoxOf(boundsAround(pointAt(belAir, 900, 0)))).not.toEqual(box)
  })

  it('cuts a box at the edge of the covered area, and asks for nothing outside it', () => {
    const atTheEdge = { latitude: 46.2, longitude: mapCoveredArea.west + 0.001 }
    const outside = { latitude: 46.2, longitude: mapCoveredArea.west - 0.5 }

    expect(stopsBoxOf(boundsAround(atTheEdge))?.west).toBe(mapCoveredArea.west)
    expect(stopsBoxOf(boundsAround(outside))).toBeUndefined()
  })

  it('asks for nothing when the view is larger than the largest box', () => {
    expect(stopsBoxOf(boundsAround(belAir, 12_000, 12_000))).toBeUndefined()
  })
})

describe('the dot (FR-004, research R8)', () => {
  function riderAt(point = belAir, accuracyMeters = 12): RiderOrigin {
    return { kind: MapOriginKind.Rider, fix: { ...point, accuracyMeters, observedAt } }
  }

  it('follows each fix, with its heading when there is one', () => {
    expect(riderDotOf(riderAt(), 40)).toEqual({ point: belAir, heading: 40 })
    expect(riderDotOf(riderAt(pointAt(belAir, 30, 0), 20), undefined)).toEqual({ point: pointAt(belAir, 30, 0) })
  })

  it('shows the accuracy only when the position is poor: beyond 100 m', () => {
    expect(riderDotOf(riderAt(belAir, 100), undefined)).toEqual({ point: belAir })
    expect(riderDotOf(riderAt(belAir, 101), undefined)).toEqual({ point: belAir, accuracyMeters: 101 })
  })

  it('has no heading when it is the last known one, and keeps its accuracy (006 FR-024, design rule 8)', () => {
    expect(riderDotOf({ ...riderAt(belAir, 180), lastKnown: true }, 40)).toEqual({
      point: belAir,
      accuracyMeters: 180,
      lastKnown: true,
    })
  })

  it('draws the accuracy to the scale of the map', () => {
    const zoom = mapOpeningOf({ kind: MapOriginKind.Rider, fix }, panel)?.zoom ?? 0

    expect(accuracyCirclePixelsOf(180, zoom, belAir.latitude)).toBeCloseTo(180 / (600 / 412), 0)
    expect(accuracyCirclePixelsOf(180, zoom + 1, belAir.latitude)).toBeCloseTo(360 / (600 / 412), 0)
  })
})
