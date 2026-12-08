import { type ClientStore, defaultClientStore, FavouriteKind, TransportMode } from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import { createBrowserDeviceStore, type DeviceStore, type WebStorage } from '../../src/platform/device-store.ts'
import { keepDataAskedOnceMark, openClientStorage } from '../../src/storage/client-store.ts'
import { asksNothing, memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'
import { maison } from '../support/places.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'

interface FakeDeviceStore extends DeviceStore {
  saved: string[]
  stored: string | undefined
  refuse: boolean
  changeElsewhere(text: string): void
  loads: number
}

function fakeDeviceStore(initial?: string): FakeDeviceStore {
  const listeners = new Set<() => void>()
  const fake: FakeDeviceStore = {
    saved: [],
    stored: initial,
    refuse: false,
    loads: 0,
    load() {
      fake.loads += 1

      return Promise.resolve(fake.stored)
    },
    save(text) {
      if (fake.refuse) {
        return Promise.resolve(false)
      }

      fake.saved.push(text)
      fake.stored = text

      return Promise.resolve(true)
    },
    onChangedElsewhere(listener) {
      listeners.add(listener)

      return () => listeners.delete(listener)
    },
    keepData: asksNothing,
    changeElsewhere(text) {
      fake.stored = text
      listeners.forEach((listener) => {
        listener()
      })
    },
  }

  return fake
}

const throwingStorage: WebStorage = {
  getItem: () => {
    throw new DOMException('Access denied', 'SecurityError')
  },
  setItem: () => {
    throw new DOMException('Quota exceeded', 'QuotaExceededError')
  },
}

const withToken = (store: ClientStore): ClientStore => ({ ...store, accessToken })

describe('openClientStorage (contracts/client-store.md, research R3)', () => {
  it('loads the device store once and answers reads from memory', async () => {
    const device = fakeDeviceStore(JSON.stringify(withToken(defaultClientStore())))
    const storage = await openClientStorage(device)

    expect(storage.read().accessToken).toBe(accessToken)
    storage.read()
    expect(device.loads).toBe(1)
  })

  it.each([undefined, '{not json', 'null', '{"schemaVersion":9}'])(
    'reads the defaults from the stored text %j',
    async (text) => {
      expect((await openClientStorage(fakeDeviceStore(text))).read()).toEqual(defaultClientStore())
    },
  )

  it('writes an update, resolves to the store and kept, and reads it back', async () => {
    const device = fakeDeviceStore()
    const storage = await openClientStorage(device)

    const outcome = await storage.update(withToken)

    expect(outcome).toEqual({ store: withToken(defaultClientStore()), kept: true })
    expect(storage.read().accessToken).toBe(accessToken)
    expect(JSON.parse(device.saved[0] ?? '')).toEqual(withToken(defaultClientStore()))
  })

  it('leaves memory unchanged when the device refuses the write', async () => {
    const device = fakeDeviceStore()
    const storage = await openClientStorage(device)
    device.refuse = true

    await expect(storage.update(withToken)).resolves.toEqual({ store: defaultClientStore(), kept: false })
    expect(storage.read()).toEqual(defaultClientStore())
  })

  it('skips the save when the normalised text is unchanged', async () => {
    const device = fakeDeviceStore(JSON.stringify(defaultClientStore()))
    const storage = await openClientStorage(device)

    await expect(storage.update((store) => ({ ...store }))).resolves.toEqual({
      store: defaultClientStore(),
      kept: true,
    })
    expect(device.saved).toEqual([])
  })

  it('runs updates one at a time, each on the store the previous one left', async () => {
    const device = fakeDeviceStore()
    const storage = await openClientStorage(device)

    await Promise.all([
      storage.update((store) => ({ ...store, shownModes: [TransportMode.Bus] })),
      storage.update((store) => ({ ...store, shownModes: [...store.shownModes, TransportMode.Tram] })),
    ])

    expect(storage.read().shownModes).toEqual([TransportMode.Bus, TransportMode.Tram])
    expect(device.saved).toHaveLength(2)
  })

  it('reloads memory and tells its listeners when another window changes the store', async () => {
    const device = fakeDeviceStore()
    const storage = await openClientStorage(device)
    const listener = vi.fn()
    storage.subscribe(listener)

    device.changeElsewhere(JSON.stringify(withToken(defaultClientStore())))
    await vi.waitFor(() => {
      expect(storage.read().accessToken).toBe(accessToken)
    })
    expect(listener).toHaveBeenCalled()
  })

  it('applies an update to the latest stored text, so a change made in another window is never overwritten', async () => {
    const device = fakeDeviceStore()
    const storage = await openClientStorage(device)
    device.stored = JSON.stringify({ ...defaultClientStore(), shownModes: [TransportMode.Train] })

    await storage.update(withToken)

    expect(JSON.parse(device.saved[0] ?? '')).toEqual({
      ...withToken(defaultClientStore()),
      shownModes: [TransportMode.Train],
    })
    expect(storage.read().shownModes).toEqual([TransportMode.Train])
  })

  it('writes nothing when the rule returns the same store', async () => {
    const device = fakeDeviceStore()
    const storage = await openClientStorage(device)

    await expect(storage.update((store) => store)).resolves.toEqual({ store: defaultClientStore(), kept: true })
    expect(device.saved).toEqual([])
  })

  it('tells its listeners after its own kept updates only', async () => {
    const device = fakeDeviceStore()
    const storage = await openClientStorage(device)
    const listener = vi.fn()
    const unsubscribe = storage.subscribe(listener)

    await storage.update(withToken)
    device.refuse = true
    await storage.update((store) => ({ ...store, shownModes: [TransportMode.Bus] }))

    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    device.refuse = false
    await storage.update((store) => ({ ...store, shownModes: [TransportMode.Tram] }))
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('never throws when the browser storage throws on every access, as in a private window', async () => {
    const storage = await openClientStorage(createBrowserDeviceStore(throwingStorage, new EventTarget()))

    expect(storage.read()).toEqual(defaultClientStore())
    await expect(storage.update(withToken)).resolves.toEqual({ store: defaultClientStore(), kept: false })
  })

  it('never writes a position, even when the board given to it carries one', async () => {
    const device = fakeDeviceStore()
    const storage = await openClientStorage(device)
    const board = {
      generatedAt: '2026-11-19T07:42:10.512+01:00',
      stops: [],
      departures: [],
      hiddenModes: [],
      position: { latitude: 46.2047, longitude: 6.143 },
    }

    await storage.update((store) => ({ ...store, lastBoard: board }))
    expect(device.saved[0]).not.toContain('46.2047')
    expect(storage.read().lastBoard?.generatedAt).toBe(board.generatedAt)
  })
})

describe('openClientStorage, the stored layout of feature 003 (contracts/client-store.md)', () => {
  const belAir = { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air', modes: ['Bus', 'Tram'], removedFromStopList: false }
  const store002 = {
    schemaVersion: 1,
    accessToken,
    shownModes: defaultClientStore().shownModes,
    favourites: [belAir],
    hiddenLines: [],
    boardView: 'ByLine',
  }
  const written002 = JSON.stringify(store002)

  it('reads a store as feature 002 wrote it and writes its stops back without a kind', async () => {
    const device = fakeDeviceStore(written002)
    const storage = await openClientStorage(device)

    expect(storage.read().favourites).toEqual([{ kind: FavouriteKind.Stop, ...belAir }])

    await storage.update((store) => ({ ...store, mapShown: true }))

    expect(device.saved).toEqual([`${written002.slice(0, -1)},"mapShown":true}`])
  })

  it('writes a saved place with its kind, its names and its point, among the stops', async () => {
    const device = fakeDeviceStore(written002)
    const storage = await openClientStorage(device)

    await storage.update((store) => ({ ...store, favourites: [maison, ...store.favourites] }))

    const saved: unknown = JSON.parse(device.saved[0] ?? '{}')

    expect(saved).toMatchObject({ schemaVersion: 1, favourites: [maison, belAir], mapShown: false })
    expect(storage.read().favourites).toEqual([maison, { kind: FavouriteKind.Stop, ...belAir }])
  })

  it('reads back the places it wrote, after a restart', async () => {
    const device = fakeDeviceStore(written002)
    const storage = await openClientStorage(device)
    await storage.update((store) => ({ ...store, favourites: [...store.favourites, maison], mapShown: true }))

    const restarted = await openClientStorage(fakeDeviceStore(device.stored))

    expect(restarted.read()).toEqual(storage.read())
    expect(restarted.read().favourites).toEqual([{ kind: FavouriteKind.Stop, ...belAir }, maison])
  })

  it('skips the save when a store of feature 002 is read and nothing changes', async () => {
    const device = fakeDeviceStore(written002)
    const storage = await openClientStorage(device)

    await storage.update((store) => ({ ...store, favourites: [...store.favourites] }))

    expect(device.saved).toEqual([])
  })

  it('drops a place entry it cannot read on the next write, and nothing else', async () => {
    const corrupt = JSON.stringify({ ...store002, favourites: [{ ...maison, latitude: 91 }, belAir, maison] })
    const device = fakeDeviceStore(corrupt)
    const storage = await openClientStorage(device)

    await storage.update(withToken)
    await storage.update((store) => ({ ...store, mapShown: true }))

    const saved: unknown = JSON.parse(device.saved[0] ?? '{}')

    expect(saved).toMatchObject({ accessToken, favourites: [belAir, maison] })
  })
})

describe('keepDataAskedOnceMark (004 data-model.md "Kept data request")', () => {
  it('is absent at first, then written and kept in the store', async () => {
    const storage = memoryClientStorage(defaultClientStore())
    const mark = keepDataAskedOnceMark(storage)

    expect(mark.asked()).toBe(false)
    await expect(mark.write()).resolves.toBe(true)

    expect(mark.asked()).toBe(true)
    expect(storage.read().keepDataAskedOnce).toBe(true)
  })

  it('tells when the phone refused to keep it', async () => {
    await expect(keepDataAskedOnceMark(refusingClientStorage(defaultClientStore())).write()).resolves.toBe(false)
  })
})
