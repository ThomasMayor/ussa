import { distanceMeters, type GeoPoint } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import {
  type Glide,
  glideCapMilliseconds,
  glideOf,
  type GlideInputs,
  pointOfGlide,
} from '../../src/map/marker-glide.ts'
import type { ObservedFix } from '../../src/position/position-source.ts'
import { belAir, pointAt } from '../support/map.ts'

const startedAt = 1_000_000

function fixAt(eastMeters: number, observedAfter: number, accuracyMeters = 12): ObservedFix {
  return { ...pointAt(belAir, eastMeters, 0), accuracyMeters, observedAt: startedAt + observedAfter }
}

function glideWith(inputs: Partial<GlideInputs>): Glide | undefined {
  return glideOf({ drawn: belAir, previous: fixAt(0, 0), next: fixAt(10, 1000), reducedMotion: false, ...inputs })
}

describe('the movement of the position marker (006 T066, FR-023 to FR-025, data-model "Marker glide")', () => {
  it('goes from the point drawn to the new position', () => {
    const drawn = pointAt(belAir, 4, 0)
    const { latitude, longitude } = fixAt(10, 1000)

    expect(glideWith({ drawn })).toMatchObject({ from: drawn, to: { latitude, longitude } })
  })

  it('lasts the interval between the two positions, at least 150 ms and at most the cap of one second', () => {
    const durationAfter = (interval: number) => glideWith({ next: fixAt(10, interval) })?.durationMilliseconds

    expect(glideCapMilliseconds).toBe(1000)
    expect(durationAfter(600)).toBe(600)
    expect(durationAfter(150)).toBe(150)
    expect(durationAfter(149)).toBe(150)
    expect(durationAfter(0)).toBe(150)
    expect(durationAfter(999)).toBe(999)
    expect(durationAfter(1001)).toBe(glideCapMilliseconds)
    expect(durationAfter(5000)).toBe(glideCapMilliseconds)
  })

  it('is replaced by a direct placement when the rider asked for less motion', () => {
    expect(glideWith({ reducedMotion: true })).toBeUndefined()
  })

  it('is replaced by a direct placement when the previous position is more than 5 s older', () => {
    expect(glideWith({ next: fixAt(10, 5000) })).toBeDefined()
    expect(glideWith({ next: fixAt(10, 5001) })).toBeUndefined()
  })

  it('is replaced by a direct placement beyond 100 m from the point drawn', () => {
    expect(glideWith({ next: fixAt(99.9, 1000) })).toBeDefined()
    expect(glideWith({ next: fixAt(100.1, 1000) })).toBeUndefined()
    expect(glideWith({ drawn: pointAt(belAir, 60, 0), next: fixAt(140, 1000) })).toBeDefined()
  })

  it('is replaced by a direct placement when a good position follows a poor one, and only then', () => {
    expect(glideWith({ previous: fixAt(0, 0, 101), next: fixAt(10, 1000, 100) })).toBeUndefined()
    expect(glideWith({ previous: fixAt(0, 0, 100), next: fixAt(10, 1000, 100) })).toBeDefined()
    expect(glideWith({ previous: fixAt(0, 0, 101), next: fixAt(10, 1000, 101) })).toBeDefined()
    expect(glideWith({ previous: fixAt(0, 0, 12), next: fixAt(10, 1000, 101) })).toBeDefined()
  })

  it('does not exist when the marker is already there', () => {
    expect(glideWith({ next: fixAt(0, 1000) })).toBeUndefined()
  })
})

describe('the point drawn during the movement (FR-023: never beyond, never invented)', () => {
  const from = belAir
  const to = pointAt(belAir, 20, 10)
  const glide: Glide = { from, to, durationMilliseconds: 800 }
  const metersFrom = (point: GeoPoint, elapsed: number) => distanceMeters(point, pointOfGlide(glide, elapsed))

  it('starts where the marker was drawn and ends exactly on the position', () => {
    expect(pointOfGlide(glide, 0)).toEqual(from)
    expect(pointOfGlide(glide, 800)).toEqual(to)
  })

  it('stays on the segment, at a steady pace', () => {
    const whole = distanceMeters(from, to)

    for (const share of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      expect(metersFrom(from, share * 800)).toBeCloseTo(share * whole, 3)
      expect(metersFrom(to, share * 800)).toBeCloseTo((1 - share) * whole, 3)
    }
  })

  it('never goes beyond its end nor before its start', () => {
    expect(pointOfGlide(glide, 801)).toEqual(to)
    expect(pointOfGlide(glide, 60_000)).toEqual(to)
    expect(pointOfGlide(glide, -5)).toEqual(from)
  })

  it('carries on from the point drawn when a position comes during it, with no jump and no growing delay', () => {
    let drawn: GeoPoint = belAir
    let previous = fixAt(0, 0)

    for (let step = 1; step <= 20; step += 1) {
      const next = fixAt(step * 2, step * 400)
      const started = glideOf({ drawn, previous, next, reducedMotion: false })

      expect(started?.from).toEqual(drawn)
      expect(started?.durationMilliseconds).toBe(400)
      drawn = started === undefined ? drawn : pointOfGlide(started, 300)
      expect(distanceMeters(drawn, next)).toBeLessThan(2)
      previous = next
    }
  })
})
