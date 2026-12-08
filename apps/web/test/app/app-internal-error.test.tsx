import { defaultClientStore } from '@nearby-departures/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ApiClient, ApiOutcome } from '../../src/api/api-client.ts'
import { ActivationOutcome } from '../../src/app/activation.ts'
import { App } from '../../src/app/app.tsx'
import { createTiming } from '../../src/app/timing.ts'
import { t } from '../../src/i18n/t.ts'
import { accessOver } from '../support/access.ts'
import { memoryClientStorage } from '../support/client-storage.ts'
import { fakeGeolocation } from '../support/fake-geolocation.ts'
import { nearbyBoardAt } from '../support/fake-nearby-api.ts'

const failing = vi.hoisted(() => ({ board: false, start: false }))

vi.mock('../../src/board/board-screen.tsx', async (load) => {
  const real = await load<typeof import('../../src/board/board-screen.tsx')>()

  return {
    ...real,
    BoardScreen: (props: Parameters<typeof real.BoardScreen>[0]) => {
      if (failing.board) {
        throw new Error('a secret technical text')
      }

      return <real.BoardScreen {...props} />
    },
  }
})

vi.mock('../../src/start/start-screen.tsx', async (load) => {
  const real = await load<typeof import('../../src/start/start-screen.tsx')>()

  return {
    ...real,
    StartScreen: (props: Parameters<typeof real.StartScreen>[0]) => {
      if (failing.start) {
        throw new Error('a secret technical text')
      }

      return <real.StartScreen {...props} />
    },
  }
})

const retry = t('state.action.retry')
const homePage = t('start.title')
const reload = t('state.action.reload')

function renderApp() {
  const storage = memoryClientStorage(defaultClientStore())
  const geolocation = fakeGeolocation()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App
        activation={{ outcome: ActivationOutcome.Activated, accessToken: 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6' }}
        apiClient={{
          nearby: vi.fn<ApiClient['nearby']>(() =>
            Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
          ),
          searchStops: vi.fn<ApiClient['searchStops']>(),
          stopBoard: vi.fn<ApiClient['stopBoard']>(),
        }}
        access={accessOver(storage)}
        geolocation={geolocation}
        storage={storage}
        timing={createTiming({ mark: () => undefined, getEntriesByName: () => [] })}
      />
    </QueryClientProvider>,
  )

  return geolocation
}

function tapOn(name: string): void {
  const action = screen.getByRole('button', { name })
  action.focus()
  fireEvent.click(action)
}

function actions(): (string | null)[] {
  return [...document.querySelectorAll('.state-action')].map((action) => action.textContent)
}

beforeEach(() => {
  window.history.replaceState(null, '')
  vi.stubGlobal('reportError', vi.fn())
  failing.board = true
  failing.start = false
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the app when one of its screens fails (006 US8, Review J)', () => {
  it('asks for no position while the display shows', () => {
    const geolocation = renderApp()

    expect(actions()).toEqual([retry, homePage])
    expect(geolocation.watchOptions).toBeUndefined()
    expect(geolocation.currentOptions).toBeUndefined()
  })

  it('keeps what the display says while the menu opens and closes over it (I1)', async () => {
    renderApp()
    tapOn(retry)
    expect(actions()).toEqual([homePage, reload])

    tapOn(t('menu.open'))
    await screen.findByRole('navigation', { name: t('menu.open') })
    expect(actions()).toEqual([homePage, reload])
    expect(screen.getByRole('navigation').contains(document.activeElement)).toBe(true)

    await act(() => {
      window.history.back()
    })
    await waitFor(() => {
      expect(screen.queryByRole('navigation')).toBeNull()
    })
    expect(actions()).toEqual([homePage, reload])
  })

  it('puts the focus on the board that « Réessayer » brings back at the launch (I6)', async () => {
    const geolocation = renderApp()
    failing.board = false
    tapOn(retry)
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: t('state.locating.title') }))

    await act(() => {
      geolocation.cachedFix({ latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 })
    })
    const list = await screen.findByRole('list', { name: t('board.departures') })
    await waitFor(() => {
      expect(document.activeElement).toBe(list)
    })
  })

  it('offers no way to the Page d’accueil when it is the one that fails', async () => {
    failing.start = true
    renderApp()
    tapOn(homePage)

    await waitFor(() => {
      expect(actions()).toEqual([retry, reload])
    })
    tapOn(retry)
    expect(actions()).toEqual([reload])
  })
})
