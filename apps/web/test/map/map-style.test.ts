import { mapCoveredArea, mapLibreZoomOfDesignerZoom } from '@nearby-departures/core'
import { featureFilter, validateStyleMin } from '@maplibre/maplibre-gl-style-spec'
import type { FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { describe, expect, it } from 'vitest'
import { mapSourceId } from '../../src/map/map-options.ts'
import { mapStyleOf, MapTheme, oneWayArrowImage, oneWayArrowOf } from '../../src/map/map-style.ts'

const origin = 'https://departs.example'
const light = mapStyleOf(MapTheme.Light, origin)
const dark = mapStyleOf(MapTheme.Dark, origin)
const openingZoom = 15.2

type Properties = Record<string, string | number | boolean>

function sourceLayerOf(layer: LayerSpecification): string | undefined {
  return layer.type === 'background' ? undefined : layer['source-layer']
}

function filterOf(layer: LayerSpecification): FilterSpecification | undefined {
  return layer.type === 'background' ? undefined : layer.filter
}

function layersDrawing(style: StyleSpecification, sourceLayer: string, properties: Properties, zoom = 17): string[] {
  return style.layers
    .filter((layer) => sourceLayerOf(layer) === sourceLayer)
    .filter((layer) => (layer.minzoom ?? 0) <= zoom)
    .filter((layer) => featureFilter(filterOf(layer), layer.id).filter({ zoom }, { type: 'LineString', properties }))
    .map((layer) => layer.id)
}

function layerOf(style: StyleSpecification, id: string): LayerSpecification {
  const layer = style.layers.find((each) => each.id === id)
  if (layer === undefined) {
    throw new Error(`The style has no layer ${id}`)
  }

  return layer
}

function paintOf(style: StyleSpecification, id: string): Record<string, unknown> {
  return { ...layerOf(style, id).paint }
}

function layoutOf(style: StyleSpecification, id: string): Record<string, unknown> {
  return { ...layerOf(style, id).layout }
}

function byZoom(stops: readonly (readonly [number, number])[]): unknown[] {
  return ['interpolate', ['linear'], ['zoom'], ...stops.flatMap(([zoom, value]) => [zoom - 0.81, value])]
}

describe('the map style (T057, FR-006, design evaluation rules 30 to 34)', () => {
  it('is a valid style in both themes', () => {
    expect(validateStyleMin(light)).toEqual([])
    expect(validateStyleMin(dark)).toEqual([])
  })

  it('asks our own server for its pieces and its glyphs, and nothing else', () => {
    expect(light.glyphs).toBe(`${origin}/map-glyphs/{fontstack}/{range}.pbf`)
    expect(Object.keys(light.sources)).toEqual([mapSourceId])
    expect(light.sources[mapSourceId]).toEqual({
      type: 'vector',
      tiles: [`${origin}/v1/map/tiles/{z}/{x}/{y}`],
      minzoom: 9,
      maxzoom: 14,
      bounds: [mapCoveredArea.west, mapCoveredArea.south, mapCoveredArea.east, mapCoveredArea.north],
    })
    expect(light.sprite).toBeUndefined()
  })

  it('draws from the allowed parts of the map data only: nothing of shops, stops, addresses, borders or sites', () => {
    const used = new Set(light.layers.flatMap((layer) => sourceLayerOf(layer) ?? []))

    expect(used).toEqual(
      new Set(['land', 'water_polygons', 'water_lines', 'buildings', 'street_polygons', 'streets', 'street_labels']),
    )
    expect(new Set(dark.layers.flatMap((layer) => sourceLayerOf(layer) ?? []))).toEqual(used)
  })

  it('takes its colours from the delivered tokens, per theme', () => {
    expect(paintOf(light, 'land')).toEqual({ 'background-color': '#E3EBD2' })
    expect(paintOf(dark, 'land')).toEqual({ 'background-color': '#12262A' })
    expect(paintOf(light, 'green')['fill-color']).toBe('#C3DDAB')
    expect(paintOf(dark, 'green')['fill-color']).toBe('#173A2B')
    expect(paintOf(light, 'water')['fill-color']).toBe('#A8DCE8')
    expect(paintOf(dark, 'water')['fill-color']).toBe('#0B3A52')
    expect(paintOf(light, 'buildings')['fill-color']).toBe('#D3D6C2')
    expect(paintOf(dark, 'buildings')['fill-color']).toBe('#1B3236')
    expect(paintOf(light, 'main')['line-color']).toBe('#FFFFFF')
    expect(paintOf(dark, 'main')['line-color']).toBe('#3B5A61')
    expect(paintOf(light, 'main-casing')['line-color']).toBe('#7F8878')
    expect(paintOf(dark, 'street-casing')['line-color']).toBe('#0B1A1D')
    expect(paintOf(light, 'motorway')['line-color']).toBe('#F6E3BC')
    expect(paintOf(light, 'path')['line-color']).toBe('#8C9484')
    expect(paintOf(dark, 'rail')['line-color']).toBe('#6F8587')
    expect(paintOf(light, 'name-main')['text-color']).toBe('#2D3A33')
    expect(paintOf(dark, 'name-street')['text-halo-color']).toBe('#0E2226')
  })

  it('draws green from the listed kinds of land only, never from sites', () => {
    for (const kind of ['park', 'garden', 'playground', 'grass', 'forest', 'cemetery', 'recreation_ground']) {
      expect(layersDrawing(light, 'land', { kind })).toEqual(['green'])
    }

    for (const kind of ['residential', 'commercial', 'industrial', 'railway', 'meadow', 'scrub', 'bare_rock']) {
      expect(layersDrawing(light, 'land', { kind })).toEqual([])
    }

    expect(layersDrawing(light, 'sites', { kind: 'parking' })).toEqual([])
  })

  it('sorts the streets into five classes by an allow-list of kinds, links with their class', () => {
    expect(layersDrawing(light, 'streets', { kind: 'motorway' })).toEqual(['motorway-casing', 'motorway'])
    expect(layersDrawing(light, 'streets', { kind: 'trunk', link: true })).toEqual(['motorway-casing', 'motorway'])
    expect(layersDrawing(light, 'streets', { kind: 'primary' })).toEqual(['main-casing', 'main'])
    expect(layersDrawing(light, 'streets', { kind: 'tertiary', link: true })).toEqual(['main-casing', 'main'])
    expect(layersDrawing(light, 'streets', { kind: 'residential' })).toEqual(['street-casing', 'street'])
    expect(layersDrawing(light, 'streets', { kind: 'living_street' })).toEqual(['street-casing', 'street'])
    expect(layersDrawing(light, 'streets', { kind: 'busway' })).toEqual(['street-casing', 'street'])
    expect(layersDrawing(light, 'streets', { kind: 'pedestrian' })).toEqual(['lane-casing', 'lane'])
    expect(layersDrawing(light, 'streets', { kind: 'service' })).toEqual(['lane-casing', 'lane'])
    expect(layersDrawing(light, 'streets', { kind: 'steps' })).toEqual(['path'])
    expect(layersDrawing(light, 'streets', { kind: 'track' })).toEqual(['path'])
    expect(layersDrawing(light, 'street_polygons', { kind: 'pedestrian' })).toEqual(['squares'])
    expect(layersDrawing(light, 'street_polygons', { kind: 'service' })).toEqual([])
  })

  it('leaves out footways, cycleways, driveways, tram tracks, service tracks and everything in a tunnel', () => {
    for (const kind of ['footway', 'cycleway', 'bridleway', 'platform', 'tram', 'light_rail', 'subway', 'runway']) {
      expect(layersDrawing(light, 'streets', { kind })).toEqual([])
    }

    expect(layersDrawing(light, 'streets', { kind: 'service', service: 'driveway' })).toEqual([])
    expect(layersDrawing(light, 'streets', { kind: 'service', service: 'parking_aisle' })).toEqual([])
    expect(layersDrawing(light, 'streets', { kind: 'rail', rail: true })).toEqual(['rail', 'rail-dash'])
    expect(layersDrawing(light, 'streets', { kind: 'narrow_gauge', rail: true })).toEqual(['rail', 'rail-dash'])
    expect(layersDrawing(light, 'streets', { kind: 'rail', rail: true, service: 'siding' })).toEqual([])
    expect(layersDrawing(light, 'streets', { kind: 'primary', tunnel: true })).toEqual([])
    expect(layersDrawing(light, 'streets', { kind: 'rail', rail: true, tunnel: true })).toEqual([])
    expect(layersDrawing(light, 'water_lines', { kind: 'river', tunnel: true })).toEqual([])
    expect(layersDrawing(light, 'water_lines', { kind: 'river', tunnel: false })).toEqual(['water-lines'])
  })

  it('puts one-way arrows on four classes, turned on a reversed one-way, never on links or paths', () => {
    expect(layersDrawing(light, 'streets', { kind: 'residential', oneway: true })).toContain('one-way')
    expect(layersDrawing(light, 'streets', { kind: 'primary', oneway: true })).toContain('one-way')
    expect(layersDrawing(light, 'streets', { kind: 'pedestrian', oneway: true })).toContain('one-way')
    expect(layersDrawing(light, 'streets', { kind: 'motorway', oneway: true })).toContain('one-way')
    expect(layersDrawing(light, 'streets', { kind: 'residential', oneway_reverse: true })).toContain('one-way-reversed')
    expect(layersDrawing(light, 'streets', { kind: 'residential', oneway_reverse: true })).not.toContain('one-way')
    expect(layersDrawing(light, 'streets', { kind: 'residential', oneway: false })).toEqual(['street-casing', 'street'])
    expect(layersDrawing(light, 'streets', { kind: 'primary', oneway: true, link: true })).toEqual([
      'main-casing',
      'main',
    ])
    expect(layersDrawing(light, 'streets', { kind: 'path', oneway: true })).toEqual(['path'])
    expect(layoutOf(light, 'one-way')).toMatchObject({
      'symbol-placement': 'line',
      'symbol-spacing': 96,
      'icon-image': oneWayArrowImage,
      'icon-rotate': 0,
    })
    expect(layoutOf(light, 'one-way-reversed')['icon-rotate']).toBe(180)
  })

  it('draws the arrow in code, in the colour of each theme, its stroke following its size', () => {
    const arrow = oneWayArrowOf(MapTheme.Light)

    expect(arrow.colour).toBe('#6B7466')
    expect(oneWayArrowOf(MapTheme.Dark).colour).toBe('#9DB7BA')
    expect(arrow.sizePixels).toBe(11)
    expect(arrow.strokePixels).toBeCloseTo(11 / 5.5, 5)
    expect(layoutOf(light, 'one-way')['icon-size']).toEqual(
      byZoom([
        [16, 8 / 11],
        [18, 1],
      ]),
    )
  })

  it('names the streets in Noto Sans: the main style for main roads, the street style for streets and squares', () => {
    expect(layersDrawing(light, 'street_labels', { kind: 'primary', name: 'Rue du Rhône' })).toEqual(['name-main'])
    expect(layersDrawing(light, 'street_labels', { kind: 'motorway', name: 'A1' })).toEqual(['name-main'])
    expect(layersDrawing(light, 'street_labels', { kind: 'residential', name: 'Rue de la Cité' })).toEqual([
      'name-street',
    ])
    expect(layersDrawing(light, 'street_labels', { kind: 'pedestrian', name: 'Place Bel-Air' })).toEqual([
      'name-street',
    ])
    expect(layoutOf(light, 'name-main')).toMatchObject({
      'text-font': ['Noto Sans Medium'],
      'text-field': ['get', 'name'],
      'symbol-placement': 'line',
    })
    expect(layoutOf(light, 'name-street')['text-font']).toEqual(['Noto Sans Regular'])
    expect(paintOf(light, 'name-main')['text-halo-width']).toBe(1.5)
  })

  it('names no path, rail, link or service way', () => {
    for (const kind of ['footway', 'path', 'steps', 'rail', 'tram', 'service', 'primary_link', 'cycleway']) {
      expect(layersDrawing(light, 'street_labels', { kind, name: 'x' })).toEqual([])
    }
  })

  it('keeps the street names at one size whatever the text size: sizes in pixels by zoom alone (decision B13)', () => {
    expect(layoutOf(light, 'name-main')['text-size']).toEqual(
      byZoom([
        [14, 11],
        [18, 13],
      ]),
    )
    expect(layoutOf(light, 'name-street')['text-size']).toEqual(
      byZoom([
        [15, 10.5],
        [18, 12],
      ]),
    )
    expect(mapStyleOf).toHaveLength(2)
  })

  it('converts every delivered zoom once: each part starts 0.81 level before its designer zoom (rule 30)', () => {
    const firstZoomOf = (id: string) => layerOf(light, id).minzoom

    expect(firstZoomOf('green')).toBeCloseTo(mapLibreZoomOfDesignerZoom(10), 5)
    expect(firstZoomOf('buildings')).toBeCloseTo(mapLibreZoomOfDesignerZoom(14), 5)
    expect(firstZoomOf('motorway')).toBeCloseTo(mapLibreZoomOfDesignerZoom(9), 5)
    expect(firstZoomOf('main')).toBeCloseTo(mapLibreZoomOfDesignerZoom(10), 5)
    expect(firstZoomOf('street')).toBeCloseTo(mapLibreZoomOfDesignerZoom(13), 5)
    expect(firstZoomOf('lane')).toBeCloseTo(mapLibreZoomOfDesignerZoom(15), 5)
    expect(firstZoomOf('path')).toBeCloseTo(mapLibreZoomOfDesignerZoom(16), 5)
    expect(firstZoomOf('rail')).toBeCloseTo(mapLibreZoomOfDesignerZoom(11), 5)
    expect(firstZoomOf('one-way')).toBeCloseTo(mapLibreZoomOfDesignerZoom(16), 5)
    expect(firstZoomOf('name-main')).toBeCloseTo(mapLibreZoomOfDesignerZoom(14), 5)
    expect(firstZoomOf('name-street')).toBeCloseTo(mapLibreZoomOfDesignerZoom(15), 5)
    expect(firstZoomOf('one-way')).toBeLessThan(openingZoom)
  })

  it('gives each class its delivered width, and its casing that width plus twice its edge', () => {
    expect(paintOf(light, 'main')['line-width']).toEqual(
      byZoom([
        [10, 0.75],
        [12, 2],
        [14, 4],
        [16, 9],
        [18, 20],
      ]),
    )
    expect(paintOf(light, 'main-casing')['line-width']).toEqual(
      byZoom([
        [10, 3.25],
        [12, 4.5],
        [14, 6.5],
        [16, 11.5],
        [18, 22.5],
      ]),
    )
    expect(paintOf(light, 'lane-casing')['line-width']).toEqual(
      byZoom([
        [15, 3],
        [16, 5],
        [18, 11.5],
      ]),
    )
    expect(layerOf(light, 'squares').type).toBe('fill')
    expect(paintOf(light, 'squares')['fill-color']).toBe('#FFFFFF')
  })

  it('dashes the paths by two and a half widths, and the rails over a line one pixel wider', () => {
    expect(paintOf(light, 'path')['line-dasharray']).toEqual([2.5, 2.5])
    expect(layoutOf(light, 'path')['line-cap']).toBe('butt')
    expect(paintOf(light, 'rail')['line-width']).toEqual(
      byZoom([
        [11, 1.5],
        [12, 1.75],
        [16, 3],
        [18, 4],
      ]),
    )
    expect(paintOf(light, 'rail-dash')['line-color']).toBe('#E3EBD2')
    expect(paintOf(light, 'rail-dash')['line-dasharray']).toBeDefined()
  })

  it('draws the buildings faintly, fully from two levels closer', () => {
    expect(paintOf(light, 'buildings')['fill-opacity']).toEqual(
      byZoom([
        [14, 0.6],
        [16, 1],
      ]),
    )
  })

  it('draws the casings under every fill, and the names over everything', () => {
    const ids = light.layers.map(({ id }) => id)
    const lastCasing = Math.max(...ids.flatMap((id, at) => (id.endsWith('-casing') ? [at] : [])))
    const firstFill = Math.min(...['lane', 'street', 'main', 'motorway'].map((id) => ids.indexOf(id)))

    expect(ids[0]).toBe('land')
    expect(lastCasing).toBeLessThan(firstFill)
    expect(ids.slice(-2)).toEqual(['name-street', 'name-main'])
    expect(ids.indexOf('buildings')).toBeLessThan(ids.indexOf('lane-casing'))
  })
})
