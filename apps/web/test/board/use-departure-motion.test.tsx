import {
  departureIdentityOf,
  BoardScreenState,
  BoardView,
  type Departure,
  groupWayOuts,
  type NearbyBoard,
  sortWayOuts,
  Reach,
} from '@nearby-departures/core'
import { cleanup, fireEvent, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BoardScreen } from '../../src/board/board-screen.tsx'
import type { BoardScreenView } from '../../src/board/use-nearby-board.ts'
import { t } from '../../src/i18n/t.ts'
import { reducedMotionQuery } from '../../src/board/motion.ts'
import { departuresLeavingOf, earliestShownOf, type MotionFrame } from '../../src/board/use-departure-motion.ts'
import { isFreshDataEvent, ScreenBody, type ScreenSnapshot } from '../../src/board/use-screen-focus.ts'
import { renderAnnounced } from '../support/announced.tsx'
import {
  belAir,
  board,
  departure,
  minute,
  nearbyChrome,
  now,
  station,
  viewOf,
} from '../support/board-screen-fixtures.ts'

const second = 1000
const tickGap = 15 * second
const tram = departure({ estimatedAt: new Date(now + 5 * minute).toISOString(), platform: 'C', tripId: 'tram-14' })
const nextTram = departure({
  timetabledAt: new Date(now + 9 * minute).toISOString(),
  estimatedAt: new Date(now + 9 * minute).toISOString(),
  platform: 'C',
  tripId: 'tram-14b',
})
const cancelledBus = departure({
  lineId: 'ojp:92002:Q',
  lineCode: '2',
  destination: 'Jonction',
  platform: 'D',
  timetabledAt: new Date(now + 3 * minute).toISOString(),
  cancelled: true,
  tripId: 'bus-2',
})
const tramLeftAt = now + 5 * minute + second
const twoTrams: NearbyBoard = { ...board, departures: [tram, nextTram, cancelledBus] }

interface Played {
  id: string
  target: Element
}

let played: Played[]

function answerMediaQueries(reduced: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: reduced && query === reducedMotionQuery, media: query }),
  })
}

beforeEach(() => {
  vi.useFakeTimers({ now })
  played = []
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(this: Element, _keyframes: unknown, options: { id?: string } | number | undefined) {
      played.push({ id: typeof options === 'object' ? (options.id ?? '') : '', target: this })

      return undefined
    },
  })
  answerMediaQueries(false)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function wayOutsAt(at: number, departures: readonly Departure[] = twoTrams.departures) {
  return sortWayOuts(groupWayOuts(departures, at, [belAir, station], Reach.FromRider))
}

function frameAt(at: number, departures: readonly Departure[] = twoTrams.departures): MotionFrame {
  return { at, earliest: earliestShownOf(wayOutsAt(at, departures)) }
}

function playedIds(): string[] {
  return played.map(({ id }) => id)
}

function reduceMotion(): void {
  answerMediaQueries(true)
}

function refreshButton(): HTMLElement {
  return screen.getByRole('button', { name: t('board.refresh', { status: t('board.live') }) })
}

describe('departuresLeavingOf: the departure that just left (decision 27, FR-035)', () => {
  const before = tramLeftAt - tickGap

  it("names the row's earliest shown departure once it is the departed mark, by trip, stop and timetabled time", () => {
    expect(departuresLeavingOf(frameAt(before), wayOutsAt(tramLeftAt), tramLeftAt, new Set())).toEqual([
      departureIdentityOf(tram),
    ])
    expect(departureIdentityOf(tram)).toBe(`tram-14|${belAir.id}|${tram.timetabledAt}`)
  })

  it('plays once per identity', () => {
    expect(
      departuresLeavingOf(frameAt(before), wayOutsAt(tramLeftAt), tramLeftAt, new Set([departureIdentityOf(tram)])),
    ).toEqual([])
  })

  it('never names a cancelled departure, which did not leave', () => {
    const busGoneAt = now + 3 * minute + second

    expect(departuresLeavingOf(frameAt(busGoneAt - tickGap), wayOutsAt(busGoneAt), busGoneAt, new Set())).toEqual([])
  })

  it('names nothing on the first render, nor after a gap of more than about 35 s', () => {
    expect(departuresLeavingOf(undefined, wayOutsAt(tramLeftAt), tramLeftAt, new Set())).toEqual([])
    expect(
      departuresLeavingOf(frameAt(tramLeftAt - 36 * second), wayOutsAt(tramLeftAt), tramLeftAt, new Set()),
    ).toEqual([])
    expect(
      departuresLeavingOf(frameAt(tramLeftAt - 35 * second), wayOutsAt(tramLeftAt), tramLeftAt, new Set()),
    ).toHaveLength(1)
  })

  it('names a departure of another stop of the row, shown when the row unfolds', () => {
    const [row] = wayOutsAt(tramLeftAt)
    if (row === undefined) {
      throw new Error('No row')
    }

    const atStation = { ...tram, stopId: station.id }
    const unfolded = { ...row, otherStops: [{ stopId: station.id, nextDepartures: [], lastDeparted: atStation }] }
    const frame = { at: tramLeftAt - tickGap, earliest: new Set([departureIdentityOf(atStation)]) }

    expect(departuresLeavingOf(frame, [unfolded], tramLeftAt, new Set())).toContain(departureIdentityOf(atStation))
  })

  it('names nothing when the departure was not the earliest one shown', () => {
    const frame = { ...frameAt(before), earliest: new Set<string>() }

    expect(departuresLeavingOf(frame, wayOutsAt(tramLeftAt), tramLeftAt, new Set())).toEqual([])
  })
})

