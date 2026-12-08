import { describe, expect, it } from 'vitest'
import { distanceMeters, walkingDistanceMeters } from '../src/geo.ts'

const genevaStation = { latitude: 46.21021289876, longitude: 6.14245159514 }
const cornavinStop = { latitude: 46.20973474672, longitude: 6.14243773412 }

describe('distanceMeters (haversine)', () => {
  it('is zero between a point and itself', () => {
    expect(distanceMeters(cornavinStop, cornavinStop)).toBe(0)
  })

  it('measures the 53 m between the Genève station and the Cornavin stop', () => {
    expect(distanceMeters(cornavinStop, genevaStation)).toBeCloseTo(53.18, 2)
  })

  it('is symmetric', () => {
    expect(distanceMeters(genevaStation, cornavinStop)).toBe(distanceMeters(cornavinStop, genevaStation))
  })

  it('measures one degree of latitude as about 111.2 km', () => {
    expect(distanceMeters({ latitude: 46, longitude: 6 }, { latitude: 47, longitude: 6 })).toBeCloseTo(111_195, 0)
  })
})

describe('walkingDistanceMeters (FR-006)', () => {
  it.each([
    [0, 0],
    [12, 20],
    [100, 130],
    [260, 340],
    [53.18, 70],
  ])('turns a straight line of %f m into a walk of %i m (× 1.3, rounded to 10 m)', (straight, walking) => {
    expect(walkingDistanceMeters(straight)).toBe(walking)
  })
})
