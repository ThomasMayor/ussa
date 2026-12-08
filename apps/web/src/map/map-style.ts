import { mapLibreZoomOfDesignerZoom, never } from '@nearby-departures/core'
import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'
import { mapSourceId, mapSourceOf } from './map-options.ts'

export enum MapTheme {
  Light = 'Light',
  Dark = 'Dark',
}

export const oneWayArrowImage = 'one-way-arrow'

type Tone = readonly [light: string, dark: string]
type ZoomStops = readonly (readonly [designerZoom: number, value: number])[]

enum StreetClass {
  Motorway = 'Motorway',
  Main = 'Main',
  Street = 'Street',
  Lane = 'Lane',
}

const land: Tone = ['#E3EBD2', '#12262A']
const green: Tone = ['#C3DDAB', '#173A2B']
const water: Tone = ['#A8DCE8', '#0B3A52']
const building: Tone = ['#D3D6C2', '#1B3236']
const path: Tone = ['#8C9484', '#5F7C80']
const rail: Tone = ['#8E9488', '#6F8587']
const arrow: Tone = ['#6B7466', '#9DB7BA']
const label: Tone = ['#2D3A33', '#D6E4E2']
const halo: Tone = ['#FFFFFF', '#0E2226']

const greenKinds = [
  'park',
  'garden',
  'playground',
  'village_green',
  'recreation_ground',
  'golf_course',
  'miniature_golf',
  'grass',
  'forest',
  'cemetery',
  'grave_yard',
]
const pathKinds = ['path', 'steps', 'track']
const railKinds = ['rail', 'narrow_gauge']
const pathWidth: ZoomStops = [
  [16, 1],
  [18, 2.5],
]
const railWidth: ZoomStops = [
  [11, 0.5],
  [12, 0.75],
  [16, 2],
  [18, 3],
]
const waterLineWidth: ZoomStops = [
  [9, 1],
  [12, 2.5],
  [14, 8],
]
const buildingOpacity: ZoomStops = [
  [14, 0.6],
  [16, 1],
]
const mainNameSize: ZoomStops = [
  [14, 11],
  [18, 13],
]
const streetNameSize: ZoomStops = [
  [15, 10.5],
  [18, 12],
]
const greenFromZoom = 10
const arrowFromZoom = 16
const arrowPixels = 11
const arrowSmallestPixels = 8
const arrowSpacingPixels = 96
const railOverWidthPixels = 1
const railDashNarrowerPixels = 0.6
const railDashSmallestPixels = 0.5
const nameHaloPixels = 1.5
const streetClasses = [StreetClass.Lane, StreetClass.Street, StreetClass.Main, StreetClass.Motorway]

interface StreetDrawing {
  id: string
  kinds: readonly string[]
  fill: Tone
  casing: Tone
  casingPixels: number
  width: ZoomStops
}

function drawingOf(streetClass: StreetClass): StreetDrawing {
  switch (streetClass) {
    case StreetClass.Motorway:
      return {
        id: 'motorway',
        kinds: ['motorway', 'trunk'],
        fill: ['#F6E3BC', '#5A4A26'],
        casing: ['#A8873F', '#0B1A1D'],
        casingPixels: 1.25,
        width: [
          [9, 1.5],
          [12, 3],
          [14, 6],
          [16, 12],
          [18, 26],
        ],
      }
    case StreetClass.Main:
      return {
        id: 'main',
        kinds: ['primary', 'secondary', 'tertiary'],
        fill: ['#FFFFFF', '#3B5A61'],
        casing: ['#7F8878', '#0B1A1D'],
        casingPixels: 1.25,
        width: [
          [10, 0.75],
          [12, 2],
          [14, 4],
          [16, 9],
          [18, 20],
        ],
      }
    case StreetClass.Street:
      return {
        id: 'street',
        kinds: ['unclassified', 'residential', 'living_street', 'busway'],
        fill: ['#FFFFFF', '#2E4A50'],
        casing: ['#9BA392', '#0B1A1D'],
        casingPixels: 1,
        width: [
          [13, 0.75],
          [14, 1.5],
          [16, 6],
          [18, 16],
        ],
      }
    case StreetClass.Lane:
      return {
        id: 'lane',
        kinds: ['pedestrian'],
        fill: ['#FFFFFF', '#2E4A50'],
        casing: ['#AEB5A5', '#0B1A1D'],
        casingPixels: 0.75,
        width: [
          [15, 1.5],
          [16, 3.5],
          [18, 10],
        ],
      }
    default:
      return never(streetClass)
  }
}

