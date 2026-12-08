import { never } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import {
  createQuotaGuard,
  GuardOutcome,
  GuardRefusal,
  type GuardDecision,
  type QuotaGuard,
} from '../src/departures/quota-guard.ts'
import type { ProviderPause } from '../src/provider-pauses/provider-pauses.ts'

const start = Date.parse('2026-11-19T07:00:00+01:00')
const second = 1000
const minute = 60 * second
const hour = 60 * minute

function acquireTimes(guard: QuotaGuard, count: number, at: (index: number) => number): GuardDecision[] {
  return Array.from({ length: count }, (_value, index) => guard.tryAcquire(at(index)))
}

function episodeOf(decision: GuardDecision): number {
  switch (decision.outcome) {
    case GuardOutcome.Allowed:
      return decision.episode
    case GuardOutcome.Refused:
      throw new Error('Expected an allowed call')
    default:
      return never(decision)
  }
}

function callAt(guard: QuotaGuard, now: number): number {
  return episodeOf(guard.tryAcquire(now))
}

function refusalOf(decision: GuardDecision): { reason: GuardRefusal; retryAfterSeconds: number } {
  switch (decision.outcome) {
    case GuardOutcome.Allowed:
      throw new Error('Expected a refusal')
    case GuardOutcome.Refused:
      return { reason: decision.reason, retryAfterSeconds: decision.retryAfterSeconds }
    default:
      return never(decision)
  }
}

describe('quota guard, local counters (FR-030, SC-007, research R9)', () => {
  it('allows 40 calls in a sliding minute and refuses the 41st, with the time until a slot frees', () => {
    const guard = createQuotaGuard()
    const decisions = acquireTimes(guard, 40, (index) => start + index * second)

    expect(decisions.every((decision) => decision.outcome === GuardOutcome.Allowed)).toBe(true)
    expect(refusalOf(guard.tryAcquire(start + 40 * second))).toEqual({
      reason: GuardRefusal.MinuteBudget,
      retryAfterSeconds: 20,
    })
  })

  it('allows a call again once the oldest call of the minute has left the window', () => {
    const guard = createQuotaGuard()
    acquireTimes(guard, 40, () => start)

    expect(guard.tryAcquire(start + minute - 1).outcome).toBe(GuardOutcome.Refused)
    expect(guard.tryAcquire(start + minute).outcome).toBe(GuardOutcome.Allowed)
  })

  it('does not count refused calls, which never reach the provider', () => {
    const guard = createQuotaGuard()
    acquireTimes(guard, 40, () => start)
    acquireTimes(guard, 100, () => start + 30 * second)

    expect(guard.budget(start + 30 * second).callsInLastMinute).toBe(40)
    expect(guard.tryAcquire(start + minute).outcome).toBe(GuardOutcome.Allowed)
  })

  it('allows 16,000 calls in a rolling 24 h and refuses the next until the oldest leaves the window', () => {
    const guard = createQuotaGuard()
    const decisions = acquireTimes(guard, 16_000, (index) => start + index * 2 * second)
    const last = start + 15_999 * 2 * second

    expect(decisions.every((decision) => decision.outcome === GuardOutcome.Allowed)).toBe(true)
    expect(refusalOf(guard.tryAcquire(last + 2 * second))).toEqual({
      reason: GuardRefusal.DayBudget,
      retryAfterSeconds: Math.ceil((start + 24 * hour - (last + 2 * second)) / second),
    })
    expect(guard.tryAcquire(start + 24 * hour).outcome).toBe(GuardOutcome.Allowed)
  })
})

