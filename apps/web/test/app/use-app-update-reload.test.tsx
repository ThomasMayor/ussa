import { act, cleanup } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { messageHoldMilliseconds, reloadLimitMilliseconds } from '../../src/app/app-update.ts'
import { reloadedForAFailedPartOf, withFailedPartMark } from '../../src/app/use-app-update.ts'
import {
  advance,
  comeBack,
  type FakePage,
  fakePage,
  fakeRegister,
  FakeServiceWorkers,
  findAVersion,
  fire,
  type Registered,
  start,
} from '../support/app-update-fakes.ts'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('the take-over and the reload', () => {
  async function reachReloading(page: FakePage, registered: Registered) {
    const hook = start(page, registered)
    const worker = await findAVersion(registered)
    await act(() => {
      worker.moveTo('installed')
    })
    await advance(messageHoldMilliseconds)

    return hook
  }

  it('reloads the page once on controllerchange, only after this page asked for the take-over', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    await reachReloading(page, registered)

    await fire(page.serviceWorker ?? new EventTarget(), new Event('controllerchange'))
    await fire(page.serviceWorker ?? new EventTarget(), new Event('controllerchange'))

    expect(page.reload).toHaveBeenCalledTimes(1)
  })

  it('a take-over this page did not ask for reloads nothing', async () => {
    const page = fakePage()
    start(page, fakeRegister())

    await fire(page.serviceWorker ?? new EventTarget(), new Event('controllerchange'))

    expect(page.reload).not.toHaveBeenCalled()
  })

  it('a tap while reloading does not stop the reload', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    await reachReloading(page, registered)

    await fire(page.window, new Event('pointerdown'))
    await fire(page.serviceWorker ?? new EventTarget(), new Event('controllerchange'))

    expect(page.reload).toHaveBeenCalledTimes(1)
  })

  it('when the take-over never reloads, the message goes 5 seconds later and no take-over is asked again', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    const { result } = await reachReloading(page, registered)

    await advance(reloadLimitMilliseconds - 1)
    expect(result.current).toBe(true)
    await advance(1)
    expect(result.current).toBe(false)

    await act(() => {
      registered.options().onNeedRefresh()
    })
    await comeBack(page)
    await advance(messageHoldMilliseconds)
    await fire(page.serviceWorker ?? new EventTarget(), new Event('controllerchange'))

    expect(result.current).toBe(false)
    expect(registered.takeOver).toHaveBeenCalledTimes(1)
    expect(page.reload).not.toHaveBeenCalled()
  })
})

describe('a part of the app that fails to load (FR-016, research R7)', () => {
  async function failToLoadAPart(page: FakePage): Promise<Event> {
    const event = new Event('vite:preloadError', { cancelable: true })
    await fire(page.window, event)

    return event
  }

  it('on a page a worker controls: the message, then one reload after the hold, also after the rider acted', async () => {
    const page = fakePage()
    const { result } = start(page, fakeRegister())
    await fire(page.window, new Event('pointerdown'))

    const event = await failToLoadAPart(page)
    expect(result.current).toBe(true)
    expect(event.defaultPrevented).toBe(true)
    await advance(messageHoldMilliseconds - 1)
    expect(page.reload).not.toHaveBeenCalled()
    await advance(1)
    await failToLoadAPart(page)
    await advance(messageHoldMilliseconds)

    expect(page.markReloadedForAFailedPart).toHaveBeenCalledTimes(1)
    expect(page.markReloadedForAFailedPart.mock.invocationCallOrder[0]).toBeLessThan(
      page.reload.mock.invocationCallOrder[0] ?? 0,
    )
    expect(page.reload).toHaveBeenCalledTimes(1)
  })

  it('never twice in a row: after a reload for a failed part, nothing is shown and the failure goes on', async () => {
    const page = fakePage()
    const { result } = start(page, fakeRegister(), true)

    const event = await failToLoadAPart(page)
    await advance(messageHoldMilliseconds)

    expect(result.current).toBe(false)
    expect(event.defaultPrevented).toBe(false)
    expect(page.reload).not.toHaveBeenCalled()
  })

  it('on a page no worker controls nothing changes: no message, no reload', async () => {
    const page = fakePage()
    page.serviceWorker = Object.assign(new FakeServiceWorkers(), { controller: null })
    const { result } = start(page, fakeRegister())

    const event = await failToLoadAPart(page)
    await advance(messageHoldMilliseconds)

    expect(result.current).toBe(false)
    expect(event.defaultPrevented).toBe(false)
    expect(page.reload).not.toHaveBeenCalled()
  })
})

