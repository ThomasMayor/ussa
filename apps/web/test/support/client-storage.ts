import { type ClientStore, defaultClientStore, storedClientStoreOf } from '@nearby-departures/core'
import {
  clientStoreKey,
  createBrowserDeviceStore,
  type DeviceStore,
  KeptDataOutcome,
} from '../../src/platform/device-store.ts'
import { type ClientStorage, createClientStorage } from '../../src/storage/client-store.ts'

export function localClientStorage(): ClientStorage {
  return createClientStorage(
    createBrowserDeviceStore(window.localStorage, window),
    window.localStorage.getItem(clientStoreKey) ?? undefined,
  )
}

export function asksNothing(): Promise<KeptDataOutcome> {
  return Promise.resolve(KeptDataOutcome.NotAsked)
}

function storedTextOf(store: ClientStore): string {
  return JSON.stringify(storedClientStoreOf(store))
}

export function seedLocalStore(store: Partial<ClientStore>): void {
  window.localStorage.setItem(clientStoreKey, storedTextOf({ ...defaultClientStore(), ...store }))
}

export function refusingDeviceStore(stored?: ClientStore): DeviceStore {
  return {
    load: () => Promise.resolve(stored === undefined ? undefined : storedTextOf(stored)),
    save: () => Promise.resolve(false),
    onChangedElsewhere: () => () => undefined,
    keepData: asksNothing,
  }
}

export function refusingClientStorage(stored?: ClientStore): ClientStorage {
  return createClientStorage(refusingDeviceStore(stored), stored === undefined ? undefined : storedTextOf(stored))
}

export function storageSharedWithAnotherTab(stored: ClientStore) {
  let text: string | undefined = storedTextOf(stored)
  let tell: () => void = () => undefined
  const device: DeviceStore = {
    load: () => Promise.resolve(text),
    save: (next) => {
      text = next

      return Promise.resolve(true)
    },
    onChangedElsewhere: (listener) => {
      tell = listener

      return () => undefined
    },
    keepData: asksNothing,
  }
  const storage = createClientStorage(device, text)
  const writeElsewhere = (token: string | undefined) => {
    text = storedTextOf({ ...defaultClientStore(), ...(token === undefined ? {} : { accessToken: token }) })
  }

  return {
    storage,
    writeElsewhere,
    keptOnThePhone: () => text,
    changeElsewhere: async (token: string | undefined) => {
      writeElsewhere(token)
      tell()
      await storage.update((store) => store)
    },
  }
}

export function memoryClientStorage(stored?: ClientStore): ClientStorage {
  let text = stored === undefined ? undefined : storedTextOf(stored)
  const device: DeviceStore = {
    load: () => Promise.resolve(text),
    save: (next) => {
      text = next

      return Promise.resolve(true)
    },
    onChangedElsewhere: () => () => undefined,
    keepData: asksNothing,
  }

  return createClientStorage(device, text)
}
