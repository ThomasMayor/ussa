import { favouriteOf, TransportMode } from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type ApiClient, ApiOutcome } from '../../src/api/api-client.ts'
import type { AppApiClient } from '../../src/app/screen-rules.ts'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import { accessOver } from '../support/access.ts'
import { memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'
import { fakeGeolocation } from '../support/fake-geolocation.ts'
import { nextFrame } from '../support/frames.ts'
import { nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { App } from '../../src/app/app.tsx'
import { ActivationOutcome } from '../../src/app/activation.ts'
import { createTiming } from '../../src/app/timing.ts'
import { historyEntryOf, ScreenKind, StartScreenWay } from '../../src/app/use-screen-history.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'

function renderApp(
  activated: boolean,
  calls: Pick<ApiClient, 'nearby'> & Partial<AppApiClient>,
  storage = refusingClientStorage(),
) {
  const geolocation = fakeGeolocation()
  const apiClient: AppApiClient = {
    searchStops: vi.fn<ApiClient['searchStops']>(),
    stopBoard: vi.fn<ApiClient['stopBoard']>(),
    ...calls,
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App
        activation={
          activated
            ? { outcome: ActivationOutcome.Activated, accessToken }
            : { outcome: ActivationOutcome.NotActivated }
        }
        apiClient={apiClient}
        access={accessOver(storage)}
        geolocation={geolocation}
        storage={storage}
        timing={createTiming(undefined)}
      />
    </QueryClientProvider>,
  )
  return geolocation
}

afterEach(() => {
  cleanup()
})

describe('App state routing (T058, data-model state transitions)', () => {
  it('shows the NotActivated screen with its title, sends nothing, and never asks for the position or the board', async () => {
    const nearby = vi.fn<ApiClient['nearby']>()
    const geolocation = renderApp(false, { nearby })
    await nextFrame()
    expect(screen.getByRole('status').textContent).toBe('')
    expect(screen.getByRole('heading', { name: t('state.notActivated.title') })).toBeDefined()
    expect(geolocation.currentOptions).toBeUndefined()
    expect(nearby).not.toHaveBeenCalled()
  })

  it('opens the stop search as a new history entry, and the phone back gesture returns (owner decision of 2026-11-20)', async () => {
    window.history.replaceState(null, '')
    const geolocation = renderApp(true, { nearby: vi.fn<ApiClient['nearby']>() })
    await act(() => {
      geolocation.cachedError(1)
    })
    fireEvent.click(screen.getByRole('button', { name: t('search.placeholder') }))
    expect(screen.getByRole('searchbox', { name: t('search.placeholder') })).toBeDefined()
    await act(() => {
      window.history.back()
    })
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: t('state.locationDenied.title') })).toBeDefined()
    })
  })

  it('starts locating once activated, and says so', async () => {
    const geolocation = renderApp(true, { nearby: vi.fn<ApiClient['nearby']>() })
    await nextFrame()
    expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('state.locating.title')))
    expect(geolocation.currentOptions).toBeDefined()
  })
})