describe('quota guard, provider headers as the authority (research R9)', () => {
  it('refuses once less than 20 % of the provider rate limit remains, for the rest of that minute', () => {
    const guard = createQuotaGuard()
    guard.observe(start, { rateLimitLimit: 50, rateLimitRemaining: 9 }, callAt(guard, start))

    expect(refusalOf(guard.tryAcquire(start + 10 * second))).toEqual({
      reason: GuardRefusal.ProviderRateLimit,
      retryAfterSeconds: 50,
    })
    expect(guard.tryAcquire(start + minute).outcome).toBe(GuardOutcome.Allowed)
  })

  it('allows at exactly 20 % of the provider rate limit', () => {
    const guard = createQuotaGuard()
    guard.observe(start, { rateLimitLimit: 50, rateLimitRemaining: 10 }, callAt(guard, start))
    expect(guard.tryAcquire(start + second).outcome).toBe(GuardOutcome.Allowed)
  })

  it('counts the calls made since the provider reading', () => {
    const guard = createQuotaGuard()
    guard.observe(
      start,
      { quotaLimit: 20_000, quotaRemaining: 4002, quotaResetAt: start + 2 * hour },
      callAt(guard, start),
    )
    const decisions = acquireTimes(guard, 4, (index) => start + (index + 1) * second)

    expect(decisions.map((decision) => decision.outcome)).toEqual([
      GuardOutcome.Allowed,
      GuardOutcome.Allowed,
      GuardOutcome.Allowed,
      GuardOutcome.Refused,
    ])
  })

  it('refuses once less than 20 % of the daily provider quota remains, until the provider reset', () => {
    const guard = createQuotaGuard()
    guard.observe(
      start,
      { quotaLimit: 20_000, quotaRemaining: 3999, quotaResetAt: start + 2 * hour },
      callAt(guard, start),
    )

    expect(refusalOf(guard.tryAcquire(start + second))).toEqual({
      reason: GuardRefusal.ProviderQuota,
      retryAfterSeconds: 2 * 60 * 60 - 1,
    })
    expect(guard.tryAcquire(start + 2 * hour).outcome).toBe(GuardOutcome.Allowed)
  })

  it('uses the documented provider limits when the headers do not give them', () => {
    const guard = createQuotaGuard()
    guard.observe(start, { rateLimitRemaining: 9, quotaRemaining: 15_000 }, callAt(guard, start))
    expect(refusalOf(guard.tryAcquire(start + second)).reason).toBe(GuardRefusal.ProviderRateLimit)
  })

  it('keeps an older reading when a response carries no quota header', () => {
    const guard = createQuotaGuard()
    const episode = callAt(guard, start)
    guard.observe(start, { quotaRemaining: 100, quotaResetAt: start + hour }, episode)
    guard.observe(start + second, {}, episode)
    expect(refusalOf(guard.tryAcquire(start + 2 * second)).reason).toBe(GuardRefusal.ProviderQuota)
  })

  it('stops calling for a minute after a first provider refusal', () => {
    const guard = createQuotaGuard()
    guard.observeRefusal(start, { rateLimitRemaining: 0 }, callAt(guard, start))

    expect(refusalOf(guard.tryAcquire(start + second))).toEqual({
      reason: GuardRefusal.ProviderRefusal,
      retryAfterSeconds: 59,
    })
    expect(guard.tryAcquire(start + minute).outcome).toBe(GuardOutcome.Allowed)
  })

  it('announces the latest end among the refusals that apply (FR-030)', () => {
    const guard = createQuotaGuard()
    guard.observeRefusal(start, { quotaRemaining: 0, quotaResetAt: start + 3 * hour }, callAt(guard, start))
    expect(refusalOf(guard.peek(start + second))).toEqual({
      reason: GuardRefusal.ProviderQuota,
      retryAfterSeconds: 3 * 60 * 60 - 1,
    })
  })

  it('stops calling until the provider reset after a refusal with no quota left', () => {
    const guard = createQuotaGuard()
    guard.observeRefusal(start, { quotaRemaining: 0, quotaResetAt: start + 3 * hour }, callAt(guard, start))
    expect(refusalOf(guard.tryAcquire(start + hour)).retryAfterSeconds).toBe(2 * 60 * 60)
  })

  it('tells whether a call would be allowed, without counting it', () => {
    const guard = createQuotaGuard()
    acquireTimes(guard, 39, () => start)
    expect(guard.peek(start).outcome).toBe(GuardOutcome.Allowed)
    expect(guard.peek(start).outcome).toBe(GuardOutcome.Allowed)
    expect(guard.budget(start).callsInLastMinute).toBe(39)
    guard.tryAcquire(start)
    expect(refusalOf(guard.peek(start)).reason).toBe(GuardRefusal.MinuteBudget)
  })

  it('pauses longer at each new refusal: 1, 5, 15, then 60 minutes (owner decision of 2026-11-19)', () => {
    const guard = createQuotaGuard()
    const pauses: number[] = []
    let now = start
    let episode = callAt(guard, now)
    for (let refusal = 0; refusal < 5; refusal += 1) {
      guard.observeRefusal(now, { rateLimitRemaining: 0 }, episode)
      const pauseSeconds = refusalOf(guard.peek(now)).retryAfterSeconds
      pauses.push(pauseSeconds)
      now += pauseSeconds * second
      episode = callAt(guard, now)
    }

    expect(pauses).toEqual([60, 300, 900, 3600, 3600])
  })

  it('pauses 60 minutes at once after a refusal without any quota header, as from a blocked key', () => {
    const guard = createQuotaGuard()
    guard.observeRefusal(start, {}, callAt(guard, start))
    expect(refusalOf(guard.peek(start))).toEqual({ reason: GuardRefusal.ProviderRefusal, retryAfterSeconds: 3600 })
  })

  it('lets a single probe call through at the end of a pause, until it is answered', () => {
    const guard = createQuotaGuard()
    guard.observeRefusal(start, { rateLimitRemaining: 0 }, callAt(guard, start))
    const afterPause = start + minute

    const probe = callAt(guard, afterPause)
    expect(refusalOf(guard.tryAcquire(afterPause)).reason).toBe(GuardRefusal.ProviderRefusal)
    guard.observe(afterPause + second, { rateLimitRemaining: 40 }, probe)
    expect(guard.tryAcquire(afterPause + second).outcome).toBe(GuardOutcome.Allowed)
    expect(guard.tryAcquire(afterPause + second).outcome).toBe(GuardOutcome.Allowed)
  })

  it('starts the pauses again from one minute after a successful call', () => {
    const guard = createQuotaGuard()
    guard.observeRefusal(start, { rateLimitRemaining: 0 }, callAt(guard, start))
    guard.observe(start + minute, { rateLimitRemaining: 40 }, callAt(guard, start + minute))
    guard.observeRefusal(start + 2 * minute, { rateLimitRemaining: 0 }, callAt(guard, start + 2 * minute))
    expect(refusalOf(guard.peek(start + 2 * minute)).retryAfterSeconds).toBe(60)
  })

  it('reports the provider reset time only when the provider gave it', () => {
    const guard = createQuotaGuard()
    guard.observe(start, { quotaRemaining: 19_000 }, callAt(guard, start))
    expect(guard.budget(start)).not.toHaveProperty('quotaResetAt')
  })

  it('exposes the data budget', () => {
    const guard = createQuotaGuard()
    guard.observe(
      start,
      { rateLimitRemaining: 48, quotaRemaining: 19_000, quotaResetAt: start + hour },
      callAt(guard, start),
    )
    expect(guard.budget(start)).toEqual({
      callsInLastMinute: 1,
      callsInLast24Hours: 1,
      rateLimitRemaining: 48,
      quotaRemaining: 19_000,
      quotaResetAt: start + hour,
    })
  })
})

