import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ApiErrorCode, never } from '@nearby-departures/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createOjpClient, OjpCallOutcome, type OjpCallResult } from '../src/ojp-client.ts'
import { firstPageAt } from '../src/stop-event-request.ts'

const fixturesDirectory = join(import.meta.dirname, 'fixtures')
const belAirResponse = readFileSync(
  join(fixturesDirectory, 'stop-events__bel-air-250__2026-11-19T073156.response.xml'),
  'utf8',
)
const providerErrorResponse = readFileSync(join(fixturesDirectory, 'derived', 'provider-error.response.xml'), 'utf8')
const malformedResponse = readFileSync(join(fixturesDirectory, 'derived', 'malformed.response.xml'), 'utf8')
const emptyStopResponse = readFileSync(join(fixturesDirectory, 'derived', 'empty-stop.response.xml'), 'utf8')

const recordedQuotaHeaders = {
  'x-quota-limit': '20000',
  'x-quota-remaining': '19980',
  'x-quota-reset': '1795114033',
  'x-ratelimit-limit': '50',
  'x-ratelimit-remaining': '49',
  'x-ratelimit-reset': '1795069917',
}

const apiKey = 'test-key-never-sent-anywhere'
const belAir = { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air' }
const now = Date.parse('2026-11-19T06:31:56.857Z')

type FetchFunction = typeof fetch

function respondingWith(body: string, status = 200, headers: Record<string, string> = recordedQuotaHeaders) {
  return vi.fn<FetchFunction>(() => Promise.resolve(new Response(body, { status, headers })))
}

function clientWith(fetchFunction: FetchFunction) {
  return createOjpClient({ apiKey, fetch: fetchFunction })
}

function failureCodeOf(result: OjpCallResult): ApiErrorCode {
  switch (result.outcome) {
    case OjpCallOutcome.Departures:
      throw new Error(`Expected a failure, got ${String(result.departures.length)} departures`)
    case OjpCallOutcome.Failed:
      expect(result.detail).not.toContain(apiKey)
      return result.code
    default:
      return never(result)
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createOjpClient request', () => {
  it('posts the stop event request to the OJP 2.0 endpoint with the bearer key and the headers OJP asks for', async () => {
    const fetchFunction = respondingWith(belAirResponse)
    await clientWith(fetchFunction).stopDepartures({ stop: belAir, now, page: firstPageAt(now) })

    expect(fetchFunction).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFunction.mock.calls[0] ?? []
    expect(url).toBe('https://api.opentransportdata.swiss/ojp20')
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('authorization')).toBe(`Bearer ${apiKey}`)
    expect(new Headers(init?.headers).get('content-type')).toBe('application/xml')
    expect(new Headers(init?.headers).get('user-agent')).toBe('nearby-departures')
    expect(init?.body).toEqual(expect.stringContaining('<StopPlaceRef>ch:1:sloid:87387</StopPlaceRef>'))
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    expect(init?.redirect).toBe('error')
  })
})

describe('createOjpClient success', () => {
  it('returns the parsed departures and the provider quota headers', async () => {
    const result = await clientWith(respondingWith(belAirResponse)).stopDepartures({
      stop: belAir,
      now,
      page: firstPageAt(now),
    })

    expect(result.outcome).toBe(OjpCallOutcome.Departures)
    expect(result.quota).toEqual({
      rateLimitLimit: 50,
      rateLimitRemaining: 49,
      rateLimitResetAt: 1_795_069_917_000,
      quotaLimit: 20_000,
      quotaRemaining: 19_980,
      quotaResetAt: 1_795_114_033_000,
    })
    if (result.outcome === OjpCallOutcome.Departures) {
      expect(result.departures).toHaveLength(250)
      const timetabledTimes = [...belAirResponse.matchAll(/<ServiceDeparture>\s*<TimetabledTime>([^<]+)</g)].map(
        (match) => Date.parse(match[1] ?? ''),
      )
      expect(result.coverage).toEqual({ resultCount: 250, latestTimetabledAt: Math.max(...timetabledTimes) })
    }
  })

  it('returns no departures for a stop without departures', async () => {
    const result = await clientWith(respondingWith(emptyStopResponse)).stopDepartures({
      stop: belAir,
      now,
      page: firstPageAt(now),
    })
    expect(result).toMatchObject({ outcome: OjpCallOutcome.Departures, departures: [] })
  })

  it('leaves out the quota headers that are absent or not numbers', async () => {
    const headers = { 'x-quota-remaining': 'many', 'x-ratelimit-remaining': '12' }
    const result = await clientWith(respondingWith(belAirResponse, 200, headers)).stopDepartures({
      stop: belAir,
      now,
      page: firstPageAt(now),
    })
    expect(result.quota).toEqual({ rateLimitRemaining: 12 })
  })
})

