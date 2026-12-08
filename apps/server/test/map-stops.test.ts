import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  boxAround,
  distanceMeters,
  genevaCentre,
  type MapBox,
  mapStopsResponseSchema,
  maximumMapStops,
  type Stop,
  TransportMode,
} from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { AtlasParseOutcome, parseAtlasCsv } from '../src/stop-index/atlas-parse.ts'
import { findMapStops } from '../src/stop-index/map-stops.ts'
import type { PlatformsByStopId } from '../src/stop-index/stop-index.ts'
import {
  parseTrafficPointsCsv,
  platformsByStopIdOf,
  TrafficPointsParseOutcome,
} from '../src/stop-index/traffic-points-parse.ts'

const fixtures = join(import.meta.dirname, 'fixtures')
const atlas = parseAtlasCsv(await readFile(join(fixtures, 'atlas-sample-map.csv'), 'utf8'))
const trafficPoints = parseTrafficPointsCsv(await readFile(join(fixtures, 'traffic-points.geneva.csv'), 'utf8'))

if (atlas.outcome !== AtlasParseOutcome.Parsed || trafficPoints.outcome !== TrafficPointsParseOutcome.Parsed) {
  throw new Error('The map fixtures do not parse')
}

const index = { stops: atlas.stops, platformsByStopId: platformsByStopIdOf(trafficPoints.platforms) }
const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'
const station = 'ch:1:sloid:1008'
const rive = 'ch:1:sloid:87061'
const jonction = 'ch:1:sloid:87062'
const montessuit = 'ch:1:sloid:1400021'
const lachenal = 'ch:1:sloid:1400027'
const belAirPoint = { latitude: 46.20473053612, longitude: 6.14304938909 }
const aroundBelAir = boxAround(belAirPoint, 300)
const noPlatforms: PlatformsByStopId = new Map()

function centreOf(box: MapBox) {
  return { latitude: (box.south + box.north) / 2, longitude: (box.west + box.east) / 2 }
}

function isInside(stop: Stop, box: MapBox): boolean {
  return (
    stop.latitude >= box.south && stop.latitude <= box.north && stop.longitude >= box.west && stop.longitude <= box.east
  )
}

