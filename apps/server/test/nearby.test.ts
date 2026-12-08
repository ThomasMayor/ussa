import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  type KnownTransportMode,
  nearbyStopSchema,
  SearchRadius,
  type Stop,
  TransportMode,
} from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { AtlasParseOutcome, parseAtlasCsv } from '../src/stop-index/atlas-parse.ts'
import { findNearbyStops } from '../src/stop-index/nearby.ts'

const parsed = parseAtlasCsv(readFileSync(join(import.meta.dirname, 'fixtures', 'atlas-sample.csv'), 'utf8'))
const stops: Stop[] = parsed.outcome === AtlasParseOutcome.Parsed ? parsed.stops : []
const metresPerDegreeOfLatitude = 111_194.926_644_558_73

const densityPoints = {
  cornavin: { latitude: 46.2097, longitude: 6.1424 },
  belAir: { latitude: 46.2047, longitude: 6.143 },
  plainpalais: { latitude: 46.198, longitude: 6.1428 },
  vernierVillage: { latitude: 46.2127, longitude: 6.0791 },
  veyrierTournettes: { latitude: 46.1634, longitude: 6.1789 },
}

function nearby(
  position: { latitude: number; longitude: number },
  radiusMeters: SearchRadius = SearchRadius.Nearby,
  maxStops = 6,
  hiddenModes: readonly KnownTransportMode[] = [],
) {
  return findNearbyStops(stops, { ...position, radiusMeters, maxStops, hiddenModes })
}

describe('findNearbyStops (FR-005, FR-006, research R6)', () => {
  it('reads the sample', () => {
    expect(stops).toHaveLength(47)
  })

  it.each([
    ['cornavin', 5],
    ['belAir', 4],
    ['plainpalais', 4],
    ['vernierVillage', 1],
    ['veyrierTournettes', 3],
  ] as const)('finds the stops measured within 300 m of %s in research 05 (%i)', (point, count) => {
    expect(nearby(densityPoints[point])).toHaveLength(count)
  })

  it('keeps at most 6 stops, the nearest ones, nearest first', () => {
    const within600 = nearby(densityPoints.belAir, SearchRadius.Wider, 50)
    const capped = nearby(densityPoints.belAir, SearchRadius.Wider)

    expect(within600.length).toBeGreaterThan(6)
    expect(capped).toEqual(within600.slice(0, 6))
    const distances = within600.map((stop) => stop.distanceMeters)
    expect(distances).toEqual([...distances].sort((first, second) => first - second))
  })

  it('keeps fewer stops when asked', () => {
    expect(nearby(densityPoints.cornavin, SearchRadius.Nearby, 2)).toEqual(nearby(densityPoints.cornavin).slice(0, 2))
  })

  it.each([SearchRadius.Nearby, SearchRadius.Wider, SearchRadius.Widest])(
    'keeps only stops within %i m',
    (radiusMeters) => {
      const found = nearby(densityPoints.plainpalais, radiusMeters, 50)
      expect(found.length).toBeGreaterThan(0)
      for (const stop of found) {
        expect(stop.distanceMeters).toBeLessThanOrEqual(radiusMeters)
      }
    },
  )

  it('finds more stops as the radius widens (FR-028)', () => {
    const counts = [SearchRadius.Nearby, SearchRadius.Wider, SearchRadius.Widest].map(
      (radius) => nearby(densityPoints.vernierVillage, radius, 50).length,
    )
    expect(counts).toEqual([...counts].sort((first, second) => first - second))
    expect(counts[0]).toBeLessThan(counts[1] ?? 0)
  })

  it('gives the straight-line distance in whole metres (haversine)', () => {
    const cornavinStop = stops.find((stop) => stop.id === 'ch:1:sloid:87057')
    if (cornavinStop === undefined) {
      throw new Error('No Cornavin stop')
    }

    const station = nearby(cornavinStop).find((stop) => stop.id === 'ch:1:sloid:1008')
    expect(station?.distanceMeters).toBe(53)
  })

  it.each([
    [0, 0],
    [100, 130],
    [260, 340],
  ])('gives a stop %i m away a walking distance of %i m (× 1.3, rounded to 10 m)', (metres, walking) => {
    const belAir = stops.find((stop) => stop.id === 'ch:1:sloid:87387')
    if (belAir === undefined) {
      throw new Error('No Bel-Air stop')
    }

    const position = { latitude: belAir.latitude + metres / metresPerDegreeOfLatitude, longitude: belAir.longitude }
    expect(nearby(position).find((stop) => stop.id === belAir.id)).toMatchObject({
      distanceMeters: metres,
      walkingDistanceMeters: walking,
    })
  })

  it('returns valid nearby stops that keep the stop fields', () => {
    for (const stop of nearby(densityPoints.cornavin)) {
      expect(nearbyStopSchema.safeParse(stop).success).toBe(true)
    }

    expect(nearby(densityPoints.belAir)[0]).toMatchObject({ id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air' })
  })

  it('leaves out a stop served only by hidden modes, so it takes none of the places (AS-9.3, FR-014b)', () => {
    const molard = stops.find((stop) => stop.id === 'ch:1:sloid:30699')
    if (molard === undefined) {
      throw new Error('No Molard pier')
    }

    const shown = nearby(molard, SearchRadius.Widest, 6)
    const withoutBoats = nearby(molard, SearchRadius.Widest, 6, [TransportMode.Boat])
    expect(shown.map(({ id }) => id)).toContain(molard.id)
    expect(withoutBoats.map(({ id }) => id)).not.toContain(molard.id)
    expect(withoutBoats).toEqual(nearby(molard, SearchRadius.Widest, 7).slice(1))
    expect(nearby(molard, SearchRadius.Widest, 50, [TransportMode.Boat])).toHaveLength(
      nearby(molard, SearchRadius.Widest, 50).length - 1,
    )
  })

  it('keeps a stop with one of its modes still shown', () => {
    const belAir = stops.find((stop) => stop.id === 'ch:1:sloid:87387')
    if (belAir === undefined) {
      throw new Error('No Bel-Air stop')
    }

    expect(nearby(belAir, SearchRadius.Nearby, 6, [TransportMode.Tram])[0]?.id).toBe(belAir.id)
    expect(
      nearby(belAir, SearchRadius.Nearby, 50, [TransportMode.Bus, TransportMode.Tram]).map(({ id }) => id),
    ).not.toContain(belAir.id)
  })

  it.each([
    ['of unknown modes', 'ch:1:sloid:1400340'],
    ['in France, with Unknown added to its atlas modes', 'ch:1:sloid:1400019'],
  ])('never leaves out a stop %s, whatever the hidden modes (AS-9.3)', (_case, stopId) => {
    const stop = stops.find(({ id }) => id === stopId)
    if (stop === undefined) {
      throw new Error(`No stop ${stopId}`)
    }

    const allButCable = [TransportMode.Bus, TransportMode.Tram, TransportMode.Train, TransportMode.Boat] as const
    expect(nearby(stop, SearchRadius.Nearby, 6, allButCable)[0]?.id).toBe(stop.id)
  })

  it('finds nothing in the middle of the lake', () => {
    expect(nearby({ latitude: 46.4, longitude: 6.45 }, SearchRadius.Widest)).toEqual([])
  })
})
