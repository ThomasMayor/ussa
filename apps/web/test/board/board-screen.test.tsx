import { BoardScreenState, SearchRadius } from '@nearby-departures/core'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiOutcome } from '../../src/api/api-client.ts'
import { numberText } from '../../src/i18n/number.ts'
import { t } from '../../src/i18n/t.ts'
import type { FailureContext } from '../../src/states/state-copy.ts'
import {
  board,
  departure,
  minute,
  nearbyChrome,
  now,
  rows,
  stopChrome,
  viewOf,
} from '../support/board-screen-fixtures.ts'
import { BoardTiming } from '../../src/app/timing.ts'
import { stateCard } from '../support/board-states.ts'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import { attributionLinkName } from '../support/attribution.ts'

beforeEach(() => {
  vi.useFakeTimers({ now })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('BoardScreen live board (T057, FR-011, FR-031)', () => {
  it('shows one row per line and direction, ordered by the next departure that is not cancelled (T063, FR-013)', () => {
    vi.useFakeTimers({ now })
    render(<BoardScreen chrome={nearbyChrome()} view={viewOf({})} />)
    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringMatching(/14.*P\+R Bernex.*Bel-Air.*quai\u00A0C.*20\u00A0m.*5′/),
      expect.stringMatching(/L2.*Annecy.*Genève.*voie\u00A03.*730\u00A0m.*12′/),
      expect.stringMatching(/2.*Jonction.*Bel-Air.*quai\u00A0D.*20\u00A0m.*7′/),
    ])
  })

  it('gathers the next departures of one line and direction in its row', () => {
    const later = departure({ estimatedAt: new Date(now + 9 * minute).toISOString(), tripId: 'tram-14-later' })
    render(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ board: { ...board, departures: [...board.departures, later] } })}
      />,
    )
    expect(rows()).toHaveLength(3)
    expect([...(rows()[0]?.querySelectorAll('time') ?? [])].map((time) => time.textContent)).toEqual(['5′', '9′'])
  })

  it('says for each time whether it is real-time or timetabled, and marks a cancellation (constitution II)', () => {
    vi.useFakeTimers({ now })
    render(<BoardScreen chrome={nearbyChrome()} view={viewOf({})} />)
    const [tram, train, bus] = rows()
    expect(tram?.textContent).toContain(t('departure.realTime'))
    expect(train?.textContent).toContain(t('departure.timetabled'))
    expect(bus?.textContent).toContain(t('departure.cancelled'))
    expect(
      [...(tram?.querySelectorAll('time') ?? [])].find((time) => time.textContent === '5′')?.getAttribute('datetime'),
    ).toBe(new Date(now + 5 * minute).toISOString())
  })

  it('marks a departure of the last 5 minutes as departed (constitution II, FR-018)', () => {
    const departed = departure({ timetabledAt: new Date(now - 2 * minute - 10_000).toISOString(), tripId: 'gone' })
    render(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ board: { ...board, departures: [departed, ...board.departures] } })}
      />,
    )
    const [first, second] = rows()
    expect(first?.textContent).toContain(t('time.departedAgo', { n: 2 }))
    expect(second?.textContent).not.toContain(t('time.departedAgo', { n: 0 }).slice(0, 5))
  })

  it('names the mode of each line for screen readers', () => {
    vi.useFakeTimers({ now })
    render(<BoardScreen chrome={nearbyChrome()} view={viewOf({})} />)
    const [tram, train, bus] = rows()
    expect(tram?.textContent).toContain(t('mode.tram'))
    expect(bus?.textContent).toContain(t('mode.bus'))
    expect(train?.textContent).toContain(t('mode.train'))
  })

  it('shows the attribution with a link to the data provider, which opens like the links of À propos (004 T075b, FR-008)', () => {
    render(<BoardScreen chrome={nearbyChrome()} view={viewOf({})} />)
    const link = screen.getByRole('link', { name: attributionLinkName })

    expect(link.getAttribute('href')).toBe('https://opentransportdata.swiss')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.textContent).toBe(t('attribution'))
  })
})