describe('findMapStops (contract map-api: POST /v1/map-stops, FR-005)', () => {
  it('reads the 18 stops of the map fixture', () => {
    expect(index.stops).toHaveLength(18)
    expect(index.platformsByStopId.size).toBe(17)
  })

  it('gives every stop of the box, and none outside it', () => {
    const found = findMapStops(index, aroundBelAir)
    const expected = index.stops.filter((stop) => isInside(stop, aroundBelAir)).map(({ id }) => id)

    expect(found.length).toBeGreaterThan(3)
    expect(found.map(({ id }) => id).sort()).toEqual(expected.sort())
    expect(found.map(({ id }) => id)).toContain(belAir)
    expect(found.map(({ id }) => id)).not.toContain(rive)
    expect(found.map(({ id }) => id)).not.toContain(montessuit)
  })

  it('puts the stops nearest the centre of the box first', () => {
    const box = boxAround(belAirPoint, 800)
    const distances = findMapStops(index, box).map((stop) => distanceMeters(centreOf(box), stop))

    expect(distances.length).toBeGreaterThan(10)
    expect(distances).toEqual([...distances].sort((first, second) => first - second))
    expect(findMapStops(index, box)[0]?.id).toBe(belAir)
  })

  it('attaches the platforms of each stop, sorted by designation, and none to a stop that has none', () => {
    const found = findMapStops(index, boxAround(belAirPoint, 800))
    const platformsOf = (stopId: string) =>
      found.find(({ id }) => id === stopId)?.platforms.map(({ designation }) => designation)

    expect(platformsOf(belAir)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'Z'])
    expect(platformsOf(station)).toEqual(['1', '2', '3', '4', '5', '5', '6', '7', '10'])
    expect(platformsOf(cornavin)).toHaveLength(14)
    expect(findMapStops({ ...index, platformsByStopId: noPlatforms }, aroundBelAir)[0]?.platforms).toEqual([])
  })

  it('gives a French stop Unknown among its modes and a TAC stop no platform (the map draws its mode icon)', () => {
    const annemasse = findMapStops(index, { south: 46.185, west: 6.22, north: 46.2, east: 6.24 })

    expect(annemasse.map(({ id }) => id).sort()).toEqual([montessuit, lachenal].sort())
    expect(annemasse.find(({ id }) => id === montessuit)).toMatchObject({
      modes: [TransportMode.Bus, TransportMode.Tram, TransportMode.Unknown],
      platforms: [{ designation: 'A' }, { designation: 'M' }],
    })
    expect(annemasse.find(({ id }) => id === lachenal)).toMatchObject({
      modes: [TransportMode.Bus, TransportMode.Unknown],
      platforms: [],
    })
  })

  it('answers the shape of the contract', () => {
    const found = findMapStops(index, boxAround(belAirPoint, 800))

    expect(mapStopsResponseSchema.safeParse({ stops: found }).success).toBe(true)
    expect(Object.keys(found[0] ?? {})).toEqual(['id', 'name', 'latitude', 'longitude', 'modes', 'platforms'])
  })

  it('takes a stop on the edge of the box', () => {
    const belAirStop = index.stops.find(({ id }) => id === belAir)
    const edge: MapBox = {
      south: belAirStop?.latitude ?? 0,
      west: belAirStop?.longitude ?? 0,
      north: (belAirStop?.latitude ?? 0) + 0.001,
      east: (belAirStop?.longitude ?? 0) + 0.001,
    }

    expect(findMapStops(index, edge).map(({ id }) => id)).toContain(belAir)
  })

  it('takes a stop on the north and east edges of the box as well', () => {
    const belAirStop = index.stops.find(({ id }) => id === belAir)
    const edge: MapBox = {
      south: (belAirStop?.latitude ?? 0) - 0.001,
      west: (belAirStop?.longitude ?? 0) - 0.001,
      north: belAirStop?.latitude ?? 0,
      east: belAirStop?.longitude ?? 0,
    }

    expect(findMapStops(index, edge).map(({ id }) => id)).toContain(belAir)
  })

  it('orders two stops at the same distance by their id, the same way at every request', () => {
    const twin = (id: string): Stop => ({ id, name: id, ...belAirPoint, modes: [TransportMode.Bus] })
    const found = findMapStops(
      { stops: [twin('ch:1:sloid:9'), twin('ch:1:sloid:10'), twin('ch:1:sloid:1')], platformsByStopId: noPlatforms },
      aroundBelAir,
    )

    expect(found.map(({ id }) => id)).toEqual(['ch:1:sloid:1', 'ch:1:sloid:10', 'ch:1:sloid:9'])
  })

  it('gives nothing for a box that holds no stop', () => {
    expect(findMapStops(index, boxAround({ latitude: 46.9, longitude: 8.2 }, 500))).toEqual([])
    expect(findMapStops(index, boxAround(belAirPoint, 800)).map(({ id }) => id)).not.toContain(jonction)
  })

  it('gives at most 500 stops, the nearest the centre', () => {
    const grid: Stop[] = Array.from({ length: 30 * 30 }, (_, at) => ({
      id: `ch:1:sloid:${String(700_000 + at)}`,
      name: `Arrêt ${String(at)}`,
      latitude: genevaCentre.latitude + (Math.floor(at / 30) - 15) * 0.0005,
      longitude: genevaCentre.longitude + ((at % 30) - 15) * 0.0007,
      modes: [TransportMode.Bus],
    }))
    const box = boxAround(genevaCentre, 2000)
    const found = findMapStops({ stops: grid, platformsByStopId: noPlatforms }, box)
    const farthestKept = Math.max(...found.map((stop) => distanceMeters(genevaCentre, stop)))
    const leftOut = grid.filter((stop) => !found.some(({ id }) => id === stop.id))

    expect(maximumMapStops).toBe(500)
    expect(found).toHaveLength(500)
    expect(leftOut).toHaveLength(400)
    expect(Math.min(...leftOut.map((stop) => distanceMeters(genevaCentre, stop)))).toBeGreaterThanOrEqual(farthestKept)
  })
})
