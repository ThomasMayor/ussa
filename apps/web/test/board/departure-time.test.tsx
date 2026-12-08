import { type Departure, TransportMode } from '@nearby-departures/core'
import { cleanup, render } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import { DepartureToken, type NotesReference } from '../../src/board/departure-time.tsx'

const now = Date.parse('2026-11-19T07:31:56+01:00')
const minute = 60_000
const second = 1000

function departure(overrides: Partial<Departure>): Departure {
  return {
    stopId: 'ch:1:sloid:87387',
    lineId: 'ojp:91012:B',
    directionId: 'R',
    lineCode: '12',
    mode: TransportMode.Tram,
    destination: 'Lancy-Bachet-Gare',
    destinationId: 'ch:1:sloid:89001',
    timetabledAt: new Date(now + 3 * minute).toISOString(),
    cancelled: false,
    extraTrip: false,
    tripId: '2026-11-19|1',
    situationIds: [],
    ...overrides,
  }
}

function realTime(inMinutes: number, deviationSeconds = 0, overrides: Partial<Departure> = {}): Departure {
  const estimated = now + inMinutes * minute
  return departure({
    timetabledAt: new Date(estimated - deviationSeconds * second).toISOString(),
    estimatedAt: new Date(estimated).toISOString(),
    ...overrides,
  })
}

interface TokenOptions {
  at?: number
  next?: boolean
  reference?: NotesReference
}

function renderToken(shown: Departure, { at = now, next = false, reference }: TokenOptions = {}) {
  const { container } = render(
    <DepartureToken
      departure={shown}
      reference={reference ?? { destinationId: shown.destinationId, platform: shown.platform }}
      next={next}
      now={at}
    />,
  )
  const token = container.querySelector('.departure-token')
  if (!(token instanceof HTMLElement)) {
    throw new Error('No token rendered')
  }

  return {
    token,
    time: token.querySelector('time')?.textContent,
    deviation: token.querySelector('.departure-token-deviation'),
    sub: token.querySelector('.departure-token-sub'),
    label: token.querySelector(':scope > .visually-hidden')?.textContent,
  }
}

afterEach(() => {
  cleanup()
})

describe('DepartureToken time (FR-015, T075)', () => {
  it('shows whole minutes, rounded down, with the real-time wave mark', () => {
    const { token, time, label } = renderToken(realTime(3.9))
    expect(time).toBe('3′')
    expect(token.querySelector('.live-mark')).not.toBeNull()
    expect(label).toBe(`${t('time.inMinutes', { n: 3 })}, ${t('departure.realTime')}`)
  })

  it('says a single minute in the singular', () => {
    expect(renderToken(realTime(1.2)).label).toBe(`${t('time.inMinute')}, ${t('departure.realTime')}`)
  })

  it('shows "maint." under one minute and says "départ maintenant" in full (decision 26)', () => {
    const { token, time, label } = renderToken(realTime(0.5))
    expect(time).toBe(t('time.nowShort'))
    expect(token.classList.contains('departure-token-now')).toBe(true)
    expect(label).toBe(`${t('time.nowLabel')}, ${t('departure.realTime')}`)
  })

  it('shows the Swiss clock time beyond 30 minutes', () => {
    const { token, time, label } = renderToken(realTime(31.5))
    expect(time).toBe('08:03')
    expect(token.classList.contains('departure-token-clock')).toBe(true)
    expect(label).toBe(`${t('time.atClock', { time: '08:03' })}, ${t('departure.realTime')}`)
  })

  it('ticks with the local clock between refreshes', () => {
    const shown = realTime(6)
    expect(renderToken(shown).time).toBe('6′')
    cleanup()
    expect(renderToken(shown, { at: now + 2 * minute }).time).toBe('4′')
  })

  it('hides the bare time and its symbols from screen readers, which read the label instead (AS-4.6)', () => {
    const { token, sub } = renderToken(realTime(3, 180))
    expect(token.querySelector('.departure-token-time')?.getAttribute('aria-hidden')).toBe('true')
    expect(token.querySelector('.departure-token-time time')).not.toBeNull()
    expect(sub?.getAttribute('aria-hidden')).toBe('true')
    expect(sub?.querySelector('.departure-token-deviation')).not.toBeNull()
    expect(sub?.querySelector('.live-mark')).not.toBeNull()
  })

  it('draws the minute sign in its own system-font span, and nothing else in it', () => {
    const { token } = renderToken(realTime(6))
    const signs = [...token.querySelectorAll('.minute-sign')]

    expect(signs.map((sign) => sign.textContent)).toEqual([t('time.minuteSign')])
    expect(signs[0]?.parentElement?.tagName).toBe('TIME')
  })

  it('draws no minute sign for "maint." or a clock time', () => {
    expect(renderToken(realTime(0.5)).token.querySelector('.minute-sign')).toBeNull()
    cleanup()
    expect(renderToken(realTime(31.5)).token.querySelector('.minute-sign')).toBeNull()
  })
})