describe('BoardScreen timing marks (T105, research R14)', () => {
  it('says when it first shows a fresh board', () => {
    const chrome = nearbyChrome()
    render(<BoardScreen chrome={chrome} view={viewOf({})} />)
    expect(chrome.onBoardShown).toHaveBeenCalledWith(BoardTiming.FreshBoard)
  })

  it('says when it shows the last board kept, before any fresh one', () => {
    const chrome = nearbyChrome()
    render(<BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.Locating })} />)
    expect(chrome.onBoardShown).toHaveBeenCalledWith(BoardTiming.LastBoard)
    expect(chrome.onBoardShown).not.toHaveBeenCalledWith(BoardTiming.FreshBoard)
  })

  it('says nothing on a message screen', () => {
    const chrome = nearbyChrome()
    render(
      <BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.LocationDenied, board: undefined })} />,
    )
    expect(chrome.onBoardShown).not.toHaveBeenCalled()
  })
})

describe('BoardScreen position accuracy (AS-1.4, FR-003)', () => {
  it('shows a poor accuracy, rounded to the metre', () => {
    render(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ fix: { latitude: 46.2047, longitude: 6.143, accuracyMeters: 180.4 } })}
      />,
    )
    expect(document.querySelector('.board-notice')?.textContent).toBe(t('board.accuracyPoor', { meters: 180 }))
  })

  it('writes a large accuracy through numberText (handoff §4 Typography)', () => {
    render(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ fix: { latitude: 46.2047, longitude: 6.143, accuracyMeters: 1500 } })}
      />,
    )
    expect(document.querySelector('.board-notice')?.textContent).toBe('position imprécise (±\u00A01\u202F500\u00A0m)')
  })

  it('shows nothing for an accuracy of 100 m or better', () => {
    render(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ fix: { latitude: 46.2047, longitude: 6.143, accuracyMeters: 100 } })}
      />,
    )
    expect(document.querySelector('.board-notice')?.textContent).toBe('')
  })
})

