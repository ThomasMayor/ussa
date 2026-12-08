import { BoardScreenState, never, SearchRadius } from '@nearby-departures/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiOutcome, type ApiResult, createApiClient, requestDeadlineMilliseconds } from '../../src/api/api-client.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const request = {
  latitude: 46.2047,
  longitude: 6.143,
  radiusMeters: SearchRadius.Nearby,
  maxStops: 6,
  hiddenModes: [],
}
const board = { generatedAt: '2026-11-19T07:42:10.512+01:00', stops: [], departures: [], hiddenModes: [] }

type FetchFunction = typeof fetch

function client(fetchFunction: FetchFunction) {
  return createApiClient({ fetch: fetchFunction, accessToken: () => accessToken })
}

function neverAnswering() {
  return vi.fn<FetchFunction>(() => new Promise<Response>(() => undefined))
}

function stateOf<Value>(result: ApiResult<Value> | undefined): BoardScreenState | undefined {
  if (result === undefined) {
    return undefined
  }

  switch (result.outcome) {
    case ApiOutcome.Ok:
      return undefined
    case ApiOutcome.Failed:
      return result.state
    default:
      return never(result)
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('api client request deadline (FR-023, spec session 2026-11-28: 10 s)', () => {
  it('is 10 s', () => {
    expect(requestDeadlineMilliseconds).toBe(10_000)
  })

  it('gives up on a request without an answer after 10 s, as a network failure, and aborts it', async () => {
    const fetchFunction = neverAnswering()
    let result: ApiResult<unknown> | undefined
    void client(fetchFunction)
      .nearby(request)
      .then((answer) => {
        result = answer
      })

    await vi.advanceTimersByTimeAsync(requestDeadlineMilliseconds - 1)
    expect(result).toBeUndefined()
    expect(fetchFunction.mock.calls[0]?.[1]?.signal?.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    expect(stateOf(result)).toBe(BoardScreenState.Offline)
    expect(fetchFunction.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
  })

  it('aborts the request at the deadline also when the caller gave its own signal, without aborting the caller', async () => {
    const caller = new AbortController()
    const fetchFunction = neverAnswering()
    let result: ApiResult<unknown> | undefined
    void client(fetchFunction)
      .nearby(request, caller.signal)
      .then((answer) => {
        result = answer
      })

    await vi.advanceTimersByTimeAsync(requestDeadlineMilliseconds)
    expect(stateOf(result)).toBe(BoardScreenState.Offline)
    expect(fetchFunction.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
    expect(caller.signal.aborted).toBe(false)
  })

  it('gives up on an answer whose body never ends', async () => {
    const endless = new ReadableStream<Uint8Array>({ start: () => undefined })
    const fetchFunction = vi.fn<FetchFunction>(() => Promise.resolve(new Response(endless, { status: 200 })))
    let result: ApiResult<unknown> | undefined
    void client(fetchFunction)
      .searchStops('plainp', undefined)
      .then((answer) => {
        result = answer
      })

    await vi.advanceTimersByTimeAsync(requestDeadlineMilliseconds)
    expect(stateOf(result)).toBe(BoardScreenState.Offline)
  })

  it('keeps an answer that comes before the deadline, and leaves no timer behind', async () => {
    const fetchFunction = vi.fn<FetchFunction>(
      () =>
        new Promise<Response>((resolve) => {
          setTimeout(() => {
            resolve(new Response(JSON.stringify(board), { status: 200 }))
          }, requestDeadlineMilliseconds - 1)
        }),
    )
    let result: ApiResult<unknown> | undefined
    void client(fetchFunction)
      .nearby(request)
      .then((answer) => {
        result = answer
      })

    await vi.advanceTimersByTimeAsync(requestDeadlineMilliseconds - 1)
    expect(result?.outcome).toBe(ApiOutcome.Ok)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('still lets the caller cancel: the request throws instead of turning Offline', async () => {
    const controller = new AbortController()
    const fetchFunction = vi.fn<FetchFunction>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'))
          })
        }),
    )
    const pending = client(fetchFunction).nearby(request, controller.signal)
    controller.abort()

    await expect(pending).rejects.toThrow('aborted')
    expect(vi.getTimerCount()).toBe(0)
  })
})