describe('quota guard, one refusal per episode (005 research R2, owner decision of 2026-11-19)', () => {
  it('pauses one minute when the six first pages of one board are refused together', () => {
    const guard = createQuotaGuard()
    const episodes = acquireTimes(guard, 6, () => start).map(episodeOf)

    for (const episode of episodes) {
      guard.observeRefusal(start + second, { rateLimitRemaining: 0 }, episode)
    }

    expect(refusalOf(guard.peek(start + second))).toEqual({
      reason: GuardRefusal.ProviderRefusal,
      retryAfterSeconds: 60,
    })
  })

  it('goes on with 5, 15 and 60 minutes, one step for each refused probe', () => {
    const guard = createQuotaGuard()
    const episodes = acquireTimes(guard, 6, () => start).map(episodeOf)
    for (const episode of episodes) {
      guard.observeRefusal(start, { rateLimitRemaining: 0 }, episode)
    }

    const pauses: number[] = []
    let now = start + minute
    for (let probe = 0; probe < 3; probe += 1) {
      guard.observeRefusal(now, { rateLimitRemaining: 0 }, callAt(guard, now))
      const pauseSeconds = refusalOf(guard.peek(now)).retryAfterSeconds
      pauses.push(pauseSeconds)
      now += pauseSeconds * second
    }

    expect(pauses).toEqual([300, 900, 3600])
  })

  it('keeps the pause when a success of the earlier episode arrives after it started', () => {
    const guard = createQuotaGuard()
    const [refused = -1, late = -1] = acquireTimes(guard, 2, () => start).map(episodeOf)
    guard.observeRefusal(start + second, { rateLimitRemaining: 0 }, refused)
    guard.observe(start + 2 * second, { rateLimitRemaining: 30 }, late)

    expect(refusalOf(guard.tryAcquire(start + 3 * second))).toEqual({
      reason: GuardRefusal.ProviderRefusal,
      retryAfterSeconds: 58,
    })
    const probe = callAt(guard, start + minute + second)
    guard.observeRefusal(start + minute + 2 * second, { rateLimitRemaining: 0 }, probe)
    expect(refusalOf(guard.peek(start + minute + 2 * second)).retryAfterSeconds).toBe(300)
  })

  it('keeps the pause and its step when a refusal of the earlier episode arrives late', () => {
    const guard = createQuotaGuard()
    const [first = -1, late = -1] = acquireTimes(guard, 2, () => start).map(episodeOf)
    guard.observeRefusal(start, { rateLimitRemaining: 0 }, first)
    const probe = callAt(guard, start + minute)
    guard.observeRefusal(start + minute + second, { rateLimitRemaining: 0 }, late)

    expect(guard.peek(start + minute + second).outcome).toBe(GuardOutcome.Refused)
    guard.observe(start + minute + 2 * second, { rateLimitRemaining: 40 }, probe)
    expect(guard.tryAcquire(start + minute + 2 * second).outcome).toBe(GuardOutcome.Allowed)
  })

  it('ignores a late refusal without any quota header: the pause stays one minute', () => {
    const guard = createQuotaGuard()
    const [refusedCall = -1, lateCall = -1] = acquireTimes(guard, 2, () => start).map(episodeOf)
    guard.observeRefusal(start, { rateLimitRemaining: 0 }, refusedCall)
    guard.observeRefusal(start + second, {}, lateCall)

    expect(refusalOf(guard.peek(start + second)).retryAfterSeconds).toBe(59)
  })

  it('still reads the quota headers of a late answer', () => {
    const guard = createQuotaGuard()
    const [refused = -1, late = -1] = acquireTimes(guard, 2, () => start).map(episodeOf)
    guard.observeRefusal(start, { rateLimitRemaining: 0 }, refused)
    guard.observe(start + second, { quotaRemaining: 100, quotaResetAt: start + 3 * hour }, late)

    expect(refusalOf(guard.peek(start + 2 * minute))).toEqual({
      reason: GuardRefusal.ProviderQuota,
      retryAfterSeconds: 3 * 60 * 60 - 2 * 60,
    })
  })

  it('keeps the step and the saved pause when a probe gets no answer, and lets the next probe through (review A)', () => {
    const reported: (ProviderPause | undefined)[] = []
    const guard = createQuotaGuard({ onPauseChange: (pause) => reported.push(pause) })
    guard.observeRefusal(start, { rateLimitRemaining: 0 }, callAt(guard, start))
    const probe = callAt(guard, start + minute)
    guard.observeNoAnswer(start + minute + 5 * second, {}, probe)
    const nextProbe = callAt(guard, start + minute + 5 * second)
    guard.observeRefusal(start + minute + 6 * second, { rateLimitRemaining: 0 }, nextProbe)

    expect(refusalOf(guard.peek(start + minute + 6 * second)).retryAfterSeconds).toBe(300)
    expect(reported).toEqual([
      { pausedUntil: start + minute, step: 1 },
      { pausedUntil: start + minute + 6 * second + 5 * minute, step: 2 },
    ])
  })

  it('starts again from one minute after a success of the current episode', () => {
    const guard = createQuotaGuard()
    guard.observeRefusal(start, { rateLimitRemaining: 0 }, callAt(guard, start))
    guard.observe(start + minute, { rateLimitRemaining: 40 }, callAt(guard, start + minute))
    guard.observeRefusal(start + 2 * minute, { rateLimitRemaining: 0 }, callAt(guard, start + 2 * minute))

    expect(refusalOf(guard.peek(start + 2 * minute)).retryAfterSeconds).toBe(60)
  })
})