describe('the mark of a reload for a failed part, kept in the current history entry', () => {
  it('is added to the entry, which keeps everything else', () => {
    const entry = { screen: { kind: 'Board' }, depth: 1 }

    expect(reloadedForAFailedPartOf(withFailedPartMark(entry))).toBe(true)
    expect(withFailedPartMark(entry)).toMatchObject(entry)
  })

  it('is absent from any other state', () => {
    for (const state of [null, undefined, 'text', { screen: { kind: 'Board' }, depth: 1 }]) {
      expect(reloadedForAFailedPartOf(state)).toBe(false)
    }
  })

  it('is added to an empty state', () => {
    expect(reloadedForAFailedPartOf(withFailedPartMark(null))).toBe(true)
  })
})

describe('Review F: who may take a version, and the timers cleared', () => {
  it("on a page no worker controls, the library's needs-refresh shows nothing and asks no take-over (I1)", async () => {
    const page = fakePage()
    page.serviceWorker = Object.assign(new FakeServiceWorkers(), { controller: null })
    const registered = fakeRegister()
    const { result } = start(page, registered)

    await act(() => {
      registered.options().onNeedRefresh()
    })
    await advance(messageHoldMilliseconds + reloadLimitMilliseconds)

    expect(result.current).toBe(false)
    expect(registered.takeOver).not.toHaveBeenCalled()
  })

  it('without network, a version already waiting on the phone is still taken, after the hold (I3)', async () => {
    const page = fakePage()
    page.online = false
    const registered = fakeRegister()
    const { result } = start(page, registered)

    await act(() => {
      registered.options().onNeedRefresh()
    })
    expect(result.current).toBe(true)
    await advance(messageHoldMilliseconds)

    expect(registered.takeOver).toHaveBeenCalledTimes(1)
  })

  it('a message that went and came back waits a whole second again before the take-over (M1, the hold cleared)', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    start(page, registered)
    const worker = await findAVersion(registered)
    await advance(500)
    await fire(page.window, new Event('pointerdown'))
    await advance(100)
    await act(() => {
      worker.moveTo('installed')
    })
    await advance(200)

    await comeBack(page)
    await advance(messageHoldMilliseconds - 1)
    expect(registered.takeOver).not.toHaveBeenCalled()
    await advance(1)

    expect(registered.takeOver).toHaveBeenCalledTimes(1)
  })

  it('the bound of a version postponed by a tap does not cut the message of a later return (M1, the bound cleared)', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    start(page, registered)
    const worker = await findAVersion(registered)
    await advance(2000)
    await fire(page.window, new Event('pointerdown'))
    await advance(1000)
    await act(() => {
      worker.moveTo('installed')
    })
    await advance(6500)

    await comeBack(page)
    await advance(messageHoldMilliseconds)

    expect(registered.takeOver).toHaveBeenCalledTimes(1)
  })

  it('a second version found while the message shows starts no bound of its own (M2)', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    start(page, registered)
    const first = await findAVersion(registered)
    await advance(200)
    await act(() => {
      first.moveTo('installed')
    })
    await advance(300)
    await findAVersion(registered)
    await advance(100)
    await fire(page.window, new Event('pointerdown'))
    await advance(8900)

    await comeBack(page)
    await advance(messageHoldMilliseconds)

    expect(registered.takeOver).toHaveBeenCalledTimes(1)
  })

  it('a version another window took is forgotten: the next return shows nothing (S2)', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    const { result } = start(page, registered)
    await fire(page.window, new Event('pointerdown'))
    await act(() => {
      registered.options().onNeedRefresh()
    })

    await fire(page.serviceWorker ?? new EventTarget(), new Event('controllerchange'))
    await comeBack(page)
    await advance(messageHoldMilliseconds + reloadLimitMilliseconds)

    expect(result.current).toBe(false)
    expect(registered.takeOver).not.toHaveBeenCalled()
    expect(page.reload).not.toHaveBeenCalled()
  })
})
