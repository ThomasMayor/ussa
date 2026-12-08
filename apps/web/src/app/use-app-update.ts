import { useEffect, useState } from 'preact/hooks'
import * as z from 'zod/mini'
import {
  initialUpdateState,
  messageHoldMilliseconds,
  nextUpdateState,
  reloadLimitMilliseconds,
  showsUpdateMessage,
  updateBoundMilliseconds,
  UpdateEvent,
  UpdatePhase,
} from './app-update.ts'

export interface UpdateWorker extends EventTarget {
  readonly state: string
}

export interface UpdateRegistration extends EventTarget {
  readonly installing: UpdateWorker | null
  update(): Promise<unknown>
}

export interface UpdateRegisterOptions {
  onNeedReload: () => void
  onNeedRefresh: () => void
  onRegisteredSW: (scriptUrl: string, registration: UpdateRegistration | undefined) => void
  onRegisterError: () => void
}

export type RegisterUpdates = (options: UpdateRegisterOptions) => () => Promise<void>

export interface UpdatePage {
  window: EventTarget
  document: EventTarget & { readonly visibilityState: DocumentVisibilityState; readonly readyState: DocumentReadyState }
  serviceWorker: (EventTarget & { readonly controller: object | null }) | undefined
  isOnline(): boolean
  reload(): void
  markReloadedForAFailedPart(): void
}

export interface UpdateEnvironment {
  register: RegisterUpdates
  page: UpdatePage
  reloadedForAFailedPart: boolean
  riderActedAtLaunch?: boolean
}

const failedPartMark = 'reloadedForAFailedPart'
const failedPartMarkSchema = z.object({ [failedPartMark]: z.literal(true) })
const riderActions = ['pointerdown', 'keydown', 'click', 'popstate']

export function reloadedForAFailedPartOf(state: unknown): boolean {
  return failedPartMarkSchema.safeParse(state).success
}

export function withFailedPartMark(state: unknown): object {
  return { ...(typeof state === 'object' && state !== null ? state : {}), [failedPartMark]: true }
}

export function browserUpdatePage(window: Window): UpdatePage {
  const serviceWorker: ServiceWorkerContainer | undefined = window.navigator.serviceWorker

  return {
    window,
    document: window.document,
    serviceWorker,
    isOnline: () => window.navigator.onLine,
    reload: () => {
      window.location.reload()
    },
    markReloadedForAFailedPart: () => {
      window.history.replaceState(withFailedPartMark(window.history.state), '')
    },
  }
}

function startAppUpdate(environment: UpdateEnvironment, onShown: (shown: boolean) => void): () => void {
  const { page } = environment
  const stops: (() => void)[] = []
  let state = { ...initialUpdateState, acted: environment.riderActedAtLaunch === true }
  let takeOver: (() => Promise<void>) | undefined
  let registration: UpdateRegistration | undefined
  let reloading = false
  let failedPartReloading = false
  let boundTimer: ReturnType<typeof setTimeout> | undefined
  let holdTimer: ReturnType<typeof setTimeout> | undefined

  function listen(target: EventTarget, type: string, listener: (event: Event) => void, capture = false): void {
    target.addEventListener(type, listener, { capture })
    stops.push(() => {
      target.removeEventListener(type, listener, { capture })
    })
  }

  function later(milliseconds: number, run: () => void): ReturnType<typeof setTimeout> {
    const timer = setTimeout(run, milliseconds)
    stops.push(() => {
      clearTimeout(timer)
    })

    return timer
  }

  function controlled(): boolean {
    const container = page.serviceWorker

    return container !== undefined && container.controller !== null
  }

  function reloadOnce(): void {
    if (reloading) {
      return
    }

    reloading = true
    page.reload()
  }

  function askTakeOver(): void {
    void takeOver?.().catch(() => undefined)
    later(reloadLimitMilliseconds, () => {
      dispatch(UpdateEvent.ReloadMissed)
    })
  }

  function dispatch(event: UpdateEvent): void {
    const before = state
    state = nextUpdateState(state, event)
    const wasShown = showsUpdateMessage(before.phase)
    const isShown = showsUpdateMessage(state.phase)

    if (event === UpdateEvent.Found && before.phase !== UpdatePhase.Updating && state.phase === UpdatePhase.Updating) {
      boundTimer = later(updateBoundMilliseconds, () => {
        dispatch(UpdateEvent.BoundPassed)
      })
    }

    if (state.phase !== UpdatePhase.Updating) {
      clearTimeout(boundTimer)
    }

    if (!wasShown && isShown) {
      holdTimer = later(messageHoldMilliseconds, () => {
        dispatch(UpdateEvent.MessageHeld)
      })
    }

    if (!isShown) {
      clearTimeout(holdTimer)
    }

    if (before.phase !== UpdatePhase.Reloading && state.phase === UpdatePhase.Reloading) {
      askTakeOver()
    }

    onShown(isShown || failedPartReloading)
  }

  function watchFound(worker: UpdateWorker): void {
    dispatch(UpdateEvent.Found)
    listen(worker, 'statechange', () => {
      if (worker.state === 'installed') {
        dispatch(UpdateEvent.Ready)
      }

      if (worker.state === 'redundant') {
        dispatch(UpdateEvent.Failed)
      }
    })
  }

  function watchRegistration(handed: UpdateRegistration | undefined): void {
    if (handed === undefined) {
      return
    }

    registration = handed
    if (handed.installing !== null && controlled()) {
      watchFound(handed.installing)
    }

    listen(handed, 'updatefound', () => {
      if (handed.installing !== null && controlled()) {
        watchFound(handed.installing)
      }
    })
  }

  function register(): void {
    if (page.serviceWorker === undefined) {
      return
    }

    takeOver = environment.register({
      onNeedReload: () => undefined,
      onNeedRefresh: () => {
        if (controlled()) {
          dispatch(UpdateEvent.Ready)
        }
      },
      onRegisteredSW: (_scriptUrl, handed) => {
        watchRegistration(handed)
      },
      onRegisterError: () => undefined,
    })
  }

  function onPartFailed(event: Event): void {
    if (environment.reloadedForAFailedPart || !controlled()) {
      return
    }

    event.preventDefault()
    if (failedPartReloading) {
      return
    }

    failedPartReloading = true
    onShown(true)
    later(messageHoldMilliseconds, () => {
      page.markReloadedForAFailedPart()
      reloadOnce()
    })
  }

  for (const action of riderActions) {
    listen(
      page.window,
      action,
      () => {
        dispatch(UpdateEvent.RiderActed)
      },
      true,
    )
  }

  listen(page.document, 'visibilitychange', () => {
    if (page.document.visibilityState !== 'visible') {
      return
    }

    dispatch(UpdateEvent.CameBack)
    if (page.isOnline()) {
      void registration?.update().catch(() => undefined)
    }
  })

  if (page.serviceWorker !== undefined) {
    listen(page.serviceWorker, 'controllerchange', () => {
      if (state.phase === UpdatePhase.Reloading) {
        reloadOnce()
        return
      }

      dispatch(UpdateEvent.TakenElsewhere)
    })
  }

  listen(page.window, 'vite:preloadError', onPartFailed)

  if (page.document.readyState === 'complete') {
    register()
  } else {
    listen(page.window, 'load', register)
  }

  return () => {
    for (const stop of stops) {
      stop()
    }
  }
}

export function useAppUpdate(environment: UpdateEnvironment | undefined): boolean {
  const [shown, setShown] = useState(false)

  useEffect(() => (environment === undefined ? undefined : startAppUpdate(environment, setShown)), [environment])

  return shown
}
