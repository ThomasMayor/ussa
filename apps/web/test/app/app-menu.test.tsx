import { type Stop, TransportMode } from '@nearby-departures/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ApiClient, ApiOutcome } from '../../src/api/api-client.ts'
import type { AppApiClient } from '../../src/app/screen-rules.ts'
import { ActivationOutcome } from '../../src/app/activation.ts'
import { App } from '../../src/app/app.tsx'
import { createTiming } from '../../src/app/timing.ts'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { accessOver } from '../support/access.ts'
import { memoryClientStorage } from '../support/client-storage.ts'
import { fakeGeolocation } from '../support/fake-geolocation.ts'
import { nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { nextFrame } from '../support/frames.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const fix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 }
const plainpalais: Stop = {
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  latitude: 46.198,
  longitude: 6.1428,
  modes: [TransportMode.Tram],
}

function renderApp(activated: boolean, calls: Partial<AppApiClient>, storage: ClientStorage = memoryClientStorage()) {
  const geolocation = fakeGeolocation()
  const nearby = vi.fn<ApiClient['nearby']>(() =>
    Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
  )
  const apiClient: AppApiClient = {
    nearby,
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

  return { geolocation, nearby }
}

function menuControl(): HTMLElement {
  return screen.getByRole('button', { name: t('menu.open') })
}

async function openSettings(): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: t('menu.open') }))
  fireEvent.click(screen.getByRole('button', { name: t('settings.title') }))
  await screen.findByRole('heading', { level: 1, name: t('settings.title') })
}

async function goBack(): Promise<void> {
  await act(() => {
    window.history.back()
  })
}

beforeEach(() => {
  window.history.replaceState(null, '')
})

afterEach(() => {
  cleanup()
})

describe('the menu on the "activation required" screen (FR-017, research R8)', () => {
  it('offers Paramètres, which closes the menu and leaves the activation card shown, with no request and no position', async () => {
    const { geolocation, nearby } = renderApp(false, {})
    fireEvent.click(menuControl())
    fireEvent.click(screen.getByRole('button', { name: t('settings.title') }))

    await waitFor(() => {
      expect(screen.queryByRole('navigation', { name: t('menu.open') })).toBeNull()
    })
    const title = screen.getByRole('heading', { level: 1, name: t('state.notActivated.title') })
    expect(document.activeElement).toBe(title)
    expect(geolocation.currentOptions).toBeUndefined()
    expect(nearby).not.toHaveBeenCalled()
  })
})

describe('Aide and À propos on the "activation required" screen (002 T116, T118, plan decision)', () => {
  async function opensBeforeActivation(entry: 'help.title' | 'about.title'): Promise<void> {
    const { geolocation, nearby } = renderApp(false, {})
    fireEvent.click(menuControl())
    fireEvent.click(screen.getByRole('button', { name: t(entry) }))
    const heading = await screen.findByRole('heading', { level: 1, name: t(entry) })

    expect(document.activeElement).toBe(heading)

    await goBack()

    expect(await screen.findByRole('heading', { level: 1, name: t('state.notActivated.title') })).toBeDefined()
    expect(document.activeElement).toBe(menuControl())
    expect(geolocation.currentOptions).toBeUndefined()
    expect(nearby).not.toHaveBeenCalled()
  }

  it('leads from Aide to the activation card when Paramètres is picked, with the focus on its title (FR-017)', async () => {
    const { geolocation, nearby } = renderApp(false, {})
    fireEvent.click(menuControl())
    fireEvent.click(screen.getByRole('button', { name: t('help.title') }))
    await screen.findByRole('heading', { level: 1, name: t('help.title') })
    fireEvent.click(menuControl())
    fireEvent.click(
      within(screen.getByRole('navigation', { name: t('menu.open') })).getByRole('button', {
        name: t('settings.title'),
      }),
    )
    const title = await screen.findByRole('heading', { level: 1, name: t('state.notActivated.title') })

    await waitFor(() => {
      expect(document.activeElement).toBe(title)
    })
    expect(screen.queryByRole('navigation', { name: t('menu.open') })).toBeNull()
    expect(geolocation.currentOptions).toBeUndefined()
    expect(nearby).not.toHaveBeenCalled()
  })

  it('opens Aide on its heading, then back shows the activation card again with the focus on the menu control, with no request and no position', async () => {
    await opensBeforeActivation('help.title')
  })

  it('opens À propos on its heading, then back shows the activation card again with the focus on the menu control, with no request and no position', async () => {
    await opensBeforeActivation('about.title')
  })
})

