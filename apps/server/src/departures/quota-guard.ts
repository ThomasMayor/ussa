import type { ProviderQuota } from '@nearby-departures/ojp'
import type { ProviderPause } from '../provider-pauses/provider-pauses.ts'

export enum GuardOutcome {
  Allowed = 'Allowed',
  Refused = 'Refused',
}

export enum GuardRefusal {
  MinuteBudget = 'MinuteBudget',
  DayBudget = 'DayBudget',
  ProviderRateLimit = 'ProviderRateLimit',
  ProviderQuota = 'ProviderQuota',
  ProviderRefusal = 'ProviderRefusal',
}

export interface GuardAllowed {
  outcome: GuardOutcome.Allowed
  episode: number
}

export interface GuardRefused {
  outcome: GuardOutcome.Refused
  reason: GuardRefusal
  retryAfterSeconds: number
}

export type GuardDecision = GuardAllowed | GuardRefused

export interface DataBudget {
  callsInLastMinute: number
  callsInLast24Hours: number
  rateLimitRemaining?: number
  quotaRemaining?: number
  quotaResetAt?: number
}

export interface QuotaGuard {
  tryAcquire(now: number): GuardDecision
  peek(now: number): GuardDecision
  observe(now: number, quota: ProviderQuota, episode: number): void
  observeNoAnswer(now: number, quota: ProviderQuota, episode: number): void
  observeRefusal(now: number, quota: ProviderQuota, episode: number): void
  budget(now: number): DataBudget
}

export interface QuotaGuardOptions {
  restored?: ProviderPause | undefined
  onPauseChange?: (pause: ProviderPause | undefined) => void
}

interface ProviderReading {
  remaining: number
  limit: number
  validUntil: number
  resetAt?: number
  callsAtObservation: number
}

interface Refusal {
  reason: GuardRefusal
  until: number
}

const minuteMilliseconds = 60_000
const dayMilliseconds = 24 * 60 * minuteMilliseconds
const localMinuteLimit = 40
const localDayLimit = 16_000
const providerReserveShare = 0.2
const documentedRateLimit = 50
const documentedDailyQuota = 20_000
const refusalPausesMilliseconds = [1, 5, 15, 60].map((minutes) => minutes * minuteMilliseconds)
const blockedKeyPauseMilliseconds = 60 * minuteMilliseconds
const probeAnswerWaitMilliseconds = 10_000

function secondsUntil(time: number, now: number): number {
  return Math.max(1, Math.ceil((time - now) / 1000))
}

