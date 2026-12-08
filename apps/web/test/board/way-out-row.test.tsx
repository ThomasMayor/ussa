import { type Departure, Reach, TransportMode, type WayOut } from '@nearby-departures/core'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { conjunctionText } from '../../src/i18n/list.ts'
import { t } from '../../src/i18n/t.ts'
import { WayOutRow } from '../../src/board/way-out-row.tsx'
import { wayOutIdentity } from '../support/way-outs.ts'

const now = Date.parse('2026-11-19T07:31:56+01:00')
const minute = 60_000

function departure(minutes: number, overrides: Partial<Departure> = {}, realTime = true): Departure {
  const effectiveAt = new Date(now + minutes * minute).toISOString()
  return {
    destinationId: `test:${overrides.destination ?? 'Bernex-Vailly'}`,
    stopId: 'ch:1:sloid:87387',
    platform: 'B',
    lineId: 'ojp:91014:D',
    directionId: 'R',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination: 'Bernex-Vailly',
    timetabledAt: effectiveAt,
    ...(realTime ? { estimatedAt: effectiveAt } : {}),
    cancelled: false,
    extraTrip: false,
    tripId: `trip-${String(minutes)}`,
    situationIds: [],
    ...overrides,
  }
}

const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'
const plainpalais = 'ch:1:sloid:87907'

const tram14 = wayOutIdentity('ojp:91014:D|R', belAir, TransportMode.Tram, '14')

const wayOut: WayOut = {
  ...tram14,
  nextDepartures: [departure(3), departure(8, { cancelled: true }), departure(12, { destination: 'P+R Bernex' })],
  lastDeparted: departure(-2),
}

interface RenderOptions {
  withoutWalkingDistance?: boolean
  expanded?: boolean
  onToggleOtherStops?: () => void
}

function renderRow(row: WayOut, options: RenderOptions = {}) {
  const stops = new Map([
    [
      belAir,
      { name: 'Genève, Bel-Air', ...(options.withoutWalkingDistance === true ? {} : { walkingDistanceMeters: 20 }) },
    ],
    [cornavin, { name: 'Genève, gare Cornavin', walkingDistanceMeters: 370 }],
    [plainpalais, { name: 'Genève, Plainpalais', walkingDistanceMeters: 540 }],
  ])
  render(
    <ul>
      <WayOutRow
        reach={Reach.FromRider}
        wayOut={row}
        stops={stops}
        now={now}
        expanded={options.expanded ?? false}
        onToggleOtherStops={options.onToggleOtherStops ?? (() => undefined)}
      />
    </ul>,
  )
  return screen.getByRole('listitem')
}

afterEach(() => {
  cleanup()
})

function partOf(row: Element, selector: string): string | undefined {
  return row.querySelector(selector)?.textContent
}

function note(row: Element): string | undefined {
  return partOf(row, ':scope .row-note')
}

function spokenTimes(row: Element): (string | undefined)[] {
  return [...row.querySelectorAll('.departure-token, .departed-mark')].map(
    (cell) => cell.querySelector(':scope > .visually-hidden')?.textContent,
  )
}

