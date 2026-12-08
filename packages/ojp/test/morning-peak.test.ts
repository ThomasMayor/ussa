import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  departedWindowMilliseconds,
  type Departure,
  departureWindowAheadMilliseconds,
  effectiveAtMilliseconds,
  isInDepartureWindow,
} from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { parseStopEvents, StopEventsOutcome } from '../src/parse-stop-events.ts'

const fixturesDirectory = join(import.meta.dirname, 'fixtures')
const metaSchema = z.object({ requestedAt: z.iso.datetime() })

const morningPeak = [
  'stop-events__annemasse-deffaugt-250__2026-11-19T081514',
  'stop-events__bel-air-250__2026-11-19T073156',
  'stop-events__champel-cff-250__2026-11-19T081512',
  'stop-events__cornavin-cff-250__2026-11-19T081513',
  'stop-events__cornavin-tpg-250__2026-11-19T073158',
  'stop-events__plainpalais-250__2026-11-19T081509',
  'stop-events__vernier-village-250__2026-11-19T081510',
]
const hubs = ['stop-events__bel-air-250__2026-11-19T073156', 'stop-events__cornavin-tpg-250__2026-11-19T073158']

interface Recorded {
  requestedAt: number
  departures: Departure[]
}

function recorded(name: string): Recorded {
  const meta = metaSchema.parse(JSON.parse(readFileSync(join(fixturesDirectory, `${name}.meta.json`), 'utf8')))
  const parsed = parseStopEvents(readFileSync(join(fixturesDirectory, `${name}.response.xml`), 'utf8'))
  if (parsed.outcome !== StopEventsOutcome.Departures) {
    throw new Error(`${name} does not parse into departures`)
  }

  return { requestedAt: Date.parse(meta.requestedAt), departures: parsed.departures }
}

function departedCount({ requestedAt, departures }: Recorded): number {
  return departures.filter((departure) => {
    const effectiveAt = effectiveAtMilliseconds(departure)
    return effectiveAt < requestedAt && effectiveAt >= requestedAt - departedWindowMilliseconds
  }).length
}

describe('the morning-peak responses of 2026-11-19 (T106, research R7)', () => {
  it('are among the recorded responses that every parser test reads', () => {
    const responses = readdirSync(fixturesDirectory).filter((name) => name.endsWith('.response.xml'))
    for (const name of morningPeak) {
      expect(responses).toContain(`${name}.response.xml`)
    }
  })

  it.each(morningPeak)('%s holds the 250 results asked, or all the stop has, as departures', (name) => {
    const { departures } = recorded(name)
    expect(departures.length).toBeGreaterThan(200)
    expect(departures.length).toBeLessThanOrEqual(250)
  })

  it.each(morningPeak)('%s covers the next 60 minutes with 250 results', (name) => {
    const { requestedAt, departures } = recorded(name)
    const lastTimetabled = Math.max(...departures.map(({ timetabledAt }) => Date.parse(timetabledAt)))
    expect(lastTimetabled).toBeGreaterThanOrEqual(requestedAt + departureWindowAheadMilliseconds)
  })

  it.each(hubs)('%s returns the departures of the last 5 minutes, asked with DepArrTime = now − 5 min', (name) => {
    expect(departedCount(recorded(name))).toBeGreaterThanOrEqual(10)
  })

  it.each(hubs)('%s also returns delayed departures gone more than 5 minutes ago, which the window drops', (name) => {
    const hub = recorded(name)
    const tooOld = hub.departures.filter(
      (departure) => effectiveAtMilliseconds(departure) < hub.requestedAt - departedWindowMilliseconds,
    )
    expect(tooOld.length).toBeGreaterThan(0)
    for (const departure of tooOld) {
      expect(isInDepartureWindow(departure, hub.requestedAt)).toBe(false)
    }
  })

  it.each(morningPeak)('%s keeps every departure of the last 5 minutes and of the next 60 in the window', (name) => {
    const { requestedAt, departures } = recorded(name)
    for (const departure of departures) {
      const effectiveAt = effectiveAtMilliseconds(departure)
      const inWindow =
        effectiveAt >= requestedAt - departedWindowMilliseconds &&
        effectiveAt <= requestedAt + departureWindowAheadMilliseconds
      expect(isInDepartureWindow(departure, requestedAt)).toBe(inWindow)
    }
  })
})