describe('Aide and À propos from the menu of an activated app (002 T118, AS-5.1)', () => {
  it('opens Aide, then À propos from its menu, and back returns to Aide with the focus on its menu control', async () => {
    const { geolocation } = renderApp(true, {})
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await screen.findByRole('list', { name: t('board.departures') })
    fireEvent.click(menuControl())

    expect(screen.getAllByRole('button').map((button) => button.textContent.trim())).toEqual(
      expect.arrayContaining([
        t('start.title'),
        t('favourites.title'),
        t('settings.title'),
        t('help.title'),
        t('about.title'),
      ]),
    )

    fireEvent.click(screen.getByRole('button', { name: t('help.title') }))
    await screen.findByRole('heading', { level: 1, name: t('help.title') })
    fireEvent.click(menuControl())
    fireEvent.click(
      within(screen.getByRole('navigation', { name: t('menu.open') })).getByRole('button', { name: t('about.title') }),
    )
    await screen.findByRole('heading', { level: 1, name: t('about.title') })

    await goBack()
    await screen.findByRole('heading', { level: 1, name: t('help.title') })
    await nextFrame()

    expect(document.activeElement).toBe(menuControl())
  })
})

describe('Paramètres from the menu (AS-5.1, AS-5.2, focus table of the design evaluation)', () => {
  it('opens on its heading, and back returns to the board with the focus on the menu control', async () => {
    const { geolocation } = renderApp(true, {})
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await screen.findByRole('list', { name: t('board.departures') })
    await openSettings()

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: t('settings.title') }))

    await goBack()
    await screen.findByRole('list', { name: t('board.departures') })
    await nextFrame()

    expect(document.activeElement).toBe(menuControl())
    expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('announce.board')))
  })

  it('closes the menu on the heading when Paramètres is picked on Paramètres', async () => {
    const { geolocation } = renderApp(true, {})
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await openSettings()
    fireEvent.click(menuControl())
    fireEvent.click(screen.getByRole('button', { name: t('settings.title') }))

    await waitFor(() => {
      expect(screen.queryByRole('navigation', { name: t('menu.open') })).toBeNull()
    })
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: t('settings.title') }))
  })

  it('says on return the card that names the hidden mode when the choice emptied the board (AS-5.2)', async () => {
    const { geolocation } = renderApp(true, {})
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await screen.findByRole('list', { name: t('board.departures') })
    await openSettings()
    fireEvent.click(screen.getByRole('button', { name: t('mode.tram') }))

    await goBack()
    const title = await screen.findByRole('heading', { level: 1, name: /trams masqués/ })
    await nextFrame()

    expect(document.activeElement).toBe(menuControl())
    expect(screen.getByRole('status').textContent.trim()).toBe(announce(title.textContent))
  })

  it('leaves the board of a chosen stop showing every mode on return (FR-018)', async () => {
    const stopBoard = nearbyBoardAt('Genève, Plainpalais', Date.now())
    const { geolocation } = renderApp(true, {
      searchStops: () => Promise.resolve({ outcome: ApiOutcome.Ok, value: { stops: [plainpalais] } }),
      stopBoard: () => Promise.resolve({ outcome: ApiOutcome.Ok, value: { ...stopBoard, stops: [plainpalais] } }),
    })
    await act(() => {
      geolocation.cachedFix(fix)
    })
    fireEvent.click(await screen.findByRole('button', { name: t('search.placeholder') }))
    fireEvent.input(screen.getByRole('searchbox', { name: t('search.placeholder') }), { target: { value: 'plainp' } })
    fireEvent.click(await screen.findByRole('button', { name: /^Plainpalais/ }))
    await screen.findByRole('list', { name: t('board.departures') })
    await openSettings()
    fireEvent.click(screen.getByRole('button', { name: t('mode.tram') }))

    await goBack()
    await screen.findByRole('heading', { level: 1, name: 'Plainpalais' })

    expect(screen.getByRole('list', { name: t('board.departures') })).toBeDefined()
    expect(document.activeElement).toBe(menuControl())
  })
})