describe('WayOutRow (T063, FR-011, design layout B)', () => {
  it('shows the mode, the line code, the destination, the stop, the platform and the walking distance', () => {
    const row = renderRow(wayOut)
    const text = row.textContent
    expect(text).toContain(t('mode.tram'))
    expect(text).toContain('14')
    expect(text).toContain('Bernex-Vailly')
    expect(partOf(row, '.way-out-stop')).toBe('Bel-Air')
    expect(partOf(row, '.platform-sign')).toBe(t('departure.platform', { platform: 'B' }))
    expect(partOf(row, '.way-out-distance')).toBe(t('board.walkingDistance', { meters: 20 }))
  })

  it('shows the next departures in minutes, with their real-time or timetabled marker and the cancellation', () => {
    const row = renderRow(wayOut)
    expect([...row.querySelectorAll('time')].map((time) => time.textContent)).toEqual(['3′', '8′', '12′'])
    expect(row.textContent).toContain(t('departure.realTime'))
    expect(row.textContent).toContain(t('departure.cancelled'))
  })

  it('shows the departure that just left, apart from the next ones, in whole minutes ago', () => {
    expect(renderRow(wayOut).textContent).toContain(t('time.departedAgo', { n: 2 }))
    cleanup()
    expect(renderRow({ ...wayOut, lastDeparted: departure(-2.5) }).textContent).toContain(
      t('time.departedAgo', { n: 2 }),
    )
  })

  it('drops the locality from the stop name', () => {
    expect(renderRow(wayOut).textContent).not.toContain('Genève, Bel-Air')
  })

  it('names the destination of a departure that ends elsewhere, so short turns stay identifiable (AS-2.3)', () => {
    const row = renderRow(wayOut)
    expect(note(row)).toBe(
      t('departure.destinationNote', { times: t('time.minutes', { n: 12 }), destination: 'P+R Bernex' }),
    )
    expect(spokenTimes(row).at(-1)).toContain(t('departure.towardsSpoken', { destination: 'P+R Bernex' }))
    expect(spokenTimes(row)[1]).not.toContain(t('departure.towardsSpoken', { destination: 'Bernex-Vailly' }))
  })

  it('adds no note to a departure whose destination is the same stop under another name', () => {
    const variant = departure(12, { destination: 'Thônex, Bernex-Vailly', destinationId: 'test:Bernex-Vailly' })
    const row = renderRow({ ...tram14, nextDepartures: [departure(3), variant] })
    expect(row.querySelector('.row-note')).toBeNull()
  })

  it('shows a cancelled departure of the last 5 minutes as cancelled, not as departed (owner decision of 2026-11-20)', () => {
    const row = renderRow({
      ...tram14,
      nextDepartures: [departure(6)],
      lastDeparted: departure(-2, { cancelled: true }),
    })
    expect(row.textContent).toContain(t('departure.cancelled'))
    expect(row.textContent).toContain('07:29')
    expect(row.textContent).not.toContain(t('time.departedAgo', { n: 2 }))
  })

  it('names the destination of a short turn in full, as the row header does (Ferney, mairie is not just mairie)', () => {
    const shortTurn = departure(9, { destination: 'Ferney, mairie', destinationId: 'ch:1:sloid:90001' })
    const row = renderRow({ ...tram14, nextDepartures: [departure(3), shortTurn] })
    expect(note(row)).toBe(
      t('departure.destinationNote', { times: t('time.minutes', { n: 9 }), destination: 'Ferney, mairie' }),
    )
  })

  it('labels a cancelled departure that left from another platform by its clock time on the note line, never "parti"', () => {
    const row = renderRow({
      ...tram14,
      nextDepartures: [departure(6)],
      lastDeparted: departure(-2, { cancelled: true, platform: 'D' }),
    })

    expect(note(row)).toBe(
      t('departure.platformNote', { times: '07:29', platform: t('departure.platform', { platform: 'D' }) }),
    )
    expect(note(row)).not.toContain(t('departure.departed'))
  })

  it('names the destination of a departed short turn', () => {
    const row = renderRow({
      ...tram14,
      nextDepartures: [departure(6)],
      lastDeparted: departure(-2, { destination: 'P+R Bernex' }),
    })
    expect(note(row)).toBe(
      t('departure.destinationNote', { times: t('departure.departed'), destination: 'P+R Bernex' }),
    )
  })

  it('takes the destination and platform of the next catchable departure, not of one out of reach (owner decision of 2026-11-20)', () => {
    const row = renderRow({
      ...tram14,
      nextDepartures: [departure(0.1, { platform: 'A', destination: 'P+R Bernex' }), departure(5, { platform: 'B' })],
    })
    expect(row.querySelector('.way-out-destination')?.textContent).toBe('Bernex-Vailly')
    expect(partOf(row, '.platform-sign')).toBe(t('departure.platform', { platform: 'B' }))
    expect(row.querySelector('.departure-token-too-late')?.textContent).toContain(
      t('departure.towardsSpoken', { destination: 'P+R Bernex' }),
    )
    expect(note(row)).toBe(
      t('departure.destinationPlatformNote', {
        times: t('time.nowShort'),
        destination: 'P+R Bernex',
        platform: t('departure.platform', { platform: 'A' }),
      }),
    )
  })

  it('takes the destination and platform of the first departure that runs, not of a cancelled one or the one that left', () => {
    const row = renderRow({
      ...tram14,
      nextDepartures: [
        departure(2, { cancelled: true, platform: 'A', destination: 'P+R Bernex' }),
        departure(5, { platform: 'B' }),
      ],
      lastDeparted: departure(-1, { platform: 'C', destination: 'Cressy' }),
    })
    const destination = row.querySelector('.way-out-destination')?.textContent
    expect(destination).toBe('Bernex-Vailly')
    expect(partOf(row, '.platform-sign')).toBe(t('departure.platform', { platform: 'B' }))
  })

  it('names the platform of a next departure that leaves from another one', () => {
    const row = renderRow({
      ...tram14,
      nextDepartures: [departure(3), departure(9), departure(15, { platform: 'D' })],
    })
    const tokens = [...row.querySelectorAll('.departure-token')]
    expect(tokens[0]?.querySelector('.platform-tag')).toBeNull()
    expect(tokens[2]?.querySelector('.platform-tag')?.textContent).toBe('D')
    expect(spokenTimes(row)[2]).toContain(t('departure.platform', { platform: 'D' }))
    expect(note(row)).toBe(
      t('departure.platformNote', {
        times: t('time.minutes', { n: 15 }),
        platform: t('departure.platform', { platform: 'D' }),
      }),
    )
  })

  it('shows two departures that share a trip id, as a loop line can', () => {
    const row = renderRow({
      ...tram14,
      nextDepartures: [departure(3, { tripId: 'loop' }), departure(30, { tripId: 'loop' })],
    })
    expect(row.querySelectorAll('time')).toHaveLength(2)
  })

  it('says at least 1 minute ago for a departure that left seconds ago', () => {
    const row = renderRow({ ...tram14, nextDepartures: [departure(6)], lastDeparted: departure(-1 / 3) })
    expect(row.textContent).toContain(t('time.departedAgo', { n: 1 }))
  })

  it('takes the destination of the departure that just left when nothing is left to come', () => {
    const row = renderRow({ ...wayOut, nextDepartures: [] })
    expect(row.textContent).toContain('Bernex-Vailly')
    expect(partOf(row, '.platform-sign')).toBe(t('departure.platform', { platform: 'B' }))
    expect(row.textContent).toContain(t('time.departedAgo', { n: 2 }))
    expect(row.querySelectorAll('time')).toHaveLength(0)
  })

  it('shows no walking distance for a stop board, and a track rather than a platform for a train', () => {
    const train: WayOut = {
      ...tram14,
      mode: TransportMode.Train,
      lineCode: 'L2',
      nextDepartures: [
        departure(4, { mode: TransportMode.Train, lineCode: 'L2', platform: '3', destination: 'Annecy' }),
      ],
    }
    const row = renderRow(train, { withoutWalkingDistance: true })
    expect(partOf(row, '.platform-sign')).toBe(t('departure.track', { platform: '3' }))
    expect(row.querySelector('.way-out-distance')).toBeNull()
  })

  it('marks a timetabled departure as such', () => {
    const row = renderRow({ ...tram14, nextDepartures: [departure(5, {}, false)] })
    expect(row.textContent).toContain(t('departure.timetabled'))
    expect(row.textContent).not.toContain(t('departure.realTime'))
  })

  it('names the badge "{Mode} {code}" and reads the destination after a hidden "direction"', () => {
    const row = renderRow(wayOut)
    expect(partOf(row, '.line-badge')).toBe(`${t('mode.tram')} 14`)
    expect(partOf(row, '.way-out-heading')).toBe(`${t('row.direction')} Bernex-Vailly`)
    expect(row.querySelector('.way-out-heading .visually-hidden')?.textContent).toBe(`${t('row.direction')} `)
  })

  it('draws the next catchable time of the row, from core, in the pill', () => {
    const row = renderRow({ ...wayOut, nextCountingAt: now + 3 * minute })
    expect(
      [...row.querySelectorAll('.departure-token')].map((token) => token.classList.contains('departure-token-next')),
    ).toEqual([true, false, false])
  })

  it('takes the badge colour from the row, with the mode colour as fallback (decision 42)', () => {
    expect(renderRow({ ...wayOut, lineColour: '#FFCD00' }).querySelector('.line-badge-coloured')).not.toBeNull()
    cleanup()
    expect(renderRow(wayOut).querySelector('.line-badge-mode-tram')).not.toBeNull()
  })
})

