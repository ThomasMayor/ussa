import {
  ApiErrorCode,
  type Departure,
  departureIdentityOf,
  departureWindowAheadMilliseconds,
  isHiddenMode,
  isInDepartureWindow,
  type KnownTransportMode,
  type Stop,
  never,
} from '@nearby-departures/core'
import {
  firstPageAt,
  OjpCallOutcome,
  type OjpClient,
  type PageCoverage,
  secondPageAfter,
  type StopEventPage,
} from '@nearby-departures/ojp'
import { type LineColourSource, withLineColour } from '../line-colours/line-colours.ts'
import { notCounting, TotalKind, type TotalsCounter } from '../totals/totals.ts'
import { createDepartureCache } from './departure-cache.ts'
import { GuardOutcome, type QuotaGuard } from './quota-guard.ts'

export enum DeparturesOutcome {
  Departures = 'Departures',
  ProviderUnavailable = 'ProviderUnavailable',
  QuotaReached = 'QuotaReached',
}

export interface AssembledDepartures {
  outcome: DeparturesOutcome.Departures
  generatedAt: string
  departures: Departure[]
  partialStopIds: string[]
}

export interface ProviderUnavailableDepartures {
  outcome: DeparturesOutcome.ProviderUnavailable
  detail: string
}

export interface QuotaReachedDepartures {
  outcome: DeparturesOutcome.QuotaReached
  retryAfterSeconds: number
}

export type DeparturesResult = AssembledDepartures | ProviderUnavailableDepartures | QuotaReachedDepartures

interface StopDepartures {
  outcome: DeparturesOutcome.Departures
  departures: Departure[]
  reachesUntil: number
  requestedAt: number
}

type StopCall = StopDepartures | ProviderUnavailableDepartures | QuotaReachedDepartures

interface PageDepartures {
  outcome: DeparturesOutcome.Departures
  departures: Departure[]
  coverage: PageCoverage
}

type PageCall = PageDepartures | ProviderUnavailableDepartures | QuotaReachedDepartures

export interface DeparturesServiceOptions {
  ojpClient: OjpClient
  guard: QuotaGuard
  now?: () => number
  lineColours?: LineColourSource
  totals?: TotalsCounter
}

export interface DeparturesService {
  departuresAt(
    stops: readonly Pick<Stop, 'id' | 'name'>[],
    hiddenModes: readonly KnownTransportMode[],
  ): Promise<DeparturesResult>
}

const providerRefusalRetrySeconds = 60
const firstCallFailedDetail = 'the first provider call since the start got no answer'

enum FirstAnswer {
  Answered = 'Answered',
  NoAnswer = 'NoAnswer',
}

function reachOf(page: StopEventPage, coverage: PageCoverage): number {
  return coverage.resultCount < page.numberOfResults
    ? Number.POSITIVE_INFINITY
    : (coverage.latestTimetabledAt ?? Number.NEGATIVE_INFINITY)
}

function withSecondPage(first: readonly Departure[], second: readonly Departure[]): Departure[] {
  const onFirstPage = new Set(first.map(departureIdentityOf))
  return [...first, ...second.filter((departure) => !onFirstPage.has(departureIdentityOf(departure)))]
}

