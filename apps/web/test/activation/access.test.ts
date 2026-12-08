import { defaultClientStore } from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import { AccessWrite, createAccessInUse } from '../../src/activation/access.ts'
import { newToken, tokenInUse } from '../support/access.ts'
import { memoryClientStorage, refusingClientStorage, storageSharedWithAnotherTab } from '../support/client-storage.ts'

const activatedStore = { ...defaultClientStore(), accessToken: tokenInUse }
const neverCancelled = new AbortController().signal

describe('the access in use: a first activation (006 FR-003, as 001 does with an opened link)', () => {
  it('keeps the token and uses it at once, then says that the access changed', async () => {
    const storage = memoryClientStorage()
    const access = createAccessInUse(storage, undefined)
    const changed = vi.fn<() => void>()
    access.onChange(changed)

    await access.activate(newToken)

    expect(storage.read().accessToken).toBe(newToken)
    expect(access.token()).toBe(newToken)
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('uses a token the phone cannot keep, for the session, as a link opened in a private window', async () => {
    const storage = refusingClientStorage(activatedStore)
    const access = createAccessInUse(storage, tokenInUse)

    await access.activate(newToken)

    expect(access.token()).toBe(newToken)
    expect(storage.read().accessToken).toBe(tokenInUse)
  })

  it('says that the access changed even for the token already in use, so that a refused board is asked again', async () => {
    const access = createAccessInUse(memoryClientStorage(activatedStore), tokenInUse)
    const changed = vi.fn<() => void>()
    access.onChange(changed)

    await access.activate(tokenInUse)

    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('keeps the favourites, the hidden lines and the settings whole', async () => {
    const storage = memoryClientStorage({ ...activatedStore, mapShown: true })
    const before = storage.read()

    await createAccessInUse(storage, tokenInUse).activate(newToken)

    expect(storage.read()).toEqual({ ...before, accessToken: newToken })
  })
})

describe('the access in use: a replacement (006 FR-006a)', () => {
  it('writes the token and uses it only once it is written, everything else kept', async () => {
    const storage = memoryClientStorage({ ...activatedStore, mapShown: true })
    const before = storage.read()
    const access = createAccessInUse(storage, tokenInUse)
    const changed = vi.fn<() => void>()
    access.onChange(changed)

    const written = access.replace(newToken, neverCancelled)
    expect(access.token()).toBe(tokenInUse)

    expect(await written).toBe(AccessWrite.Kept)
    expect(access.token()).toBe(newToken)
    expect(storage.read()).toEqual({ ...before, accessToken: newToken })
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('keeps the token in use when the phone cannot write the new one', async () => {
    const access = createAccessInUse(refusingClientStorage(activatedStore), tokenInUse)
    const changed = vi.fn<() => void>()
    access.onChange(changed)

    expect(await access.replace(newToken, neverCancelled)).toBe(AccessWrite.NotKept)
    expect(access.token()).toBe(tokenInUse)
    expect(changed).not.toHaveBeenCalled()
  })

  it('writes nothing once it is cancelled', async () => {
    const storage = memoryClientStorage(activatedStore)
    const access = createAccessInUse(storage, tokenInUse)
    const cancelled = new AbortController()

    const written = access.replace(newToken, cancelled.signal)
    cancelled.abort()

    expect(await written).toBe(AccessWrite.Cancelled)
    expect(access.token()).toBe(tokenInUse)
    expect(storage.read().accessToken).toBe(tokenInUse)
  })

  it('goes back to the kept token from one held for the session only', async () => {
    const access = createAccessInUse(refusingClientStorage(activatedStore), tokenInUse)
    await access.activate(newToken)

    expect(await access.replace(tokenInUse, neverCancelled)).toBe(AccessWrite.Kept)
    expect(access.token()).toBe(tokenInUse)
  })
})

describe('the access in use: one attempt at a time', () => {
  it('cancels an older check when a newer one starts, and when a token is activated', async () => {
    const access = createAccessInUse(memoryClientStorage(activatedStore), tokenInUse)
    const first = access.startAttempt(newToken)
    const second = access.startAttempt(newToken)
    expect([first.signal.aborted, second.signal.aborted]).toEqual([true, false])

    await access.activate(newToken)
    expect(second.signal.aborted).toBe(true)
  })
})

describe('the access in use: another tab', () => {
  it('takes the token another tab kept, and says so', async () => {
    const { storage, changeElsewhere } = storageSharedWithAnotherTab(activatedStore)
    const access = createAccessInUse(storage, tokenInUse)
    const changed = vi.fn<() => void>()
    access.onChange(changed)

    await changeElsewhere(newToken)

    expect(access.token()).toBe(newToken)
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('goes on with its own token when another tab emptied the phone', async () => {
    const { storage, changeElsewhere } = storageSharedWithAnotherTab(activatedStore)
    const access = createAccessInUse(storage, tokenInUse)

    await changeElsewhere(undefined)

    expect(storage.read().accessToken).toBeUndefined()
    expect(access.token()).toBe(tokenInUse)
  })

  it('says nothing for a change that is not the token, nor after its listener left', async () => {
    const storage = memoryClientStorage(activatedStore)
    const access = createAccessInUse(storage, tokenInUse)
    const changed = vi.fn<() => void>()
    const leave = access.onChange(changed)

    await storage.update((store) => ({ ...store, mapShown: true }))
    expect(changed).not.toHaveBeenCalled()

    leave()
    await access.activate(newToken)
    expect(changed).not.toHaveBeenCalled()
  })
})
