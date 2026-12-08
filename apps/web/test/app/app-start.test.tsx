import {
  BoardScreenState,
  type ClientStore,
  defaultClientStore,
  favouriteOf,
  StartChoiceKind,
  type StopBoard,
  TransportMode,
} from '@nearby-departures/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ApiClient, ApiOutcome } from '../../src/api/api-client.ts'
import { ActivationOutcome } from '../../src/app/activation.ts'
import { App } from '../../src/app/app.tsx'
import { createTiming, type PerformanceMarks } from '../../src/app/timing.ts'
import { KeptDataOutcome } from '../../src/platform/device-store.ts'
import { historyEntryOf, ScreenKind, StartScreenWay } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { accessOver } from '../support/access.ts'
import { memoryClientStorage } from '../support/client-storage.ts'
import { fakeGeolocation } from '../support/fake-geolocation.ts'
import { nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { FocusMark, focusMarkSelector } from '../../src/ui/dom-marks.ts'
import { nextFrame } from '../support/frames.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const fix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 }
const plainpalaisStop = {
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  latitude: 46.198,
  longitude: 6.1428,
  modes: [TransportMode.Tram],
}
const plainpalais = favouriteOf(plainpalaisStop)

function stopBoardOf(generatedAt: number): StopBoard {
  const nearby = nearbyBoardAt('Genève, Plainpalais', generatedAt)

  return { ...nearby, stops: [plainpalaisStop] }
}

function recordingPerformance(): PerformanceMarks & { marks: string[] } {
  const marks: string[] = []

  return {
    marks,
    mark: (name) => {
      marks.push(name)
    },
    getEntriesByName: (name) => marks.filter((mark) => mark === name),
  }
}

interface Rendered {
  geolocation: ReturnType<typeof fakeGeolocation>
  nearby: ReturnType<typeof vi.fn<ApiClient['nearby']>>
  stopBoard: ReturnType<typeof vi.fn<ApiClient['stopBoard']>>
  performance: ReturnType<typeof recordingPerformance>
}

function renderApp(
  storage: ClientStorage,
  stopBoard = vi.fn<ApiClient['stopBoard']>(),
  keepData?: () => Promise<KeptDataOutcome>,
): Rendered {
  const geolocation = fakeGeolocation()
  const performance = recordingPerformance()
  const nearby = vi.fn<ApiClient['nearby']>(() =>
    Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App
        activation={{ outcome: ActivationOutcome.Activated, accessToken }}
        apiClient={{ nearby, searchStops: vi.fn<ApiClient['searchStops']>(), stopBoard }}
        access={accessOver(storage)}
        geolocation={geolocation}
        storage={storage}
        timing={createTiming(performance)}
        keepData={keepData}
      />
    </QueryClientProvider>,
  )

  return { geolocation, nearby, stopBoard, performance }
}

function storeWith(store: Partial<ClientStore>): ClientStorage {
  return memoryClientStorage({ ...defaultClientStore(), ...store })
}

function answeringStopBoard() {
  return vi.fn<ApiClient['stopBoard']>(() =>
    Promise.resolve({ outcome: ApiOutcome.Ok, value: stopBoardOf(Date.now()) }),
  )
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

describe('the launch and the start screen beneath it (FR-008a, FR-008c, FR-011b)', () => {
  it("opens on the nearby board with Page d'accueil beneath; back shows it with the focus on the nearby choice", async () => {
    const { geolocation } = renderApp(storeWith({}))
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await screen.findByRole('list', { name: t('board.departures') })

    await goBack()

    expect(await screen.findByRole('heading', { level: 1, name: t('start.title') })).toBeDefined()
    expect(document.activeElement?.matches(focusMarkSelector(FocusMark.NearbyChoice))).toBe(true)
  })

  it("opens on the reopen favourite's kept board without asking the position, then shows its answer", async () => {
    const kept = stopBoardOf(Date.now() - 60_000)
    const stopBoard = answeringStopBoard()
    const { geolocation } = renderApp(
      storeWith({
        favourites: [plainpalais],
        startChoice: { kind: StartChoiceKind.Favourite, stopId: plainpalais.id, board: kept },
      }),
      stopBoard,
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'Plainpalais' })).toBeDefined()
    expect(screen.getByRole('list', { name: t('board.departures') })).toBeDefined()
    expect(screen.getByRole('button', { name: t('start.title') }).classList.contains('home-lead')).toBe(true)
    await waitFor(() => {
      expect(stopBoard).toHaveBeenCalled()
    })
    expect(geolocation.currentOptions).toBeUndefined()
    expect(geolocation.watchOptions).toBeUndefined()
  })

  it('starts looking for the position only once the nearby board is shown (the latch of research R7)', async () => {
    const { geolocation } = renderApp(
      storeWith({
        favourites: [plainpalais],
        startChoice: { kind: StartChoiceKind.Favourite, stopId: plainpalais.id },
      }),
      answeringStopBoard(),
    )
    await screen.findByRole('heading', { level: 1, name: 'Plainpalais' })
    await goBack()
    await screen.findByRole('heading', { level: 1, name: t('start.title') })
    expect(geolocation.currentOptions).toBeUndefined()

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${t('start.nearby')}`) }))

    await waitFor(() => {
      expect(geolocation.currentOptions).toBeDefined()
    })
  })

  it("marks the timing of the launch board when it is a favourite's stop board (SC-001)", async () => {
    const { performance } = renderApp(
      storeWith({
        favourites: [plainpalais],
        startChoice: { kind: StartChoiceKind.Favourite, stopId: plainpalais.id, board: stopBoardOf(Date.now()) },
      }),
      answeringStopBoard(),
    )

    await waitFor(() => {
      expect(performance.marks).toContain('nearby-departures:fresh-board')
    })
  })
})

describe('the ways to the start screen and back (FR-008, FR-008c, research R12, design decisions 1 and 2)', () => {
  it("leads from the nearby board to Page d'accueil through its house, the focus on the nearby choice", async () => {
    const { geolocation } = renderApp(storeWith({}))
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await screen.findByRole('list', { name: t('board.departures') })

    fireEvent.click(screen.getByRole('button', { name: t('start.title') }))

    expect(await screen.findByRole('heading', { level: 1, name: t('start.title') })).toBeDefined()
    expect(document.activeElement?.matches(focusMarkSelector(FocusMark.NearbyChoice))).toBe(true)
  })

  it("opens a favourite from Page d'accueil with its copy, the house as its back, and returns onto that favourite", async () => {
    renderApp(storeWith({ favourites: [plainpalais] }), answeringStopBoard())
    await goBack()
    await screen.findByRole('heading', { level: 1, name: t('start.title') })

    fireEvent.click(screen.getByRole('button', { name: /^Plainpalais/ }))

    await screen.findByRole('heading', { level: 1, name: 'Plainpalais' })
    expect(historyEntryOf(window.history.state)?.screen).toEqual({
      kind: ScreenKind.Stop,
      stopId: plainpalais.id,
      stopName: plainpalais.name,
      stopModes: plainpalais.modes,
      startWay: StartScreenWay.Back,
    })

    fireEvent.click(screen.getByRole('button', { name: t('start.title') }))

    await screen.findByRole('heading', { level: 1, name: t('start.title') })
    expect(document.activeElement?.getAttribute('data-favourite-id')).toBe(plainpalais.id)
  })

  it("gives a favourite's board opened from Favoris its back chevron and a house of its own, which opens Page d'accueil on its heading", async () => {
    renderApp(storeWith({ favourites: [plainpalais] }), answeringStopBoard())
    fireEvent.click(await screen.findByRole('button', { name: t('menu.open') }))
    fireEvent.click(screen.getByRole('button', { name: t('favourites.title') }))
    await screen.findByRole('heading', { level: 1, name: t('favourites.title') })

    fireEvent.click(screen.getByRole('button', { name: /^Plainpalais/ }))

    await screen.findByRole('heading', { level: 1, name: 'Plainpalais' })
    expect(screen.getByRole('button', { name: t('board.back') })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: t('start.title') }))

    const heading = await screen.findByRole('heading', { level: 1, name: t('start.title') })
    await waitFor(() => {
      expect(document.activeElement).toBe(heading)
    })
    expect(historyEntryOf(window.history.state)?.depth).toBe(0)
  })
})

describe('marking the stop whose board is on screen (owner decision, data-model FavouriteStop lifecycle)', () => {
  it('makes it the reopen board at once, with the answer on screen kept as its board', async () => {
    const storage = storeWith({})
    const stopBoard = answeringStopBoard()
    renderApp(storage, stopBoard)
    window.history.pushState(
      {
        screen: {
          kind: ScreenKind.Stop,
          stopId: plainpalais.id,
          stopName: plainpalais.name,
          stopModes: plainpalais.modes,
          startWay: StartScreenWay.None,
        },
        depth: 2,
      },
      '',
    )
    cleanup()
    renderApp(storage, stopBoard)
    await screen.findByRole('list', { name: t('board.departures') })

    fireEvent.click(screen.getByRole('button', { name: t('favourites.toggle', { stop: 'Plainpalais' }) }))

    await waitFor(() => {
      expect(storage.read().startChoice).toMatchObject({ kind: StartChoiceKind.Favourite, stopId: plainpalais.id })
    })
    expect(storage.read().startChoice).toHaveProperty('board')
  })

  it('makes it only a favourite when its board went offline after an answer, the kept answer not being one on screen', async () => {
    const storage = storeWith({})
    let online = true
    const stopBoard = vi.fn<ApiClient['stopBoard']>(() =>
      Promise.resolve(
        online
          ? { outcome: ApiOutcome.Ok, value: stopBoardOf(Date.now()) }
          : { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline },
      ),
    )
    window.history.replaceState({ screen: { kind: ScreenKind.Start }, depth: 0 }, '')
    window.history.pushState(
      {
        screen: {
          kind: ScreenKind.Stop,
          stopId: plainpalais.id,
          stopName: plainpalais.name,
          stopModes: plainpalais.modes,
          startWay: StartScreenWay.None,
        },
        depth: 1,
      },
      '',
    )
    renderApp(storage, stopBoard)
    await screen.findByRole('list', { name: t('board.departures') })
    online = false

    fireEvent.click(document.querySelector('button.stop-refresh') ?? document.body)
    await waitFor(() => {
      expect(document.querySelector('.status-banner')).not.toBeNull()
    })
    fireEvent.click(screen.getByRole('button', { name: t('favourites.toggle', { stop: 'Plainpalais' }) }))

    await waitFor(() => {
      expect(storage.read().favourites.map(({ id }) => id)).toEqual([plainpalais.id])
    })
    expect(storage.read().startChoice).toBeUndefined()
  })

  it('makes it only a favourite when its board shows no answer, the reopen board unchanged', async () => {
    const storage = storeWith({})
    const failing = vi.fn<ApiClient['stopBoard']>(() =>
      Promise.resolve({ outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError }),
    )
    renderApp(storage, failing)
    window.history.pushState(
      {
        screen: {
          kind: ScreenKind.Stop,
          stopId: plainpalais.id,
          stopName: plainpalais.name,
          stopModes: plainpalais.modes,
          startWay: StartScreenWay.None,
        },
        depth: 2,
      },
      '',
    )
    cleanup()
    renderApp(storage, failing)
    await waitFor(() => {
      expect(failing).toHaveBeenCalled()
    })

    fireEvent.click(await screen.findByRole('button', { name: t('favourites.toggle', { stop: 'Plainpalais' }) }))

    await waitFor(() => {
      expect(storage.read().favourites.map(({ id }) => id)).toEqual([plainpalais.id])
    })
    expect(storage.read().startChoice).toBeUndefined()
  })
})

describe('the request to keep the app\'s data (004 FR-017, data-model.md "Kept data request")', () => {
  it("is made once the launch board's first fresh answer arrived, never before, and only once", async () => {
    const keepData = vi.fn(() => Promise.resolve(KeptDataOutcome.Kept))
    const { geolocation } = renderApp(storeWith({}), undefined, keepData)

    await screen.findByRole('heading', { level: 1 })
    expect(keepData).not.toHaveBeenCalled()
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await screen.findByRole('list', { name: t('board.departures') })

    await waitFor(() => {
      expect(keepData).toHaveBeenCalledTimes(1)
    })
    fireEvent.click(screen.getByRole('button', { name: t('board.view.byStop') }))
    await nextFrame()
    fireEvent.click(screen.getByRole('button', { name: t('board.view.byLine') }))
    await nextFrame()

    expect(keepData).toHaveBeenCalledTimes(1)
  })

  it('is not made for a kept board shown before its answer', async () => {
    const keepData = vi.fn(() => Promise.resolve(KeptDataOutcome.Kept))
    renderApp(
      storeWith({
        favourites: [plainpalais],
        startChoice: {
          kind: StartChoiceKind.Favourite,
          stopId: plainpalais.id,
          board: stopBoardOf(Date.now() - 60_000),
        },
      }),
      vi.fn<ApiClient['stopBoard']>(() => new Promise(() => undefined)),
      keepData,
    )

    await screen.findByRole('list', { name: t('board.departures') })

    expect(keepData).not.toHaveBeenCalled()
  })

  it.each(Object.values(KeptDataOutcome))('changes nothing on screen when its outcome is %s', async (outcome) => {
    let answer: (outcome: KeptDataOutcome) => void = () => undefined
    const keepData = vi.fn(
      () =>
        new Promise<KeptDataOutcome>((resolve) => {
          answer = resolve
        }),
    )
    const { geolocation } = renderApp(storeWith({}), undefined, keepData)
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await waitFor(() => {
      expect(keepData).toHaveBeenCalled()
    })
    await nextFrame()
    const before = document.body.innerHTML

    await act(() => {
      answer(outcome)
    })
    await nextFrame()

    expect(document.body.innerHTML).toBe(before)
  })
})