describe('useDepartureMotion on the board (decision 27, Round 3 Motion)', () => {
  function viewAt(at: number, overrides: Partial<BoardScreenView> = {}): BoardScreenView {
    return viewOf({ board: twoTrams, now: at, ...overrides })
  }

  function departedMark(): Element | null {
    return document.querySelector(`.departed-mark[data-departure="${departureIdentityOf(tram)}"]`)
  }

  it('plays "leave" on the departed mark and "arrive" on the row\'s pill, once, when the clock makes it leave', () => {
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt - tickGap)} />)

    rerender(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt)} />)

    expect(playedIds()).toEqual(['leave', 'arrive'])
    expect(played[0]?.target).toBe(departedMark())
    expect(played[1]?.target.tagName).toBe('TIME')
    expect(played[1]?.target.closest('.departure-token-next')?.getAttribute('data-departure')).toBe(
      departureIdentityOf(nextTram),
    )

    rerender(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt + tickGap)} />)

    expect(playedIds()).toEqual(['leave', 'arrive'])
  })

  it('plays "leave" when a refresh brings the data that turns it into the departed mark', () => {
    const chrome = nearbyChrome()
    const at = tramLeftAt - tickGap
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={viewAt(at)} />)
    const refreshed = { ...twoTrams, generatedAt: new Date(at + second).toISOString() }

    rerender(
      <BoardScreen
        chrome={chrome}
        view={viewAt(at, {
          board: {
            ...refreshed,
            departures: [{ ...tram, estimatedAt: new Date(at - second).toISOString() }, nextTram],
          },
          answerNumber: 1,
        })}
      />,
    )

    expect(playedIds()).toContain('leave')
  })

  it('plays nothing on mount, even with a departed mark already shown', () => {
    renderAnnounced(<BoardScreen chrome={nearbyChrome()} view={viewAt(tramLeftAt)} />)

    expect(departedMark()).not.toBeNull()
    expect(played).toEqual([])
  })

  it('plays nothing when the tram rows come back after the rider showed trams again, though a tram left while hidden', () => {
    const chrome = nearbyChrome()
    const withoutTrams = { ...twoTrams, departures: [cancelledBus], hiddenModes: [tram.mode] }
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt - tickGap)} />)
    const hiding = { ...chrome, shownModes: chrome.shownModes.filter((mode) => mode !== tram.mode) }

    rerender(<BoardScreen chrome={hiding} view={viewAt(tramLeftAt - tickGap, { board: withoutTrams })} />)
    rerender(<BoardScreen chrome={hiding} view={viewAt(tramLeftAt, { board: withoutTrams })} />)
    rerender(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt)} />)

    expect(played).toEqual([])
  })

  it('plays nothing on a render caused by an interaction, such as a view switch right after the clock moved', () => {
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt - tickGap)} />)
    rerender(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt)} />)
    played = []

    fireEvent.click(screen.getByRole('button', { name: t('board.view.byStop') }))
    rerender(<BoardScreen chrome={{ ...chrome, boardView: BoardView.ByStop }} view={viewAt(tramLeftAt)} />)

    expect(played).toEqual([])
  })

  it('plays nothing after a gap of more than about 35 s, such as the phone waking up', () => {
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt - 2 * minute)} />)

    rerender(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt)} />)

    expect(played).toEqual([])
  })

  it('plays nothing when the system asks for reduced motion', () => {
    reduceMotion()
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt - tickGap)} />)

    rerender(<BoardScreen chrome={chrome} view={viewAt(tramLeftAt)} />)

    expect(played).toEqual([])
  })
})

