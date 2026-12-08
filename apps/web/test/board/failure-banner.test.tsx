import { ApiErrorCode, BoardScreenState, type StoredBoard, storedBoardSchema } from '@nearby-departures/core'
import { cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import type { FailureContext } from '../../src/states/state-copy.ts'
import { board, minute, nearbyChrome, now, shownFix, viewOf } from '../support/board-screen-fixtures.ts'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import { renderAnnounced } from '../support/announced.tsx'
import { failureContextOf, heardNext, statusBanner } from '../support/board-states.ts'
import { advanceFrame } from '../support/frames.ts'

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('BoardScreen failure banner retry (decision 16, AS-4.7, Round 3, Focus: Failure banner retry)', () => {
  const restored: StoredBoard = storedBoardSchema.parse(board)
  const threeMinutes = t('age.minutes', { n: 3 })
  const loadingText = t('board.banner.loading')

  function failing(failureContext: FailureContext, answerNumber = 0) {
    return viewOf({ screenState: failureContext.failure.state, board: restored, failureContext, answerNumber })
  }

  function retryButton(text: string): HTMLElement {
    return screen.getByRole('button', { name: t('board.banner.retry', { banner: text }) })
  }

  function pull(): void {
    const scroller = screen.getByTestId('board-scroller')
    fireEvent.touchStart(scroller, { touches: [{ clientX: 200, clientY: 100 }] })
    fireEvent.touchMove(scroller, { touches: [{ clientX: 200, clientY: 300 }] })
    fireEvent.touchEnd(scroller, { touches: [] })
  }

  const offline = failureContextOf(BoardScreenState.Offline, { deviceOnline: false })
  const offlineText = t('board.banner.offline', { age: threeMinutes })

  it.each([
    ['offline', offline, offlineText],
    [
      'unreachable',
      failureContextOf(BoardScreenState.Offline),
      t('board.banner.serverUnreachable', { age: threeMinutes }),
    ],
    [
      'provider down',
      failureContextOf(BoardScreenState.ProviderUnavailable),
      t('board.banner.providerDown', { age: threeMinutes }),
    ],
    [
      'server error',
      failureContextOf(BoardScreenState.ServerError),
      t('board.banner.serverError', { age: threeMinutes }),
    ],
    [
      'stop list loading',
      failureContextOf(BoardScreenState.ServerError, { code: ApiErrorCode.StopIndexUnavailable }),
      t('board.banner.stopIndexLoading', { age: threeMinutes }),
    ],
  ])('makes the %s banner a button named "{banner}, réessayer"', (_case, failureContext, text) => {
    vi.useFakeTimers({ now: now + 3 * minute })
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failing(failureContext)} />)

    expect(retryButton(text)).toBe(statusBanner())
    expect(retryButton(text).textContent).toBe(text)
  })

  it.each([
    ['stale data', viewOf({ screenState: BoardScreenState.Stale })],
    ['locating', viewOf({ screenState: BoardScreenState.Locating, board: restored })],
    ['loading', viewOf({ screenState: BoardScreenState.Loading, board: restored })],
    ['quota reached', failing(failureContextOf(BoardScreenState.QuotaReached, { code: ApiErrorCode.QuotaReached }))],
  ])('keeps the %s banner a plain banner, not a button', (_case, view) => {
    vi.useFakeTimers({ now: now + 3 * minute })
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={view} />)

    expect(statusBanner()?.tagName).toBe('DIV')
    expect(screen.queryAllByRole('button').filter((button) => button.closest('.status-banner') !== null)).toEqual([])
  })

  it('asks the board again once per tap, keeping the same button mounted, disabled and loading while it waits', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const view = failing(offline)
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={view} />)
    const button = retryButton(offlineText)
    button.focus()

    fireEvent.click(button)

    expect(view.refresh).toHaveBeenCalledOnce()
    expect(statusBanner()).toBe(button)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.textContent).toBe(loadingText)
    expect(screen.getByRole('button', { name: loadingText })).toBe(button)
    expect(await heardNext()).toBe(announce(loadingText))

    fireEvent.click(button)

    expect(view.refresh).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(button)
  })

  it('gives the button its text back, with the focus still on it, and says the banner again when the failure remains', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failing(offline)} />)
    const button = retryButton(offlineText)
    button.focus()
    fireEvent.click(button)
    await heardNext()

    rerender(
      <BoardScreen
        chrome={nearbyChrome()}
        view={failing(
          failureContextOf(BoardScreenState.Offline, { deviceOnline: false, failedAt: now + 3 * minute }),
          1,
        )}
      />,
    )

    expect(retryButton(offlineText)).toBe(button)
    expect(button.getAttribute('aria-disabled')).toBeNull()
    expect(document.activeElement).toBe(button)
    expect(await heardNext()).toBe(announce(offlineText))
  })

  it('moves the focus to the list "Départs" and says the fresh data when the banner goes', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failing(offline)} />)
    const button = retryButton(offlineText)
    button.focus()
    fireEvent.click(button)
    await heardNext()

    rerender(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ board: { ...board, generatedAt: new Date(now + 3 * minute).toISOString() }, answerNumber: 1 })}
      />,
    )

    expect(statusBanner()).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('list', { name: t('board.departures') }))
    expect(await heardNext()).toBe(announce(t('announce.updatedNow')))
  })

  it('takes the same path for a pull under a failure', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const view = failing(offline)
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={view} />)

    pull()

    expect(view.refresh).toHaveBeenCalledOnce()
    expect(statusBanner()?.getAttribute('aria-disabled')).toBe('true')
    expect(await heardNext()).toBe(announce(loadingText))
  })

  it('keeps the busy button at its full height through the retry class', () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failing(offline)} />)
    const button = retryButton(offlineText)

    fireEvent.click(button)

    expect(button.classList.contains('status-banner-retry')).toBe(true)
  })

  it('stays busy until the answer after the tap, even when an earlier answer was already in the cache', () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const withCacheAhead = (answerNumber: number) => ({
      ...failing(offline, answerNumber),
      latestAnswerNumber: () => 1,
    })
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={withCacheAhead(0)} />)
    const button = retryButton(offlineText)

    fireEvent.click(button)
    rerender(<BoardScreen chrome={nearbyChrome()} view={withCacheAhead(1)} />)

    expect(button.getAttribute('aria-disabled')).toBe('true')

    rerender(<BoardScreen chrome={nearbyChrome()} view={failing(offline, 2)} />)

    expect(button.getAttribute('aria-disabled')).toBeNull()
  })

  it('gives way to the refused position, which no answer follows (006, review of the feature, I1)', () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failing(offline)} />)
    fireEvent.click(retryButton(offlineText))
    rerender(
      <BoardScreen
        chrome={nearbyChrome()}
        view={{ ...failing(offline), screenState: BoardScreenState.LocationDenied, board: undefined }}
      />,
    )

    expect(document.querySelector('.state-title')?.textContent).toBe(t('state.locationDenied.title'))
  })

  it('puts the notice above the banner, as the prototype does', () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    renderAnnounced(
      <BoardScreen chrome={nearbyChrome()} view={{ ...failing(offline), fix: { ...shownFix, accuracyMeters: 500 } }} />,
    )
    const notice = document.querySelector('.board-notice')

    expect(notice?.textContent).not.toBe('')
    expect(notice?.nextElementSibling).toBe(statusBanner())
  })

  it('asks once while busy, even when a pull follows the tap', () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const view = failing(offline)
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={view} />)

    fireEvent.click(retryButton(offlineText))
    pull()

    expect(view.refresh).toHaveBeenCalledOnce()
  })

  it('says the banner again once after a retry, then stays silent on the next answer nobody asked for', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const again = (answerNumber: number) =>
      failing(
        failureContextOf(BoardScreenState.Offline, { deviceOnline: false, failedAt: now + 3 * minute }),
        answerNumber,
      )
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failing(offline)} />)
    fireEvent.click(retryButton(offlineText))
    await heardNext()
    rerender(<BoardScreen chrome={nearbyChrome()} view={again(1)} />)
    await heardNext()
    const once = screen.getByRole('status').textContent

    rerender(<BoardScreen chrome={nearbyChrome()} view={again(2)} />)
    await advanceFrame()

    expect(screen.getByRole('status').textContent).toBe(once)
  })

  it('takes the same path for a tap on the data age under a failure', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const view = failing(offline)
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={view} />)

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${t('board.refresh', { status: '' })}$`) }))

    expect(view.refresh).toHaveBeenCalledOnce()
    expect(statusBanner()?.getAttribute('aria-disabled')).toBe('true')
    expect(await heardNext()).toBe(announce(loadingText))
  })

  it('says the quota banner again when the data age is tapped under quota, even with the same time', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const quota = failureContextOf(BoardScreenState.QuotaReached, { code: ApiErrorCode.QuotaReached })
    const view = failing(quota)
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={view} />)
    const first = await heardNext()
    const once = screen.getByRole('status').textContent

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`${t('board.refresh', { status: '' })}$`) }))
    rerender(<BoardScreen chrome={nearbyChrome()} view={failing(quota, 1)} />)
    const again = await heardNext()

    expect(view.refresh).toHaveBeenCalledOnce()
    expect(statusBanner()?.tagName).toBe('DIV')
    expect(first).toBe(announce(t('board.banner.quota', { time: '07:46' })))
    expect(again).toBe(first)
    expect(screen.getByRole('status').textContent).not.toBe(once)
  })

  it('stays silent on an answer nobody asked for that keeps the failure', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={failing(offline)} />)
    await heardNext()
    const once = screen.getByRole('status').textContent

    rerender(
      <BoardScreen
        chrome={nearbyChrome()}
        view={failing(
          failureContextOf(BoardScreenState.Offline, { deviceOnline: false, failedAt: now + 3 * minute }),
          1,
        )}
      />,
    )
    await advanceFrame()

    expect(screen.getByRole('status').textContent).toBe(once)
  })
})
