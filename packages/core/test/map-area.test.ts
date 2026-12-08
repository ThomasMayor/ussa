import { describe, expect, it } from 'vitest'
import { distanceMeters } from '../src/geo.ts'
import {
  type MapBox,
  boxAround,
  boxInCoveredArea,
  designerZoomOffset,
  genevaCentre,
  isMapStopsBoxAllowed,
  mapClosestViewMeters,
  mapCoveredArea,
  mapLibreZoomOfDesignerZoom,
  mapLibreZoomOfView,
  mapMinimumZoom,
  mapOpeningViewMeters,
  mapStopsViewMeters,
  maximumMapStops,
  maximumMapStopsBox,
  maximumMapTileZoom,
  minimumMapTileZoom,
  tileTouchesCoveredArea,
} from '../src/map-area.ts'

const panelWidthPixels = 412
const paris = { latitude: 48.8566, longitude: 2.3522 }

function tileOf(point: { latitude: number; longitude: number }, zoom: number): { x: number; y: number } {
  const tiles = 2 ** zoom
  const latitudeRadians = (point.latitude * Math.PI) / 180

  return {
    x: Math.floor(((point.longitude + 180) / 360) * tiles),
    y: Math.floor(((1 - Math.asinh(Math.tan(latitudeRadians)) / Math.PI) / 2) * tiles),
  }
}

function metersAcross(zoom: number, latitude: number): number {
  const metersPerPixel = (40_075_016.686 * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom)

  return metersPerPixel * panelWidthPixels
}

describe('the map constants of data-model.md', () => {
  it('names the tile zooms, the views, the box limits and the centre of Geneva', () => {
    expect(minimumMapTileZoom).toBe(9)
    expect(maximumMapTileZoom).toBe(14)
    expect(mapStopsViewMeters).toBe(1200)
    expect(mapOpeningViewMeters).toBe(600)
    expect(mapClosestViewMeters).toBe(150)
    expect(mapMinimumZoom).toBe(9)
    expect(designerZoomOffset).toBe(0.81)
    expect(maximumMapStopsBox).toEqual({ latitude: 0.06, longitude: 0.09 })
    expect(maximumMapStops).toBe(500)
    expect(genevaCentre).toEqual({ latitude: 46.2044, longitude: 6.1432 })
  })
})

describe('tileTouchesCoveredArea (contract map-api: z from 9 to 14, the tile touching the covered area)', () => {
  it.each([9, 10, 11, 12, 13, 14])('takes the tile of Geneva at zoom %i', (zoom) => {
    const { x, y } = tileOf(genevaCentre, zoom)

    expect(tileTouchesCoveredArea(zoom, x, y)).toBe(true)
  })

  it.each([0, 8, 15, 22])('refuses zoom %i, even for the tile of Geneva', (zoom) => {
    const { x, y } = tileOf(genevaCentre, zoom)

    expect(tileTouchesCoveredArea(zoom, x, y)).toBe(false)
  })

  it('refuses a tile far outside the area', () => {
    const { x, y } = tileOf(paris, 14)

    expect(tileTouchesCoveredArea(14, x, y)).toBe(false)
    expect(tileTouchesCoveredArea(9, tileOf(paris, 9).x, tileOf(paris, 9).y)).toBe(false)
  })

  it.each([9, 12, 14])(
    'takes the tile that holds each edge of the area and refuses the next one out, at zoom %i',
    (zoom) => {
      const west = tileOf({ latitude: 46.2, longitude: mapCoveredArea.west }, zoom)
      const east = tileOf({ latitude: 46.2, longitude: mapCoveredArea.east }, zoom)
      const north = tileOf({ latitude: mapCoveredArea.north, longitude: 6.14 }, zoom)
      const south = tileOf({ latitude: mapCoveredArea.south, longitude: 6.14 }, zoom)

      expect(tileTouchesCoveredArea(zoom, west.x, west.y)).toBe(true)
      expect(tileTouchesCoveredArea(zoom, west.x - 1, west.y)).toBe(false)
      expect(tileTouchesCoveredArea(zoom, east.x, east.y)).toBe(true)
      expect(tileTouchesCoveredArea(zoom, east.x + 1, east.y)).toBe(false)
      expect(tileTouchesCoveredArea(zoom, north.x, north.y)).toBe(true)
      expect(tileTouchesCoveredArea(zoom, north.x, north.y - 1)).toBe(false)
      expect(tileTouchesCoveredArea(zoom, south.x, south.y)).toBe(true)
      expect(tileTouchesCoveredArea(zoom, south.x, south.y + 1)).toBe(false)
    },
  )

  it('refuses numbers that name no tile', () => {
    const { x, y } = tileOf(genevaCentre, 14)

    expect(tileTouchesCoveredArea(14.5, x, y)).toBe(false)
    expect(tileTouchesCoveredArea(13.5, tileOf(genevaCentre, 13.5).x, tileOf(genevaCentre, 13.5).y)).toBe(false)
    expect(tileTouchesCoveredArea(14, x + 0.5, y)).toBe(false)
    expect(tileTouchesCoveredArea(14, x, y + 0.5)).toBe(false)
    expect(tileTouchesCoveredArea(14, -1, y)).toBe(false)
    expect(tileTouchesCoveredArea(14, x, -1)).toBe(false)
    expect(tileTouchesCoveredArea(14, 2 ** 14, y)).toBe(false)
    expect(tileTouchesCoveredArea(14, x, 2 ** 14)).toBe(false)
    expect(tileTouchesCoveredArea(Number.NaN, x, y)).toBe(false)
    expect(tileTouchesCoveredArea(14, Number.POSITIVE_INFINITY, y)).toBe(false)
  })
})

