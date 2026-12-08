import { defaultClientStore } from '@nearby-departures/core'
import { act, cleanup, renderHook, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ReplaceRefusal,
  ReplaceState,
  replaceActivation,
  useReplaceActivation,
} from '../../src/activation/replace-activation.ts'
import { AccessCheck } from '../../src/api/api-client.ts'
import { accessOver, heldCheck, newToken, tokenInUse } from '../support/access.ts'
import { memoryClientStorage, refusingClientStorage, storageSharedWithAnotherTab } from '../support/client-storage.ts'

const activatedStore = { ...defaultClientStore(), accessToken: tokenInUse }
const neverCancelled = new AbortController().signal

describe('replacing an activation (006 FR-006a, data-model "Activation flow")', () => {
  it('writes the new token only after the server accepted it', async () => {
    const storage = memoryClientStorage(activatedStore)
    const held = heldCheck()
    const replaced = replaceActivation(newToken, { ...accessOver(storage), check: held.check }, neverCancelled)
    await Promise.resolve()
    expect(held.check).toHaveBeenCalledWith(newToken, neverCancelled)
    expect(storage.read().accessToken).toBe(tokenInUse)

    held.answer(AccessCheck.Accepted)

    expect(await replaced).toEqual({ state: ReplaceState.Replaced })
    expect(storage.read().accessToken).toBe(newToken)
  })

  it.each([
    [AccessCheck.Refused, ReplaceRefusal.Refused],
    [AccessCheck.Unreachable, ReplaceRefusal.Unreachable],
  ])('keeps the token in use when the check answers %s', async (outcome, refusal) => {
    const storage = memoryClientStorage(activatedStore)
    const access = accessOver(storage, outcome)

    expect(await replaceActivation(newToken, access, neverCancelled)).toEqual({ state: ReplaceState.Editing, refusal })
    expect(access.token()).toBe(tokenInUse)
    expect(storage.read()).toEqual(activatedStore)
  })

  it('keeps the token in use when the phone cannot keep the new one', async () => {
    const access = accessOver(refusingClientStorage(activatedStore))

    expect(await replaceActivation(newToken, access, neverCancelled)).toEqual({
      state: ReplaceState.Editing,
      refusal: ReplaceRefusal.NotKept,
    })
    expect(access.token()).toBe(tokenInUse)
  })

  it('is cancelled at once, whatever the check does, and ignores its late answer', async () => {
    const storage = memoryClientStorage(activatedStore)
    const held = heldCheck()
    const cancelled = new AbortController()
    const replaced = replaceActivation(newToken, { ...accessOver(storage), check: held.check }, cancelled.signal)

    cancelled.abort()
    expect(await replaced).toEqual({ state: ReplaceState.Cancelled })

    held.answer(AccessCheck.Accepted)
    await storage.update((store) => store)
    expect(storage.read().accessToken).toBe(tokenInUse)
  })

  it('is cancelled, not refused, when the rider cancels as the server refuses', async () => {
    const held = heldCheck()
    const cancelled = new AbortController()
    const access = { ...accessOver(memoryClientStorage(activatedStore)), check: held.check }
    const replaced = replaceActivation(newToken, access, cancelled.signal)

    held.answer(AccessCheck.Refused)
    cancelled.abort()

    expect(await replaced).toEqual({ state: ReplaceState.Cancelled })
  })

  it('is cancelled when the rider cancels as the server accepts', async () => {
    const storage = memoryClientStorage(activatedStore)
    const held = heldCheck()
    const cancelled = new AbortController()
    const replaced = replaceActivation(newToken, { ...accessOver(storage), check: held.check }, cancelled.signal)

    held.answer(AccessCheck.Accepted)
    cancelled.abort()

    expect(await replaced).toEqual({ state: ReplaceState.Cancelled })
    expect(storage.read().accessToken).toBe(tokenInUse)
  })

  it('answers Replaced for the token already in use once the server accepts it, writing nothing, and has a refused board asked again', async () => {
    const storage = memoryClientStorage(activatedStore)
    const before = storage.read()
    const access = accessOver(storage)
    const changed = vi.fn<() => void>()
    access.onChange(changed)

    expect(await replaceActivation(tokenInUse, access, neverCancelled)).toEqual({ state: ReplaceState.Replaced })
    expect(access.check).toHaveBeenCalledTimes(1)
    expect(storage.read()).toBe(before)
    expect(changed).toHaveBeenCalledTimes(1)
  })

  it('never calls a success the token in use that the server refuses', async () => {
    const access = accessOver(memoryClientStorage(activatedStore), AccessCheck.Refused)

    expect(await replaceActivation(tokenInUse, access, neverCancelled)).toEqual({
      state: ReplaceState.Editing,
      refusal: ReplaceRefusal.Refused,
    })
  })
})

