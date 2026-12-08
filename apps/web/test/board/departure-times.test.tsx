import { type Departure, TransportMode, type WayOutStop } from '@nearby-departures/core'
import { cleanup, render } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import { DepartureTimes, leadingDepartureOf } from '../../src/board/departure-times.tsx'

const now = Date.parse('2026-11-19T07:31:58+01:00')
const second = 1000
const minute = 60 * second
const walk370 = 370

function departure(inMinutes: number, overrides: Partial<Departure> = {}, realTime = true): Departure {
  const at = new Date(now + inMinutes * minute).toISOString()
  return {
    stopId: 'ch:1:sloid:87057',
    lineId: 'ojp:92003:H',
    directionId: 'H',
    lineCode: '3',
    mode: TransportMode.Bus,
    destination: 'Crêts-de-Champel',
    destinationId: 'ch:1:sloid:87171',
    timetabledAt: at,
    ...(realTime ? { estimatedAt: at } : {}),
    cancelled: false,
    extraTrip: false,
    tripId: `trip-${String(inMinutes)}`,
    situationIds: [],
    ...overrides,
  }
}

function renderTimes(stop: Partial<WayOutStop>, walkingDistanceMeters: number | undefined) {
  const { container } = render(
    <DepartureTimes
      stop={{ stopId: 'ch:1:sloid:87057', nextDepartures: [], ...stop }}
      reference={{ destinationId: 'ch:1:sloid:87171', platform: undefined }}
      walkingDistanceMeters={walkingDistanceMeters}
      now={now}
    />,
  )
  const times = container.querySelector('.way-out-times')
  if (!(times instanceof HTMLElement)) {
    throw new Error('No times rendered')
  }

  const cells = [...times.querySelectorAll('.departed-mark, .departure-token, .walk-gate')]
  const parts = cells.map((cell) => cell.className.split(' ')[0])
  const tokens = [...times.querySelectorAll('.departure-token')]
  const groups = [...times.children].map((group) =>
    [...group.querySelectorAll('.departed-mark, .departure-token, .walk-gate')].map(
      (cell) => cell.className.split(' ')[0],
    ),
  )
  return { times, parts, tokens, groups }
}

afterEach(() => {
  cleanup()
})

describe('DepartureTimes too late (AS-5.1, FR-025, design "too late" separator)', () => {
  it('puts the departures out of reach first, then the walking time, then the reachable ones', () => {
    const { parts, tokens, times } = renderTimes(
      { nextDepartures: [departure(1.5), departure(7), departure(12)] },
      walk370,
    )
    expect(parts).toEqual(['departure-token', 'walk-gate', 'departure-token', 'departure-token'])
    expect(tokens.map((token) => token.classList.contains('departure-token-too-late'))).toEqual([true, false, false])
    const gate = times.querySelector('.walk-gate')
    expect(gate?.querySelector('.walk-gate-time')?.textContent).toBe(t('age.minutes', { n: 4 }))
    expect(gate?.querySelector('svg')).not.toBeNull()
    expect(gate?.getAttribute('aria-hidden')).toBe('true')
  })

  it('says "trop tard" on each departure out of reach, and only there', () => {
    const { tokens } = renderTimes({ nextDepartures: [departure(1.5), departure(3), departure(12)] }, walk370)
    expect(tokens.map((token) => token.querySelector(':scope > .visually-hidden')?.textContent)).toEqual([
      `${t('time.inMinute')}, ${t('departure.realTime')}, ${t('departure.tooLate')}`,
      `${t('time.inMinutes', { n: 3 })}, ${t('departure.realTime')}, ${t('departure.tooLate')}`,
      `${t('time.inMinutes', { n: 12 })}, ${t('departure.realTime')}`,
    ])
  })

  it('shows no separator when only a cancelled departure leaves before the walk: cancelled is never too late', () => {
    const { parts } = renderTimes({ nextDepartures: [departure(2, { cancelled: true }), departure(7)] }, walk370)
    expect(parts).toEqual(['departure-token', 'departure-token'])
  })

  it('puts a cancelled departure before the walk with the ones out of reach, but not "trop tard"', () => {
    const { parts, tokens } = renderTimes(
      {
        nextDepartures: [departure(1, { cancelled: true }), departure(2), departure(7)],
      },
      walk370,
    )
    expect(parts).toEqual(['departure-token', 'departure-token', 'walk-gate', 'departure-token'])
    expect(tokens[0]?.classList.contains('departure-token-too-late')).toBe(false)
    expect(tokens[0]?.querySelector(':scope > .visually-hidden')?.textContent).not.toContain(t('departure.tooLate'))
  })

  it('keeps a timetabled departure out of reach grey, as timetabled', () => {
    const { tokens } = renderTimes({ nextDepartures: [departure(2, {}, false), departure(7)] }, walk370)
    expect(tokens[0]?.classList.contains('departure-token-timetabled')).toBe(true)
    expect(tokens[0]?.classList.contains('departure-token-too-late')).toBe(true)
  })

  it('puts a departure leaving exactly when the rider arrives after the separator, as reachable', () => {
    const { parts, tokens } = renderTimes(
      { nextDepartures: [departure(1), departure(266.4 / 60), departure(9)] },
      walk370,
    )
    expect(parts).toEqual(['departure-token', 'walk-gate', 'departure-token', 'departure-token'])
    expect(tokens[1]?.classList.contains('departure-token-too-late')).toBe(false)
  })

  it('shows the separator last when every departure shown is out of reach', () => {
    const { parts } = renderTimes({ nextDepartures: [departure(1), departure(2), departure(3)] }, walk370)
    expect(parts).toEqual(['departure-token', 'departure-token', 'departure-token', 'walk-gate'])
  })

  it('marks nothing too late without a walking distance: a restored board or a stop board', () => {
    const { parts, tokens } = renderTimes({ nextDepartures: [departure(1), departure(7)] }, undefined)
    expect(parts).toEqual(['departure-token', 'departure-token'])
    expect(tokens.some((token) => token.classList.contains('departure-token-too-late'))).toBe(false)
  })

  it('keeps the departed mark first', () => {
    const { parts } = renderTimes(
      { nextDepartures: [departure(1), departure(7)], lastDeparted: departure(-2) },
      walk370,
    )
    expect(parts).toEqual(['departed-mark', 'departure-token', 'walk-gate', 'departure-token'])
  })

  it('rounds the walking time down, at least 1 minute (owner decision of 2026-11-20)', () => {
    const { times } = renderTimes({ nextDepartures: [departure(0.2), departure(7)] }, 50)
    expect(times.querySelector('.walk-gate-time')?.textContent).toBe(t('age.minutes', { n: 1 }))
  })
})