describe('WayOutRow note line, platform sign and walk gate (decision 15, Round 3 Copy: note line)', () => {
  const martigny = (minutes: number, overrides: Partial<Departure> = {}) =>
    departure(minutes, {
      mode: TransportMode.Train,
      lineCode: 'R',
      platform: '1',
      destination: 'Martigny',
      destinationId: 'test:Martigny',
      ...overrides,
    })
  const train: WayOut = { ...tram14, mode: TransportMode.Train, lineCode: 'R', nextDepartures: [] }

  it('gives a time that differs in both destination and platform one note through one key, never two', () => {
    const stMaurice = { destination: 'St-Maurice', destinationId: 'test:St-Maurice', platform: '2' }
    const row = renderRow({ ...train, nextDepartures: [martigny(3), martigny(37, stMaurice)] })

    expect(note(row)).toBe(
      t('departure.destinationPlatformNote', {
        times: '08:08',
        destination: 'St-Maurice',
        platform: t('departure.track', { platform: '2' }),
      }),
    )
  })

  it('gathers the times of one note in one list, the departed mark included: "parti, 6′ et 8′ quai D"', () => {
    const onD = { platform: 'D' }
    const row = renderRow({
      ...tram14,
      nextDepartures: [departure(4, { platform: 'B' }), departure(6, onD), departure(8, onD)],
      lastDeparted: departure(-2, onD),
    })

    expect(note(row)).toBe(
      t('departure.platformNote', {
        times: conjunctionText([t('departure.departed'), t('time.minutes', { n: 6 }), t('time.minutes', { n: 8 })]),
        platform: t('departure.platform', { platform: 'D' }),
      }),
    )
  })

  it('joins notes of different texts with " · "', () => {
    const row = renderRow({
      ...tram14,
      nextDepartures: [departure(4), departure(6, { platform: 'D' }), departure(9, { destination: 'P+R Bernex' })],
    })

    expect(note(row)).toBe(
      [
        t('departure.platformNote', {
          times: t('time.minutes', { n: 6 }),
          platform: t('departure.platform', { platform: 'D' }),
        }),
        t('departure.destinationNote', { times: t('time.minutes', { n: 9 }), destination: 'P+R Bernex' }),
      ].join(' · '),
    )
  })

  it('draws every minute sign of the note line in the system-font span', () => {
    const row = renderRow({ ...tram14, nextDepartures: [departure(4), departure(6, { platform: 'D' })] })

    expect(
      [...(row.querySelector('.row-note')?.querySelectorAll('.minute-sign') ?? [])].map((sign) => sign.textContent),
    ).toEqual([t('time.minuteSign')])
  })

  it('hides the note line and the walk gate from screen readers, while each time says what they show', () => {
    const row = renderRow({ ...tram14, nextDepartures: [departure(1, { platform: 'D' }), departure(9)] })
    expect(row.querySelector('.row-note')?.getAttribute('aria-hidden')).toBe('true')
    expect(spokenTimes(row)[1]).toContain(t('departure.platform', { platform: 'B' }))
    cleanup()

    const farRow = renderRow({
      ...tram14,
      attachedStopId: cornavin,
      nextDepartures: [departure(1, { stopId: cornavin }), departure(9, { stopId: cornavin })],
    })
    expect(farRow.querySelector('.walk-gate')?.getAttribute('aria-hidden')).toBe('true')
    expect(spokenTimes(farRow)[0]).toContain(t('departure.tooLate'))
  })

  it('shows the platform of the row lead in a boxed sign, and none without a platform', () => {
    const row = renderRow(wayOut)
    expect(row.querySelectorAll('.platform-sign')).toHaveLength(1)
    cleanup()
    const { platform, ...noPlatform } = departure(5)
    expect(platform).toBe('B')
    expect(renderRow({ ...tram14, nextDepartures: [noPlatform] }).querySelector('.platform-sign')).toBeNull()
  })
})

