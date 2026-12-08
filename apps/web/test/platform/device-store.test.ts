import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type AskedOnceMark,
  browserDataKeeping,
  clientStoreKey,
  createBrowserDeviceStore,
  type DataKeeping,
  type KeepingWindow,
  KeptDataOutcome,
  type WebStorage,
} from '../../src/platform/device-store.ts'

function memoryStorage(initial: Record<string, string> = {}): WebStorage & { entries: Map<string, string> } {
  const entries = new Map(Object.entries(initial))

  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value)
    },
  }
}

const throwingStorage: WebStorage = {
  getItem: () => {
    throw new DOMException('Access denied', 'SecurityError')
  },
  setItem: () => {
    throw new DOMException('Quota exceeded', 'QuotaExceededError')
  },
}

function storageEvent(key: string | null): StorageEvent {
  return new StorageEvent('storage', { key })
}

describe('createBrowserDeviceStore (contracts/platform-interfaces.md)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps everything under the single key of research R1', () => {
    expect(clientStoreKey).toBe('nearby-departures')
  })

  it('loads the stored text, or undefined when there is none', async () => {
    await expect(createBrowserDeviceStore(memoryStorage({ [clientStoreKey]: '{"a":1}' }), window).load()).resolves.toBe(
      '{"a":1}',
    )
    await expect(createBrowserDeviceStore(memoryStorage(), window).load()).resolves.toBeUndefined()
  })

  it('never rejects: a throwing or missing storage loads undefined', async () => {
    await expect(createBrowserDeviceStore(throwingStorage, window).load()).resolves.toBeUndefined()
    await expect(createBrowserDeviceStore(undefined, window).load()).resolves.toBeUndefined()
  })

  it('saves the text and says it was kept', async () => {
    const storage = memoryStorage()

    await expect(createBrowserDeviceStore(storage, window).save('{"b":2}')).resolves.toBe(true)
    expect(storage.entries.get(clientStoreKey)).toBe('{"b":2}')
  })

  it('says a save was not kept when the storage throws or is missing', async () => {
    await expect(createBrowserDeviceStore(throwingStorage, window).save('x')).resolves.toBe(false)
    await expect(createBrowserDeviceStore(undefined, window).save('x')).resolves.toBe(false)
  })

  it('tells about a change made elsewhere to its key, or to every key, and ignores other keys', () => {
    const events = new EventTarget()
    const listener = vi.fn()
    const unsubscribe = createBrowserDeviceStore(memoryStorage(), events).onChangedElsewhere(listener)

    events.dispatchEvent(storageEvent(clientStoreKey))
    events.dispatchEvent(storageEvent(null))
    events.dispatchEvent(storageEvent('another-key'))

    expect(listener).toHaveBeenCalledTimes(2)

    unsubscribe()
    events.dispatchEvent(storageEvent(clientStoreKey))

    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('tells about a page restored from the back-forward cache, which may have missed storage events', () => {
    const events = new EventTarget()
    const listener = vi.fn()
    createBrowserDeviceStore(memoryStorage(), events).onChangedElsewhere(listener)

    events.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }))
    events.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))

    expect(listener).toHaveBeenCalledTimes(1)
  })
})

interface FakeKeeping extends DataKeeping {
  persist: ReturnType<typeof vi.fn<() => Promise<boolean>>>
}

function fakeKeeping(state: string | undefined, installed = true, kept = true): FakeKeeping {
  return {
    runsInstalled: () => installed,
    permissionState: () => Promise.resolve(state),
    persist: vi.fn(() => Promise.resolve(kept)),
  }
}

interface FakeMark extends AskedOnceMark {
  written: boolean
  order: string[]
}

function fakeMark(asked = false, writable = true): FakeMark {
  const mark: FakeMark = {
    written: false,
    order: [],
    asked: () => asked || mark.written,
    write: () => {
      mark.order.push('mark')
      mark.written = writable
      return Promise.resolve(writable)
    },
  }

  return mark
}

function keepingStore(keeping: DataKeeping | undefined) {
  return createBrowserDeviceStore(memoryStorage(), new EventTarget(), keeping)
}