describe('DepartureToken real-time and timetabled (AS-4.1, AS-4.2, FR-016)', () => {
  it('shows a delay with its sign and says it', () => {
    const { deviation, label } = renderToken(realTime(3, 150))
    expect(deviation?.textContent).toBe('+2')
    expect(deviation?.classList.contains('departure-token-deviation-late')).toBe(true)
    expect(label).toBe(
      `${t('time.inMinutes', { n: 3 })}, ${t('departure.realTime')}, ${t('departure.minutesLate', { n: 2 })}`,
    )
  })

  it('says a delay of one minute in the singular', () => {
    expect(renderToken(realTime(4, 70)).label).toBe(
      `${t('time.inMinutes', { n: 4 })}, ${t('departure.realTime')}, ${t('departure.minuteLate')}`,
    )
  })

  it('shows an early estimate with a minus sign and says it, in the singular for one minute', () => {
    const { deviation, label } = renderToken(realTime(7, -40))
    expect(deviation?.textContent).toBe('−1')
    expect(deviation?.classList.contains('departure-token-deviation-early')).toBe(true)
    expect(label).toBe(`${t('time.inMinutes', { n: 7 })}, ${t('departure.realTime')}, ${t('departure.minuteEarly')}`)
  })

  it('gives the deviation of the minutes the clock shows (owner decision of 2026-11-20)', () => {
    const line7 = departure({ timetabledAt: '2026-11-19T06:28:00Z', estimatedAt: '2026-11-19T06:31:36Z' })
    const { time, deviation } = renderToken(line7, { at: Date.parse('2026-11-19T05:58:00Z') })
    expect(time).toBe('07:31')
    expect(deviation?.textContent).toBe('+3')
  })

  it('shows no deviation for an estimate within the timetabled minute', () => {
    const { deviation, label } = renderToken(realTime(5, 40))
    expect(deviation).toBeNull()
    expect(label).toBe(`${t('time.inMinutes', { n: 5 })}, ${t('departure.realTime')}`)
  })

  it('marks a departure without an estimate as timetabled, without the wave mark or a deviation', () => {
    const { token, deviation, label } = renderToken(departure({}))
    expect(token.classList.contains('departure-token-timetabled')).toBe(true)
    expect(token.querySelector('.live-mark')).toBeNull()
    expect(deviation).toBeNull()
    expect(label).toBe(`${t('time.inMinutes', { n: 3 })}, ${t('departure.timetabled')}`)
  })
})

describe('DepartureToken cancelled (AS-4.3, FR-017)', () => {
  it('strikes the time, shows "suppr.", says "supprimé" once to screen readers, and drops the wave mark (decision 26)', () => {
    const { token, sub, label } = renderToken(realTime(8, 120, { cancelled: true }))
    expect(token.classList.contains('departure-token-cancelled')).toBe(true)
    expect(token.querySelector('.live-mark')).toBeNull()
    expect(sub?.getAttribute('aria-hidden')).toBe('true')
    expect(sub?.querySelector('.departure-token-cancelled-note')?.textContent).toBe(t('departure.cancelledShort'))
    expect(label).toBe(
      `${t('time.inMinutes', { n: 8 })}, ${t('departure.realTime')}, ${t('departure.minutesLate', { n: 2 })}, ${t('departure.cancelled')}`,
    )
  })
})

describe('DepartureToken next catchable, platform and destination (AS-4.6, handoff §2 row text)', () => {
  it('says ", prochain départ" on the next catchable time only, drawn in the pill', () => {
    const next = renderToken(realTime(4), { next: true })
    expect(next.token.classList.contains('departure-token-next')).toBe(true)
    expect(next.label).toBe(`${t('time.inMinutes', { n: 4 })}, ${t('departure.realTime')}, ${t('departure.next')}`)
    cleanup()
    const later = renderToken(realTime(9))
    expect(later.token.classList.contains('departure-token-next')).toBe(false)
    expect(later.label).not.toContain(t('departure.next'))
  })

  it('says and marks a platform and a destination that differ from the row, the platform first', () => {
    const elsewhere = realTime(9, 0, { platform: 'D', destination: 'P+R Bernex', destinationId: 'test:bernex' })
    const { sub, label } = renderToken(elsewhere, {
      reference: { destinationId: 'ch:1:sloid:89001', platform: 'C' },
    })

    expect(label).toBe(
      [
        t('time.inMinutes', { n: 9 }),
        t('departure.realTime'),
        t('departure.platform', { platform: 'D' }),
        t('departure.towardsSpoken', { destination: 'P+R Bernex' }),
      ].join(', '),
    )
    expect(sub?.querySelector('.platform-tag')?.textContent).toBe('D')
    expect(sub?.querySelector('.departure-token-mark svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(sub?.querySelector('.departure-token-mark')?.textContent).toBe('')
  })

  it('marks nothing on a time that goes where the row goes, from its platform', () => {
    const { sub, label } = renderToken(realTime(9, 0, { platform: 'C' }), {
      reference: { destinationId: 'ch:1:sloid:89001', platform: 'C' },
    })

    expect(sub?.querySelector('.platform-tag')).toBeNull()
    expect(sub?.querySelector('.departure-token-mark')).toBeNull()
    expect(label).toBe(`${t('time.inMinutes', { n: 9 })}, ${t('departure.realTime')}`)
  })

  it('marks nothing without a row to compare with, and never counts a missing platform as another one', () => {
    const elsewhere = realTime(9, 0, { destination: 'P+R Bernex', destinationId: 'test:bernex' })
    const unreferenced = renderToken(elsewhere, { reference: { destinationId: undefined, platform: 'C' } })
    expect(unreferenced.sub?.querySelector('.departure-token-mark')).toBeNull()
    expect(unreferenced.sub?.querySelector('.platform-tag')).toBeNull()
    expect(unreferenced.label).toBe(`${t('time.inMinutes', { n: 9 })}, ${t('departure.realTime')}`)
  })
})
