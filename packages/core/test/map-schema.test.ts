import { describe, expect, it } from 'vitest'
import { maximumMapStops } from '../src/map-area.ts'
import {
  mapPlatformSchema,
  mapStopSchema,
  mapStopsRequestSchema,
  mapStopsResponseSchema,
  maximumPlatformDesignationLength,
} from '../src/map-schema.ts'
import { TransportMode } from '../src/transport-mode.ts'

const box = { south: 46.201, west: 6.137, north: 46.209, east: 6.15 }
const platformA = { designation: 'A', latitude: 46.20462, longitude: 6.14275 }
const platformC = { designation: 'C', latitude: 46.20481, longitude: 6.14321 }
const belAir = {
  id: 'ch:1:sloid:87387',
  name: 'Genève, Bel-Air',
  latitude: 46.2047,
  longitude: 6.143,
  modes: [TransportMode.Bus, TransportMode.Tram],
  platforms: [platformA, platformC],
}

describe('mapStopsRequestSchema (contract map-api: POST /v1/map-stops)', () => {
  it('reads the box of a street-level view', () => {
    expect(mapStopsRequestSchema.safeParse(box).data).toEqual(box)
  })

  it.each([
    ['an unknown field', { ...box, zoom: 15 }],
    ['a position beside the box', { ...box, latitude: 46.2, longitude: 6.14 }],
    ['a missing edge', { south: box.south, west: box.west, north: box.north }],
    ['an edge that is a text', { ...box, north: '46.209' }],
    ['south above north', { ...box, south: 46.21 }],
    ['west beyond east', { ...box, west: 6.16 }],
    ['more than 0.06° of latitude', { ...box, north: 46.262 }],
    ['more than 0.09° of longitude', { ...box, east: 6.228 }],
    ['an edge outside the covered area', { south: 48.85, west: 2.34, north: 48.86, east: 2.36 }],
    ['nothing', undefined],
  ])('refuses %s', (_what, body) => {
    expect(mapStopsRequestSchema.safeParse(body).success).toBe(false)
  })
})

describe('mapPlatformSchema (data-model MapPlatform)', () => {
  it('reads a platform with its designation and its point', () => {
    expect(mapPlatformSchema.safeParse(platformA).data).toEqual(platformA)
    expect(maximumPlatformDesignationLength).toBe(8)
  })

  it('takes a designation of 1 to 8 characters', () => {
    expect(mapPlatformSchema.safeParse({ ...platformA, designation: '12345678' }).success).toBe(true)
    expect(mapPlatformSchema.safeParse({ ...platformA, designation: '123456789' }).success).toBe(false)
    expect(mapPlatformSchema.safeParse({ ...platformA, designation: '' }).success).toBe(false)
    expect(mapPlatformSchema.safeParse({ ...platformA, designation: 7 }).success).toBe(false)
  })

  it('refuses a platform without a point, or with a point that is nowhere', () => {
    expect(mapPlatformSchema.safeParse({ designation: 'A', latitude: 46.2 }).success).toBe(false)
    expect(mapPlatformSchema.safeParse({ ...platformA, latitude: 91 }).success).toBe(false)
    expect(mapPlatformSchema.safeParse({ ...platformA, longitude: -181 }).success).toBe(false)
  })
})

describe('mapStopSchema and mapStopsResponseSchema (data-model MapStop)', () => {
  it('reads a stop with its platforms', () => {
    expect(mapStopSchema.safeParse(belAir).data).toEqual(belAir)
    expect(mapStopsResponseSchema.safeParse({ stops: [belAir] }).data).toEqual({ stops: [belAir] })
  })

  it('reads a stop without a known platform, which the map draws with its mode icon', () => {
    expect(mapStopSchema.safeParse({ ...belAir, platforms: [] }).success).toBe(true)
    expect(mapStopsResponseSchema.safeParse({ stops: [] }).success).toBe(true)
  })

  it('takes the modes of a stop as the nearby answer does, Unknown included, and at least one', () => {
    expect(mapStopSchema.safeParse({ ...belAir, modes: [TransportMode.Unknown] }).success).toBe(true)
    expect(mapStopSchema.safeParse({ ...belAir, modes: [] }).success).toBe(false)
    expect(mapStopSchema.safeParse({ ...belAir, modes: ['Rocket'] }).success).toBe(false)
  })

  it('refuses a stop without its platforms list, with a bad platform or with a bad id', () => {
    expect(mapStopSchema.safeParse({ ...belAir, platforms: undefined }).success).toBe(false)
    expect(mapStopSchema.safeParse({ ...belAir, platforms: [{ ...platformA, designation: '' }] }).success).toBe(false)
    expect(mapStopSchema.safeParse({ ...belAir, id: 'Bel-Air' }).success).toBe(false)
  })

  it('takes 500 stops and refuses one more', () => {
    const stops = Array.from({ length: maximumMapStops + 1 }, (_, index) => ({
      ...belAir,
      id: `ch:1:sloid:${String(10_000 + index)}`,
    }))

    expect(mapStopsResponseSchema.safeParse({ stops: stops.slice(0, maximumMapStops) }).success).toBe(true)
    expect(mapStopsResponseSchema.safeParse({ stops }).success).toBe(false)
  })
})