describe('BoardScreen states (T057, T058)', () => {
  it.each([
    [BoardScreenState.Locating, t('state.locating.title'), t('state.locating.text')],
    [BoardScreenState.Loading, t('state.loading.title'), t('state.loading.text')],
    [BoardScreenState.EmptyBoard, t('state.emptyBoard.title'), t('state.emptyBoard.text')],
  ])('shows %s as a message instead of the list', (screenState, title, text) => {
    render(<BoardScreen chrome={nearbyChrome()} view={viewOf({ screenState, board: undefined })} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
    expect(document.querySelector('.state-text')?.textContent).toBe(text)
    expect(document.querySelector('.state-more')).toBeNull()
    expect(screen.queryByRole('list')).toBeNull()
  })
})

describe('BoardScreen ways forward (FR-023, AS-7.1, owner decision of 2026-11-20)', () => {
  function button(name: string): HTMLElement {
    return screen.getByRole('button', { name })
  }

  it('offers the stop search when the position is refused', () => {
    const chrome = nearbyChrome()
    render(
      <BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.LocationDenied, board: undefined })} />,
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('state.locationDenied.title'))
    expect(document.querySelector('.state-text')?.textContent).toBe(t('state.locationDenied.text'))
    expect(document.querySelector('.state-more')?.textContent).toBe(t('state.locationDenied.more'))
    fireEvent.click(button(t('search.placeholder')))
    expect(chrome.onSearch).toHaveBeenCalledOnce()
  })

  it('offers last to ask for a refused position again (owner, 2026-12-08), unless the phone has none to give', () => {
    const chrome = nearbyChrome()
    const view = viewOf({ screenState: BoardScreenState.LocationDenied, board: undefined })
    const { rerender } = render(<BoardScreen chrome={chrome} view={view} />)
    expect(within(stateCard()).getAllByRole('button').at(-1)).toBe(button(t('state.action.retry')))
    fireEvent.click(button(t('state.action.retry')))
    expect(chrome.onRetryPosition).toHaveBeenCalledOnce()

    rerender(<BoardScreen chrome={{ ...chrome, onRetryPosition: undefined }} view={view} />)
    expect(screen.queryByRole('button', { name: t('state.action.retry') })).toBeNull()
  })

  it('offers another try first, then the stop search, when no position is found (owner, 2026-11-22)', () => {
    const chrome = nearbyChrome()
    render(
      <BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.NoPositionFix, board: undefined })} />,
    )
    expect(within(stateCard()).getAllByRole('button')).toEqual([
      button(t('state.action.retry')),
      button(t('search.placeholder')),
    ])
    expect(button(t('state.action.retry')).className).toContain('state-action-primary')
    expect(button(t('search.placeholder')).className).not.toContain('state-action-primary')
    fireEvent.click(button(t('state.action.retry')))
    expect(chrome.onRetryPosition).toHaveBeenCalledOnce()
    fireEvent.click(button(t('search.placeholder')))
    expect(chrome.onSearch).toHaveBeenCalledOnce()
  })

  it('offers only the stop search when the device has no geolocation to try again', () => {
    render(
      <BoardScreen
        chrome={{ ...nearbyChrome(), onRetryPosition: undefined }}
        view={viewOf({ screenState: BoardScreenState.NoPositionFix, board: undefined })}
      />,
    )
    expect(screen.queryByRole('button', { name: t('state.action.retry') })).toBeNull()
    expect(button(t('search.placeholder'))).toBeDefined()
  })

  it('offers to widen to 600 m first, then the stop search, when no stop is nearby (FR-028, AS-8.1)', () => {
    const chrome = nearbyChrome()
    render(
      <BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.NoStopNearby, board: undefined })} />,
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('state.noStopNearby.title', { radius: '300' }))
    expect(document.querySelector('.state-text')?.textContent).toBe(t('state.noStopNearby.text'))
    const widen = button(t('state.action.widen', { radius: '600' }))
    expect(widen.className).toContain('state-action-primary')
    expect(button(t('search.placeholder')).className).not.toContain('state-action-primary')
    fireEvent.click(widen)
    expect(chrome.onWidenRadius).toHaveBeenCalledOnce()
    fireEvent.click(button(t('search.placeholder')))
    expect(chrome.onSearch).toHaveBeenCalledOnce()
  })

  it('says the widened radius it searched, and offers 1,000 m next', () => {
    render(
      <BoardScreen
        chrome={{ ...nearbyChrome(), radius: SearchRadius.Wider }}
        view={viewOf({ screenState: BoardScreenState.NoStopNearby, board: undefined })}
      />,
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('state.noStopNearby.title', { radius: '600' }))
    expect(button(t('state.action.widen', { radius: numberText(1000) }))).toBeDefined()
  })

  it('offers only the stop search once the radius is at its widest', () => {
    render(
      <BoardScreen
        chrome={{ ...nearbyChrome(), radius: SearchRadius.Widest, onWidenRadius: undefined }}
        view={viewOf({ screenState: BoardScreenState.NoStopNearby, board: undefined })}
      />,
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      t('state.noStopNearby.title', { radius: numberText(1000) }),
    )
    expect(document.querySelector('.state-text')?.textContent).toBe(t('state.noStopNearby.textLast'))
    expect(screen.queryByRole('button', { name: /^Élargir/ })).toBeNull()
    expect(button(t('search.placeholder')).className).toContain('state-action-primary')
  })

  it('offers no action where none helps', () => {
    render(
      <BoardScreen
        chrome={nearbyChrome()}
        view={viewOf({ screenState: BoardScreenState.Locating, board: undefined })}
      />,
    )
    expect(within(stateCard()).queryAllByRole('button')).toHaveLength(0)
  })

  it('opens the search from the board header (FR-027)', () => {
    const chrome = nearbyChrome()
    render(<BoardScreen chrome={chrome} view={viewOf({})} />)
    fireEvent.click(button(t('search.placeholder')))
    expect(chrome.onSearch).toHaveBeenCalledOnce()
  })
})