export function createDeparturesService({
  ojpClient,
  guard,
  now = Date.now,
  lineColours,
  totals = notCounting,
}: DeparturesServiceOptions): DeparturesService {
  const cache = createDepartureCache<StopCall>({
    isCacheable: (call) => call.outcome === DeparturesOutcome.Departures,
  })
  let providerAnswered = false
  let firstAnswer: Promise<FirstAnswer> | undefined

  function retryAfterSeconds(at: number): number {
    const decision = guard.peek(at)
    switch (decision.outcome) {
      case GuardOutcome.Refused:
        return decision.retryAfterSeconds
      case GuardOutcome.Allowed:
        return providerRefusalRetrySeconds
      default:
        return never(decision)
    }
  }

  function firstAnswerOf(call: PageCall): FirstAnswer {
    switch (call.outcome) {
      case DeparturesOutcome.Departures:
      case DeparturesOutcome.QuotaReached:
        return FirstAnswer.Answered
      case DeparturesOutcome.ProviderUnavailable:
        return FirstAnswer.NoAnswer
      default:
        return never(call)
    }
  }

  function settledFirstAnswer(answer: FirstAnswer): FirstAnswer {
    if (answer === FirstAnswer.Answered) {
      providerAnswered = true
    }

    firstAnswer = undefined

    return answer
  }

  function firstCallOf(sent: Promise<PageCall>): Promise<PageCall> {
    firstAnswer = sent.then(
      (call) => settledFirstAnswer(firstAnswerOf(call)),
      () => settledFirstAnswer(FirstAnswer.NoAnswer),
    )

    return sent
  }

  async function callPage(
    stop: Pick<Stop, 'id' | 'name'>,
    requestedAt: number,
    page: StopEventPage,
  ): Promise<PageCall> {
    if (firstAnswer !== undefined) {
      const answer = await firstAnswer
      switch (answer) {
        case FirstAnswer.Answered:
          break
        case FirstAnswer.NoAnswer:
          return { outcome: DeparturesOutcome.ProviderUnavailable, detail: firstCallFailedDetail }
        default:
          return never(answer)
      }
    }

    const decision = guard.tryAcquire(now())
    switch (decision.outcome) {
      case GuardOutcome.Refused:
        totals.count(TotalKind.ProviderRefusals)
        return { outcome: DeparturesOutcome.QuotaReached, retryAfterSeconds: decision.retryAfterSeconds }
      case GuardOutcome.Allowed:
        break
      default:
        return never(decision)
    }

    totals.count(TotalKind.ProviderRequestsSent)
    const sent = sentPage(stop, requestedAt, page, decision.episode)

    return providerAnswered ? sent : firstCallOf(sent)
  }

  async function sentPage(
    stop: Pick<Stop, 'id' | 'name'>,
    requestedAt: number,
    page: StopEventPage,
    episode: number,
  ): Promise<PageCall> {
    const result = await ojpClient.stopDepartures({ stop, now: requestedAt, page })
    const answeredAt = now()
    switch (result.outcome) {
      case OjpCallOutcome.Departures:
        guard.observe(answeredAt, result.quota, episode)
        return { outcome: DeparturesOutcome.Departures, departures: result.departures, coverage: result.coverage }
      case OjpCallOutcome.Failed:
        switch (result.code) {
          case ApiErrorCode.QuotaReached:
            totals.count(TotalKind.ProviderRefusals)
            guard.observeRefusal(answeredAt, result.quota, episode)
            return { outcome: DeparturesOutcome.QuotaReached, retryAfterSeconds: retryAfterSeconds(answeredAt) }
          case ApiErrorCode.ProviderUnavailable:
            guard.observeNoAnswer(answeredAt, result.quota, episode)
            return { outcome: DeparturesOutcome.ProviderUnavailable, detail: result.detail }
          default:
            return never(result.code)
        }
      default:
        return never(result)
    }
  }

  async function callStop(stop: Pick<Stop, 'id' | 'name'>): Promise<StopCall> {
    const requestedAt = now()
    const firstPage = firstPageAt(requestedAt)
    const first = await callPage(stop, requestedAt, firstPage)
    if (first.outcome !== DeparturesOutcome.Departures) {
      return first
    }

    const firstReach = reachOf(firstPage, first.coverage)
    const nextPage = secondPageAfter({ first: firstPage, coverage: first.coverage, requestedAt, answeredAt: now() })
    if (nextPage === undefined) {
      return {
        outcome: DeparturesOutcome.Departures,
        departures: first.departures,
        reachesUntil: firstReach,
        requestedAt,
      }
    }

    const rest = await callPage(stop, requestedAt, nextPage)

    return rest.outcome === DeparturesOutcome.Departures
      ? {
          outcome: DeparturesOutcome.Departures,
          departures: withSecondPage(first.departures, rest.departures),
          reachesUntil: reachOf(nextPage, rest.coverage),
          requestedAt,
        }
      : { outcome: DeparturesOutcome.Departures, departures: first.departures, reachesUntil: firstReach, requestedAt }
  }

  async function stopCall(stop: Pick<Stop, 'id' | 'name'>): Promise<StopCall> {
    const asked = { here: false }
    const call = await cache.get(stop.id, () => {
      asked.here = true
      return callStop(stop)
    })

    if (!asked.here && call.outcome === DeparturesOutcome.Departures) {
      totals.count(TotalKind.StopsFromKeptCopy)
    }

    return call
  }

  return {
    async departuresAt(stops, hiddenModes) {
      const calls = await Promise.all(stops.map(stopCall))
      const quotaRefusals = calls.flatMap((call) =>
        call.outcome === DeparturesOutcome.QuotaReached ? [call.retryAfterSeconds] : [],
      )
      if (quotaRefusals.length > 0) {
        return { outcome: DeparturesOutcome.QuotaReached, retryAfterSeconds: Math.max(...quotaRefusals) }
      }

      const unavailable = calls.find((call) => call.outcome === DeparturesOutcome.ProviderUnavailable)
      if (unavailable !== undefined) {
        return unavailable
      }

      const assembledAt = now()
      const requestTimes = calls.flatMap((call) =>
        call.outcome === DeparturesOutcome.Departures ? [call.requestedAt] : [],
      )
      const partialStopIds = stops.flatMap((stop, at) => {
        const call = calls[at]

        return call?.outcome === DeparturesOutcome.Departures &&
          call.reachesUntil < assembledAt + departureWindowAheadMilliseconds
          ? [stop.id]
          : []
      })
      const departures = calls
        .flatMap((call) => (call.outcome === DeparturesOutcome.Departures ? call.departures : []))
        .filter(
          (departure) => isInDepartureWindow(departure, assembledAt) && !isHiddenMode(departure.mode, hiddenModes),
        )
        .map((departure) => withLineColour(departure, lineColours))
      return {
        outcome: DeparturesOutcome.Departures,
        generatedAt: new Date(Math.min(assembledAt, ...requestTimes)).toISOString(),
        departures,
        partialStopIds,
      }
    },
  }
}
