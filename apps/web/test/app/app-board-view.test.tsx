import { BoardView } from '@nearby-departures/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type ApiClient, ApiOutcome } from '../../src/api/api-client.ts'
import type { AppApiClient } from '../../src/app/screen-rules.ts'
import { ActivationOutcome } from '../../src/app/activation.ts'
import { App } from '../../src/app/app.tsx'
import { createTiming } from '../../src/app/timing.ts'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { accessOver } from '../support/access.ts'
import { memoryClientStorage, refusingClientStorage } from '../support/client-storage.ts'
import { fakeGeolocation } from '../support/fake-geolocation.ts'
import { nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { nextFrame } from '../support/frames.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'

function renderApp(nearby: ApiClient['nearby'], storage: ClientStorage) {
  const geolocation = fakeGeolocation()
  const apiClient: AppApiClient = {
    nearby,
    searchStops: vi.fn<ApiClient['searchStops']>(),
    stopBoard: vi.fn<ApiClient['stopBoard']>(),
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App
        activation={{ outcome: ActivationOutcome.Activated, accessToken }}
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

describe('App remembers the chosen view (FR-021, AS-2.8, FR-007)', () => {
  const fix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 10 }

  function nearbyAnswering() {
    return vi.fn<ApiClient['nearby']>(() =>
      Promise.resolve({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', Date.now()) }),
    )
  }

  function viewButton(label: string): HTMLElement {
    return within(screen.getByRole('group', { name: t('board.view') })).getByRole('button', { name: label })
  }

  async function openBoard(storage: ClientStorage) {
    window.history.replaceState(null, '')
    const geolocation = renderApp(nearbyAnswering(), storage)
    await act(() => {
      geolocation.cachedFix(fix)
    })
    await screen.findByRole('group', { name: t('board.view') })
  }

  it('writes the chosen view and shows it at the next open', async () => {
    const storage = memoryClientStorage()
    await openBoard(storage)

    fireEvent.click(viewButton(t('board.view.byStop')))

    await waitFor(() => {
      expect(storage.read().boardView).toBe(BoardView.ByStop)
    })
    cleanup()

    await openBoard(storage)
    expect(viewButton(t('board.view.byStop')).getAttribute('aria-pressed')).toBe('true')
  })

  it('keeps a view the phone refused to store for the session, and says it will not be kept', async () => {
    const storage = refusingClientStorage()
    await openBoard(storage)

    fireEvent.click(viewButton(t('board.view.byStop')))

    await waitFor(async () => {
      await nextFrame()
      expect(screen.getByRole('status').textContent.trim()).toBe(announce(t('board.viewNotKept')))
    })
    expect(viewButton(t('board.view.byStop')).getAttribute('aria-pressed')).toBe('true')
    expect(storage.read().boardView).toBe(BoardView.ByLine)
  })

  it('shows in the board notice that the view will not be kept, until a later choice is kept, here the stored one (evaluation, Copy)', async () => {
    const storage = refusingClientStorage()
    await openBoard(storage)

    fireEvent.click(viewButton(t('board.view.byStop')))

    await waitFor(() => {
      expect(document.querySelector('.board-notice')?.textContent).toBe(t('board.viewNotKept'))
    })

    fireEvent.click(viewButton(t('board.view.byLine')))

    await waitFor(() => {
      expect(document.querySelector('.board-notice')?.textContent).toBe('')
    })
    expect(viewButton(t('board.view.byLine')).getAttribute('aria-pressed')).toBe('true')
  })
})