describe('quota guard, its pause kept across a restart (005 research R4)', () => {
  it('refuses until a restored pause ends, then lets one probe through, the next refusal using the next step', () => {
    const guard = createQuotaGuard({ restored: { pausedUntil: start + 5 * minute, step: 2 } })

    expect(refusalOf(guard.tryAcquire(start))).toEqual({ reason: GuardRefusal.ProviderRefusal, retryAfterSeconds: 300 })
    const probe = callAt(guard, start + 5 * minute)
    expect(refusalOf(guard.tryAcquire(start + 5 * minute)).reason).toBe(GuardRefusal.ProviderRefusal)
    guard.observeRefusal(start + 5 * minute, { rateLimitRemaining: 0 }, probe)
    expect(refusalOf(guard.peek(start + 5 * minute)).retryAfterSeconds).toBe(900)
  })

  it('lets one probe through at once when the restored pause has already ended', () => {
    const guard = createQuotaGuard({ restored: { pausedUntil: start - minute, step: 1 } })

    expect(guard.tryAcquire(start).outcome).toBe(GuardOutcome.Allowed)
    expect(refusalOf(guard.tryAcquire(start)).reason).toBe(GuardRefusal.ProviderRefusal)
  })

  it('reports a pause at the first refusal of an episode and its end at the success that resets it, nothing else', () => {
    const reported: (ProviderPause | undefined)[] = []
    const guard = createQuotaGuard({ onPauseChange: (pause) => reported.push(pause) })
    const [firstCall = -1, refusedCall = -1, lateCall = -1] = acquireTimes(guard, 3, () => start).map(episodeOf)
    guard.observe(start, { rateLimitRemaining: 40 }, firstCall)
    guard.observeRefusal(start + second, { rateLimitRemaining: 0 }, refusedCall)
    guard.observe(start + 2 * second, { rateLimitRemaining: 30 }, lateCall)
    guard.observeRefusal(start + 2 * second, { rateLimitRemaining: 0 }, lateCall)
    const probe = callAt(guard, start + minute + 3 * second)
    guard.observe(start + minute + 4 * second, { rateLimitRemaining: 40 }, probe)
    guard.observe(start + minute + 5 * second, { rateLimitRemaining: 40 }, callAt(guard, start + minute + 5 * second))

    expect(reported).toEqual([{ pausedUntil: start + second + minute, step: 1 }, undefined])
  })
})
