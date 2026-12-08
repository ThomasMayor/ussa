import { act, cleanup } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { messageHoldMilliseconds, updateBoundMilliseconds } from '../../src/app/app-update.ts'
import {
  advance,
  comeBack,
  fakePage,
  fakeRegister,
  FakeRegistration,
  FakeServiceWorkers,
  FakeWorker,
  findAVersion,
  fire,
  start,
} from '../support/app-update-fakes.ts'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('004 useAppUpdate: registering (research R7, FR-011)', () => {
  it('registers only after the page has loaded', async () => {
    const page = fakePage()
    page.document.readyState = 'loading'
    const registered = fakeRegister()

    start(page, registered)
    expect(registered.register).not.toHaveBeenCalled()

    await fire(page.window, new Event('load'))
    expect(registered.register).toHaveBeenCalledTimes(1)
  })

  it('registers at once when the page has already loaded, giving onNeedReload so that the library never reloads', () => {
    const page = fakePage()
    const registered = fakeRegister()

    start(page, registered)

    expect(registered.register).toHaveBeenCalledTimes(1)
    registered.options().onNeedReload()
    expect(page.reload).not.toHaveBeenCalled()
  })

  it('in a browser without service workers registers nothing and shows nothing', () => {
    const page = fakePage({ serviceWorker: undefined })
    const registered = fakeRegister()

    const { result } = start(page, registered)

    expect(registered.register).not.toHaveBeenCalled()
    expect(result.current).toBe(false)
  })

  it('shows nothing while no new version is known', () => {
    const { result } = start(fakePage(), fakeRegister())

    expect(result.current).toBe(false)
  })
})

describe('found, ready and failed (research R7 "Seen by T047")', () => {
  it('a version found while a worker controls the page shows the message', async () => {
    const registered = fakeRegister()
    const { result } = start(fakePage(), registered)

    await findAVersion(registered)

    expect(result.current).toBe(true)
  })

  it('a first install, on a page no worker controls, is not an event', async () => {
    const page = fakePage()
    page.serviceWorker = Object.assign(new FakeServiceWorkers(), { controller: null })
    const registered = fakeRegister()
    const { result } = start(page, registered)

    const worker = await findAVersion(registered)
    await act(() => {
      worker.moveTo('installed')
    })
    await advance(messageHoldMilliseconds)

    expect(result.current).toBe(false)
    expect(registered.takeOver).not.toHaveBeenCalled()
  })

  it('a worker already installing when the registration is handed over counts as found', () => {
    const registration = new FakeRegistration()
    registration.installing = new FakeWorker()
    const registered = fakeRegister(registration)

    const { result } = start(fakePage(), registered)

    expect(result.current).toBe(true)
  })

  it('the found worker installed, then the 1-second hold, tells the worker to take over once', async () => {
    const registered = fakeRegister()
    const { result } = start(fakePage(), registered)
    const worker = await findAVersion(registered)

    await act(() => {
      worker.moveTo('installed')
    })
    expect(registered.takeOver).not.toHaveBeenCalled()
    await advance(messageHoldMilliseconds - 1)
    expect(registered.takeOver).not.toHaveBeenCalled()
    await advance(1)

    expect(registered.takeOver).toHaveBeenCalledTimes(1)
    expect(result.current).toBe(true)
  })

  it("the library's needs-refresh for a version already waiting shows the message, then takes over after the hold", async () => {
    const registered = fakeRegister()
    const { result } = start(fakePage(), registered)

    await act(() => {
      registered.options().onNeedRefresh()
    })
    expect(result.current).toBe(true)
    await advance(messageHoldMilliseconds)

    expect(registered.takeOver).toHaveBeenCalledTimes(1)
  })

  it('the installing worker turning redundant takes the message away', async () => {
    const registered = fakeRegister()
    const { result } = start(fakePage(), registered)
    const worker = await findAVersion(registered)

    await act(() => {
      worker.moveTo('redundant')
    })

    expect(result.current).toBe(false)
  })

  it('a second version found in the same page load gives its own found and ready', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    const { result } = start(page, registered)
    const first = await findAVersion(registered)
    await act(() => {
      first.moveTo('redundant')
    })

    const second = await findAVersion(registered)
    await act(() => {
      second.moveTo('installed')
    })
    await comeBack(page)
    expect(result.current).toBe(true)
    await advance(messageHoldMilliseconds)

    expect(registered.takeOver).toHaveBeenCalledTimes(1)
  })

  it('the bound, 10 seconds after the version was found, takes the message away and asks no take-over', async () => {
    const registered = fakeRegister()
    const { result } = start(fakePage(), registered)
    const worker = await findAVersion(registered)

    await advance(updateBoundMilliseconds - 1)
    expect(result.current).toBe(true)
    await advance(1)
    expect(result.current).toBe(false)
    await act(() => {
      worker.moveTo('installed')
    })

    expect(registered.takeOver).not.toHaveBeenCalled()
  })
})

describe('the bound counts from the version that showed the message', () => {
  it('a version found after a tap starts no bound: a later one, found after a return, keeps its own 10 seconds', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    const { result } = start(page, registered)
    await fire(page.window, new Event('pointerdown'))
    await findAVersion(registered)
    await advance(updateBoundMilliseconds - 1000)

    await comeBack(page)
    await findAVersion(registered)
    await advance(2000)

    expect(result.current).toBe(true)
  })
})

describe('the rider acting, and a return (FR-015a)', () => {
  it('counts the link that opened the app as an action: a new version never reloads the page while it is checked (006 FR-006b)', async () => {
    const registered = fakeRegister()
    const { result } = start(fakePage(), registered, false, true)

    await findAVersion(registered)

    expect(result.current).toBe(false)
  })

  for (const [name, type] of [
    ['a tap', 'pointerdown'],
    ['a key', 'keydown'],
    ['a click without a pointer, as from a screen reader', 'click'],
    ['a screen opened by back', 'popstate'],
  ] as const) {
    it(`after ${name}, a version found shows no message and reloads nothing`, async () => {
      const page = fakePage()
      const registered = fakeRegister()
      const { result } = start(page, registered)

      await fire(page.window, new Event(type))
      const worker = await findAVersion(registered)
      await act(() => {
        worker.moveTo('installed')
      })
      await advance(messageHoldMilliseconds)

      expect(result.current).toBe(false)
      expect(registered.takeOver).not.toHaveBeenCalled()
    })
  }

  it('a tap during the hold stops the update', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    const { result } = start(page, registered)
    const worker = await findAVersion(registered)
    await act(() => {
      worker.moveTo('installed')
    })

    await fire(page.window, new Event('pointerdown'))
    await advance(messageHoldMilliseconds)

    expect(result.current).toBe(false)
    expect(registered.takeOver).not.toHaveBeenCalled()
  })

  it('a return asks the registration to look again and clears the rider acting', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    const { result } = start(page, registered)
    await fire(page.window, new Event('pointerdown'))

    await comeBack(page)
    await findAVersion(registered)

    expect(registered.registration.update).toHaveBeenCalledTimes(1)
    expect(result.current).toBe(true)
  })

  it('a return without network asks nothing', async () => {
    const page = fakePage()
    page.online = false
    const registered = fakeRegister()
    start(page, registered)

    await comeBack(page)

    expect(registered.registration.update).not.toHaveBeenCalled()
  })

  it('going to the background is not a return', async () => {
    const page = fakePage()
    const registered = fakeRegister()
    start(page, registered)

    page.document.visibilityState = 'hidden'
    await fire(page.document, new Event('visibilitychange'))

    expect(registered.registration.update).not.toHaveBeenCalled()
  })
})
