import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDepartureCache } from '../src/departures/departure-cache.ts'

interface Loaded {
  stopId: string
  ok: boolean
}

function deferred<Value>() {
  let resolve: (value: Value) => void = () => undefined
  let reject: (reason: Error) => void = () => undefined
  const promise = new Promise<Value>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

function cache() {
  return createDepartureCache<Loaded>({ isCacheable: (value) => value.ok })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-19T07:42:00+01:00'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('createDepartureCache (FR-029, research R8)', () => {
  it('answers identical requests within 20 s from one provider call', async () => {
    const departures = cache()
    const load = vi.fn(() => Promise.resolve({ stopId: 'a', ok: true }))

    await departures.get('a', load)
    vi.advanceTimersByTime(19_999)
    await departures.get('a', load)

    expect(load).toHaveBeenCalledTimes(1)
  })

  it('calls the provider again once the entry is 20 s old', async () => {
    const departures = cache()
    const load = vi.fn(() => Promise.resolve({ stopId: 'a', ok: true }))

    await departures.get('a', load)
    vi.advanceTimersByTime(20_000)
    await departures.get('a', load)

    expect(load).toHaveBeenCalledTimes(2)
  })

  it('shares one in-flight call between concurrent identical requests', async () => {
    const departures = cache()
    const pending = deferred<Loaded>()
    const load = vi.fn(() => pending.promise)

    const first = departures.get('a', load)
    const second = departures.get('a', load)
    pending.resolve({ stopId: 'a', ok: true })

    expect(await first).toEqual({ stopId: 'a', ok: true })
    expect(await second).toBe(await first)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('keeps stops apart', async () => {
    const departures = cache()
    const load = vi.fn((stopId: string) => Promise.resolve({ stopId, ok: true }))

    expect(await departures.get('a', () => load('a'))).toEqual({ stopId: 'a', ok: true })
    expect(await departures.get('b', () => load('b'))).toEqual({ stopId: 'b', ok: true })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('shares an in-flight failure but does not keep it, so the next request calls again', async () => {
    const departures = cache()
    const pending = deferred<Loaded>()
    const load = vi.fn(() => pending.promise)

    const first = departures.get('a', load)
    const second = departures.get('a', load)
    pending.resolve({ stopId: 'a', ok: false })
    await first
    await second
    expect(load).toHaveBeenCalledTimes(1)

    await departures.get('a', () => Promise.resolve({ stopId: 'a', ok: true }))
    expect(load).toHaveBeenCalledTimes(1)
    expect(await departures.get('a', load)).toEqual({ stopId: 'a', ok: true })
  })

  it('does not keep a rejected call', async () => {
    const departures = cache()
    const pending = deferred<Loaded>()
    const first = departures.get('a', () => pending.promise)
    pending.reject(new Error('boom'))
    await expect(first).rejects.toThrow('boom')

    const load = vi.fn(() => Promise.resolve({ stopId: 'a', ok: true }))
    await departures.get('a', load)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('drops expired entries, so memory does not grow with every stop ever asked', async () => {
    const departures = cache()
    for (const stopId of ['a', 'b', 'c']) {
      await departures.get(stopId, () => Promise.resolve({ stopId, ok: true }))
    }

    expect(departures.size()).toBe(3)

    vi.advanceTimersByTime(20_000)
    await departures.get('d', () => Promise.resolve({ stopId: 'd', ok: true }))
    expect(departures.size()).toBe(1)
  })
})