describe('keepData, the request to keep the app\'s data (data-model.md "Kept data request", FR-017)', () => {
  it('asks once, writing the mark before the request, and tells whether the phone keeps the data', async () => {
    const keeping = fakeKeeping('prompt')
    const mark = fakeMark()
    keeping.persist.mockImplementation(() => {
      mark.order.push('request')
      return Promise.resolve(true)
    })

    await expect(keepingStore(keeping).keepData(mark)).resolves.toBe(KeptDataOutcome.Kept)

    expect(mark.order).toEqual(['mark', 'request'])
  })

  it('tells when the phone refuses', async () => {
    await expect(keepingStore(fakeKeeping('prompt', true, false)).keepData(fakeMark())).resolves.toBe(
      KeptDataOutcome.NotKept,
    )
  })

  it('never asks again once the mark is written, whatever the answer was, on any browser', async () => {
    for (const state of ['prompt', 'denied', undefined]) {
      const keeping = fakeKeeping(state)

      await expect(keepingStore(keeping).keepData(fakeMark(true)), String(state)).resolves.toBe(
        KeptDataOutcome.NotAsked,
      )
      expect(keeping.persist).not.toHaveBeenCalled()
    }
  })

  it('asks once for any answer other than granted, and when the permission cannot be read', async () => {
    for (const state of ['denied', 'prompt', undefined]) {
      const keeping = fakeKeeping(state)

      await expect(keepingStore(keeping).keepData(fakeMark()), String(state)).resolves.toBe(KeptDataOutcome.Kept)
      expect(keeping.persist).toHaveBeenCalledTimes(1)
    }
  })

  it('asks nothing when the data is already kept', async () => {
    const keeping = fakeKeeping('granted')
    const mark = fakeMark()

    await expect(keepingStore(keeping).keepData(mark)).resolves.toBe(KeptDataOutcome.NotAsked)

    expect(keeping.persist).not.toHaveBeenCalled()
    expect(mark.written).toBe(false)
  })

  it('asks nothing when the app runs as a browser tab', async () => {
    const keeping = fakeKeeping('prompt', false)

    await expect(keepingStore(keeping).keepData(fakeMark())).resolves.toBe(KeptDataOutcome.NotAsked)

    expect(keeping.persist).not.toHaveBeenCalled()
  })

  it('asks at most once per open', async () => {
    const keeping = fakeKeeping('prompt')
    const store = keepingStore(keeping)

    await store.keepData(fakeMark())
    await expect(store.keepData(fakeMark())).resolves.toBe(KeptDataOutcome.NotAsked)

    expect(keeping.persist).toHaveBeenCalledTimes(1)
  })

  it('asks nothing when the mark cannot be written, so that it never asks twice', async () => {
    const keeping = fakeKeeping('prompt')

    await expect(keepingStore(keeping).keepData(fakeMark(false, false))).resolves.toBe(KeptDataOutcome.NotAsked)

    expect(keeping.persist).not.toHaveBeenCalled()
  })

  it('in a browser without the storage interface asks nothing and never throws', async () => {
    await expect(keepingStore(undefined).keepData(fakeMark())).resolves.toBe(KeptDataOutcome.NotAsked)
  })

  it('never throws when the request itself fails', async () => {
    const keeping = fakeKeeping('prompt')
    keeping.persist.mockImplementation(() => Promise.reject(new DOMException('Not allowed', 'InvalidStateError')))

    await expect(keepingStore(keeping).keepData(fakeMark())).resolves.toBe(KeptDataOutcome.NotAsked)
  })
})

describe('browserDataKeeping, what the browser offers', () => {
  function keepingWindow(navigator: Partial<KeepingWindow['navigator']>, standalone = true): KeepingWindow {
    return {
      navigator: { storage: undefined, permissions: undefined, ...navigator },
      matchMedia: (query: string) => ({ matches: standalone && query === '(display-mode: standalone)' }),
    }
  }

  const storage = { persist: vi.fn(() => Promise.resolve(true)) }

  it('offers nothing without the storage interface', () => {
    expect(browserDataKeeping(keepingWindow({ permissions: { query: vi.fn() } }))).toBeUndefined()
  })

  it('without the permission interface, cannot tell, so the request is asked once (owner decision of 2026-12-05)', async () => {
    await expect(browserDataKeeping(keepingWindow({ storage }))?.permissionState()).resolves.toBeUndefined()
  })

  it('reads the permission of keeping the data, and nothing when the browser cannot tell', async () => {
    const answering = browserDataKeeping(
      keepingWindow({ storage, permissions: { query: vi.fn(() => Promise.resolve({ state: 'prompt' })) } }),
    )
    const refusing = browserDataKeeping(
      keepingWindow({ storage, permissions: { query: vi.fn(() => Promise.reject(new TypeError('Unknown name'))) } }),
    )

    await expect(answering?.permissionState()).resolves.toBe('prompt')
    await expect(refusing?.permissionState()).resolves.toBeUndefined()
  })

  it('knows whether the app runs installed, and asks the browser to keep the data', async () => {
    const permissions = { query: vi.fn() }

    expect(browserDataKeeping(keepingWindow({ storage, permissions }))?.runsInstalled()).toBe(true)
    expect(browserDataKeeping(keepingWindow({ storage, permissions }, false))?.runsInstalled()).toBe(false)
    await expect(browserDataKeeping(keepingWindow({ storage, permissions }))?.persist()).resolves.toBe(true)
  })
})
