import type { ApiClient } from '../api/api-client.ts'
import type { ClientStorage } from '../storage/client-store.ts'

export enum AccessWrite {
  Kept = 'Kept',
  NotKept = 'NotKept',
  Cancelled = 'Cancelled',
}

export interface AccessInUse {
  token: () => string | undefined
  activate: (token: string) => Promise<void>
  startAttempt: (token: string) => AbortController
  catchUp: () => Promise<void>
  replace: (token: string, signal: AbortSignal) => Promise<AccessWrite>
  askAgain: () => void
  onChange: (listener: () => void) => () => void
}

export interface Access extends AccessInUse {
  check: ApiClient['checkAccess']
}

interface Attempt {
  token: string
  cancellation: AbortController
}

export function createAccessInUse(storage: ClientStorage, launchToken: string | undefined): AccessInUse {
  const listeners = new Set<() => void>()
  let inUse = launchToken
  let attempt: Attempt | undefined
  let keptToken = storage.read().accessToken

  const tell = () => {
    for (const listener of listeners) {
      listener()
    }
  }

  const switchTo = (token: string) => {
    if (token !== inUse) {
      inUse = token
      tell()
    }
  }

  storage.subscribe(() => {
    const token = storage.read().accessToken
    if (token === keptToken) {
      return
    }

    keptToken = token
    if (token !== undefined) {
      if (token !== attempt?.token) {
        attempt?.cancellation.abort()
      }

      switchTo(token)
    }
  })

  return {
    token: () => inUse,
    async activate(token) {
      attempt?.cancellation.abort()
      inUse = token
      await storage.update((store) => ({ ...store, accessToken: token }))
      tell()
    },
    startAttempt(token) {
      attempt?.cancellation.abort()
      const cancellation = new AbortController()
      attempt = { token, cancellation }

      return cancellation
    },
    async catchUp() {
      await storage.update((store) => store)
    },
    async replace(token, signal) {
      const { store, kept } = await storage.update((current) =>
        signal.aborted ? current : { ...current, accessToken: token },
      )

      if (!kept) {
        return AccessWrite.NotKept
      }

      if (store.accessToken !== token) {
        return AccessWrite.Cancelled
      }

      switchTo(token)

      return AccessWrite.Kept
    },
    askAgain: tell,
    onChange(listener) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
  }
}
