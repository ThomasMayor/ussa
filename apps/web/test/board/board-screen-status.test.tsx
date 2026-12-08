import { ApiErrorCode, BoardScreenState, type StoredBoard, storedBoardSchema } from '@nearby-departures/core'
import { act, cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { announce } from '../../src/i18n/announce.ts'
import { t } from '../../src/i18n/t.ts'
import { board, departure, minute, nearbyChrome, now, rows, viewOf } from '../support/board-screen-fixtures.ts'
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

describe('BoardScreen data age and status (T075, T076, FR-022, FR-023, FR-024)', () => {
  const second = 1000
  const restored: StoredBoard = storedBoardSchema.parse(board)

  it('shows the age of a live board in its header, without a banner', () => {
    vi.useFakeTimers({ now: now + 2 * second })
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={viewOf({})} />)
    expect(screen.getByRole('button', { name: new RegExp(t('board.live')) })).toBeDefined()
    expect(statusBanner()).toBeNull()
  })

  it('counts the minutes down to the second, between two board clock ticks (owner decision of 2026-11-20)', async () => {
    vi.useFakeTimers({ now })
    const soon = departure({ estimatedAt: new Date(now + 65 * second).toISOString(), tripId: 'soon' })
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={viewOf({ board: { ...board, departures: [soon] } })} />)
    const shown = () => rows()[0]?.querySelector('time')?.textContent
    expect(shown()).toBe(t('time.minutes', { n: 1 }))
    await act(() => {
      vi.advanceTimersByTime(6 * second)
    })
    expect(shown()).toBe(t('time.nowShort'))
  })

  it('never shows a time behind the board clock, which can wake just before the next second', () => {
    vi.useFakeTimers({ now })
    const soon = departure({ estimatedAt: new Date(now + 65 * second).toISOString(), tripId: 'soon' })
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ board: { ...board, departures: [soon] }, now: now + 10 * second })}
      />,
    )
    expect(rows()[0]?.querySelector('time')?.textContent).toBe(t('time.nowShort'))
  })

  it('counts the minutes since a departure left to the second as well', async () => {
    vi.useFakeTimers({ now })
    const left = departure({ timetabledAt: new Date(now - 119 * second).toISOString(), tripId: 'left' })
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ board: { ...board, departures: [left, ...board.departures] } })}
      />,
    )
    const mark = () => rows()[0]?.querySelector('.departed-mark > .visually-hidden')?.textContent
    expect(mark()).toBe(t('time.departedAgo', { n: 1 }))
    await act(() => {
      vi.advanceTimersByTime(2 * second)
    })
    expect(mark()).toBe(t('time.departedAgo', { n: 2 }))
  })

  it('refreshes when the data age is tapped', () => {
    vi.useFakeTimers({ now })
    const refresh = vi.fn<() => void>()
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={viewOf({ refresh })} />)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('board.refresh', { status: '' }).slice(2)) }))
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('shows the last board while it locates, quietly, and without walking distances', () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ screenState: BoardScreenState.Locating, board: restored })}
      />,
    )
    expect(rows()).toHaveLength(3)
    expect(statusBanner()?.textContent).toBe(t('board.banner.locating'))
    expect(statusBanner()?.classList.contains('status-banner-quiet')).toBe(true)
    expect(rows()[0]?.querySelector('.way-out-meta')?.textContent).not.toContain('\u00A0m')
    expect(screen.getByRole('button', { name: new RegExp(t('age.minutes', { n: 3 })) })).toBeDefined()
  })

  it('opens offline on a kept board under 2 min old with no age at all: "hors ligne" and "à jour" (spec session 2026-11-23)', async () => {
    vi.useFakeTimers({ now: now + minute })
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({
          screenState: BoardScreenState.Offline,
          board: restored,
          now: now + minute,
          failureContext: failureContextOf(BoardScreenState.Offline, { deviceOnline: false, failedAt: now + minute }),
        })}
      />,
    )

    expect(rows()).toHaveLength(3)
    expect(statusBanner()?.textContent).toBe('hors ligne')
    expect(document.querySelector('.board-header .data-age')?.textContent).toBe('à jour')
    expect(document.querySelector('.board-header')?.textContent).not.toMatch(/\d/)
    expect(await heardNext()).toBe('Hors ligne.')
  })

  it('gives the banner its age once the kept board passes 2 min, without saying it again', async () => {
    vi.useFakeTimers({ now: now + minute })
    const offlineAt = (at: number) =>
      viewOf({
        screenState: BoardScreenState.Offline,
        board: restored,
        now: at,
        failureContext: failureContextOf(BoardScreenState.Offline, { deviceOnline: false, failedAt: now + minute }),
      })
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={offlineAt(now + minute)} />)
    expect(await heardNext()).toBe('Hors ligne.')
    const once = screen.getByRole('status').textContent

    await act(() => {
      vi.advanceTimersByTime(2 * minute)
    })
    rerender(<BoardScreen chrome={nearbyChrome()} view={offlineAt(now + 3 * minute)} />)

    expect(statusBanner()?.textContent).toBe(t('board.banner.offline', { age: t('age.minutes', { n: 3 }) }))
    await advanceFrame()
    expect(screen.getByRole('status').textContent).toBe(once)
  })

  it('shows the last board offline, with its age, and says it once to screen readers', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const { rerender } = renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({
          screenState: BoardScreenState.Offline,
          board: restored,
          failureContext: failureContextOf(BoardScreenState.Offline, {
            deviceOnline: false,
            failedAt: now + 3 * minute,
          }),
        })}
      />,
    )
    const text = t('board.banner.offline', { age: t('age.minutes', { n: 3 }) })
    expect(rows()).toHaveLength(3)
    expect(statusBanner()?.textContent).toBe(text)
    expect(statusBanner()?.classList.contains('status-banner-sand')).toBe(true)
    expect(statusBanner()?.getAttribute('aria-label')).toBe(t('board.banner.retry', { banner: text }))
    expect(await heardNext()).toBe(announce(text))
    const once = screen.getByRole('status').textContent

    await act(() => {
      vi.advanceTimersByTime(minute)
    })
    rerender(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({
          screenState: BoardScreenState.Offline,
          board: restored,
          now: now + 4 * minute,
          failureContext: failureContextOf(BoardScreenState.Offline, {
            deviceOnline: false,
            failedAt: now + 3 * minute,
          }),
        })}
      />,
    )
    expect(statusBanner()?.textContent).toBe(t('board.banner.offline', { age: t('age.minutes', { n: 4 }) }))
    await advanceFrame()
    expect(screen.getByRole('status').textContent).toBe(once)
  })

  it('announces a change of state, such as a board turning stale, and stays silent on a live board at first', async () => {
    vi.useFakeTimers({ now: now + 95 * second })
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={nearbyChrome()} view={viewOf({ now: now + 95 * second })} />,
    )
    expect(await heardNext()).toBe('')
    rerender(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ screenState: BoardScreenState.Stale, now: now + 95 * second })}
      />,
    )
    expect(await heardNext()).toBe('Données anciennes. Tirer pour actualiser.')
  })

  it('announces the return of fresh data (review cycle 9, handoff §2)', async () => {
    vi.useFakeTimers({ now: now + 2 * second })
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={nearbyChrome()} view={viewOf({ screenState: BoardScreenState.Stale })} />,
    )
    rerender(<BoardScreen chrome={nearbyChrome()} view={viewOf({})} />)
    expect(await heardNext()).toBe("Mis à jour à l'instant.")
  })

  it('announces a new reason within the same state, such as our server failing once the network is back (review cycle 9)', async () => {
    vi.useFakeTimers({ now: now + 3 * minute })
    const offline = (deviceOnline: boolean) =>
      viewOf({
        screenState: BoardScreenState.Offline,
        failureContext: failureContextOf(BoardScreenState.Offline, { deviceOnline, failedAt: now + 3 * minute }),
      })
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={offline(false)} />)
    expect(await heardNext()).toBe("Hors ligne. Tableau d'il y a 3\u00A0min.")
    rerender(<BoardScreen chrome={nearbyChrome()} view={offline(true)} />)
    expect(await heardNext()).toBe("Serveur injoignable. Tableau d'il y a 3\u00A0min.")
  })

  it('says it loads, rather than "no departure", when a stale board has nothing left to show (review cycle 9)', () => {
    vi.useFakeTimers({ now: now + 2 * 60 * minute })
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ screenState: BoardScreenState.Stale, now: now + 2 * 60 * minute })}
      />,
    )
    expect(screen.queryByRole('list')).toBeNull()
    expect(document.querySelector('.state-title')?.textContent).toBe(t('state.loading.title'))
    expect(document.querySelector('.state-text')?.textContent).toBe(t('state.loading.text'))
  })

  it('says when the data budget is available again, over the last board', () => {
    vi.useFakeTimers({ now: now + 2 * minute })
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({
          screenState: BoardScreenState.QuotaReached,
          failureContext: failureContextOf(BoardScreenState.QuotaReached, {
            code: ApiErrorCode.QuotaReached,
            failedAt: now + 2 * minute,
          }),
        })}
      />,
    )
    expect(rows()).toHaveLength(3)
    expect(statusBanner()?.textContent).toBe(t('board.banner.quota', { time: '07:48' }))
  })

  it('says the quota again only when the time it gives changes (handoff §2, the quota automatic retry)', async () => {
    vi.useFakeTimers({ now: now + 2 * minute })
    const quota = (retryAfterSeconds: number, failedAt = now + 2 * minute) =>
      viewOf({
        screenState: BoardScreenState.QuotaReached,
        failureContext: failureContextOf(BoardScreenState.QuotaReached, {
          code: ApiErrorCode.QuotaReached,
          retryAfterSeconds,
          failedAt,
        }),
      })
    const { rerender } = renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={quota(900)} />)
    const first = await heardNext()

    rerender(<BoardScreen chrome={nearbyChrome()} view={{ ...quota(840, now + 3 * minute), now: now + 3 * minute }} />)
    const sameTime = screen.getByRole('status').textContent
    await advanceFrame()

    expect(first).toBe('Quota atteint. Disponible à nouveau vers 07:48.')
    expect(screen.getByRole('status').textContent).toBe(sameTime)

    rerender(<BoardScreen chrome={nearbyChrome()} view={quota(960)} />)

    expect(await heardNext()).toBe('Quota atteint. Disponible à nouveau vers 07:49.')
  })

  it('shows the state message instead of a last board that has nothing left to show', () => {
    vi.useFakeTimers({ now: now + 2 * 60 * minute })
    renderAnnounced(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({
          screenState: BoardScreenState.Offline,
          board: restored,
          now: now + 2 * 60 * minute,
          failureContext: failureContextOf(BoardScreenState.Offline, {
            deviceOnline: false,
            failedAt: now + 2 * minute,
          }),
        })}
      />,
    )
    expect(screen.queryByRole('list')).toBeNull()
    expect(document.querySelector('.state-title')?.textContent).toBe(t('state.offline.title'))
    expect(document.querySelector('.state-text')?.textContent).toBe(t('state.offline.text'))
  })

  it.each([BoardScreenState.LocationDenied, BoardScreenState.NoPositionFix, BoardScreenState.EmptyBoard])(
    'shows %s as its own screen, never over a last board',
    (screenState) => {
      vi.useFakeTimers({ now })
      renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={viewOf({ screenState, board: restored })} />)
      expect(screen.queryByRole('list')).toBeNull()
    },
  )
})