function colourOf(tone: Tone, theme: MapTheme): string {
  switch (theme) {
    case MapTheme.Light:
      return tone[0]
    case MapTheme.Dark:
      return tone[1]
    default:
      return never(theme)
  }
}

function byZoom(stops: ZoomStops): ExpressionSpecification {
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    ...stops.flatMap(([zoom, value]) => [mapLibreZoomOfDesignerZoom(zoom), value]),
  ]
}

function firstZoomOf(stops: ZoomStops): number {
  return mapLibreZoomOfDesignerZoom(stops[0]?.[0] ?? 0)
}

function kindIn(kinds: readonly string[]): ExpressionSpecification {
  return ['match', ['get', 'kind'], [...kinds], true, false]
}

const notInTunnel: ExpressionSpecification = ['!=', ['get', 'tunnel'], true]
const plainServiceWay: ExpressionSpecification = ['all', ['==', ['get', 'kind'], 'service'], ['!', ['has', 'service']]]

function ofClass(streetClass: StreetClass): ExpressionSpecification {
  const { kinds } = drawingOf(streetClass)

  switch (streetClass) {
    case StreetClass.Lane:
      return ['any', kindIn(kinds), plainServiceWay]
    case StreetClass.Motorway:
    case StreetClass.Main:
    case StreetClass.Street:
      return kindIn(kinds)
    default:
      return never(streetClass)
  }
}

function streetLayers(theme: MapTheme): LayerSpecification[] {
  const drawings = streetClasses.map((streetClass) => ({ streetClass, drawing: drawingOf(streetClass) }))
  const lineOf = (
    id: string,
    streetClass: StreetClass,
    drawing: StreetDrawing,
    tone: Tone,
    widerBy: number,
  ): LayerSpecification => ({
    id,
    type: 'line',
    source: mapSourceId,
    'source-layer': 'streets',
    minzoom: firstZoomOf(drawing.width),
    filter: ['all', ofClass(streetClass), notInTunnel],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': colourOf(tone, theme),
      'line-width': byZoom(drawing.width.map(([zoom, width]) => [zoom, width + widerBy])),
    },
  })

  return [
    ...drawings.map(({ streetClass, drawing }) =>
      lineOf(`${drawing.id}-casing`, streetClass, drawing, drawing.casing, 2 * drawing.casingPixels),
    ),
    ...drawings.map(({ streetClass, drawing }) => lineOf(drawing.id, streetClass, drawing, drawing.fill, 0)),
  ]
}

function arrowLayer(id: string, direction: string, rotation: number): LayerSpecification {
  const oneWayClass: FilterSpecification = ['any', ...streetClasses.map(ofClass)]

  return {
    id,
    type: 'symbol',
    source: mapSourceId,
    'source-layer': 'streets',
    minzoom: mapLibreZoomOfDesignerZoom(arrowFromZoom),
    filter: ['all', oneWayClass, ['==', ['get', direction], true], ['!=', ['get', 'link'], true], notInTunnel],
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': arrowSpacingPixels,
      'icon-image': oneWayArrowImage,
      'icon-size': byZoom([
        [arrowFromZoom, arrowSmallestPixels / arrowPixels],
        [18, 1],
      ]),
      'icon-rotate': rotation,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  }
}

function nameLayer(
  id: string,
  kinds: readonly string[],
  font: string,
  size: ZoomStops,
  theme: MapTheme,
): LayerSpecification {
  return {
    id,
    type: 'symbol',
    source: mapSourceId,
    'source-layer': 'street_labels',
    minzoom: firstZoomOf(size),
    filter: kindIn(kinds),
    layout: {
      'symbol-placement': 'line',
      'text-field': ['get', 'name'],
      'text-font': [font],
      'text-size': byZoom(size),
    },
    paint: {
      'text-color': colourOf(label, theme),
      'text-halo-color': colourOf(halo, theme),
      'text-halo-width': nameHaloPixels,
    },
  }
}