describe('WayOutRow other stops (T068, AS-3.2)', () => {
  const served: WayOut = {
    ...tram14,
    nextDepartures: [departure(3)],
    otherStops: [
      {
        stopId: cornavin,
        nextDepartures: [
          departure(5, { stopId: cornavin, platform: 'K' }),
          departure(11, { stopId: cornavin, platform: 'K' }),
        ],
      },
      {
        stopId: plainpalais,
        nextDepartures: [departure(8, { stopId: plainpalais, platform: 'A' })],
        lastDeparted: departure(-1, { stopId: plainpalais, platform: 'A' }),
      },
    ],
  }
  const label = t('board.otherStops', { stops: 'gare Cornavin et Plainpalais' })
  const buttonName = `${t('board.otherStopsCount', { n: 2 })} ${label}`

  it('offers the other stops with one button, folded, naming them for screen readers', () => {
    const row = renderRow(served)
    const toggle = within(row).getByRole('button', { name: buttonName })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(toggle.textContent).toContain(t('board.otherStopsCount', { n: 2 }))
    expect(within(row).queryByRole('group')).toBeNull()
    expect(row.querySelectorAll('time')).toHaveLength(1)
  })

  it('marks out of reach, in the reveal, what the walk to that other stop cannot make, and heads it with its next catchable departure (AS-5.1)', () => {
    const row = renderRow(
      {
        ...served,
        otherStops: [
          {
            stopId: cornavin,
            nextDepartures: [
              departure(3, { stopId: cornavin, platform: 'L', tripId: 'cornavin-3' }),
              departure(9, { stopId: cornavin, platform: 'K', tripId: 'cornavin-9' }),
            ],
          },
        ],
      },
      { expanded: true },
    )
    const panel = row.querySelector('.other-stop')
    expect(panel?.querySelectorAll('.departure-token-too-late')).toHaveLength(1)
    expect(panel?.querySelector('.walk-gate-time')?.textContent).toBe(t('age.minutes', { n: 4 }))
    expect(panel?.querySelector('.platform-sign')?.textContent).toBe(t('departure.platform', { platform: 'K' }))
    expect(row.querySelector(':scope > .way-out-row > .way-out-times .walk-gate')).toBeNull()
  })

  it('asks to toggle when the button is pressed', () => {
    const onToggleOtherStops = vi.fn<() => void>()
    const row = renderRow(served, { onToggleOtherStops })
    fireEvent.click(within(row).getByRole('button', { name: buttonName }))
    expect(onToggleOtherStops).toHaveBeenCalledTimes(1)
  })

  it('shows each other stop, nearest first, with its platform, walking distance and departures when unfolded', () => {
    const row = renderRow(served, { expanded: true })
    expect(within(row).getByRole('button', { name: buttonName }).getAttribute('aria-expanded')).toBe('true')
    const group = within(row).getByRole('group', { name: label })
    const stops = [...group.querySelectorAll('.other-stop')]
    expect(
      stops.map((stop) =>
        ['.way-out-stop', '.platform-sign', '.way-out-distance'].map((part) => stop.querySelector(part)?.textContent),
      ),
    ).toEqual([
      ['gare Cornavin', t('departure.platform', { platform: 'K' }), t('board.walkingDistance', { meters: 370 })],
      ['Plainpalais', t('departure.platform', { platform: 'A' }), t('board.walkingDistance', { meters: 540 })],
    ])
    expect([...(stops[0]?.querySelectorAll('time') ?? [])].map((time) => time.textContent)).toEqual(['5′', '11′'])
    expect(stops[0]?.querySelector('.way-out-times')?.textContent).not.toContain(
      t('departure.platform', { platform: 'K' }),
    )
    expect(stops[1]?.textContent).toContain(t('time.departedAgo', { n: 1 }))
  })

  it('offers nothing to reveal for a line served by one stop', () => {
    expect(within(renderRow({ ...served, otherStops: [] })).queryByRole('button')).toBeNull()
  })

  it('shows no panel for a row left expanded once its other stops are gone (review cycle 8)', () => {
    const row = renderRow({ ...served, otherStops: [] }, { expanded: true })
    expect(within(row).queryByRole('group')).toBeNull()
    expect(row.querySelector('.other-stops')).toBeNull()
  })

  it("notes in the panel a destination that differs from the row header, not from the other stop's first departure", () => {
    const row = renderRow(
      {
        ...served,
        otherStops: [
          {
            stopId: cornavin,
            nextDepartures: [
              departure(5, { stopId: cornavin, platform: 'K', destination: 'P+R Bernex' }),
              departure(11, { stopId: cornavin, platform: 'K' }),
            ],
          },
        ],
      },
      { expanded: true },
    )
    const tokens = [...row.querySelectorAll('.other-stop .departure-token')].map((token) => token.textContent)
    expect(tokens[0]).toContain(t('departure.towardsSpoken', { destination: 'P+R Bernex' }))
    expect(tokens[1]).not.toContain(t('departure.towardsSpoken', { destination: 'Bernex-Vailly' }))
    expect(row.querySelector('.other-stop .row-note')?.textContent).toBe(
      t('departure.destinationNote', { times: t('time.minutes', { n: 5 }), destination: 'P+R Bernex' }),
    )
  })
})
