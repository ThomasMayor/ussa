import { ApiErrorCode, BoardScreenState } from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import { ApiOutcome, createApiClient } from '../../src/api/api-client.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const box = { south: 46.2, west: 6.135, north: 46.21, east: 6.15 }
const stops = [
  {
    id: 'ch:1:sloid:87387',
    name: 'Genève, Bel-Air',
    latitude: 46.2047,
    longitude: 6.143,
    modes: ['Bus', 'Tram'],
    platforms: [{ designation: 'A', latitude: 46.20462, longitude: 6.14275 }],
  },
]

type FetchFunction = typeof fetch

function answering(body: unknown, status = 200) {
  return vi.fn<FetchFunction>(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })),
  )
}

describe('the stops of a map area (T060, contract map-api: POST /v1/map-stops)', () => {
  it('posts the box alone, with the access token, and reads the stops with their platforms', async () => {
    const fetchFunction = answering({ stops })
    const client = createApiClient({ fetch: fetchFunction, accessToken: () => accessToken })

    const result = await client.mapStops({ ...box, ...{ zoom: 15 } })

    expect(result).toEqual({ outcome: ApiOutcome.Ok, value: { stops } })
    expect(fetchFunction).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFunction.mock.calls[0] ?? []
    expect(url).toBe('/v1/map-stops')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe(JSON.stringify(box))
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${accessToken}`)
  })

  it('refuses an answer that is not a list of map stops', async () => {
    const client = createApiClient({
      fetch: answering({ stops: [{ id: 'x' }] }),
      accessToken: () => accessToken,
    })

    expect(await client.mapStops(box)).toEqual({ outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError })
  })

  it('reports the stop list still loading as a failure, never as an empty area', async () => {
    const client = createApiClient({
      fetch: answering({ error: { code: ApiErrorCode.StopIndexUnavailable, message: 'Loading' } }, 503),
      accessToken: () => accessToken,
    })

    expect(await client.mapStops(box)).toMatchObject({
      outcome: ApiOutcome.Failed,
      code: ApiErrorCode.StopIndexUnavailable,
    })
  })

  it('gives the access token the map pieces are asked with, as it is at that moment', () => {
    const stored: { token: string | undefined } = { token: undefined }
    const client = createApiClient({ fetch: answering({}), accessToken: () => stored.token })

    expect(client.accessToken()).toBeUndefined()
    stored.token = accessToken
    expect(client.accessToken()).toBe(accessToken)
  })
})
