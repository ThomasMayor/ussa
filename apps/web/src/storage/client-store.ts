import { type ClientStore, readClientStore, storedClientStoreOf } from '@nearby-departures/core'
import type { AskedOnceMark, DeviceStore } from '../platform/device-store.ts'

export interface StoreUpdate {
  store: ClientStore
  kept: boolean
}

export interface ClientStorage {
  read(): ClientStore
  update(change: (store: ClientStore) => ClientStore): Promise<StoreUpdate>
  subscribe(listener: () => void): () => void
}

function parsedJson(text: string | undefined): unknown {
  if (text === undefined) {
    return undefined
  }

  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function storeOf(text: string | undefined): ClientStore {
  return readClientStore(parsedJson(text))
}

function textOf(store: ClientStore): string {
  return JSON.stringify(storedClientStoreOf(store))
}

export async function openClientStorage(deviceStore: DeviceStore): Promise<ClientStorage> {
  return createClientStorage(deviceStore, await deviceStore.load())
}

export function createClientStorage(deviceStore: DeviceStore, loadedText: string | undefined): ClientStorage {
  let memory = storeOf(loadedText)
  let memoryText = textOf(memory)
  let deviceText = loadedText
  let queue: Promise<unknown> = Promise.resolve()
  const listeners = new Set<() => void>()

  const notify = () => {
    for (const listener of listeners) {
      listener()
    }
  }

  const enqueue = <Result>(work: () => Promise<Result>): Promise<Result> => {
    const next = queue.then(work)
    queue = next.catch(() => undefined)

    return next
  }

  const catchUp = async () => {
    const text = await deviceStore.load()

    if (text === deviceText) {
      return
    }

    deviceText = text
    memory = storeOf(text)
    memoryText = textOf(memory)
    notify()
  }

  deviceStore.onChangedElsewhere(() => {
    void enqueue(catchUp)
  })

  return {
    read: () => memory,
    update(change) {
      return enqueue(async () => {
        await catchUp()
        const changed = change(memory)

        if (changed === memory) {
          return { store: memory, kept: true }
        }

        const next = readClientStore(changed)
        const nextText = textOf(next)

        if (nextText === memoryText) {
          return { store: memory, kept: true }
        }

        const kept = await deviceStore.save(nextText)

        if (!kept) {
          return { store: memory, kept: false }
        }

        memory = next
        memoryText = nextText
        deviceText = nextText
        notify()

        return { store: next, kept: true }
      })
    },
    subscribe(listener) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export function keepDataAskedOnceMark(storage: ClientStorage): AskedOnceMark {
  return {
    asked: () => storage.read().keepDataAskedOnce === true,
    write: async () => (await storage.update((store) => ({ ...store, keepDataAskedOnce: true }))).kept,
  }
}
