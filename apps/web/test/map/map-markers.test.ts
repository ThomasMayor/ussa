import { type MapStop, TransportMode } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import {
  mapMarkersOf,
  markerAt,
  markerKeysOf,
  type MarkerView,
  maximumMapMarkers,
  type PlacedMarker,
} from '../../src/map/map-markers.ts'
import { MapMarkerKind, squarePixelsOf, type StopIconMarker, type StopMarker } from '../../src/map/marker-kinds.ts'
import { belAir, mapStopOf, pointAt } from '../support/map.ts'

const openingMetersPerPixel = 600 / 412
const emPixels = 16
const square = squarePixelsOf(emPixels)
const gap = 1.5
const view: MarkerView = {
  metersPerPixel: openingMetersPerPixel,
  emPixels,
  closest: false,
  centre: belAir,
  boardStopIds: [],
  stackedStopIds: new Set(),
}
const meters = (pixels: number) => pixels * openingMetersPerPixel

function inARow(id: string, spacingPixels: number): MapStop {
  return mapStopOf(id, belAir, [
    { designation: 'A', east: -meters(spacingPixels), north: 0 },
    { designation: 'B', east: 0, north: 0 },
    { designation: 'C', east: meters(spacingPixels), north: 0 },
  ])
}

function platformsOf(markers: readonly StopMarker[]) {
  return markers.flatMap((marker) => (marker.kind === MapMarkerKind.Platform ? [marker] : []))
}

function placeOf(marker: Extract<StopMarker, { kind: MapMarkerKind.Platform }>, stop: MapStop) {
  const platform = stop.platforms.find(({ designation }) => designation === marker.designation)
  if (platform === undefined) {
    throw new Error(`No platform ${marker.designation}`)
  }

  return {
    x:
      ((platform.longitude - stop.longitude) * Math.cos((stop.latitude * Math.PI) / 180) * 111_194.93) /
        openingMetersPerPixel +
      marker.offset.x,
    y: (-(platform.latitude - stop.latitude) * 111_194.93) / openingMetersPerPixel + marker.offset.y,
  }
}

