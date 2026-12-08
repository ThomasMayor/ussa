import { ApiErrorCode, BoardScreenState, SearchRadius } from '@nearby-departures/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccessCheck, ApiOutcome, createApiClient, requestDeadlineMilliseconds } from '../../src/api/api-client.ts'
import { newToken, tokenInUse } from '../support/access.ts'

const request = {
  latitude: 46.2047,
  longitude: 6.143,
  radiusMeters: SearchRadius.Nearby,
  maxStops: 6,
  hiddenModes: [],
}
const board = { generatedAt: '2026-11-19T07:42:10.512+01:00', stops: [], departures: [], hiddenModes: [] }
const refusal = { error: { code: ApiErrorCode.Unauthorized, message: 'Unauthorized' } }

type FetchFunction = typeof fetch

function answer(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status })
}

function tokensSent(fetchFunction: ReturnType<typeof vi.fn<FetchFunction>>): (string | null)[] {
  return fetchFunction.mock.calls.map(([, init]) => new Headers(init?.headers).get('authorization'))
}

describe('the check of a token (006 contracts/access-check.md)', () => {
  it('asks GET /v1/access with the new token, no body, and nothing kept by the browser', async () => {
    const fetchFunction = vi.fn<FetchFunction>(() => Promise.resolve(answer(204)))
    const client = createApiClient({ fetch: fetchFunction, accessToken: () => tokenInUse })

    expect(await client.checkAccess(newToken)).toBe(AccessCheck.Accepted)

    expect(fetchFunction).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFunction.mock.calls[0] ?? []
    expect(url).toBe('/v1/access')
    expect(init?.method).toBe('GET')
    expect(init?.cache).toBe('no-store')
    expect(init?.body).toBeUndefined()
    expect(tokensSent(fetchFunction)).toEqual([`Bearer ${newToken}`])
  })

  it.each([
    [401, AccessCheck.Refused],
    [200, AccessCheck.Unreachable],
    [403, AccessCheck.Unreachable],
    [404, AccessCheck.Unreachable],
    [503, AccessCheck.Unreachable],
  ])('reads the status %i as %s: only a 204 accepts and only a 401 refuses', async (status, outcome) => {
    const client = createApiClient({
      fetch: () => Promise.resolve(answer(status, {})),
      accessToken: () => tokenInUse,
    })

    expect(await client.checkAccess(newToken)).toBe(outcome)
  })

  it('reads a network failure and an abort as a check that did not end', async () => {
    const client = createApiClient({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
      accessToken: () => tokenInUse,
    })

    expect(await client.checkAccess(newToken)).toBe(AccessCheck.Unreachable)
    expect(await client.checkAccess(newToken, AbortSignal.abort())).toBe(AccessCheck.Unreachable)
  })

  describe('with the time held', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('gives up after the deadline of every request, 10 s, and aborts the request', async () => {
      const fetchFunction = vi.fn<FetchFunction>(() => new Promise<Response>(() => undefined))
      const client = createApiClient({ fetch: fetchFunction, accessToken: () => tokenInUse })
      const outcome = vi.fn<(check: AccessCheck) => void>()
      void client.checkAccess(newToken).then(outcome)

      await vi.advanceTimersByTimeAsync(requestDeadlineMilliseconds - 1)
      expect(outcome).not.toHaveBeenCalled()

      await vi.advanceTimersByTimeAsync(1)
      expect(outcome).toHaveBeenCalledWith(AccessCheck.Unreachable)
      expect(fetchFunction.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
    })
  })
})

describe('a refusal that answers a former token (006 FR-006b, research R5)', () => {
  function clientWhoseTokenChanges(answers: readonly Response[]) {
    let token = tokenInUse
    const left = [...answers]
    const fetchFunction = vi.fn<FetchFunction>(() => {
      const next = left.shift()
      token = newToken

      return next === undefined ? Promise.reject(new TypeError('Unexpected request')) : Promise.resolve(next)
    })

    return {
      fetchFunction,
      client: createApiClient({ fetch: fetchFunction, accessToken: () => token }),
    }
  }

  it('is ignored: the request is made again with the token in use, and its answer counts', async () => {
    const { client, fetchFunction } = clientWhoseTokenChanges([answer(401, refusal), answer(200, board)])

    expect(await client.nearby(request)).toEqual({ outcome: ApiOutcome.Ok, value: board })
    expect(tokensSent(fetchFunction)).toEqual([`Bearer ${tokenInUse}`, `Bearer ${newToken}`])
  })

  it('counts when the token in use is refused in its turn, asked once', async () => {
    const { client, fetchFunction } = clientWhoseTokenChanges([answer(401, refusal), answer(401, refusal)])

    expect(await client.nearby(request)).toMatchObject({ state: BoardScreenState.NotActivated })
    expect(fetchFunction).toHaveBeenCalledTimes(2)
  })

  it('shows the data a former token still got: they do not depend on it', async () => {
    const { client, fetchFunction } = clientWhoseTokenChanges([answer(200, board)])

    expect(await client.nearby(request)).toEqual({ outcome: ApiOutcome.Ok, value: board })
    expect(fetchFunction).toHaveBeenCalledTimes(1)
  })

  it('leaves another failure of a former token as it is', async () => {
    const { client, fetchFunction } = clientWhoseTokenChanges([answer(500, {})])

    expect(await client.nearby(request)).toMatchObject({ state: BoardScreenState.ServerError })
    expect(fetchFunction).toHaveBeenCalledTimes(1)
  })

  it('asks nothing again once the rider left: an aborted request stays aborted', async () => {
    const left = new AbortController()
    let token = tokenInUse
    const fetchFunction = vi.fn<FetchFunction>((_url, init) => {
      if (init?.signal?.aborted === true) {
        return Promise.reject(new DOMException('aborted', 'AbortError'))
      }

      token = newToken
      left.abort()

      return Promise.resolve(answer(401, refusal))
    })
    const client = createApiClient({ fetch: fetchFunction, accessToken: () => token })

    await expect(client.nearby(request, left.signal)).rejects.toThrow('aborted')
  })
})
