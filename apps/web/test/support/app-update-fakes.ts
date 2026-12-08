import { act, renderHook } from '@testing-library/preact'
import { vi } from 'vitest'
import {
  type UpdateEnvironment,
  type UpdatePage,
  type UpdateRegisterOptions,
  useAppUpdate,
} from '../../src/app/use-app-update.ts'

export class FakeWorker extends EventTarget {
  state = 'installing'

  moveTo(state: string): void {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

export class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null
  update = vi.fn(() => Promise.resolve())

  find(): FakeWorker {
    const worker = new FakeWorker()
    this.installing = worker
    this.dispatchEvent(new Event('updatefound'))
    return worker
  }
}

export class FakeServiceWorkers extends EventTarget {
  controller: object | null = {}
}

export interface FakePage extends UpdatePage {
  window: EventTarget
  document: EventTarget & { visibilityState: DocumentVisibilityState; readyState: DocumentReadyState }
  serviceWorker: FakeServiceWorkers | undefined
  online: boolean
  reload: ReturnType<typeof vi.fn<() => void>>
  markReloadedForAFailedPart: ReturnType<typeof vi.fn<() => void>>
}

const visible: DocumentVisibilityState = 'visible'
const loaded: DocumentReadyState = 'complete'

export function fakePage(overrides: Partial<FakePage> = {}): FakePage {
  const page: FakePage = {
    window: new EventTarget(),
    document: Object.assign(new EventTarget(), {
      visibilityState: visible,
      readyState: loaded,
    }),
    serviceWorker: new FakeServiceWorkers(),
    online: true,
    isOnline: () => page.online,
    reload: vi.fn(),
    markReloadedForAFailedPart: vi.fn(),
    ...overrides,
  }

  return page
}

export interface Registered {
  register: ReturnType<typeof vi.fn<(options: UpdateRegisterOptions) => () => Promise<void>>>
  takeOver: ReturnType<typeof vi.fn<() => Promise<void>>>
  options: () => UpdateRegisterOptions
  registration: FakeRegistration
}

export function fakeRegister(registration = new FakeRegistration()): Registered {
  const takeOver = vi.fn(() => Promise.resolve())
  const register = vi.fn((options: UpdateRegisterOptions) => {
    options.onRegisteredSW('/sw.js', registration)
    return takeOver
  })

  return {
    register,
    takeOver,
    registration,
    options: () => {
      const options = register.mock.calls[0]?.[0]
      if (options === undefined) {
        throw new Error('Nothing was registered')
      }

      return options
    },
  }
}

export function start(
  page: FakePage,
  registered: Registered,
  reloadedForAFailedPart = false,
  riderActedAtLaunch = false,
) {
  const environment: UpdateEnvironment = {
    register: registered.register,
    page,
    reloadedForAFailedPart,
    riderActedAtLaunch,
  }

  return renderHook(() => useAppUpdate(environment))
}

export async function advance(milliseconds: number): Promise<void> {
  await act(() => {
    vi.advanceTimersByTime(milliseconds)
  })
}

export async function fire(target: EventTarget, event: Event): Promise<void> {
  await act(() => {
    target.dispatchEvent(event)
  })
}

export async function comeBack(page: FakePage): Promise<void> {
  page.document.visibilityState = 'visible'
  await fire(page.document, new Event('visibilitychange'))
}

export async function findAVersion(registered: Registered): Promise<FakeWorker> {
  let worker = new FakeWorker()
  await act(() => {
    worker = registered.registration.find()
  })

  return worker
}