describe('isFreshDataEvent: when the sweep plays (decision 36)', () => {
  const shown: ScreenSnapshot = {
    state: BoardScreenState.Live,
    body: ScreenBody.List,
    title: '',
    text: '',
    reason: 'Live',
    reasonMessage: '',
    dataAt: board.generatedAt,
    answerNumber: 0,
  }
  const answered = { ...shown, dataAt: new Date(now + 40 * second).toISOString(), answerNumber: 1 }

  it('plays for fresh data answering an asked refresh', () => {
    expect(isFreshDataEvent(shown, answered, true)).toBe(true)
  })

  it('never plays when the answer is still old data, even asked for', () => {
    expect(isFreshDataEvent(shown, { ...answered, state: BoardScreenState.Stale }, true)).toBe(false)
  })

  it('never plays when the answer brings the same data, even asked for', () => {
    expect(isFreshDataEvent(shown, { ...answered, dataAt: shown.dataAt }, true)).toBe(false)
  })

  it('never plays on a card, nor before an answer', () => {
    expect(isFreshDataEvent(shown, { ...answered, body: ScreenBody.Card }, true)).toBe(false)
    expect(isFreshDataEvent(shown, { ...answered, answerNumber: 0 }, true)).toBe(false)
  })

  it('plays unasked only when the previous screen showed old data or a failure', () => {
    expect(isFreshDataEvent(shown, answered, false)).toBe(false)
    expect(isFreshDataEvent({ ...shown, state: BoardScreenState.Stale }, answered, false)).toBe(true)
    expect(
      isFreshDataEvent({ ...shown, state: BoardScreenState.Offline, body: ScreenBody.Card }, answered, false),
    ).toBe(true)
    expect(
      isFreshDataEvent({ ...shown, state: BoardScreenState.Loading, body: ScreenBody.Card }, answered, false),
    ).toBe(false)
  })
})

describe('the fresh-data sweep (decision 36, FR-035)', () => {
  const freshLater = { ...board, generatedAt: new Date(now + 40 * second).toISOString() }

  function sweeps(): number {
    return played.filter(({ id, target }) => id === 'sweep' && target.classList.contains('fresh-sweep-bar')).length
  }

  it('plays after a tap on the data age that brings fresh data', () => {
    const chrome = nearbyChrome()
    const view = viewOf({})
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={view} />)

    fireEvent.click(refreshButton())
    rerender(
      <BoardScreen chrome={chrome} view={viewOf({ board: freshLater, now: now + 40 * second, answerNumber: 1 })} />,
    )

    expect(sweeps()).toBe(1)
  })

  it('never plays on the silent 60 s refresh, nor on the first board', () => {
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={viewOf({})} />)

    rerender(
      <BoardScreen chrome={chrome} view={viewOf({ board: freshLater, now: now + 40 * second, answerNumber: 1 })} />,
    )

    expect(sweeps()).toBe(0)
  })

  it('plays when fresh data returns after stale data, even unasked', () => {
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(
      <BoardScreen chrome={chrome} view={viewOf({ screenState: BoardScreenState.Stale, now: now + 2 * minute })} />,
    )

    rerender(
      <BoardScreen
        chrome={chrome}
        view={viewOf({
          board: { ...board, generatedAt: new Date(now + 2 * minute).toISOString() },
          now: now + 2 * minute,
          answerNumber: 1,
        })}
      />,
    )

    expect(sweeps()).toBe(1)
  })

  it('never plays when the list is shown again without new data, such as a remount', () => {
    const chrome = nearbyChrome()
    renderAnnounced(<BoardScreen chrome={chrome} view={viewOf({})} />)
    cleanup()
    renderAnnounced(<BoardScreen chrome={chrome} view={viewOf({})} />)

    expect(sweeps()).toBe(0)
    expect(document.querySelector('.board-scroller .fresh-sweep-bar')?.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('never plays when the system asks for reduced motion', () => {
    reduceMotion()
    const chrome = nearbyChrome()
    const { rerender } = renderAnnounced(<BoardScreen chrome={chrome} view={viewOf({})} />)

    fireEvent.click(refreshButton())
    rerender(
      <BoardScreen chrome={chrome} view={viewOf({ board: freshLater, now: now + 40 * second, answerNumber: 1 })} />,
    )

    expect(played).toEqual([])
  })
})
