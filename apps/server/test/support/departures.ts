import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Departure, TransportMode, never } from '@nearby-departures/core'
import {
  type OjpCallResult,
  OjpCallOutcome,
  type OjpClient,
  parseStopEvents,
  StopEventsOutcome,
} from '@nearby-departures/ojp'
import {
  createDeparturesService,
  DeparturesOutcome,
  type DeparturesResult,
} from '../../src/departures/departures-service.ts'
import { createQuotaGuard, GuardOutcome, type QuotaGuard } from '../../src/departures/quota-guard.ts'
import type { TotalsCounter } from '../../src/totals/totals.ts'

const fixturesDirectory = join(import.meta.dirname, '..', '..', '..', '..', 'packages', 'ojp', 'test', 'fixtures')

export function recordedDepartures(fileName: string): Departure[] {
  const parsed = parseStopEvents(readFileSync(join(fixturesDirectory, fileName), 'utf8'))
  return parsed.outcome === StopEventsOutcome.Departures ? parsed.departures : []
}

export const belAirDepartures = recordedDepartures('stop-events__bel-air-250__2026-11-19T073156.response.xml')
export const cornavinDepartures = recordedDepartures('stop-events__cornavin-tpg-250__2026-11-19T073158.response.xml')
export const recordedAt = Date.parse('2026-11-19T07:31:58.107+01:00')
export const belAir = { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air' }
export const cornavin = { id: 'ch:1:sloid:87057', name: 'Genève, gare Cornavin' }
export const minute = 60_000
export const quota = { quotaLimit: 20_000, quotaRemaining: 19_000, quotaResetAt: recordedAt + 3_600_000 }

export function pageOf(departures: Departure[]): OjpCallResult {
  const timetabledTimes = departures.map((departure) => Date.parse(departure.timetabledAt))
  return {
    outcome: OjpCallOutcome.Departures,
    departures,
    coverage: {
      resultCount: departures.length,
      ...(timetabledTimes.length === 0 ? {} : { latestTimetabledAt: Math.max(...timetabledTimes) }),
    },
    quota,
  }
}

export function serving(departuresByStop: Record<string, Departure[]>): OjpClient & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    stopDepartures: ({ stop }) => {
      calls.push(stop.id)
      return Promise.resolve(pageOf(departuresByStop[stop.id] ?? []))
    },
  }
}

export function departuresOf(result: DeparturesResult): Departure[] {
  switch (result.outcome) {
    case DeparturesOutcome.Departures:
      return result.departures
    case DeparturesOutcome.ProviderUnavailable:
    case DeparturesOutcome.QuotaReached:
      throw new Error(`Expected departures, got ${result.outcome}`)
    default:
      return never(result)
  }
}

export function serviceWith(ojpClient: OjpClient, now: () => number = () => recordedAt, totals?: TotalsCounter) {
  const guard = createQuotaGuard()
  return {
    guard,
    service: createDeparturesService({ ojpClient, guard, now, ...(totals === undefined ? {} : { totals }) }),
  }
}

export function readingObserved(guard: QuotaGuard, now: number, providerQuota: OjpCallResult['quota']): void {
  const decision = guard.tryAcquire(now)
  switch (decision.outcome) {
    case GuardOutcome.Allowed:
      guard.observe(now, providerQuota, decision.episode)
      return
    case GuardOutcome.Refused:
      throw new Error('Expected the guard to allow the call behind a reading')
    default:
      never(decision)
  }
}

export function stopsNamed(count: number): { id: string; name: string }[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `ch:1:sloid:9${String(index)}`,
    name: `Stop ${String(index)}`,
  }))
}

export function departureAt(effectiveAt: number): Departure {
  return {
    stopId: belAir.id,
    lineId: 'ojp:92010:H',
    directionId: 'H',
    lineCode: '10',
    mode: TransportMode.Bus,
    destination: 'Rive',
    destinationId: 'ch:1:sloid:87066',
    timetabledAt: new Date(effectiveAt).toISOString(),
    cancelled: false,
    extraTrip: false,
    tripId: `2026-11-19|${String(effectiveAt)}`,
    situationIds: [],
  }
}
