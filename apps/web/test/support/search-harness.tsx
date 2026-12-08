import { type GeoPoint, type Stop, type StopSearchResponse, TransportMode } from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, screen, within } from '@testing-library/preact'
import { vi } from 'vitest'
import type { Access } from '../../src/activation/access.ts'
import { AccessProvider } from '../../src/activation/access-context.ts'
import { askAgainWhatWasRefused } from '../../src/activation/refused-answers.ts'
import { type ApiClient, ApiOutcome, type ApiResult } from '../../src/api/api-client.ts'
import { ArrivalKind, type ReturnTarget } from '../../src/app/use-screen-history.ts'
import { t } from '../../src/i18n/t.ts'
import { SearchScreen } from '../../src/search/search-screen.tsx'
import type { ClientStorage } from '../../src/storage/client-store.ts'
import { accessOver } from './access.ts'
import { memoryClientStorage } from './client-storage.ts'
import { renderWithFavourites } from './favourites.tsx'

export const plainpalais: Stop = {
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  latitude: 46.198,
  longitude: 6.1428,
  modes: [TransportMode.Bus, TransportMode.Tram],
}
export const geneve: Stop = {
  id: 'ch:1:sloid:1008',
  name: 'Genève',
  latitude: 46.21,
  longitude: 6.142,
  modes: [TransportMode.Train],
}

interface Searches {
  answer: ApiResult<StopSearchResponse>
  held: boolean
  answerDelay: number
  asked: string[]
  askedFrom: (GeoPoint | undefined)[]
  queryClient: QueryClient
}

export const searches: Searches = {
  answer: { outcome: ApiOutcome.Ok, value: { stops: [plainpalais, geneve] } },
  held: false,
  answerDelay: 0,
  asked: [],
  askedFrom: [],
  queryClient: new QueryClient(),
}

export const oneFrameAndItsEffects = 32
export const countPause = 600
export const searchTime = 100

const apiClient: Pick<ApiClient, 'searchStops'> = {
  searchStops: (query, position) => {
    searches.asked.push(query)
    searches.askedFrom.push(position)
    const given = searches.answer
    if (searches.held) {
      return new Promise(() => undefined)
    }

    return searches.answerDelay === 0
      ? Promise.resolve(given)
      : new Promise((resolve) => {
          setTimeout(() => {
            resolve(given)
          }, searches.answerDelay)
        })
  },
}

export function startSearches(): void {
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  searches.answer = { outcome: ApiOutcome.Ok, value: { stops: [plainpalais, geneve] } }
  searches.held = false
  searches.answerDelay = 0
  searches.asked = []
  searches.askedFrom = []
  searches.queryClient = new QueryClient()
}

export function endSearches(): void {
  cleanup()
  vi.restoreAllMocks()
  searches.queryClient.clear()
  vi.useRealTimers()
}

interface Arrived {
  arrival?: ArrivalKind
  returnTo?: ReturnTarget
  position?: GeoPoint
  storage?: ClientStorage
  access?: Access
}

export function renderSearch(
  query = '',
  handlers: Partial<Record<'onQueryChange' | 'onBack' | 'onPick', () => void>> = {},
  {
    arrival = ArrivalKind.Initial,
    returnTo,
    position,
    storage = memoryClientStorage(),
    access = accessOver(storage),
  }: Arrived = {},
) {
  const onQueryChange = vi.fn<(query: string) => void>(handlers.onQueryChange)
  const onBack = vi.fn<() => void>(handlers.onBack)
  const onPick = vi.fn<(stop: Stop) => void>(handlers.onPick)
  const searchScreen = (shown: string, at: GeoPoint | undefined, positionTurn: number) => (
    <QueryClientProvider client={searches.queryClient}>
      <AccessProvider value={access}>
        <SearchScreen
          apiClient={apiClient}
          query={shown}
          onQueryChange={onQueryChange}
          onBack={onBack}
          onPick={onPick}
          arrival={arrival}
          returnTo={returnTo}
          position={at}
          positionTurn={positionTurn}
        />
      </AccessProvider>
    </QueryClientProvider>
  )
  access.onChange(() => {
    askAgainWhatWasRefused(searches.queryClient)
  })
  const { rerender } = renderWithFavourites(searchScreen(query, position, 0), storage)
  const update = (next: string, at: GeoPoint | undefined = position, positionTurn = 0) => {
    rerender(searchScreen(next, at, positionTurn))
  }

  return { onQueryChange, onBack, onPick, update, storage }
}

export async function wait(milliseconds: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds)
  })
}

export async function settle(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(oneFrameAndItsEffects)
  })
}

export async function pause(): Promise<void> {
  await settle()
  await wait(countPause)
  await settle()
}

export function field(): HTMLInputElement {
  const found = screen.getByRole('searchbox', { name: t('search.placeholder') })
  if (!(found instanceof HTMLInputElement)) {
    throw new Error('No search field')
  }

  return found
}

export function results(): HTMLElement[] {
  return within(screen.getByRole('list', { name: t('search.results') }))
    .queryAllByRole('button')
    .filter((button) => button.dataset.stopId !== undefined)
}

export function announcement(): string {
  return screen.getByRole('status').textContent.trim()
}

export function searchCard(): HTMLElement {
  const found = document.querySelector<HTMLElement>('.search-screen .state-message')
  if (found === null) {
    throw new Error('No state card')
  }

  return found
}