describe('a replacement while another tab changes the activation (006 FR-006b, data-model "Activation flow")', () => {
  const newerToken = 'N3w2E1r0T9o8K7e6N5n4E3w2E1r0T9o8K7e6'

  afterEach(() => {
    cleanup()
  })

  async function checkingWhileAnotherTabKeeps(token: string | undefined, isTold: boolean, checked = newToken) {
    const tab = storageSharedWithAnotherTab(activatedStore)
    const held = heldCheck()
    const access = { ...accessOver(tab.storage), check: held.check }
    const { result } = renderHook(() => useReplaceActivation(access))
    await act(() => {
      result.current.start(checked)
    })
    await act(async () => {
      if (isTold) {
        await tab.changeElsewhere(token)
      } else {
        tab.writeElsewhere(token)
      }
    })

    return {
      keptOnThePhone: tab.keptOnThePhone,
      tokenInThisTab: access.token,
      answer: async (outcome: AccessCheck) => {
        await act(async () => {
          held.answer(outcome)
          await new Promise((resolve) => setTimeout(resolve))
        })

        return result.current.progress
      },
    }
  }

  describe.each([
    { when: 'this tab was told of it', isTold: true },
    { when: 'this tab was not told of it yet', isTold: false },
  ])('$when', ({ isTold }) => {
    it('never writes an older token over the newer one, and says that it was cancelled', async () => {
      const tab = await checkingWhileAnotherTabKeeps(newerToken, isTold)

      expect(await tab.answer(AccessCheck.Accepted)).toEqual({ state: ReplaceState.Cancelled })
      expect(tab.keptOnThePhone()).toContain(newerToken)
      expect(tab.keptOnThePhone()).not.toContain(newToken)
      expect(tab.tokenInThisTab()).toBe(newerToken)
    })

    it('says that the activation is in place when the other tab kept the same token', async () => {
      const tab = await checkingWhileAnotherTabKeeps(newToken, isTold)

      expect(await tab.answer(AccessCheck.Accepted)).toEqual({ state: ReplaceState.Replaced })
      expect(tab.keptOnThePhone()).toContain(newToken)
      expect(tab.tokenInThisTab()).toBe(newToken)
    })

    it.each([
      [AccessCheck.Refused, ReplaceRefusal.Refused],
      [AccessCheck.Unreachable, ReplaceRefusal.Unreachable],
    ])('keeps the newer token when the check answers %s', async (outcome, refusal) => {
      const tab = await checkingWhileAnotherTabKeeps(newerToken, isTold)

      expect(await tab.answer(outcome)).toEqual(
        isTold ? { state: ReplaceState.Cancelled } : { state: ReplaceState.Editing, refusal },
      )
      expect(tab.keptOnThePhone()).toContain(newerToken)
    })

    it('never calls in place the token already in use, checked again, once the other tab kept a newer one', async () => {
      const tab = await checkingWhileAnotherTabKeeps(newerToken, isTold, tokenInUse)

      expect(await tab.answer(AccessCheck.Accepted)).toEqual({ state: ReplaceState.Cancelled })
      expect(tab.keptOnThePhone()).toContain(newerToken)
      expect(tab.tokenInThisTab()).toBe(newerToken)
    })
  })

  it('goes on when another tab emptied the phone', async () => {
    const tab = await checkingWhileAnotherTabKeeps(undefined, true)

    expect(await tab.answer(AccessCheck.Accepted)).toEqual({ state: ReplaceState.Replaced })
    expect(tab.keptOnThePhone()).toContain(newToken)
  })

  it('goes on when another tab wrote something else with the same activation', async () => {
    const tab = await checkingWhileAnotherTabKeeps(tokenInUse, true)

    expect(await tab.answer(AccessCheck.Accepted)).toEqual({ state: ReplaceState.Replaced })
    expect(tab.keptOnThePhone()).toContain(newToken)
  })
})

describe('the progress of a replacement', () => {
  afterEach(() => {
    cleanup()
  })

  it('is the one of the last check started: the end of an older one changes nothing', async () => {
    const held = heldCheck()
    const storage = memoryClientStorage(activatedStore)
    const access = { ...accessOver(storage), check: held.check }
    const { result } = renderHook(() => useReplaceActivation(access))

    await act(async () => {
      result.current.start('older-token-0123456789abcdefghijklmnopq')
      result.current.start(newToken)
      await new Promise((resolve) => setTimeout(resolve))
    })
    expect(result.current.progress).toEqual({ state: ReplaceState.Checking })

    await act(async () => {
      held.answer(AccessCheck.Accepted)
      await Promise.resolve()
      await storage.update((store) => store)
    })
    await waitFor(() => {
      expect(result.current.progress).toEqual({ state: ReplaceState.Replaced })
    })
  })
})