describe('the stops of the map as markers (T057, FR-005, design evaluation rules 10 to 13)', () => {
  it('has a square of 1.375em, which follows the text size', () => {
    expect(squarePixelsOf(16)).toBe(22)
    expect(squarePixelsOf(32)).toBe(44)
  })

  it('draws each platform of a stop at its place with its letter when they stand apart', () => {
    const stop = mapStopOf('far-apart', belAir, [
      { designation: 'A', east: -meters(40), north: 0 },
      { designation: 'B', east: meters(40), north: 0 },
    ])

    expect(mapMarkersOf([stop], [], view, [])).toEqual([
      {
        kind: MapMarkerKind.Platform,
        stopId: 'far-apart',
        designation: 'A',
        point: { latitude: stop.platforms[0]?.latitude, longitude: stop.platforms[0]?.longitude },
        offset: { x: 0, y: 0 },
        widthPixels: square,
        onBoard: false,
      },
      {
        kind: MapMarkerKind.Platform,
        stopId: 'far-apart',
        designation: 'B',
        point: { latitude: stop.platforms[1]?.latitude, longitude: stop.platforms[1]?.longitude },
        offset: { x: 0, y: 0 },
        widthPixels: square,
        onBoard: false,
      },
    ])
  })

  it('draws a stop without platform places at its own place with one mode icon, the rarest mode first', () => {
    const iconOf = (modes: TransportMode[]) =>
      mapMarkersOf([mapStopOf('no-platforms', belAir, [], modes)], [], view, [])

    expect(iconOf([TransportMode.Bus, TransportMode.Tram])).toEqual([
      { kind: MapMarkerKind.Stop, stopId: 'no-platforms', mode: TransportMode.Tram, point: belAir, onBoard: false },
    ])
    expect(iconOf([TransportMode.Bus, TransportMode.Tram, TransportMode.Train])[0]).toMatchObject({
      mode: TransportMode.Train,
    })
    expect(iconOf([TransportMode.Bus, TransportMode.CableTransport, TransportMode.Boat])[0]).toMatchObject({
      mode: TransportMode.Boat,
    })
    expect(iconOf([TransportMode.Bus, TransportMode.CableTransport])[0]).toMatchObject({
      mode: TransportMode.CableTransport,
    })
    expect(iconOf([TransportMode.Bus])[0]).toMatchObject({ mode: TransportMode.Bus })
  })

  it('follows the hidden modes: no marker for a stop served only by them, the icon of a shown mode otherwise', () => {
    const stops = [
      mapStopOf('trams-only', belAir, [{ designation: 'A', east: 0, north: 0 }], [TransportMode.Tram]),
      mapStopOf('both', pointAt(belAir, 200, 0), [], [TransportMode.Tram, TransportMode.Bus]),
      mapStopOf('unlisted', pointAt(belAir, 400, 0), [], [TransportMode.Unknown]),
    ]

    expect(mapMarkersOf(stops, [TransportMode.Tram], view, [])).toEqual([
      expect.objectContaining({ kind: MapMarkerKind.Stop, stopId: 'unlisted', mode: undefined }),
      expect.objectContaining({ kind: MapMarkerKind.Stop, stopId: 'both', mode: TransportMode.Bus }),
    ])
    expect(mapMarkersOf(stops, [TransportMode.Tram, TransportMode.Bus], view, []).map(({ stopId }) => stopId)).toEqual([
      'unlisted',
    ])
  })

  it('moves two facing platforms apart by less than half a square each, keeping which side is which', () => {
    const stop = mapStopOf('facing', belAir, [
      { designation: 'A', east: -5, north: 0 },
      { designation: 'B', east: 5, north: 0 },
    ])
    const [first, second] = platformsOf(mapMarkersOf([stop], [], view, []))

    if (first === undefined || second === undefined) {
      throw new Error('Two letters were expected')
    }

    expect(first.designation).toBe('A')
    expect(first.offset.x).toBeLessThan(0)
    expect(second.offset.x).toBeGreaterThan(0)
    expect(Math.hypot(first.offset.x, first.offset.y)).toBeLessThanOrEqual(square / 2)
    expect(Math.hypot(second.offset.x, second.offset.y)).toBeLessThanOrEqual(square / 2)
    expect(placeOf(second, stop).x - placeOf(first, stop).x).toBeGreaterThanOrEqual(square + gap - 0.01)
    expect(first.offset.y).toBeCloseTo(0, 5)
  })

  it('draws one stacked icon at the stop when its platforms cannot each sit within half a square of its place', () => {
    const stop = mapStopOf(
      'tight',
      belAir,
      ['A', 'B', 'C', 'D', 'E', 'F'].map((designation, at) => ({ designation, east: at * 3, north: 0 })),
      [TransportMode.Bus, TransportMode.Tram],
    )

    expect(mapMarkersOf([stop], [], view, [])).toEqual([
      { kind: MapMarkerKind.StackedStop, stopId: 'tight', mode: TransportMode.Tram, point: belAir, onBoard: false },
    ])
  })

  it('holds the limit to the square, so a larger text collapses a stop that the default size shows', () => {
    const stop = inARow('row', 16)

    expect(platformsOf(mapMarkersOf([stop], [], view, []))).toHaveLength(3)
    expect(mapMarkersOf([stop], [], { ...view, emPixels: 32 }, [])).toEqual([
      expect.objectContaining({ kind: MapMarkerKind.StackedStop }),
    ])
  })

  it('collapses nothing at the closest view: every letter is drawn, no further than half a square from its place', () => {
    const stop = mapStopOf(
      'tight',
      belAir,
      ['A', 'B', 'C', 'D', 'E', 'F'].map((designation, at) => ({ designation, east: at * 3, north: 0 })),
    )
    const letters = platformsOf(mapMarkersOf([stop], [], { ...view, closest: true }, []))

    expect(letters.map(({ designation }) => designation)).toEqual(['A', 'B', 'C', 'D', 'E', 'F'])
    for (const letter of letters) {
      expect(Math.hypot(letter.offset.x, letter.offset.y)).toBeLessThanOrEqual(square / 2 + 0.01)
    }
  })

  it('widens the square for two or three characters, and falls back to the stop icon beyond three', () => {
    const wide = mapStopOf('wide', belAir, [
      { designation: 'A1', east: -meters(60), north: 0 },
      { designation: '12a', east: meters(60), north: 0 },
    ])
    const long = mapStopOf('long', belAir, [
      { designation: 'A', east: -meters(60), north: 0 },
      { designation: 'Perron 1', east: meters(60), north: 0 },
    ])

    expect(platformsOf(mapMarkersOf([wide], [], view, [])).map(({ widthPixels }) => widthPixels)).toEqual([
      square + 0.45 * emPixels,
      square + 2 * 0.45 * emPixels,
    ])
    expect(mapMarkersOf([long], [], view, [])).toEqual([
      expect.objectContaining({ kind: MapMarkerKind.Stop, stopId: 'long', mode: TransportMode.Bus }),
    ])
  })

  it('moves a letter aside from the dot within half a square, the others staying at their places', () => {
    const stop = mapStopOf('under-the-dot', belAir, [
      { designation: 'A', east: 0, north: 0 },
      { designation: 'B', east: meters(60), north: 0 },
    ])
    const dot = { point: pointAt(belAir, -meters(14), 0), radiusPixels: 12 }
    const [first, second] = platformsOf(mapMarkersOf([stop], [], view, [dot]))

    expect(first?.offset.x).toBeGreaterThan(0)
    expect(first?.offset.x).toBeLessThanOrEqual(square / 2)
    expect(second?.offset).toEqual({ x: 0, y: 0 })
  })

  it('gives the stop the stacked icon when its letter cannot leave the dot within half a square', () => {
    const stop = mapStopOf('under-the-dot', belAir, [{ designation: 'A', east: 0, north: 0 }])
    const dot = { point: belAir, radiusPixels: 12 }

    expect(mapMarkersOf([stop], [], view, [dot])).toEqual([
      expect.objectContaining({ kind: MapMarkerKind.StackedStop, stopId: 'under-the-dot' }),
    ])
    expect(platformsOf(mapMarkersOf([stop], [], view, []))).toHaveLength(1)
  })

  it('moves a letter aside from the head of the pin, which stands above its point, and not from its foot', () => {
    const stop = mapStopOf('under-the-pin', belAir, [{ designation: 'A', east: 0, north: 0 }])
    const head = { radiusPixels: 12, offsetPixels: { x: 0, y: -20 } }
    const footOnTheLetter = { point: belAir, ...head }
    const headOnTheLetter = { point: pointAt(belAir, 0, -meters(20)), ...head }

    expect(platformsOf(mapMarkersOf([stop], [], view, [footOnTheLetter]))).toHaveLength(1)
    expect(mapMarkersOf([stop], [], view, [headOnTheLetter])).toEqual([
      expect.objectContaining({ kind: MapMarkerKind.StackedStop, stopId: 'under-the-pin' }),
    ])
  })

  it('never lets the dot decide for a stop it does not touch', () => {
    const stop = mapStopOf('away', belAir, [
      { designation: 'A', east: -5, north: 0 },
      { designation: 'B', east: 5, north: 0 },
    ])
    const dot = { point: pointAt(belAir, 0, 500), radiusPixels: 12 }

    expect(mapMarkersOf([stop], [], view, [dot])).toEqual(mapMarkersOf([stop], [], view, []))
  })

  it('keeps a stacked stop stacked until its letters fit with a margin, so it does not flip at the limit', () => {
    const stacked = { ...view, stackedStopIds: new Set(['row']) }
    const spacingAtTheLimit = square + gap - square / 2
    const justInside = inARow('row', spacingAtTheLimit + 0.25)
    const wellInside = inARow('row', spacingAtTheLimit + 3)

    expect(mapMarkersOf([inARow('row', spacingAtTheLimit - 0.25)], [], view, [])).toEqual([
      expect.objectContaining({ kind: MapMarkerKind.StackedStop }),
    ])
    expect(platformsOf(mapMarkersOf([justInside], [], view, []))).toHaveLength(3)
    expect(mapMarkersOf([justInside], [], stacked, [])).toEqual([
      expect.objectContaining({ kind: MapMarkerKind.StackedStop }),
    ])
    expect(platformsOf(mapMarkersOf([wellInside], [], stacked, []))).toHaveLength(3)
  })

  it('draws every stop, the board stops last so that they sit on top, then the nearest to the centre', () => {
    const stops = [
      mapStopOf('near', pointAt(belAir, 20, 0)),
      mapStopOf('board-far', pointAt(belAir, 300, 0)),
      mapStopOf('far', pointAt(belAir, 200, 0)),
      mapStopOf('middle', pointAt(belAir, 100, 0)),
    ]
    const markers = mapMarkersOf(stops, [], { ...view, boardStopIds: ['board-far'] }, [])

    expect(markers.map(({ stopId }) => stopId)).toEqual(['far', 'middle', 'near', 'board-far'])
    expect(markers.map(({ onBoard }) => onBoard)).toEqual([false, false, false, true])
  })

  it('accepts overlap between two stops: both are drawn at their places', () => {
    const stops = [mapStopOf('one', belAir), mapStopOf('two', pointAt(belAir, 3, 0))]

    expect(mapMarkersOf(stops, [], view, []).map(({ stopId }) => stopId)).toEqual(['two', 'one'])
  })

  it('never passes 500 markers: the farthest stops take one icon each, and no stop is left out', () => {
    const stops = Array.from({ length: 300 }, (_, at) =>
      mapStopOf(`stop-${String(at)}`, pointAt(belAir, at * 200, 0), [
        { designation: 'A', east: -40, north: 0 },
        { designation: 'B', east: 40, north: 0 },
      ]),
    )
    const markers = mapMarkersOf(stops, [], view, [])

    expect(maximumMapMarkers).toBe(500)
    expect(markers).toHaveLength(500)
    expect(new Set(markers.map(({ stopId }) => stopId)).size).toBe(300)
    expect(platformsOf(markers).filter(({ stopId }) => stopId === 'stop-0')).toHaveLength(2)
    expect(markers.find(({ stopId }) => stopId === 'stop-299')?.kind).toBe(MapMarkerKind.StackedStop)
  })
})