describe('DepartureTimes cells (Round 3: the walk gate, the pill, the 4th time, the departed mark)', () => {
  it('binds the walk gate to the time that follows it, so it never ends a line', () => {
    const { groups } = renderTimes({ nextDepartures: [departure(1.5), departure(7), departure(12)] }, walk370)

    expect(groups).toEqual([['departure-token'], ['walk-gate', 'departure-token'], ['departure-token']])
  })

  it('draws the next catchable time, from core, in the pill, and only that one', () => {
    const { tokens } = renderTimes(
      { nextDepartures: [departure(1.5), departure(7), departure(12)], nextCountingAt: now + 7 * minute },
      walk370,
    )

    expect(tokens.map((token) => token.classList.contains('departure-token-next'))).toEqual([false, true, false])
    expect(tokens[1]?.querySelector(':scope > .visually-hidden')?.textContent).toBe(
      `${t('time.inMinutes', { n: 7 })}, ${t('departure.realTime')}, ${t('departure.next')}`,
    )
  })

  it('draws one pill only when two catchable departures leave at the same instant', () => {
    const { tokens } = renderTimes(
      {
        nextDepartures: [departure(7, { tripId: 'first' }), departure(7, { tripId: 'second' })],
        nextCountingAt: now + 7 * minute,
      },
      undefined,
    )

    expect(tokens.map((token) => token.classList.contains('departure-token-next'))).toEqual([true, false])
    expect(tokens[1]?.querySelector(':scope > .visually-hidden')?.textContent).not.toContain(t('departure.next'))
  })

  it('shows the 4th time after three cancelled ones, in the pill', () => {
    const { tokens } = renderTimes(
      {
        nextDepartures: [
          departure(1, { cancelled: true }),
          departure(2, { cancelled: true }),
          departure(3, { cancelled: true }),
          departure(9),
        ],
        nextCountingAt: now + 9 * minute,
      },
      undefined,
    )

    expect(tokens).toHaveLength(4)
    expect(tokens.map((token) => token.classList.contains('departure-token-next'))).toEqual([false, false, false, true])
  })

  it('shows the departed mark as "parti" over its minutes ago, said in full', () => {
    const { times } = renderTimes({ nextDepartures: [departure(7)], lastDeparted: departure(-3) }, undefined)
    const mark = times.querySelector('.departed-mark')

    expect(mark?.querySelector('.departure-token-time')?.textContent).toBe(t('departure.departed'))
    expect(mark?.querySelector('.departure-token-sub')?.textContent).toBe(t('age.minutes', { n: 3 }))
    expect(mark?.querySelector(':scope > .visually-hidden')?.textContent).toBe(t('time.departedAgo', { n: 3 }))
  })

  it('labels a cancelled departed mark by its clock time, struck, with "suppr.", and says it was cancelled', () => {
    const { times } = renderTimes(
      { nextDepartures: [departure(7)], lastDeparted: departure(-3, { cancelled: true }) },
      undefined,
    )
    const mark = times.querySelector('.departed-mark')

    expect(mark?.classList.contains('departed-mark-cancelled')).toBe(true)
    expect(mark?.querySelector('.departure-token-time')?.textContent).toBe('07:28')
    expect(mark?.querySelector('.departure-token-sub')?.textContent).toBe(t('departure.cancelledShort'))
    expect(mark?.querySelector(':scope > .visually-hidden')?.textContent).toBe(
      t('departure.departedCancelled', { time: '07:28' }),
    )
    expect(mark?.textContent).not.toContain(t('departure.departed'))
  })
})

describe('leadingDepartureOf (owner decision of 2026-11-20: the next catchable departure heads the row)', () => {
  const shortTurn = departure(2, { destination: 'Bel-Air', destinationId: 'ch:1:sloid:87387', tripId: 'short' })
  const full = departure(7, { tripId: 'full' })

  it('skips a departure out of reach', () => {
    expect(leadingDepartureOf({ stopId: 's', nextDepartures: [shortTurn, full] }, walk370, now)?.tripId).toBe('full')
  })

  it('falls back to the first that runs when every departure shown is out of reach', () => {
    const cancelled = departure(1, { cancelled: true, tripId: 'cancelled' })
    expect(leadingDepartureOf({ stopId: 's', nextDepartures: [cancelled, shortTurn] }, walk370, now)?.tripId).toBe(
      'short',
    )
  })

  it('takes the first that runs at a stop without a walking distance', () => {
    expect(leadingDepartureOf({ stopId: 's', nextDepartures: [shortTurn, full] }, undefined, now)?.tripId).toBe('short')
  })
})
