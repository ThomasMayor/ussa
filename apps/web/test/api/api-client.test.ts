import {
  ApiErrorCode,
  BoardScreenState,
  type NearbyRequest,
  SearchRadius,
  TransportMode,
  never,
} from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import { ApiOutcome, type ApiResult, createApiClient } from '../../src/api/api-client.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const request: NearbyRequest = {
  latitude: 46.2047,
  longitude: 6.143,
  radiusMeters: SearchRadius.Nearby,
  maxStops: 6,
  hiddenModes: [TransportMode.Boat],
}
const board = {
  generatedAt: '2026-11-19T07:42:10.512+01:00',
  stops: [
    {
      id: 'ch:1:sloid:87387',
      name: 'Genève, Bel-Air',
      latitude: 46.2047,
      longitude: 6.143,
      modes: ['Bus', 'Tram'],
      distanceMeters: 12,
      walkingDistanceMeters: 20,
    },
  ],
  departures: [],
  hiddenModes: ['Boat'],
}

type FetchFunction = typeof fetch

function answering(body: unknown, status = 200) {
  return vi.fn<FetchFunction>(() =>
    Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  )
}

function client(fetchFunction: FetchFunction, { token }: { token: string | undefined } = { token: accessToken }) {
  return createApiClient({ fetch: fetchFunction, accessToken: () => token })
}

function failureOf<Value>(result: ApiResult<Value>) {
  switch (result.outcome) {
    case ApiOutcome.Ok:
      throw new Error('Expected a failure')
    case ApiOutcome.Failed:
      return result
    default:
      return never(result)
  }
}

describe('api client request (FR-004, FR-032, research R3)', () => {
  it('posts the position in the body to /v1/nearby with the bearer token', async () => {
    const fetchFunction = answering(board)
    await client(fetchFunction).nearby(request)

    const [url, init] = fetchFunction.mock.calls[0] ?? []
    expect(url).toBe('/v1/nearby')
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${accessToken}`)
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '')).toEqual(request)
  })

  it('passes the cancellation on: aborting the signal of the caller aborts the request under way', async () => {
    const fetchFunction = vi.fn<FetchFunction>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'))
          })
        }),
    )
    const controller = new AbortController()
    const pending = client(fetchFunction).nearby(request, controller.signal)
    const sent = fetchFunction.mock.calls[0]?.[1]?.signal

    expect(sent?.aborted).toBe(false)
    controller.abort()
    expect(sent?.aborted).toBe(true)
    await expect(pending).rejects.toThrow('aborted')
  })

  it('lets go of the caller signal once the request is answered', async () => {
    const fetchFunction = answering(board)
    const controller = new AbortController()
    await client(fetchFunction).nearby(request, controller.signal)
    const sent = fetchFunction.mock.calls[0]?.[1]?.signal

    controller.abort()
    expect(sent?.aborted).toBe(false)
  })

  it('sends an already aborted request when the caller signal is aborted before the call', async () => {
    const fetchFunction = vi.fn<FetchFunction>((_url, init) =>
      init?.signal?.aborted === true
        ? Promise.reject(new DOMException('aborted', 'AbortError'))
        : Promise.resolve(new Response(JSON.stringify(board))),
    )
    const controller = new AbortController()
    controller.abort()

    await expect(client(fetchFunction).nearby(request, controller.signal)).rejects.toThrow('aborted')
  })

  it('answers NotActivated without calling the server when there is no token', async () => {
    const fetchFunction = answering(board)
    expect(failureOf(await client(fetchFunction, { token: undefined }).nearby(request)).state).toBe(
      BoardScreenState.NotActivated,
    )
    expect(fetchFunction).not.toHaveBeenCalled()
  })
})

describe('api client responses (contracts/http-api.md)', () => {
  it('returns the validated board', async () => {
    expect(await client(answering(board)).nearby(request)).toEqual({ outcome: ApiOutcome.Ok, value: board })
  })

  it('reports a board that does not match the contract as a problem of our server', async () => {
    const result = failureOf(await client(answering({ ...board, stops: 'none' })).nearby(request))
    expect(result.state).toBe(BoardScreenState.ServerError)
  })

  it.each([
    [ApiErrorCode.Unauthorized, 401, BoardScreenState.NotActivated],
    [ApiErrorCode.ProviderUnavailable, 502, BoardScreenState.ProviderUnavailable],
    [ApiErrorCode.StopIndexUnavailable, 503, BoardScreenState.ServerError],
    [ApiErrorCode.MapUnavailable, 503, BoardScreenState.ServerError],
    [ApiErrorCode.InvalidRequest, 400, BoardScreenState.ServerError],
    [ApiErrorCode.ServerError, 500, BoardScreenState.ServerError],
  ])('maps the error code %s to the screen state %s', async (code, status, state) => {
    const result = failureOf(await client(answering({ error: { code, message: 'details' } }, status)).nearby(request))
    expect(result).toEqual({ outcome: ApiOutcome.Failed, state, code })
  })

  it('maps QuotaReached to its screen state with the retry time', async () => {
    const body = { error: { code: ApiErrorCode.QuotaReached, message: 'guard', retryAfterSeconds: 42 } }
    expect(failureOf(await client(answering(body, 503)).nearby(request))).toEqual({
      outcome: ApiOutcome.Failed,
      state: BoardScreenState.QuotaReached,
      code: ApiErrorCode.QuotaReached,
      retryAfterSeconds: 42,
    })
  })

  it.each([
    [401, BoardScreenState.NotActivated],
    [502, BoardScreenState.ServerError],
    [504, BoardScreenState.ServerError],
  ])('maps an answer %i outside the contract, as from a proxy, to %s', async (status, state) => {
    expect(failureOf(await client(answering('<html>Bad gateway</html>', status)).nearby(request)).state).toBe(state)
  })

  it('reports a 200 answer that is not JSON as a problem of our server', async () => {
    expect(failureOf(await client(answering('<html>maintenance</html>')).nearby(request)).state).toBe(
      BoardScreenState.ServerError,
    )
  })

  it('reports a connection lost while the board downloads as Offline (review cycle 5)', async () => {
    const brokenBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"generatedAt":'))
        controller.error(new TypeError('network error'))
      },
    })
    const fetchFunction = vi.fn<FetchFunction>(() => Promise.resolve(new Response(brokenBody, { status: 200 })))
    expect(failureOf(await client(fetchFunction).nearby(request)).state).toBe(BoardScreenState.Offline)
  })

  it('lets a cancellation during the download through', async () => {
    const controller = new AbortController()
    const abortedBody = new ReadableStream<Uint8Array>({
      start(stream) {
        controller.abort()
        stream.error(new DOMException('aborted', 'AbortError'))
      },
    })
    const fetchFunction = vi.fn<FetchFunction>(() => Promise.resolve(new Response(abortedBody, { status: 200 })))
    await expect(client(fetchFunction).nearby(request, controller.signal)).rejects.toThrow('aborted')
  })

  it('reports a network failure as Offline', async () => {
    const fetchFunction = vi.fn<FetchFunction>(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(failureOf(await client(fetchFunction).nearby(request)).state).toBe(BoardScreenState.Offline)
  })

  it('lets a cancellation through, so the query library can drop it', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchFunction = vi.fn<FetchFunction>(() => Promise.reject(new DOMException('aborted', 'AbortError')))
    await expect(client(fetchFunction).nearby(request, controller.signal)).rejects.toThrow('aborted')
  })
})

const plainpalaisStop = {
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  latitude: 46.198,
  longitude: 6.1428,
  modes: ['Bus', 'Tram'],
}

describe('api client stop search (contracts/http-api.md, FR-027, spec session 2026-11-28)', () => {
  function sentBody(fetchFunction: ReturnType<typeof answering>): unknown {
    const init = fetchFunction.mock.calls[0]?.[1]
    return JSON.parse(typeof init?.body === 'string' ? init.body : '')
  }

  it('posts the text and the position in the body to /v1/stops/search, never in the URL', async () => {
    const fetchFunction = answering({ stops: [plainpalaisStop] })
    const result = await client(fetchFunction).searchStops('Genève plainp', { latitude: 46.2047, longitude: 6.143 })

    const [url, init] = fetchFunction.mock.calls[0] ?? []
    expect(url).toBe('/v1/stops/search')
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${accessToken}`)
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(sentBody(fetchFunction)).toEqual({ q: 'Genève plainp', position: { latitude: 46.2047, longitude: 6.143 } })
    expect(result).toEqual({ outcome: ApiOutcome.Ok, value: { stops: [plainpalaisStop] } })
  })

  it('sends only the coordinates of a fix, never its accuracy nor the time it was observed', async () => {
    const fetchFunction = answering({ stops: [] })
    const fix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12, observedAt: 1_795_000_000_000 }
    await client(fetchFunction).searchStops('plainp', fix)
    expect(sentBody(fetchFunction)).toEqual({ q: 'plainp', position: { latitude: 46.2047, longitude: 6.143 } })
  })

  it('sends the text alone when no position is known', async () => {
    const fetchFunction = answering({ stops: [] })
    await client(fetchFunction).searchStops('plainp', undefined)
    expect(sentBody(fetchFunction)).toEqual({ q: 'plainp' })
  })

  it('reports a search answer that does not match the contract as a problem of our server', async () => {
    const result = await client(answering({ stops: [{ id: 'nope' }] })).searchStops('plainp', undefined)
    expect(failureOf(result).state).toBe(BoardScreenState.ServerError)
  })
})