export function createQuotaGuard({ restored, onPauseChange }: QuotaGuardOptions = {}): QuotaGuard {
  const calls: number[] = []
  let acquiredCalls = 0
  let rateLimit: ProviderReading | undefined
  let quota: ProviderReading | undefined
  let pausedUntil = restored?.pausedUntil ?? 0
  let consecutiveRefusals = restored?.step ?? 0
  let probeInFlight = false
  let episode = 0

  function forget(now: number): void {
    while (calls[0] !== undefined && calls[0] <= now - dayMilliseconds) {
      calls.shift()
    }
  }

  function firstCallAfter(time: number): number {
    let low = 0
    let high = calls.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if ((calls[middle] ?? Number.POSITIVE_INFINITY) > time) {
        high = middle
      } else {
        low = middle + 1
      }
    }

    return low
  }

  function callCountSince(time: number): number {
    return calls.length - firstCallAfter(time)
  }

  function oldestBlockingCall(windowStart: number, limit: number): number | undefined {
    return callCountSince(windowStart) >= limit ? calls[calls.length - limit] : undefined
  }

  function estimatedRemaining(reading: ProviderReading): number {
    return reading.remaining - (acquiredCalls - reading.callsAtObservation)
  }

  function isExhausted(reading: ProviderReading | undefined, now: number): reading is ProviderReading {
    return (
      reading !== undefined &&
      now < reading.validUntil &&
      estimatedRemaining(reading) < reading.limit * providerReserveShare
    )
  }

  function refusalsAt(now: number): Refusal[] {
    const refusals: Refusal[] = []
    if (now < pausedUntil) {
      refusals.push({ reason: GuardRefusal.ProviderRefusal, until: pausedUntil })
    } else if (consecutiveRefusals > 0 && probeInFlight) {
      refusals.push({ reason: GuardRefusal.ProviderRefusal, until: now + probeAnswerWaitMilliseconds })
    }

    if (isExhausted(quota, now)) {
      refusals.push({ reason: GuardRefusal.ProviderQuota, until: quota.validUntil })
    }

    if (isExhausted(rateLimit, now)) {
      refusals.push({ reason: GuardRefusal.ProviderRateLimit, until: rateLimit.validUntil })
    }

    const oldestBlockingDayCall = oldestBlockingCall(now - dayMilliseconds, localDayLimit)
    if (oldestBlockingDayCall !== undefined) {
      refusals.push({ reason: GuardRefusal.DayBudget, until: oldestBlockingDayCall + dayMilliseconds })
    }

    const oldestBlockingMinuteCall = oldestBlockingCall(now - minuteMilliseconds, localMinuteLimit)
    if (oldestBlockingMinuteCall !== undefined) {
      refusals.push({ reason: GuardRefusal.MinuteBudget, until: oldestBlockingMinuteCall + minuteMilliseconds })
    }

    return refusals
  }

  function refusal(now: number): GuardRefused | undefined {
    const latest = refusalsAt(now).reduce<Refusal | undefined>(
      (found, candidate) => (found === undefined || candidate.until > found.until ? candidate : found),
      undefined,
    )
    return latest === undefined
      ? undefined
      : { outcome: GuardOutcome.Refused, reason: latest.reason, retryAfterSeconds: secondsUntil(latest.until, now) }
  }

  function record(now: number, providerQuota: ProviderQuota): void {
    if (providerQuota.rateLimitRemaining !== undefined) {
      rateLimit = {
        remaining: providerQuota.rateLimitRemaining,
        limit: providerQuota.rateLimitLimit ?? documentedRateLimit,
        validUntil: now + minuteMilliseconds,
        callsAtObservation: acquiredCalls,
      }
    }

    if (providerQuota.quotaRemaining !== undefined) {
      quota = {
        remaining: providerQuota.quotaRemaining,
        limit: providerQuota.quotaLimit ?? documentedDailyQuota,
        validUntil: providerQuota.quotaResetAt ?? now + dayMilliseconds,
        ...(providerQuota.quotaResetAt === undefined ? {} : { resetAt: providerQuota.quotaResetAt }),
        callsAtObservation: acquiredCalls,
      }
    }
  }

  function refusalPause(providerQuota: ProviderQuota): number {
    if (Object.keys(providerQuota).length === 0) {
      return blockedKeyPauseMilliseconds
    }

    const pauseIndex = Math.min(consecutiveRefusals, refusalPausesMilliseconds.length) - 1
    return refusalPausesMilliseconds[pauseIndex] ?? blockedKeyPauseMilliseconds
  }

  return {
    tryAcquire(now) {
      forget(now)
      const decision = refusal(now)
      if (decision !== undefined) {
        return decision
      }

      calls.push(now)
      acquiredCalls += 1
      if (consecutiveRefusals > 0) {
        probeInFlight = true
      }

      return { outcome: GuardOutcome.Allowed, episode }
    },
    peek(now) {
      forget(now)
      return refusal(now) ?? { outcome: GuardOutcome.Allowed, episode }
    },
    observe(now, providerQuota, answeredEpisode) {
      record(now, providerQuota)
      if (answeredEpisode !== episode) {
        return
      }

      probeInFlight = false
      if (consecutiveRefusals > 0) {
        consecutiveRefusals = 0
        onPauseChange?.(undefined)
      }
    },
    observeNoAnswer(now, providerQuota, answeredEpisode) {
      record(now, providerQuota)
      if (answeredEpisode === episode) {
        probeInFlight = false
      }
    },
    observeRefusal(now, providerQuota, answeredEpisode) {
      record(now, providerQuota)
      if (answeredEpisode !== episode) {
        return
      }

      probeInFlight = false
      consecutiveRefusals += 1
      episode += 1
      pausedUntil = Math.max(pausedUntil, now + refusalPause(providerQuota))
      onPauseChange?.({ pausedUntil, step: consecutiveRefusals })
    },
    budget(now) {
      return {
        callsInLastMinute: callCountSince(now - minuteMilliseconds),
        callsInLast24Hours: callCountSince(now - dayMilliseconds),
        ...(rateLimit === undefined ? {} : { rateLimitRemaining: rateLimit.remaining }),
        ...(quota === undefined ? {} : { quotaRemaining: quota.remaining }),
        ...(quota?.resetAt === undefined ? {} : { quotaResetAt: quota.resetAt }),
      }
    },
  }
}