describe('a tap among markers (rule 13)', () => {
  const placed = (name: string, x: number, y: number, widthPixels = 22): PlacedMarker<string> => ({
    marker: name,
    x,
    y,
    widthPixels,
    heightPixels: 22,
  })

  it('reaches a marker within its 48 px area, and nothing beyond', () => {
    const markers = [placed('A', 100, 100)]

    expect(markerAt({ x: 100, y: 100 }, markers)).toBe('A')
    expect(markerAt({ x: 123.9, y: 76.1 }, markers)).toBe('A')
    expect(markerAt({ x: 124.1, y: 100 }, markers)).toBeUndefined()
    expect(markerAt({ x: 100, y: 124.1 }, markers)).toBeUndefined()
  })

  it('gives a wider marker its own width when it is wider than 48 px', () => {
    const markers = [placed('wide', 100, 100, 60)]

    expect(markerAt({ x: 129, y: 100 }, markers)).toBe('wide')
    expect(markerAt({ x: 131, y: 100 }, markers)).toBeUndefined()
  })

  it('lets the nearest centre win where two areas overlap', () => {
    const markers = [placed('A', 100, 100), placed('B', 124, 100)]

    expect(markerAt({ x: 111, y: 100 }, markers)).toBe('A')
    expect(markerAt({ x: 113, y: 100 }, markers)).toBe('B')
    expect(markerAt({ x: 100, y: 110 }, markers)).toBe('A')
  })

  it('prefers the marker drawn on top when two centres are as near', () => {
    expect(markerAt({ x: 112, y: 100 }, [placed('below', 100, 100), placed('on-top', 124, 100)])).toBe('on-top')
  })
})

