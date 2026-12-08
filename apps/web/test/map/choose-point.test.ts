import { describe, expect, it } from 'vitest'
import {
  candidateMinimumMeters,
  candidateMinimumPixels,
  candidateOf,
  mapQuietAfterPillMilliseconds,
  pillQuietMilliseconds,
} from '../../src/map/choose-point.ts'
import { followAtOpening, FollowState } from '../../src/map/follow-state.ts'
import { type MapOrigin, MapOriginKind } from '../../src/map/map-origin.ts'
import { belAir, pointAt } from '../support/map.ts'

const openingMetersPerPixel = 600 / 412
const rider: MapOrigin = { kind: MapOriginKind.Rider, fix: { ...belAir, accuracyMeters: 12, observedAt: 1000 } }
const place: MapOrigin = { kind: MapOriginKind.Place, point: belAir }

const aimAboveTheCentreMeters = 60

function followOf(origin: MapOrigin): FollowState | undefined {
  return origin.kind === MapOriginKind.Rider ? FollowState.Free : followAtOpening(origin)
}

function movedBy(
  eastMeters: number,
  origin: MapOrigin,
  metersPerPixel = openingMetersPerPixel,
  follow = followOf(origin),
) {
  return candidateOf({
    aim: pointAt(belAir, eastMeters, aimAboveTheCentreMeters),
    centre: pointAt(belAir, eastMeters, 0),
    origin,
    follow,
    metersPerPixel,
  })
}

describe('the point offered on the map (T066, FR-010, design evaluation rules 2 and 15)', () => {
  it('is offered once the centre of the map is 48 px from the dot, which is more than 30 m at the opening view', () => {
    const limit = candidateMinimumPixels * openingMetersPerPixel

    expect(candidateMinimumPixels).toBe(48)
    expect(limit).toBeGreaterThan(candidateMinimumMeters)
    expect(movedBy(limit - 1, rider)).toBeUndefined()
    expect(movedBy(limit + 1, rider)).toBeDefined()
  })

  it('is offered around the rider only once the map no longer follows them (006 R13)', () => {
    expect(movedBy(200, rider, openingMetersPerPixel, FollowState.Following)).toBeUndefined()
    expect(movedBy(200, rider, openingMetersPerPixel, FollowState.AwaitingFix)).toBeUndefined()
    expect(movedBy(200, rider, openingMetersPerPixel, FollowState.Free)).toBeDefined()
    expect(movedBy(10, rider, openingMetersPerPixel, FollowState.Free)).toBeUndefined()
  })

  it('is the point under the reticle, not the centre of the map', () => {
    expect(movedBy(200, rider)).toEqual(pointAt(belAir, 200, aimAboveTheCentreMeters))
  })

  it('is not offered on a map at rest, though the reticle stands above the dot by more than the limit', () => {
    expect(aimAboveTheCentreMeters).toBeGreaterThan(candidateMinimumMeters)
    expect(movedBy(0, rider, 150 / 412)).toBeUndefined()
    expect(movedBy(0, place)).toBeUndefined()
  })

  it('is offered from 30 m at a close view, where 48 px would be less than that', () => {
    const closeMetersPerPixel = 150 / 412

    expect(candidateMinimumMeters).toBe(30)
    expect(candidateMinimumPixels * closeMetersPerPixel).toBeLessThan(candidateMinimumMeters)
    expect(movedBy(29, rider, closeMetersPerPixel)).toBeUndefined()
    expect(movedBy(31, rider, closeMetersPerPixel)).toBeDefined()
  })

  it('is measured from the pin when a place is in use', () => {
    expect(movedBy(10, place)).toBeUndefined()
    expect(movedBy(200, place)).toBeDefined()
  })

  it('is offered at once when no position can be had', () => {
    expect(movedBy(0, { kind: MapOriginKind.Nowhere })).toEqual(pointAt(belAir, 0, aimAboveTheCentreMeters))
  })

  it('is never offered while the position is still being looked for', () => {
    expect(movedBy(500, { kind: MapOriginKind.Looking })).toBeUndefined()
  })

  it('is never offered outside the area the map covers', () => {
    expect(
      candidateOf({
        aim: { latitude: 45.7, longitude: 6.1 },
        centre: { latitude: 45.7, longitude: 6.1 },
        origin: { kind: MapOriginKind.Nowhere },
        follow: FollowState.AwaitingFix,
        metersPerPixel: openingMetersPerPixel,
      }),
    ).toBeUndefined()
  })

  it('keeps taps away from the pill for 300 ms and from the map for 400 ms after it', () => {
    expect(pillQuietMilliseconds).toBe(300)
    expect(mapQuietAfterPillMilliseconds).toBe(400)
  })
})
