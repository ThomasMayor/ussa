import { mapCoveredArea } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { tileOfEvent, mapOptionsOf, mapRequestOf } from '../../src/map/map-options.ts'
import { mapStyleOf, MapTheme } from '../../src/map/map-style.ts'

const origin = 'https://departs.example'
const token = 'secret-access-token'

describe('the requests of the map (T060, FR-009, research R2 and R5)', () => {
  it('carries the access token to our map pieces, and tells the browser to keep none', () => {
    expect(mapRequestOf(`${origin}/v1/map/tiles/14/8471/5815`, origin, token)).toEqual({
      url: `${origin}/v1/map/tiles/14/8471/5815`,
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
  })

  it('asks for the glyphs as for any other file of the app: no token, kept by the browser', () => {
    const url = `${origin}/map-glyphs/Noto%20Sans%20Regular/0-255.pbf`

    expect(mapRequestOf(url, origin, token)).toEqual({ url })
  })

  it('never sends the token to another origin, nor to an address that only looks like ours', () => {
    expect(mapRequestOf('https://elsewhere.example/v1/map/tiles/14/1/1', origin, token)).toEqual({
      url: 'https://elsewhere.example/v1/map/tiles/14/1/1',
    })
    expect(mapRequestOf(`${origin}.elsewhere.example/v1/map/tiles/14/1/1`, origin, token)).toEqual({
      url: `${origin}.elsewhere.example/v1/map/tiles/14/1/1`,
    })
  })

  it('still keeps a map piece out of the browser cache when no token is known', () => {
    expect(mapRequestOf(`${origin}/v1/map/tiles/14/1/1`, origin, undefined)).toEqual({
      url: `${origin}/v1/map/tiles/14/1/1`,
      cache: 'no-store',
    })
  })
})

describe('the options of the map (T060, FR-002, FR-007, FR-008, FR-021)', () => {
  const container = document.createElement('div')
  const options = mapOptionsOf({
    container,
    style: mapStyleOf(MapTheme.Light, origin),
    centre: { latitude: 46.2047, longitude: 6.143 },
    zoom: 15.2,
    closestZoom: 17.2,
    origin,
    accessToken: () => token,
  })

  it('opens where it is told, longitude first as the library reads it', () => {
    expect(options.container).toBe(container)
    expect(options.center).toEqual([6.143, 46.2047])
    expect(options.zoom).toBe(15.2)
  })

  it('stays inside the covered area, between the farthest and the closest view', () => {
    expect(options.maxBounds).toEqual([
      [mapCoveredArea.west, mapCoveredArea.south],
      [mapCoveredArea.east, mapCoveredArea.north],
    ])
    expect(options.minZoom).toBe(9)
    expect(options.maxZoom).toBe(17.2)
    expect(options.renderWorldCopies).toBe(false)
  })

  it('keeps north up: no rotation, no tilt', () => {
    expect(options.dragRotate).toBe(false)
    expect(options.pitchWithRotate).toBe(false)
    expect(options.touchPitch).toBe(false)
    expect(options.maxPitch).toBe(0)
    expect(options.bearing).toBe(0)
  })

  it('is out of the keyboard, keeps its place out of the address bar, and asks for no piece twice', () => {
    expect(options.keyboard).toBe(false)
    expect(options.hash).toBe(false)
    expect(options.refreshExpiredTiles).toBe(false)
    expect(options.attributionControl).toBe(false)
    expect(options.maplibreLogo).toBe(false)
  })

  it('moves by drag, pinch and double tap', () => {
    expect(options.dragPan).toBe(true)
    expect(options.touchZoomRotate).toBe(true)
    expect(options.doubleClickZoom).toBe(true)
    expect(options.cooperativeGestures).toBe(false)
  })

  it('signs its requests with the token read at each request', () => {
    expect(options.transformRequest?.(`${origin}/v1/map/tiles/14/1/1`)).toEqual({
      url: `${origin}/v1/map/tiles/14/1/1`,
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
  })
})

describe('a piece that failed (rule 48)', () => {
  it('is read from the error the library reports', () => {
    const event = { error: new Error('503'), tile: { tileID: { canonical: { z: 14, x: 8471, y: 5815 } } } }

    expect(tileOfEvent(event)).toEqual({ z: 14, x: 8471, y: 5815 })
  })

  it('is nothing for an error that names no piece', () => {
    expect(tileOfEvent({ error: new Error('style') })).toBeUndefined()
    expect(tileOfEvent(undefined)).toBeUndefined()
    expect(tileOfEvent({ tile: { tileID: { canonical: { z: '14', x: 1, y: 1 } } } })).toBeUndefined()
  })
})
