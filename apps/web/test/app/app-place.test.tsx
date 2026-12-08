import { type ClientStore, defaultClientStore, StartChoiceKind, type StoredBoard } from '@nearby-departures/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ApiClient, ApiOutcome } from '../../src/api/api-client.ts'
import { ActivationOutcome } from '../../src/app/activation.ts'
import { App } from '../../src/app/app.tsx'
import { createTiming } from '../../src/app/timing.ts'
import { historyEntryOf, ScreenKind, StartScreenWay } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'
import { accessOver } from '../support/access.ts'
import { memoryClientStorage } from '../support/client-storage.ts'
import { fakeGeolocation } from '../support/fake-geolocation.ts'
import { nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { bureau, maison } from '../support/places.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const fix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 }
const reopenMaison = { kind: StartChoiceKind.Place, placeId: maison.id } as const

function keptBoardOf(stopName: string): StoredBoard {
  const board = nearbyBoardAt(stopName, Date.now() - 60_000)

  return {
    ...board,
    stops: board.stops.map(({ id, name, latitude, longitude, modes }) => ({ id, name, latitude, longitude, modes })),
  }
}

function renderApp(store: Partial<ClientStore>) {
  const storage: ClientStorage = memoryClientStorage({ ...defaultClientStore(), ...store })
  const geolocation = fakeGeolocation()
  const nearby = vi.fn<ApiClient['nearby']>(() =>
    Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App
        activation={{ outcome: ActivationOutcome.Activated, accessToken }}
        apiClient={{
          nearby,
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

  return { storage, geolocation, nearby }
}

const placeName = () => document.querySelector<HTMLElement>(focusMarkSelector(FocusMark.PlaceName))
const shortcut = () => screen.queryByRole('button', { name: t('position.save') })
const asksThePosition = (geolocation: ReturnType<typeof fakeGeolocation>) =>
  geolocation.currentOptions !== undefined || geolocation.watchOptions !== undefined

async function traverse(delta: number): Promise<void> {
  await act(() => {
    window.history.go(delta)
  })
}

beforeEach(() => {
  window.history.replaceState(null, '')
})

afterEach(cleanup)

describe('the app launched on the reopen place (003 G11, FR-013a, AS-3.8, research R11)', () => {
  it('opens on the board of the place with its kept board at once, asks around its point, and never asks the position', async () => {
    const { geolocation, nearby } = renderApp({
      favourites: [maison],
      startChoice: { ...reopenMaison, board: keptBoardOf('Genève, Plainpalais') },
    })

    expect(placeName()?.textContent).toContain('Maison')
    expect(screen.getByRole('list', { name: t('board.departures') }).textContent).toContain('Plainpalais')
    await waitFor(() => {
      expect(screen.getByRole('list', { name: t('board.departures') }).textContent).toContain('Bel-Air')
    })
    expect(nearby).toHaveBeenCalledTimes(1)
    expect(nearby.mock.calls[0]?.[0]).toMatchObject({ latitude: maison.latitude, longitude: maison.longitude })
    expect(JSON.stringify(nearby.mock.calls[0]?.[0])).not.toMatch(/Maison|5f0c1a52/)
    expect(asksThePosition(geolocation)).toBe(false)
    expect(historyEntryOf(window.history.state)?.screen).toEqual({
      kind: ScreenKind.Board,
      placeId: maison.id,
      startWay: StartScreenWay.Back,
    })
  })

  it("has Page d'accueil beneath, back onto the row of the place, still without asking the position", async () => {
    const { geolocation } = renderApp({ favourites: [maison], startChoice: reopenMaison })
    await screen.findByRole('list', { name: t('board.departures') })

    await traverse(-1)

    expect(await screen.findByRole('heading', { level: 1, name: t('start.title') })).toBeDefined()
    expect(document.activeElement?.getAttribute('data-favourite-id')).toBe(maison.id)
    expect(asksThePosition(geolocation)).toBe(false)

    await traverse(1)
    await waitFor(() => {
      expect(placeName()?.textContent).toContain('Maison')
    })
    expect(asksThePosition(geolocation)).toBe(false)
  })

  it('asks the position only once the rider asks for the stops around them', async () => {
    const { geolocation } = renderApp({ favourites: [maison], startChoice: reopenMaison })
    await screen.findByRole('list', { name: t('board.departures') })
    await traverse(-1)
    await screen.findByRole('heading', { level: 1, name: t('start.title') })

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${t('start.nearby')}`) }))

    await waitFor(() => {
      expect(asksThePosition(geolocation)).toBe(true)
    })
    expect(placeName()).toBeNull()
  })

  it('leaves the place for good on « Ma position »: the entry names it no more, and the position is asked', async () => {
    const { geolocation } = renderApp({ favourites: [maison], startChoice: reopenMaison })
    await screen.findByRole('list', { name: t('board.departures') })

    fireEvent.click(screen.getByRole('button', { name: t('place.backToPosition') }))

    await waitFor(() => {
      expect(asksThePosition(geolocation)).toBe(true)
    })
    expect(placeName()).toBeNull()
    expect(historyEntryOf(window.history.state)?.screen).toEqual({
      kind: ScreenKind.Board,
      startWay: StartScreenWay.Back,
    })
  })

  it('shows the board of the rider, locating, when the place was removed while its entry stayed in the history', async () => {
    const { geolocation, storage, nearby } = renderApp({ favourites: [maison, bureau], startChoice: reopenMaison })
    await screen.findByRole('list', { name: t('board.departures') })
    await traverse(-1)
    await screen.findByRole('heading', { level: 1, name: t('start.title') })
    await act(async () => {
      await storage.update((store) => ({ ...store, favourites: [bureau] }))
    })
    const asked = nearby.mock.calls.length

    await traverse(1)

    await waitFor(() => {
      expect(asksThePosition(geolocation)).toBe(true)
    })
    expect(placeName()).toBeNull()
    expect(screen.queryByRole('list', { name: t('board.departures') })).toBeNull()
    expect(nearby).toHaveBeenCalledTimes(asked)
  })
})

describe('where the app offers to save the position (FR-011a, AS-3.10)', () => {
  it('offers the shortcut around the rider once a position is known, and not on the board of a place', async () => {
    const { geolocation } = renderApp({ favourites: [maison] })
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await screen.findByRole('list', { name: t('board.departures') })
    expect(shortcut()).not.toBeNull()

    await traverse(-1)
    await screen.findByRole('heading', { level: 1, name: t('start.title') })
    fireEvent.click(screen.getByRole('button', { name: /Maison$/ }))

    await waitFor(() => {
      expect(placeName()?.textContent).toContain('Maison')
    })
    expect(shortcut()).toBeNull()
  })

  it('saves the position as a place at the end of the list, the board and the reopen board left as they were', async () => {
    const { geolocation, storage } = renderApp({ favourites: [maison] })
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await screen.findByRole('list', { name: t('board.departures') })
    await waitFor(() => {
      expect(storage.read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
    })

    fireEvent.click(shortcut() ?? document.body)

    await waitFor(() => {
      expect(storage.read().favourites).toHaveLength(2)
    })
    expect(storage.read().favourites[1]).toMatchObject({
      name: 'Lieu enregistré',
      latitude: fix.latitude,
      longitude: fix.longitude,
    })
    expect(storage.read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
    expect(placeName()).toBeNull()
    expect(historyEntryOf(window.history.state)?.screen).toEqual({ kind: ScreenKind.Board })
  })
})
