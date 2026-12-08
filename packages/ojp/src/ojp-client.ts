import { ApiErrorCode, type Departure, never } from '@nearby-departures/core'
import { z } from 'zod'
import { parseStopEvents, StopEventsOutcome } from './parse-stop-events.ts'
import { buildStopEventRequest, type PageCoverage, type StopEventRequestInput } from './stop-event-request.ts'

export enum OjpCallOutcome {
  Departures = 'Departures',
  Failed = 'Failed',
}

export interface ProviderQuota {
  rateLimitLimit?: number
  rateLimitRemaining?: number
  rateLimitResetAt?: number
  quotaLimit?: number
  quotaRemaining?: number
  quotaResetAt?: number
}

export interface OjpDepartures {
  outcome: OjpCallOutcome.Departures
  departures: Departure[]
  coverage: PageCoverage
  quota: ProviderQuota
}

export type OjpFailureCode = ApiErrorCode.ProviderUnavailable | ApiErrorCode.QuotaReached

export interface OjpCallFailed {
  outcome: OjpCallOutcome.Failed
  code: OjpFailureCode
  detail: string
  quota: ProviderQuota
}

export type OjpCallResult = OjpDepartures | OjpCallFailed

export interface OjpClientOptions {
  apiKey: string
  fetch: typeof fetch
  timeoutMilliseconds?: number
}

export interface OjpClient {
  stopDepartures(input: StopEventRequestInput): Promise<OjpCallResult>
}

const ojpEndpoint = 'https://api.opentransportdata.swiss/ojp20'
const userAgent = 'nearby-departures'
const defaultTimeoutMilliseconds = 5000
const millisecondsPerSecond = 1000
const providerRefusalStatuses = new Set([403, 429])

const headerIntegerSchema = z
  .string()
  .regex(/^\d+$/)
  .transform((value) => Number(value))

function headerInteger(headers: Headers, name: string): number | undefined {
  const parsed = headerIntegerSchema.safeParse(headers.get(name))
  return parsed.success ? parsed.data : undefined
}

function headerEpochMilliseconds(headers: Headers, name: string): number | undefined {
  const epochSeconds = headerInteger(headers, name)
  return epochSeconds === undefined ? undefined : epochSeconds * millisecondsPerSecond
}

function providerQuota(headers: Headers): ProviderQuota {
  const entries: [keyof ProviderQuota, number | undefined][] = [
    ['rateLimitLimit', headerInteger(headers, 'x-ratelimit-limit')],
    ['rateLimitRemaining', headerInteger(headers, 'x-ratelimit-remaining')],
    ['rateLimitResetAt', headerEpochMilliseconds(headers, 'x-ratelimit-reset')],
    ['quotaLimit', headerInteger(headers, 'x-quota-limit')],
    ['quotaRemaining', headerInteger(headers, 'x-quota-remaining')],
    ['quotaResetAt', headerEpochMilliseconds(headers, 'x-quota-reset')],
  ]
  const quota: ProviderQuota = {}
  for (const [name, value] of entries) {
    if (value !== undefined) {
      quota[name] = value
    }
  }

  return quota
}

function isProviderRefusal(status: number, quota: ProviderQuota): boolean {
  return providerRefusalStatuses.has(status) || quota.quotaRemaining === 0 || quota.rateLimitRemaining === 0
}

function failed(code: OjpFailureCode, detail: string, quota: ProviderQuota): OjpCallFailed {
  return { outcome: OjpCallOutcome.Failed, code, detail, quota }
}

export function createOjpClient({
  apiKey,
  fetch: fetchFunction,
  timeoutMilliseconds = defaultTimeoutMilliseconds,
}: OjpClientOptions): OjpClient {
  return {
    async stopDepartures(input) {
      const controller = new AbortController()
      const timeout = setTimeout(() => {
        controller.abort()
      }, timeoutMilliseconds)
      let quota: ProviderQuota = {}
      try {
        const response = await fetchFunction(ojpEndpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/xml',
            'User-Agent': userAgent,
          },
          body: buildStopEventRequest(input),
          signal: controller.signal,
          redirect: 'error',
        })
        quota = providerQuota(response.headers)
        if (!response.ok) {
          await response.body?.cancel()
          const code = isProviderRefusal(response.status, quota)
            ? ApiErrorCode.QuotaReached
            : ApiErrorCode.ProviderUnavailable
          return failed(code, `HTTP ${String(response.status)}`, quota)
        }

        const parsed = parseStopEvents(await response.text())
        switch (parsed.outcome) {
          case StopEventsOutcome.Departures:
            return {
              outcome: OjpCallOutcome.Departures,
              departures: parsed.departures,
              coverage: parsed.coverage,
              quota,
            }
          case StopEventsOutcome.Failed:
            return failed(ApiErrorCode.ProviderUnavailable, `${parsed.failure}: ${parsed.detail}`, quota)
          default:
            return never(parsed)
        }
      } catch (error) {
        const reason = controller.signal.aborted ? 'Timeout' : error instanceof Error ? error.name : 'Unknown error'
        return failed(ApiErrorCode.ProviderUnavailable, reason, quota)
      } finally {
        clearTimeout(timeout)
      }
    },
  }
}