describe('createOjpClient failures map to ProviderUnavailable (research R7)', () => {
  it.each([400, 401, 404, 500, 502, 503, 504])('maps HTTP %i', async (status) => {
    const result = await clientWith(respondingWith('error', status)).stopDepartures({
      stop: belAir,
      now,
      page: firstPageAt(now),
    })
    expect(failureCodeOf(result)).toBe(ApiErrorCode.ProviderUnavailable)
  })

  it('maps a network failure', async () => {
    const fetchFunction = vi.fn<FetchFunction>(() => Promise.reject(new TypeError('fetch failed')))
    expect(
      failureCodeOf(await clientWith(fetchFunction).stopDepartures({ stop: belAir, now, page: firstPageAt(now) })),
    ).toBe(ApiErrorCode.ProviderUnavailable)
  })

  it('maps malformed XML', async () => {
    const result = await clientWith(respondingWith(malformedResponse)).stopDepartures({
      stop: belAir,
      now,
      page: firstPageAt(now),
    })
    expect(failureCodeOf(result)).toBe(ApiErrorCode.ProviderUnavailable)
  })

  it('maps a provider error condition', async () => {
    const result = await clientWith(respondingWith(providerErrorResponse)).stopDepartures({
      stop: belAir,
      now,
      page: firstPageAt(now),
    })
    expect(failureCodeOf(result)).toBe(ApiErrorCode.ProviderUnavailable)
  })

  it('gives up after 5 s and aborts the call', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    const neverAnswering = vi.fn<FetchFunction>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          signal = init?.signal ?? undefined
          signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'))
          })
        }),
    )
    const pending = clientWith(neverAnswering).stopDepartures({ stop: belAir, now, page: firstPageAt(now) })

    await vi.advanceTimersByTimeAsync(4999)
    expect(signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(signal?.aborted).toBe(true)
    expect(failureCodeOf(await pending)).toBe(ApiErrorCode.ProviderUnavailable)
  })

  it('gives up after 5 s when the body stalls, and keeps the quota headers already received', async () => {
    vi.useFakeTimers()
    const stallingBody = vi.fn<FetchFunction>((_url, init) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('aborted', 'AbortError'))
          })
        },
      })
      return Promise.resolve(new Response(body, { status: 200, headers: recordedQuotaHeaders }))
    })
    const pending = clientWith(stallingBody).stopDepartures({ stop: belAir, now, page: firstPageAt(now) })

    await vi.advanceTimersByTimeAsync(5000)
    const result = await pending
    expect(failureCodeOf(result)).toBe(ApiErrorCode.ProviderUnavailable)
    expect(result.quota.quotaRemaining).toBe(19_980)
  })

  it('releases the body of a failed response', async () => {
    const cancel = vi.fn<() => void>()
    const body = new ReadableStream<Uint8Array>({ cancel })
    const fetchFunction = vi.fn<FetchFunction>(() =>
      Promise.resolve(new Response(body, { status: 502, headers: recordedQuotaHeaders })),
    )
    await clientWith(fetchFunction).stopDepartures({ stop: belAir, now, page: firstPageAt(now) })
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it('keeps the quota headers of a failed response', async () => {
    const result = await clientWith(respondingWith('error', 502)).stopDepartures({
      stop: belAir,
      now,
      page: firstPageAt(now),
    })
    expect(result.quota.quotaRemaining).toBe(19_980)
  })
})

describe('createOjpClient provider refusals map to QuotaReached (research R7)', () => {
  it.each([429, 403])('maps HTTP %i', async (status) => {
    const result = await clientWith(respondingWith('refused', status)).stopDepartures({
      stop: belAir,
      now,
      page: firstPageAt(now),
    })
    expect(failureCodeOf(result)).toBe(ApiErrorCode.QuotaReached)
  })

  it.each([
    ['x-quota-remaining', '0'],
    ['x-ratelimit-remaining', '0'],
  ])('maps a failed response with %s at %s', async (header, value) => {
    const headers = { ...recordedQuotaHeaders, [header]: value }
    const result = await clientWith(respondingWith('refused', 500, headers)).stopDepartures({
      stop: belAir,
      now,
      page: firstPageAt(now),
    })
    expect(failureCodeOf(result)).toBe(ApiErrorCode.QuotaReached)
  })
})