describe('boxAround (research R10: the box of ±1,000 m of the default name)', () => {
  const box = boxAround(genevaCentre, 1000)

  it('reaches the given distance to the north, the south, the east and the west of the point', () => {
    const { latitude, longitude } = genevaCentre

    expect(distanceMeters(genevaCentre, { latitude: box.north, longitude })).toBeCloseTo(1000, 0)
    expect(distanceMeters(genevaCentre, { latitude: box.south, longitude })).toBeCloseTo(1000, 0)
    expect(distanceMeters(genevaCentre, { latitude, longitude: box.east })).toBeCloseTo(1000, 0)
    expect(distanceMeters(genevaCentre, { latitude, longitude: box.west })).toBeCloseTo(1000, 0)
    expect(box.south).toBeLessThan(latitude)
    expect(box.north).toBeGreaterThan(latitude)
    expect(box.west).toBeLessThan(longitude)
    expect(box.east).toBeGreaterThan(longitude)
  })

  it('is a box the map stops route allows, with room to spare', () => {
    expect(isMapStopsBoxAllowed(box)).toBe(true)
    expect(box.north - box.south).toBeLessThan(maximumMapStopsBox.latitude / 3)
    expect(box.east - box.west).toBeLessThan(maximumMapStopsBox.longitude / 3)
  })

  it('grows with the distance', () => {
    const wider = boxAround(genevaCentre, 2000)

    expect(wider.north - wider.south).toBeCloseTo(2 * (box.north - box.south), 9)
    expect(wider.east - wider.west).toBeCloseTo(2 * (box.east - box.west), 9)
  })
})

describe('boxInCoveredArea (a place or a view beside the edge of the area)', () => {
  it('leaves a box inside the area as it is', () => {
    const box = boxAround(genevaCentre, 1000)

    expect(boxInCoveredArea(box)).toEqual(box)
  })

  it('cuts a box at the edges of the area, so that the route allows it', () => {
    const besideTheSouthEdge = boxAround({ latitude: 45.755, longitude: 8.9 }, 1000)
    const besideTheNorthEastCorner = boxAround({ latitude: 47.849, longitude: 10.549 }, 1000)
    const besideTheWestEdge = boxAround({ latitude: 46.2, longitude: 5.751 }, 1000)

    expect(isMapStopsBoxAllowed(besideTheSouthEdge)).toBe(false)
    expect(boxInCoveredArea(besideTheSouthEdge)).toEqual({ ...besideTheSouthEdge, south: mapCoveredArea.south })
    expect(boxInCoveredArea(besideTheNorthEastCorner)).toEqual({
      ...besideTheNorthEastCorner,
      north: mapCoveredArea.north,
      east: mapCoveredArea.east,
    })
    expect(boxInCoveredArea(besideTheWestEdge)).toEqual({ ...besideTheWestEdge, west: mapCoveredArea.west })

    for (const box of [besideTheSouthEdge, besideTheNorthEastCorner, besideTheWestEdge]) {
      expect(isMapStopsBoxAllowed(boxInCoveredArea(box))).toBe(true)
    }
  })
})

