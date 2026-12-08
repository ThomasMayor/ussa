import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/preact'
import { type ComponentChildren, render } from 'preact'
import { useLayoutEffect, useState } from 'preact/hooks'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startApp } from '../../src/errors/start-app.tsx'
import { ScreenErrorBoundary } from '../../src/errors/screen-error-boundary.tsx'
import { t } from '../../src/i18n/t.ts'
import { advance, fakePage, fakeRegister, findAVersion } from '../support/app-update-fakes.ts'

const appName = t('app.name')
const onReload = vi.fn<() => void>()
const reported = vi.fn<(error: unknown) => void>()
let root: HTMLElement

function FailsAtATap() {
  const [failed, setFailed] = useState(false)

  if (failed) {
    throw new Error('a secret technical text')
  }

  return (
    <button
      type="button"
      onClick={() => {
        setFailed(true)
      }}
    >
      {t('state.action.backToBoard')}
    </button>
  )
}

function FailsAtOnce(): never {
  throw new Error('a secret technical text')
}

function FailsInALayoutEffect() {
  useLayoutEffect(() => {
    throw new Error('a secret technical text')
  }, [])

  return null
}

function started(app: ComponentChildren, riderActed = false) {
  return Promise.resolve({ app, riderActed })
}

function appTitle(): string | undefined {
  return screen.queryByRole('heading', { level: 1 })?.textContent ?? undefined
}

function actions(): (string | null)[] {
  return [...document.querySelectorAll('.state-action')].map((action) => action.textContent)
}

beforeEach(() => {
  root = document.createElement('div')
  root.innerHTML = '<main class="start-fallback">the static fallback</main>'
  document.body.append(root)
  vi.stubGlobal('reportError', reported)
})

afterEach(() => {
  render(null, root)
  root.remove()
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('the start of the app (006 T086, data-model "Internal error", FR-046)', () => {
  it('puts the app in place of the static fallback', async () => {
    await startApp({ root, start: () => started(<p className="the-board" />), onReload })

    expect(root.innerHTML).toBe('<p class="the-board"></p>')
  })

  it('says that the app could not start when what comes before the first drawing fails', async () => {
    await startApp({ root, start: () => Promise.reject(new Error('a secret technical text')), onReload })

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${appName} n'a pas pu démarrer`)
    expect(document.querySelector('.state-text')?.textContent).toBe("Rechargez l'app pour réessayer.")
    expect(document.querySelector('.start-fallback')).toBeNull()
    expect(document.body.textContent).not.toContain('technical')
    expect(screen.queryByRole('button', { name: t('menu.open') })).toBeNull()
    expect(actions()).toEqual([t('state.action.reload')])
    fireEvent.click(screen.getByRole('button', { name: t('state.action.reload') }))
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('says so too when the first drawing itself fails', async () => {
    await startApp({ root, start: () => started(<FailsAtOnce />), onReload })

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${appName} n'a pas pu démarrer`)
    })
    expect(actions()).toEqual([t('state.action.reload')])
  })

  it('never says that the app did not start when it fails later', async () => {
    await startApp({ root, start: () => started(<FailsAtATap />), onReload })
    fireEvent.click(screen.getByRole('button', { name: t('state.action.backToBoard') }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`${appName} a rencontré un problème`)
    })
    expect(actions()).toEqual([t('state.action.reload')])
  })
})

describe('what stays true when a screen fails in the very first drawing (006 Review J, M2)', () => {
  it('counts the app as started for a later failure of what holds the screens', async () => {
    const app = (
      <>
        <ScreenErrorBoundary place="board" onHomePage={undefined} onReload={onReload}>
          <FailsInALayoutEffect />
        </ScreenErrorBoundary>
        <FailsAtATap />
      </>
    )
    await startApp({ root, start: () => started(app), onReload })
    fireEvent.click(await screen.findByRole('button', { name: t('state.action.backToBoard') }))

    await waitFor(() => {
      expect(actions()).toEqual([t('state.action.reload')])
    })
    expect(appTitle()).toBe(`${appName} a rencontré un problème`)
  })
})

describe('a failed app and a new version (006 Review J, I2; 006 FR-050, 004 FR-015)', () => {
  function updatesOf(page = fakePage(), registered = fakeRegister()) {
    return { page, registered, updates: { page, register: registered.register, reloadedForAFailedPart: false } }
  }

  async function comesReady(registered: ReturnType<typeof fakeRegister>): Promise<void> {
    const worker = await findAVersion(registered)
    await act(() => {
      worker.moveTo('installed')
      registered.options().onNeedRefresh()
    })
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  for (const { name, start } of [
    { name: 'the start was refused', start: () => Promise.reject(new Error('a secret technical text')) },
    { name: 'the first drawing failed', start: () => started(<FailsAtOnce />) },
  ]) {
    it(`looks for a new version although ${name}, says so, and reloads once it has taken over`, async () => {
      const { page, registered, updates } = updatesOf()
      await act(() => startApp({ root, start, updates, onReload }))
      expect(registered.register).toHaveBeenCalledTimes(1)

      await comesReady(registered)
      expect(document.querySelector('.update-message')).not.toBeNull()
      await advance(1000)
      expect(registered.takeOver).toHaveBeenCalledTimes(1)
      page.serviceWorker?.dispatchEvent(new Event('controllerchange'))
      expect(page.reload).toHaveBeenCalledTimes(1)
      expect(onReload).not.toHaveBeenCalled()
    })
  }

  it('never reloads by itself without a new version', async () => {
    const { page, registered, updates } = updatesOf()
    const start = () => Promise.reject(new Error('a secret technical text'))
    await act(() => startApp({ root, start, updates, onReload }))
    expect(registered.register).toHaveBeenCalledTimes(1)
    await advance(60_000)

    expect(registered.takeOver).not.toHaveBeenCalled()
    expect(page.reload).not.toHaveBeenCalled()
    expect(appTitle()).toBe(`${appName} n'a pas pu démarrer`)
  })
})
