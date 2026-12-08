import { never } from '@nearby-departures/core'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Departure } from '@nearby-departures/core'
import { expect } from 'vitest'
import {
  parseStopEvents,
  type StopEventsFailure,
  StopEventsOutcome,
  type StopEventsResult,
} from '../src/parse-stop-events.ts'

export const fixturesDirectory = join(import.meta.dirname, 'fixtures')
const derivedDirectory = join(fixturesDirectory, 'derived')

export const recordedStopEventResponses = readdirSync(fixturesDirectory)
  .filter((name) => name.startsWith('stop-events') && name.endsWith('.response.xml'))
  .sort()

export function recorded(prefix: string): string {
  const matches = recordedStopEventResponses.filter((name) => name.startsWith(prefix))
  expect(matches).toHaveLength(1)
  return readFileSync(join(fixturesDirectory, matches[0] ?? ''), 'utf8')
}

export function derived(name: string): string {
  return readFileSync(join(derivedDirectory, `${name}.response.xml`), 'utf8')
}

export function departuresOf(result: StopEventsResult): Departure[] {
  switch (result.outcome) {
    case StopEventsOutcome.Departures:
      return result.departures
    case StopEventsOutcome.Failed:
      throw new Error(`Expected departures, got ${result.failure}: ${result.detail}`)
    default:
      return never(result)
  }
}

export function failureOf(result: StopEventsResult): StopEventsFailure {
  switch (result.outcome) {
    case StopEventsOutcome.Departures:
      throw new Error(`Expected a failure, got ${String(result.departures.length)} departures`)
    case StopEventsOutcome.Failed:
      return result.failure
    default:
      return never(result)
  }
}

export function rawResults(xml: string): string[] {
  return xml.match(/<StopEventResult>[\s\S]*?<\/StopEventResult>/g) ?? []
}

export function rawValue(rawResult: string, element: string): string | undefined {
  return new RegExp(`<${element}>([^<]*)</${element}>`).exec(rawResult)?.[1]
}

export function isFlixBus(rawResult: string): boolean {
  return rawValue(rawResult, 'siri:OperatorRef') === 'fb:flx'
}

export function departureWithResultId(xml: string, idPrefix: string): Departure {
  const index = rawResults(xml).findIndex((rawResult) => rawValue(rawResult, 'Id')?.startsWith(idPrefix))
  expect(index).toBeGreaterThanOrEqual(0)
  const departure = departuresOf(parseStopEvents(xml))[index]
  if (departure === undefined) {
    throw new Error(`No departure for ${idPrefix}`)
  }

  return departure
}

export function withProblem(problem: string): string {
  return derived('empty-stop').replaceAll('STOPEVENT_NOEVENTFOUND', problem)
}
