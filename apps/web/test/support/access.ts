import { vi } from 'vitest'
import { type Access, createAccessInUse } from '../../src/activation/access.ts'
import { AccessCheck } from '../../src/api/api-client.ts'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { memoryClientStorage } from './client-storage.ts'

export const tokenInUse = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
export const newToken = 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2'

export interface FakeAccess extends Access {
  check: ReturnType<typeof vi.fn<Access['check']>>
}

export interface HeldCheck {
  check: ReturnType<typeof vi.fn<Access['check']>>
  answer: (outcome: AccessCheck) => void
}

export function accessOver(
  storage: ClientStorage = memoryClientStorage(),
  outcome: AccessCheck = AccessCheck.Accepted,
): FakeAccess {
  return {
    ...createAccessInUse(storage, tokenInUse),
    check: vi.fn<Access['check']>(() => Promise.resolve(outcome)),
  }
}

export function accessBeforeActivation(storage: ClientStorage): FakeAccess {
  return { ...accessOver(storage), ...createAccessInUse(storage, undefined) }
}

export function heldCheck(): HeldCheck {
  let release: (outcome: AccessCheck) => void = () => undefined
  const answered = new Promise<AccessCheck>((resolve) => {
    release = resolve
  })

  return {
    check: vi.fn<Access['check']>(() => answered),
    answer: (outcome) => {
      release(outcome)
    },
  }
}