describe('api client stop board (contracts/http-api.md, AS-7.3)', () => {
  const stopBoard = { generatedAt: board.generatedAt, stops: [plainpalaisStop], departures: [], hiddenModes: [] }

  it('asks the departures of the stop, its id escaped in the path', async () => {
    const fetchFunction = answering(stopBoard)
    const result = await client(fetchFunction).stopBoard('ch:1:sloid:87907')

    const [url, init] = fetchFunction.mock.calls[0] ?? []
    expect(url).toBe('/v1/stops/ch%3A1%3Asloid%3A87907/departures')
    expect(init?.method).toBe('GET')
    expect(result).toEqual({ outcome: ApiOutcome.Ok, value: stopBoard })
  })

  it('says a stop that is no longer in the stop list is not found (owner decision, review cycle 12)', async () => {
    const result = await client(
      answering({ error: { code: 'InvalidRequest', message: 'Unknown stop' } }, 404),
    ).stopBoard('ch:1:sloid:99999')
    expect(failureOf(result)).toMatchObject({
      state: BoardScreenState.StopNotFound,
      code: ApiErrorCode.InvalidRequest,
    })
  })

  it('keeps an invalid request that is not a 404 as a problem of our server', async () => {
    const result = await client(
      answering({ error: { code: 'InvalidRequest', message: 'Invalid stop request' } }, 400),
    ).stopBoard('ch:1:sloid:87907')
    expect(failureOf(result).state).toBe(BoardScreenState.ServerError)
  })

  it('answers NotActivated without calling the server when there is no token', async () => {
    const fetchFunction = answering(stopBoard)
    const result = await client(fetchFunction, { token: undefined }).stopBoard('ch:1:sloid:87907')
    expect(failureOf(result).state).toBe(BoardScreenState.NotActivated)
    expect(fetchFunction).not.toHaveBeenCalled()
  })
})
