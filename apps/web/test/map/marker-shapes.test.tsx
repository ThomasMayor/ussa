import { TransportMode } from '@nearby-departures/core'
import { cleanup, render } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { type MapMarker, mapMarkerAttribute, MapMarkerKind, mapStopAttribute } from '../../src/map/marker-kinds.ts'
import { MarkerShape } from '../../src/map/marker-shapes.tsx'
import { belAir } from '../support/map.ts'

const stopId = 'ch:1:sloid:87387'
const platform: MapMarker = {
  kind: MapMarkerKind.Platform,
  stopId,
  designation: 'A',
  point: belAir,
  offset: { x: 0, y: 0 },
  widthPixels: 22,
  onBoard: true,
}

function shape(marker: MapMarker, extra: { accuracyPixels?: number; accuracyWide?: boolean; pressed?: boolean } = {}) {
  const { container } = render(<MarkerShape marker={marker} {...extra} />)
  const element = container.querySelector(`[${mapMarkerAttribute}]`)
  if (element === null) {
    throw new Error('The marker has no mark')
  }

  return element
}

afterEach(cleanup)

describe('the markers of the map (T057, T060, FR-004, FR-005)', () => {
  it('draws a platform as its letter in a square, marked with its stop', () => {
    const element = shape(platform)

    expect(element.getAttribute(mapMarkerAttribute)).toBe('platform')
    expect(element.getAttribute(mapStopAttribute)).toBe(stopId)
    expect(element.textContent).toBe('A')
  })

  it('draws a stop without platform places as its mode icon, marked with its stop', () => {
    const element = shape({ kind: MapMarkerKind.Stop, stopId, mode: TransportMode.Tram, point: belAir, onBoard: false })

    expect(element.getAttribute(mapMarkerAttribute)).toBe('stop')
    expect(element.getAttribute(mapStopAttribute)).toBe(stopId)
    expect(element.querySelector('svg')).not.toBeNull()
    expect(element.textContent).toBe('')
  })

  it('draws a stop whose modes are not known as a plain mark, with no mode icon', () => {
    const element = shape({ kind: MapMarkerKind.Stop, stopId, mode: undefined, point: belAir, onBoard: false })

    expect(element.querySelector('svg')).toBeNull()
    expect(element.querySelector('.map-stop-plain')).not.toBeNull()
  })

  it('tells a stop with several platforms too close from a stop with none: a second edge', () => {
    const stacked = shape({
      kind: MapMarkerKind.StackedStop,
      stopId,
      mode: TransportMode.Bus,
      point: belAir,
      onBoard: false,
    })

    expect(stacked.getAttribute(mapMarkerAttribute)).toBe('stacked-stop')
    expect(stacked.classList.contains('map-square-stacked')).toBe(true)
    expect(shape(platform).classList.contains('map-square-stacked')).toBe(false)
  })

  it('shows a tapped stop as pressed at once', () => {
    expect(shape(platform, { pressed: true }).classList.contains('map-marker-pressed')).toBe(true)
    expect(shape(platform).classList.contains('map-marker-pressed')).toBe(false)
  })

  it('draws the rider as a dot, with a triangle only when the phone gives its heading', () => {
    const still = shape({ kind: MapMarkerKind.Rider, point: belAir })
    const heading = shape({ kind: MapMarkerKind.Rider, point: belAir, heading: 40 })

    expect(still.getAttribute(mapMarkerAttribute)).toBe('rider')
    expect(still.querySelector('.map-rider-dot')).not.toBeNull()
    expect(still.querySelector('.map-rider-heading')).toBeNull()
    expect(heading.querySelector<SVGElement>('.map-rider-heading')?.style.transform).toBe('rotate(40deg)')
  })

  it('draws a position as a disc with a centre, and the last known one as an empty dashed ring (006 FR-024, FR-026)', () => {
    const current = shape({ kind: MapMarkerKind.Rider, point: belAir })
    const lastKnown = shape({ kind: MapMarkerKind.Rider, point: belAir, lastKnown: true }, { accuracyPixels: 123 })

    expect(current.querySelector('.map-rider-disc')).not.toBeNull()
    expect(current.querySelector('.map-rider-centre')).not.toBeNull()
    expect(current.querySelector('.map-last-known-ring')).toBeNull()
    expect(lastKnown.querySelector('.map-last-known-ring')).not.toBeNull()
    expect(lastKnown.querySelector('.map-rider-disc')).toBeNull()
    expect(lastKnown.querySelector('.map-rider-accuracy')).not.toBeNull()
  })

  it('draws the accuracy around the dot only when it is given, lighter when it is larger than the map', () => {
    const poor = shape({ kind: MapMarkerKind.Rider, point: belAir, accuracyMeters: 180 }, { accuracyPixels: 123 })
    const wide = shape(
      { kind: MapMarkerKind.Rider, point: belAir, accuracyMeters: 900 },
      { accuracyPixels: 600, accuracyWide: true },
    )

    expect(shape({ kind: MapMarkerKind.Rider, point: belAir }).querySelector('.map-rider-accuracy')).toBeNull()
    expect(poor.querySelector<HTMLElement>('.map-rider-accuracy')?.style.width).toBe('246px')
    expect(poor.querySelector('.map-rider-accuracy-wide')).toBeNull()
    expect(wide.querySelector('.map-rider-accuracy-wide')).not.toBeNull()
  })

  it('draws a place as a pin and the point being chosen as an open ring', () => {
    expect(shape({ kind: MapMarkerKind.Place, point: belAir }).getAttribute(mapMarkerAttribute)).toBe('place')
    expect(shape({ kind: MapMarkerKind.Candidate, point: belAir }).getAttribute(mapMarkerAttribute)).toBe('candidate')
  })
})

describe('the marker shapes outside the map chunk (evaluation rule 47, 003 T079)', () => {
  const sources = import.meta.glob<string>('../../src/map/{marker-shapes.tsx,marker-kinds.ts}', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  const buildConfig = import.meta.glob<string>('../../vite.config.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  })

  it('import neither the map library nor the placing rules, so that Aide can show them', () => {
    expect(Object.keys(sources)).toHaveLength(2)
    for (const [file, source] of Object.entries(sources)) {
      expect(source, file).not.toMatch(/from 'maplibre-gl'/)
      expect(source, file).not.toMatch(/map-markers\.ts/)
    }
  })

  it('are not grouped with the code loaded with the map', () => {
    const [config] = Object.values(buildConfig)
    const grouped = /const codeLoadedWithTheMap =\s*\/(.+)\/\n/.exec(config ?? '')?.[1] ?? ''

    expect(grouped).toContain('map-markers')
    expect(grouped).not.toContain('marker-shapes')
    expect(grouped).not.toContain('marker-kinds')
  })
})