describe('isMapStopsBoxAllowed (contract map-api: POST /v1/map-stops)', () => {
  const allowed: MapBox = { south: 46.201, west: 6.137, north: 46.209, east: 6.15 }

  it('takes a box of a street-level view', () => {
    expect(isMapStopsBoxAllowed(allowed)).toBe(true)
  })

  it.each([
    ['south above north', { south: 46.209, north: 46.201 }],
    ['south equal to north', { south: 46.209 }],
    ['west beyond east', { west: 6.15, east: 6.137 }],
    ['west equal to east', { west: 6.15 }],
    ['more than 0.06° of latitude', { south: 46.2, north: 46.2601 }],
    ['more than 0.09° of longitude', { west: 6.1, east: 6.1901 }],
    ['its south edge outside the covered area', { south: 45.74, north: 45.76 }],
    ['its north edge outside the covered area', { south: 47.84, north: 47.86 }],
    ['its west edge outside the covered area', { west: 5.74, east: 5.8 }],
    ['its east edge outside the covered area', { west: 10.5, east: 10.56 }],
    ['a number that is no number', { north: Number.NaN }],
  ])('refuses a box with %s', (_what, edges) => {
    expect(isMapStopsBoxAllowed({ ...allowed, ...edges })).toBe(false)
  })

  it('takes a box at the largest span', () => {
    expect(isMapStopsBoxAllowed({ south: 46.25, west: 6.25, north: 46.3, east: 6.33 })).toBe(true)
    expect(isMapStopsBoxAllowed({ south: 46, west: 6, north: 46.06, east: 6.09 })).toBe(true)
  })
})

describe('the views as ground distances (research R6, design evaluation rule 30)', () => {
  it('opens a 412 px panel on 600 m, within 5 %', () => {
    const zoom = mapLibreZoomOfView(mapOpeningViewMeters, panelWidthPixels, genevaCentre.latitude)

    expect(zoom).toBeCloseTo(15.2, 1)
    expect(metersAcross(zoom, genevaCentre.latitude) / mapOpeningViewMeters).toBeGreaterThan(0.95)
    expect(metersAcross(zoom, genevaCentre.latitude) / mapOpeningViewMeters).toBeLessThan(1.05)
  })

  it('draws the stops from about 1,200 m across and stops at about 150 m', () => {
    expect(mapLibreZoomOfView(mapStopsViewMeters, panelWidthPixels, genevaCentre.latitude)).toBeCloseTo(14.2, 1)
    expect(mapLibreZoomOfView(mapClosestViewMeters, panelWidthPixels, genevaCentre.latitude)).toBeCloseTo(17.2, 1)
  })

  it('overscales the tiles of zoom 14 by four levels at most', () => {
    const closest = mapLibreZoomOfView(mapClosestViewMeters, panelWidthPixels, genevaCentre.latitude)

    expect(closest - maximumMapTileZoom).toBeLessThanOrEqual(4)
    expect(mapMinimumZoom).toBe(minimumMapTileZoom)
  })

  it('shows the same ground on a wider panel one level closer for each doubling', () => {
    const narrow = mapLibreZoomOfView(600, 412, 46.2)
    const wide = mapLibreZoomOfView(600, 824, 46.2)

    expect(wide - narrow).toBeCloseTo(1, 9)
    expect(mapLibreZoomOfView(1200, 412, 46.2) - narrow).toBeCloseTo(-1, 9)
  })

  it('follows the latitude: the same ground is drawn closer at the equator', () => {
    expect(mapLibreZoomOfView(600, 412, 0)).toBeCloseTo(15.71, 2)
    expect(mapLibreZoomOfView(600, 412, 60)).toBeCloseTo(14.71, 2)
  })

  it("converts the delivered style's zooms, 0.81 level apart", () => {
    expect(mapLibreZoomOfDesignerZoom(16)).toBeCloseTo(15.19, 9)
    expect(mapLibreZoomOfDesignerZoom(15)).toBeCloseTo(14.19, 9)
    expect(
      Math.abs(
        mapLibreZoomOfDesignerZoom(16) -
          mapLibreZoomOfView(mapOpeningViewMeters, panelWidthPixels, genevaCentre.latitude),
      ),
    ).toBeLessThan(0.05)
  })
})