describe('the keys of the markers (T058, review F)', () => {
  const twoOfOneName = mapStopOf('cornavin', belAir, [
    { designation: 'G', east: -meters(60), north: 0 },
    { designation: 'G', east: meters(60), north: 0 },
    { designation: 'H', east: 0, north: meters(60) },
  ])
  const alone = mapStopOf('alone', pointAt(belAir, 0, 400))

  it('names a platform by its stop and its letter, and tells two platforms of one letter apart by their order', () => {
    const keys = markerKeysOf(mapMarkersOf([twoOfOneName, alone], [], view, []))

    expect(keys).toHaveLength(4)
    expect(new Set(keys).size).toBe(4)
    expect(keys.filter((key) => key.startsWith('platform cornavin G '))).toHaveLength(2)
  })

  it('keeps the key of a platform when another stop comes before it, so its marker is not built again', () => {
    const before = mapMarkersOf([twoOfOneName], [], view, [])
    const after = mapMarkersOf([twoOfOneName, alone], [], { ...view, boardStopIds: ['alone'] }, [])
    const keyOfH = (markers: readonly StopMarker[]) =>
      markerKeysOf(markers).find((_, at) => {
        const marker = markers[at]

        return marker?.kind === MapMarkerKind.Platform && marker.designation === 'H'
      })

    expect(keyOfH(before)).toBeDefined()
    expect(keyOfH(after)).toBe(keyOfH(before))
  })

  it('gives the icon of a stop and its stacked icon different keys', () => {
    const icon: Omit<StopIconMarker, 'kind'> = { stopId: 'x', mode: TransportMode.Bus, point: belAir, onBoard: false }

    expect(
      markerKeysOf([
        { kind: MapMarkerKind.Stop, ...icon },
        { kind: MapMarkerKind.StackedStop, ...icon },
      ]),
    ).toEqual(['stop x 0', 'stacked-stop x 0'])
  })
})
