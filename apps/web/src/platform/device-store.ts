export enum KeptDataOutcome {
  Kept = 'Kept',
  NotKept = 'NotKept',
  NotAsked = 'NotAsked',
}

export interface AskedOnceMark {
  asked(): boolean
  write(): Promise<boolean>
}

export interface DeviceStore {
  load(): Promise<string | undefined>
  save(text: string): Promise<boolean>
  onChangedElsewhere(listener: () => void): () => void
  keepData(mark: AskedOnceMark): Promise<KeptDataOutcome>
}

export interface DataKeeping {
  runsInstalled(): boolean
  permissionState(): Promise<string | undefined>
  persist(): Promise<boolean>
}

export interface InstalledWindow {
  matchMedia(query: string): { matches: boolean }
}

export interface KeepingWindow extends InstalledWindow {
  navigator: {
    storage: { persist(): Promise<boolean> } | undefined
    permissions: { query(descriptor: { name: 'persistent-storage' }): Promise<{ state: string }> } | undefined
  }
}

export interface WebStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const clientStoreKey = 'nearby-departures'

function isStorageEvent(event: Event): event is StorageEvent {
  return event instanceof StorageEvent
}

function isRestoredPage(event: Event): boolean {
  return event instanceof PageTransitionEvent && event.persisted
}

async function keptDataOf(keeping: DataKeeping, mark: AskedOnceMark): Promise<KeptDataOutcome> {
  if ((await keeping.permissionState()) === 'granted' || mark.asked() || !(await mark.write())) {
    return KeptDataOutcome.NotAsked
  }

  return (await keeping.persist()) ? KeptDataOutcome.Kept : KeptDataOutcome.NotKept
}

export function createBrowserDeviceStore(
  storage: WebStorage | undefined,
  events: EventTarget,
  keeping?: DataKeeping,
): DeviceStore {
  let keepingAsked = false

  return {
    load() {
      try {
        return Promise.resolve(storage?.getItem(clientStoreKey) ?? undefined)
      } catch {
        return Promise.resolve(undefined)
      }
    },
    save(text) {
      if (storage === undefined) {
        return Promise.resolve(false)
      }

      try {
        storage.setItem(clientStoreKey, text)

        return Promise.resolve(true)
      } catch {
        return Promise.resolve(false)
      }
    },
    onChangedElsewhere(listener) {
      const onStorage = (event: Event) => {
        if (isStorageEvent(event) && (event.key === clientStoreKey || event.key === null)) {
          listener()
        }
      }

      const onPageShow = (event: Event) => {
        if (isRestoredPage(event)) {
          listener()
        }
      }

      events.addEventListener('storage', onStorage)
      events.addEventListener('pageshow', onPageShow)

      return () => {
        events.removeEventListener('storage', onStorage)
        events.removeEventListener('pageshow', onPageShow)
      }
    },
    async keepData(mark) {
      if (keeping === undefined || keepingAsked || !keeping.runsInstalled()) {
        return KeptDataOutcome.NotAsked
      }

      keepingAsked = true
      try {
        return await keptDataOf(keeping, mark)
      } catch {
        return KeptDataOutcome.NotAsked
      }
    },
  }
}

export function runsInstalled(window: InstalledWindow): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
}

export function browserDataKeeping(window: KeepingWindow): DataKeeping | undefined {
  const { storage, permissions } = window.navigator

  if (storage === undefined) {
    return undefined
  }

  return {
    runsInstalled: () => runsInstalled(window),
    permissionState: () =>
      permissions === undefined
        ? Promise.resolve(undefined)
        : permissions.query({ name: 'persistent-storage' }).then(
            (status) => status.state,
            () => undefined,
          ),
    persist: () => storage.persist(),
  }
}

export function browserStorage(): WebStorage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}