export interface OneWayArrow {
  colour: string
  sizePixels: number
  strokePixels: number
}

export function oneWayArrowOf(theme: MapTheme): OneWayArrow {
  return { colour: colourOf(arrow, theme), sizePixels: arrowPixels, strokePixels: Math.max(1.4, arrowPixels / 5.5) }
}

export function mapStyleOf(theme: MapTheme, origin: string): StyleSpecification {
  const lane = drawingOf(StreetClass.Lane)

  return {
    version: 8,
    glyphs: `${origin}/map-glyphs/{fontstack}/{range}.pbf`,
    sources: { [mapSourceId]: mapSourceOf(origin) },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': colourOf(land, theme) } },
      {
        id: 'green',
        type: 'fill',
        source: mapSourceId,
        'source-layer': 'land',
        minzoom: mapLibreZoomOfDesignerZoom(greenFromZoom),
        filter: kindIn(greenKinds),
        paint: { 'fill-color': colourOf(green, theme) },
      },
      {
        id: 'water',
        type: 'fill',
        source: mapSourceId,
        'source-layer': 'water_polygons',
        paint: { 'fill-color': colourOf(water, theme) },
      },
      {
        id: 'water-lines',
        type: 'line',
        source: mapSourceId,
        'source-layer': 'water_lines',
        filter: notInTunnel,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': colourOf(water, theme), 'line-width': byZoom(waterLineWidth) },
      },
      {
        id: 'buildings',
        type: 'fill',
        source: mapSourceId,
        'source-layer': 'buildings',
        minzoom: firstZoomOf(buildingOpacity),
        paint: { 'fill-color': colourOf(building, theme), 'fill-opacity': byZoom(buildingOpacity) },
      },
      {
        id: 'squares',
        type: 'fill',
        source: mapSourceId,
        'source-layer': 'street_polygons',
        minzoom: firstZoomOf(lane.width),
        filter: ['all', kindIn(lane.kinds), notInTunnel],
        paint: { 'fill-color': colourOf(lane.fill, theme) },
      },
      ...streetLayers(theme),
      {
        id: 'path',
        type: 'line',
        source: mapSourceId,
        'source-layer': 'streets',
        minzoom: firstZoomOf(pathWidth),
        filter: ['all', kindIn(pathKinds), notInTunnel],
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': colourOf(path, theme), 'line-width': byZoom(pathWidth), 'line-dasharray': [2.5, 2.5] },
      },
      {
        id: 'rail',
        type: 'line',
        source: mapSourceId,
        'source-layer': 'streets',
        minzoom: firstZoomOf(railWidth),
        filter: ['all', kindIn(railKinds), ['!', ['has', 'service']], notInTunnel],
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': colourOf(rail, theme),
          'line-width': byZoom(railWidth.map(([zoom, width]) => [zoom, width + railOverWidthPixels])),
        },
      },
      {
        id: 'rail-dash',
        type: 'line',
        source: mapSourceId,
        'source-layer': 'streets',
        minzoom: firstZoomOf(railWidth),
        filter: ['all', kindIn(railKinds), ['!', ['has', 'service']], notInTunnel],
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': colourOf(land, theme),
          'line-width': byZoom(
            railWidth.map(([zoom, width]) => [zoom, Math.max(railDashSmallestPixels, width - railDashNarrowerPixels)]),
          ),
          'line-dasharray': [4, 4],
        },
      },
      arrowLayer('one-way', 'oneway', 0),
      arrowLayer('one-way-reversed', 'oneway_reverse', 180),
      nameLayer(
        'name-street',
        [...drawingOf(StreetClass.Street).kinds, ...lane.kinds],
        'Noto Sans Regular',
        streetNameSize,
        theme,
      ),
      nameLayer(
        'name-main',
        [...drawingOf(StreetClass.Motorway).kinds, ...drawingOf(StreetClass.Main).kinds],
        'Noto Sans Medium',
        mainNameSize,
        theme,
      ),
    ],
  }
}