describe('App screens (owner decision of 2026-11-20: one history entry per screen)', () => {
  const plainpalais = {
    id: 'ch:1:sloid:87907',
    name: 'Genève, Plainpalais',
    latitude: 46.198,
    longitude: 6.1428,
    modes: [TransportMode.Tram],
  }

  it('goes back from the board of a chosen stop to the search, with its text', async () => {
    window.history.replaceState(null, '')
    const stopBoard = nearbyBoardAt('Genève, Plainpalais', Date.now())
    const geolocation = renderApp(true, {
      nearby: vi.fn<ApiClient['nearby']>(),
      searchStops: () => Promise.resolve({ outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }),
      stopBoard: () => Promise.resolve({ outcome: ApiOutcome.Ok, value: { ...stopBoard, stops: [plainpalais] } }),
    })
    await act(() => {
      geolocation.cachedError(1)
    })
    fireEvent.click(screen.getByRole('button', { name: t('search.placeholder') }))
    fireEvent.input(screen.getByRole('searchbox', { name: t('search.placeholder') }), { target: { value: 'plainp' } })
    fireEvent.click(await screen.findByRole('button', { name: /^Plainpalais/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Plainpalais' })).toBeDefined()
    expect(historyEntryOf(window.history.state)?.screen).toEqual({
      kind: ScreenKind.Stop,
      stopId: plainpalais.id,
      stopName: plainpalais.name,
      stopModes: plainpalais.modes,
      startWay: StartScreenWay.None,
    })

    await act(() => {
      window.history.back()
    })
    await waitFor(() => {
      expect(screen.getByRole('searchbox', { name: t('search.placeholder') })).toHaveProperty('value', 'plainp')
    })
  })

  it('marks a chosen stop from its board with the name and modes of its Stop entry (FR-003a)', async () => {
    window.history.replaceState(null, '')
    const storage = memoryClientStorage()
    const stopBoard = nearbyBoardAt('Genève, Plainpalais', Date.now())
    const geolocation = renderApp(
      true,
      {
        nearby: vi.fn<ApiClient['nearby']>(),
        searchStops: () => Promise.resolve({ outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }),
        stopBoard: () => Promise.resolve({ outcome: ApiOutcome.Ok, value: { ...stopBoard, stops: [plainpalais] } }),
      },
      storage,
    )
    await act(() => {
      geolocation.cachedError(1)
    })
    fireEvent.click(screen.getByRole('button', { name: t('search.placeholder') }))
    fireEvent.input(screen.getByRole('searchbox', { name: t('search.placeholder') }), { target: { value: 'plainp' } })
    fireEvent.click(await screen.findByRole('button', { name: /^Plainpalais/ }))
    await screen.findByRole('heading', { level: 1, name: 'Plainpalais' })

    fireEvent.click(screen.getByRole('button', { name: t('favourites.toggle', { stop: 'Plainpalais' }) }))

    await waitFor(() => {
      expect(storage.read().favourites).toEqual([
        favouriteOf({ id: plainpalais.id, name: plainpalais.name, modes: plainpalais.modes }),
      ])
    })
  })

  it('gives the search the position of the nearby board (spec session 2026-11-28)', async () => {
    window.history.replaceState(null, '')
    const searchStops = vi.fn<ApiClient['searchStops']>(() =>
      Promise.resolve({ outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }),
    )
    const geolocation = renderApp(true, {
      nearby: () => Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
      searchStops,
    })
    await act(() => {
      geolocation.cachedFix({ latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 })
    })
    fireEvent.click(await screen.findByRole('button', { name: t('search.placeholder') }))
    fireEvent.input(screen.getByRole('searchbox', { name: t('search.placeholder') }), { target: { value: 'plainp' } })

    await waitFor(() => {
      expect(searchStops).toHaveBeenCalled()
    })
    expect(searchStops.mock.calls[0]?.slice(0, 2)).toEqual([
      'plainp',
      expect.objectContaining({ latitude: 46.2047, longitude: 6.143 }),
    ])
  })

  it('searches without a position when the position is refused', async () => {
    window.history.replaceState(null, '')
    const searchStops = vi.fn<ApiClient['searchStops']>(() =>
      Promise.resolve({ outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }),
    )
    const geolocation = renderApp(true, { nearby: vi.fn<ApiClient['nearby']>(), searchStops })
    await act(() => {
      geolocation.cachedError(1)
    })
    fireEvent.click(screen.getByRole('button', { name: t('search.placeholder') }))
    fireEvent.input(screen.getByRole('searchbox', { name: t('search.placeholder') }), { target: { value: 'plainp' } })

    await waitFor(() => {
      expect(searchStops).toHaveBeenCalled()
    })
    expect(searchStops.mock.calls[0]?.slice(0, 2)).toEqual(['plainp', undefined])
  })

  it('opens a search from the stop board as its own entry, and comes back to the stop board on its search button (decision 37)', async () => {
    window.history.replaceState(null, '')
    const stopBoard = nearbyBoardAt('Genève, Plainpalais', Date.now())
    const geolocation = renderApp(true, {
      nearby: vi.fn<ApiClient['nearby']>(),
      searchStops: () => Promise.resolve({ outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }),
      stopBoard: () => Promise.resolve({ outcome: ApiOutcome.Ok, value: { ...stopBoard, stops: [plainpalais] } }),
    })
    await act(() => {
      geolocation.cachedError(1)
    })
    fireEvent.click(screen.getByRole('button', { name: t('search.placeholder') }))
    fireEvent.input(screen.getByRole('searchbox', { name: t('search.placeholder') }), { target: { value: 'plainp' } })
    fireEvent.click(await screen.findByRole('button', { name: /^Plainpalais/ }))
    await screen.findByRole('heading', { level: 1, name: 'Plainpalais' })
    const entries = window.history.length

    fireEvent.click(screen.getByRole('button', { name: t('search.placeholder') }))

    expect(window.history.length).toBe(entries + 1)
    expect(screen.getByRole('searchbox', { name: t('search.placeholder') })).toHaveProperty('value', '')

    await act(() => {
      window.history.back()
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: t('search.placeholder') }))
    })
    expect(screen.getByRole('heading', { level: 1, name: 'Plainpalais' })).toBeDefined()
  })

  it('keeps the chosen view of the nearby board when the rider comes back from the search (owner decision, review cycle 12)', async () => {
    window.history.replaceState(null, '')
    const nearby = vi.fn<ApiClient['nearby']>(() =>
      Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
    )
    const geolocation = renderApp(true, { nearby })
    await act(() => {
      geolocation.cachedFix({ latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 })
    })
    fireEvent.click(await screen.findByRole('button', { name: t('board.view.byStop') }))
    fireEvent.click(screen.getByRole('button', { name: t('search.placeholder') }))
    await act(() => {
      window.history.back()
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t('board.view.byStop') }).getAttribute('aria-pressed')).toBe('true')
    })
  })

  it('stops refreshing the nearby board while another screen is open', async () => {
    notifyManager.setScheduler(queueMicrotask)
    vi.useFakeTimers()
    try {
      window.history.replaceState(null, '')
      const nearby = vi.fn<ApiClient['nearby']>(() =>
        Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
      )
      const geolocation = renderApp(true, { nearby })
      await act(async () => {
        geolocation.cachedFix({ latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 })
        await vi.advanceTimersByTimeAsync(0)
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(nearby).toHaveBeenCalledOnce()
      fireEvent.click(screen.getByRole('button', { name: t('search.placeholder') }))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(90_000)
      })
      expect(nearby).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('App mode choice (T097, FR-014a, AS-9.2)', () => {
  const fix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 }

  function nearbyAnswering() {
    return vi.fn<ApiClient['nearby']>(() =>
      Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
    )
  }

  it('asks the nearby board without the modes hidden on the device', async () => {
    window.history.replaceState(null, '')
    const storage = memoryClientStorage()
    await storage.update((store) => ({ ...store, shownModes: [TransportMode.Bus, TransportMode.Tram] }))
    const nearby = nearbyAnswering()
    const geolocation = renderApp(true, { nearby }, storage)
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await waitFor(() => {
      expect(nearby.mock.calls[0]?.[0].hiddenModes).toEqual([
        TransportMode.Train,
        TransportMode.Boat,
        TransportMode.CableTransport,
      ])
    })
  })

  it('remembers on the device a mode turned off in Paramètres, and asks the board again without it on return (002 AS-5.2)', async () => {
    window.history.replaceState(null, '')
    const storage = memoryClientStorage()
    const nearby = nearbyAnswering()
    const geolocation = renderApp(true, { nearby }, storage)
    await act(() => {
      geolocation.cachedFix(fix)
    })
    fireEvent.click(await screen.findByRole('button', { name: t('menu.open') }))
    fireEvent.click(screen.getByRole('button', { name: t('settings.title') }))
    await screen.findByRole('heading', { level: 1, name: t('settings.title') })
    const asked = nearby.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: t('mode.boat') }))

    await waitFor(() => {
      expect(storage.read().shownModes).toEqual([
        TransportMode.Bus,
        TransportMode.Tram,
        TransportMode.Train,
        TransportMode.CableTransport,
      ])
    })
    expect(nearby.mock.calls).toHaveLength(asked)

    const watch = vi.spyOn(geolocation, 'watchPosition')
    await act(() => {
      window.history.back()
    })
    await waitFor(() => {
      expect(watch).toHaveBeenCalledTimes(1)
    })
    await act(() => {
      geolocation.watchFix(fix)
    })
    await waitFor(() => {
      expect(nearby.mock.calls.at(-1)?.[0].hiddenModes).toEqual([TransportMode.Boat])
    })
    expect(nearby.mock.calls).toHaveLength(asked + 1)
  })
})
