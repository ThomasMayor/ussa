export interface DepartureCacheOptions<Value> {
  isCacheable: (value: Value) => boolean
  timeToLiveMilliseconds?: number
}

export interface DepartureCache<Value> {
  get(key: string, load: () => Promise<Value>): Promise<Value>
  size(): number
}

interface CachedValue<Value> {
  value: Value
  storedAt: number
}

const defaultTimeToLiveMilliseconds = 20_000

export function createDepartureCache<Value>({
  isCacheable,
  timeToLiveMilliseconds = defaultTimeToLiveMilliseconds,
}: DepartureCacheOptions<Value>): DepartureCache<Value> {
  const stored = new Map<string, CachedValue<Value>>()
  const inFlight = new Map<string, Promise<Value>>()

  function isFresh(entry: CachedValue<Value>, now: number): boolean {
    return now - entry.storedAt < timeToLiveMilliseconds
  }

  function dropExpired(now: number): void {
    for (const [key, entry] of stored) {
      if (!isFresh(entry, now)) {
        stored.delete(key)
      }
    }
  }

  return {
    get(key, load) {
      const now = Date.now()
      dropExpired(now)
      const cached = stored.get(key)
      if (cached !== undefined) {
        return Promise.resolve(cached.value)
      }

      const pending = inFlight.get(key)
      if (pending !== undefined) {
        return pending
      }

      const loading = load()
        .then((value) => {
          if (isCacheable(value)) {
            stored.set(key, { value, storedAt: Date.now() })
          }

          return value
        })
        .finally(() => {
          inFlight.delete(key)
        })
      inFlight.set(key, loading)
      return loading
    },
    size: () => stored.size,
  }
}