describe('BoardScreen of a chosen stop (AS-7.3)', () => {
  it('names the stop in its header, with its locality, the data age and a way back', () => {
    const chrome = stopChrome()
    render(<BoardScreen chrome={chrome} view={viewOf({})} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Bel-Air')
    expect(document.querySelector('.stop-title .stop-status')?.textContent).toBe(
      t('board.stopSub', { locality: 'Genève', status: t('board.live') }),
    )
    fireEvent.click(screen.getByRole('button', { name: t('board.back') }))
    expect(chrome.onBack).toHaveBeenCalledOnce()
  })

  it('shows its rows without the stop name and without the view switch, with its own search (decision 37)', () => {
    render(<BoardScreen chrome={stopChrome()} view={viewOf({})} />)
    expect(rows().length).toBeGreaterThan(0)
    expect(rows()[0]?.querySelector('.way-out-meta')?.textContent).not.toContain('Bel-Air')
    expect(screen.queryByRole('group', { name: t('board.view') })).toBeNull()
    expect(screen.getByRole('button', { name: t('search.placeholder') }).closest('.stop-header')).not.toBeNull()
  })

  it('says the stop has no departure in the hour, not that none is around the rider', () => {
    render(
      <BoardScreen
        chrome={stopChrome()}
        view={viewOf({ screenState: BoardScreenState.EmptyBoard, board: undefined })}
      />,
    )
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(t('state.emptyStopBoard.title'))
    expect(document.querySelector('.state-text')?.textContent).toBe(t('state.emptyStopBoard.text'))
  })

  it('shows no locality for a stop name without one', () => {
    render(<BoardScreen chrome={{ ...stopChrome(), stopName: 'Annemasse' }} view={viewOf({})} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Annemasse')
    expect(document.querySelector('.stop-status')?.textContent).toBe(t('board.live'))
  })

  it('says when the data budget is available again on a stop board, from its failure context', () => {
    const failureContext: FailureContext = {
      failure: { outcome: ApiOutcome.Failed, state: BoardScreenState.QuotaReached, retryAfterSeconds: 1200 },
      failedAt: now,
      deviceOnline: true,
    }
    render(
      <BoardScreen
        chrome={stopChrome()}
        view={viewOf({ screenState: BoardScreenState.QuotaReached, board: undefined, failureContext })}
      />,
    )
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Quota de données atteint')
    expect(document.querySelector('.state-text')?.textContent).toBe('Disponible à nouveau vers 07:51.')
  })

  it('says a stop is no longer in the stop list, with the way back to the search', () => {
    const chrome = stopChrome()
    render(<BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.StopNotFound })} />)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(t('state.stopNotFound.title'))
    expect(screen.queryByRole('list', { name: t('board.departures') })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t('board.back') }))
    expect(chrome.onBack).toHaveBeenCalledOnce()
  })

  it('keeps the way back on a message screen', () => {
    const chrome = stopChrome()
    render(<BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.Loading, board: undefined })} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Bel-Air')
    fireEvent.click(screen.getByRole('button', { name: t('board.back') }))
    expect(chrome.onBack).toHaveBeenCalledOnce()
  })
})

describe('BoardScreen pull-to-refresh (FR-021)', () => {
  function pull(scroller: HTMLElement, distance: number): void {
    fireEvent.touchStart(scroller, { touches: [{ clientX: 200, clientY: 100 }] })
    fireEvent.touchMove(scroller, { touches: [{ clientX: 200, clientY: 100 + distance }] })
    fireEvent.touchEnd(scroller, { touches: [] })
  }

  it('refreshes when the list at its top is pulled far enough', () => {
    const view = viewOf({})
    render(<BoardScreen chrome={nearbyChrome()} view={view} />)
    pull(screen.getByTestId('board-scroller'), 200)
    expect(view.refresh).toHaveBeenCalledTimes(1)
  })

  it('does not refresh for a short pull', () => {
    const view = viewOf({})
    render(<BoardScreen chrome={nearbyChrome()} view={view} />)
    pull(screen.getByTestId('board-scroller'), 60)
    expect(view.refresh).not.toHaveBeenCalled()
  })

  it('does not refresh when the pull starts with the list scrolled down', () => {
    const view = viewOf({})
    render(<BoardScreen chrome={nearbyChrome()} view={view} />)
    const scroller = screen.getByTestId('board-scroller')
    scroller.scrollTop = 120
    pull(scroller, 200)
    expect(view.refresh).not.toHaveBeenCalled()
  })
})
