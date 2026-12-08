import type { Departure } from './api-schema.ts'
import { TimeSource } from './enums.ts'

export type DepartureTimes = Pick<Departure, 'timetabledAt' | 'estimatedAt'>

const millisecondsPerMinute = 60_000
export const departedWindowMilliseconds = 5 * millisecondsPerMinute
export const departureWindowAheadMilliseconds = 60 * millisecondsPerMinute

export function departureIdentityOf(departure: Pick<Departure, 'tripId' | 'stopId' | 'timetabledAt'>): string {
  return `${departure.tripId}|${departure.stopId}|${departure.timetabledAt}`
}

export function effectiveAtMilliseconds(departure: DepartureTimes): number {
  return Date.parse(departure.estimatedAt ?? departure.timetabledAt)
}

export function timeSource(departure: DepartureTimes): TimeSource {
  return departure.estimatedAt === undefined ? TimeSource.Timetabled : TimeSource.RealTime
}

function clockMinuteOf(instant: string): number {
  return Math.floor(Date.parse(instant) / millisecondsPerMinute)
}

export function deviationMinutes(departure: DepartureTimes): number | undefined {
  if (departure.estimatedAt === undefined) {
    return undefined
  }

  return clockMinuteOf(departure.estimatedAt) - clockMinuteOf(departure.timetabledAt)
}

function millisecondsSinceDeparture(departure: DepartureTimes, now: number): number {
  return now - effectiveAtMilliseconds(departure)
}

export function isDeparted(departure: DepartureTimes, now: number): boolean {
  const elapsed = millisecondsSinceDeparture(departure, now)
  return elapsed > 0 && elapsed <= departedWindowMilliseconds
}

export function isExpired(departure: DepartureTimes, now: number): boolean {
  return millisecondsSinceDeparture(departure, now) > departedWindowMilliseconds
}

export function isInDepartureWindow(departure: DepartureTimes, now: number): boolean {
  return !isExpired(departure, now) && effectiveAtMilliseconds(departure) <= now + departureWindowAheadMilliseconds
}

function windowChangeAfter(departure: DepartureTimes, now: number): number {
  const effectiveAt = effectiveAtMilliseconds(departure)
  if (effectiveAt > now + departureWindowAheadMilliseconds) {
    return effectiveAt - departureWindowAheadMilliseconds
  }

  if (effectiveAt >= now) {
    return effectiveAt + 1
  }

  return effectiveAt + departedWindowMilliseconds + 1
}

export function nextWindowChangeAt(departures: readonly DepartureTimes[], now: number): number | undefined {
  const changes = departures.map((departure) => windowChangeAfter(departure, now)).filter((change) => change > now)
  return changes.length === 0 ? undefined : Math.min(...changes)
}
