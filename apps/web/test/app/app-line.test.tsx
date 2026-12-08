import { type StopBoard, TransportMode } from '@nearby-departures/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ApiClient, ApiOutcome } from '../../src/api/api-client.ts'
import { ActivationOutcome } from '../../src/app/activation.ts'
import { App } from '../../src/app/app.tsx'
import { createTiming } from '../../src/app/timing.ts'
import { ScreenKind, StartScreenWay } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { accessOver } from '../support/access.ts'
import { memoryClientStorage } from '../support/client-storage.ts'
import { fakeGeolocation } from '../support/fake-geolocation.ts'
import { nearbyBoardAt } from '../support/fake-nearby-api.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const fix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 }
const towardsBernex = t('line.open', { mode: 'Tram', line: '14', destination: 'P+R Bernex' })

function stopBoardAt(generatedAt: number): StopBoard {
  const { departures } = nearbyBoardAt('Genève, Bel-Air', generatedAt)

  return {
    generatedAt: new Date(generatedAt).toISOString(),
    stops: [
      {
        id: 'ch:1:sloid:87387',
        name: 'Genève, Bel-Air',
        latitude: 46.2047,
        longitude: 6.143,
        modes: [TransportMode.Tram],
      },
    ],
    departures,
    hiddenModes: [],
  }
}

function renderApp() {
  const geolocation = fakeGeolocation()
  const apiClient = {
    nearby: vi.fn<ApiClient['nearby']>(() =>
      Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
    ),
    searchStops: vi.fn<ApiClient['searchStops']>(),
    stopBoard: vi.fn<ApiClient['stopBoard']>(() =>
      Promise.resolve({ outcome: ApiOutcome.Ok, value: stopBoardAt(Date.now()) }),
    ),
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App
        activation={{ outcome: ActivationOutcome.Activated, accessToken }}
        apiClient={apiClient}
        access={accessOver()}
        geolocation={geolocation}
        storage={memoryClientStorage()}
        timing={createTiming(undefined)}
      />
    </QueryClientProvider>,
  )

  return { apiClient, geolocation }
}

beforeEach(() => {
  window.history.replaceState(null, '')
})

afterEach(() => {
  cleanup()
})

describe('the line screen in the app (AS-4.1, AS-4.4, AS-4.5, research R13)', () => {
  it('opens from a row of the nearby board with no request of its own, and back puts the focus on that row', async () => {
    const { apiClient, geolocation } = renderApp()
    await act(() => {
      geolocation.cachedFix(fix)
    })
    fireEvent.click(await screen.findByRole('button', { name: towardsBernex }))

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: t('line.titleSpoken', { destination: 'P+R Bernex' }),
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(heading)
    })
    expect(apiClient.nearby).toHaveBeenCalledOnce()
    expect(document.querySelectorAll('.line-row')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: t('board.back') }))

    const opener = await screen.findByRole('button', { name: towardsBernex })
    await waitFor(() => {
      expect(document.activeElement).toBe(opener)
    })
    expect(apiClient.nearby).toHaveBeenCalledOnce()
  })

  it('keeps the nearby board refreshing under the line screen, every 60 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { apiClient, geolocation } = renderApp()
    await act(() => {
      geolocation.cachedFix(fix)
    })
    fireEvent.click(await screen.findByRole('button', { name: towardsBernex }))
    await screen.findByRole('heading', { level: 1, name: t('line.titleSpoken', { destination: 'P+R Bernex' }) })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })

    expect(apiClient.nearby).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })

  it('opens from a row of a stop board, reusing its fresh answer', async () => {
    window.history.replaceState(
      {
        screen: {
          kind: ScreenKind.Stop,
          stopId: 'ch:1:sloid:87387',
          stopName: 'Genève, Bel-Air',
          stopModes: [TransportMode.Tram],
          startWay: StartScreenWay.None,
        },
        depth: 1,
      },
      '',
    )
    const { apiClient } = renderApp()

    fireEvent.click(await screen.findByRole('button', { name: towardsBernex }))

    expect(
      await screen.findByRole('heading', { level: 1, name: t('line.titleSpoken', { destination: 'P+R Bernex' }) }),
    ).toBeDefined()
    expect(screen.queryByText(t('state.lineEmpty.title'))).toBeNull()
    expect(apiClient.stopBoard).toHaveBeenCalledOnce()
  })
})
