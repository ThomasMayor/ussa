import { ApiErrorCode, effectiveAtMilliseconds, isStaleData, TransportMode } from '@nearby-departures/core'
import { type OjpCallResult, OjpCallOutcome, type OjpClient } from '@nearby-departures/ojp'
import { describe, expect, it, vi } from 'vitest'
import { createDeparturesService, DeparturesOutcome } from '../src/departures/departures-service.ts'
import { createQuotaGuard, GuardOutcome } from '../src/departures/quota-guard.ts'
import {
  belAirDepartures,
  cornavinDepartures,
  recordedAt,
  belAir,
  cornavin,
  minute,
  pageOf,
  serving,
  departuresOf,
  serviceWith,
  departureAt,
  readingObserved,
  stopsNamed,
} from './support/departures.ts'
import { TotalKind } from '../src/totals/totals.ts'
import { recordingTotals } from './support/totals.ts'

describe('departures service window and modes (FR-009, research R7)', () => {
  it('keeps the departures of the window [now − 5 min, now + 60 min] from the recorded Bel-Air board', async () => {
    const { service } = serviceWith(serving({ [belAir.id]: belAirDepartures }))
    const departures = departuresOf(await service.departuresAt([belAir], []))

    const effectiveTimes = departures.map(effectiveAtMilliseconds)
    expect(departures.length).toBeGreaterThan(0)
    expect(departures.length).toBeLessThan(belAirDepartures.length)
    for (const time of effectiveTimes) {
      expect(time).toBeGreaterThanOrEqual(recordedAt - 5 * minute)
      expect(time).toBeLessThanOrEqual(recordedAt + 60 * minute)
    }

    expect(departures.some((departure) => effectiveAtMilliseconds(departure) < recordedAt)).toBe(true)
  })

  it('keeps the window boundaries and drops what lies just outside them', async () => {
    const boundaries = [
      departureAt(recordedAt - 5 * minute - 1),
      departureAt(recordedAt - 5 * minute),
      departureAt(recordedAt + 60 * minute),
      departureAt(recordedAt + 60 * minute + 1),
    ]
    const { service } = serviceWith(serving({ [belAir.id]: boundaries }))
    expect(departuresOf(await service.departuresAt([belAir], []))).toEqual(boundaries.slice(1, 3))
  })

  it('drops the departures of hidden modes (FR-014)', async () => {
    const { service } = serviceWith(serving({ [belAir.id]: belAirDepartures }))
    const departures = departuresOf(await service.departuresAt([belAir], [TransportMode.Tram]))

    expect(departures.length).toBeGreaterThan(0)
    expect(departures.every((departure) => departure.mode === TransportMode.Bus)).toBe(true)
  })

  it('merges the departures of every stop, stop by stop', async () => {
    const ojpClient = serving({ [belAir.id]: belAirDepartures, [cornavin.id]: cornavinDepartures })
    const { service } = serviceWith(ojpClient)
    const departures = departuresOf(await service.departuresAt([cornavin, belAir], []))

    const stopIds = departures.map((departure) => departure.stopId)
    expect(new Set(stopIds)).toEqual(new Set([cornavin.id, belAir.id]))
    expect(stopIds.indexOf(belAir.id)).toBeGreaterThan(stopIds.lastIndexOf(cornavin.id))
    expect(ojpClient.calls).toEqual([cornavin.id, belAir.id])
  })

  it('dates the result with the time its stops were asked for', async () => {
    const { service } = serviceWith(serving({}))
    expect(await service.departuresAt([belAir], [])).toEqual({
      outcome: DeparturesOutcome.Departures,
      generatedAt: '2026-11-19T06:31:58.107Z',
      departures: [],
      partialStopIds: [],
    })
  })
})

describe("departures service, a board's time is its oldest data (005 contracts/board-time.md, research R5)", () => {
  function generatedAtOf(result: Awaited<ReturnType<ReturnType<typeof serviceWith>['service']['departuresAt']>>) {
    if (result.outcome !== DeparturesOutcome.Departures) {
      throw new Error(`Expected departures, got ${result.outcome}`)
    }

    return result.generatedAt
  }

  it('dates a board that uses an answer kept 19 s with that answer request time', async () => {
    let now = recordedAt
    const { service } = serviceWith(serving({ [belAir.id]: belAirDepartures }), () => now)
    await service.departuresAt([belAir], [])
    now += 19_000

    const generatedAt = generatedAtOf(await service.departuresAt([belAir], []))
    expect(generatedAt).toBe(new Date(recordedAt).toISOString())
    expect(isStaleData(generatedAt, recordedAt + 120_000)).toBe(false)
    expect(isStaleData(generatedAt, recordedAt + 120_001)).toBe(true)
  })

  it('dates a board with the time its stop was asked for, not the time the answer came', async () => {
    let now = recordedAt
    const ojpClient: OjpClient = {
      stopDepartures: () => {
        now += 3000
        return Promise.resolve(pageOf([]))
      },
    }
    const { service } = serviceWith(ojpClient, () => now)

    expect(generatedAtOf(await service.departuresAt([belAir], []))).toBe(new Date(recordedAt).toISOString())
  })

  it('keeps the same time for a refresh answered wholly from kept answers', async () => {
    let now = recordedAt
    const { service } = serviceWith(serving({ [belAir.id]: [], [cornavin.id]: [] }), () => now)
    const first = generatedAtOf(await service.departuresAt([belAir, cornavin], []))
    now += 10_000

    expect(generatedAtOf(await service.departuresAt([belAir, cornavin], []))).toBe(first)
  })

  it('takes the earliest request time when a board mixes a kept and a new stop', async () => {
    let now = recordedAt
    const ojpClient = serving({ [belAir.id]: [], [cornavin.id]: [] })
    const { service } = serviceWith(ojpClient, () => now)
    await service.departuresAt([belAir], [])
    now += 15_000

    expect(generatedAtOf(await service.departuresAt([cornavin, belAir], []))).toBe(new Date(recordedAt).toISOString())
    expect(ojpClient.calls).toEqual([belAir.id, cornavin.id])
  })

  it('still computes the departure window and the partial stops at the time it assembles the board', async () => {
    let now = recordedAt
    const leavingSoon = departureAt(recordedAt - 4 * minute - 50_000)
    const { service } = serviceWith(serving({ [belAir.id]: [leavingSoon] }), () => now)
    await service.departuresAt([belAir], [])
    now += 15_000

    const result = await service.departuresAt([belAir], [])
    expect(generatedAtOf(result)).toBe(new Date(recordedAt).toISOString())
    expect(departuresOf(result)).toEqual([])
  })
})

describe('departures service failures (FR-023, FR-030)', () => {
  it('fails the whole response when one stop call fails, so nothing is missing silently', async () => {
    const ojpClient: OjpClient = {
      stopDepartures: ({ stop }) =>
        Promise.resolve(
          stop.id === belAir.id
            ? pageOf(belAirDepartures)
            : {
                outcome: OjpCallOutcome.Failed,
                code: ApiErrorCode.ProviderUnavailable,
                detail: 'HTTP 502',
                quota: {},
              },
        ),
    }
    const { service } = serviceWith(ojpClient)
    const result = await service.departuresAt([belAir, cornavin], [])
    expect(result.outcome).toBe(DeparturesOutcome.ProviderUnavailable)
    expect(JSON.stringify(result)).not.toContain(cornavin.id)
  })

  it('answers QuotaReached with the retry time when the guard refuses, without calling the provider', async () => {
    const ojpClient = serving({ [belAir.id]: belAirDepartures })
    const { service, guard } = serviceWith(ojpClient)
    readingObserved(guard, recordedAt, { quotaRemaining: 100, quotaResetAt: recordedAt + 30 * minute })

    expect(await service.departuresAt([belAir], [])).toEqual({
      outcome: DeparturesOutcome.QuotaReached,
      retryAfterSeconds: 30 * 60,
    })
    expect(ojpClient.calls).toEqual([])
  })

  it('pauses the calls after a provider refusal and answers QuotaReached', async () => {
    const stopDepartures = vi.fn<OjpClient['stopDepartures']>(() =>
      Promise.resolve({
        outcome: OjpCallOutcome.Failed,
        code: ApiErrorCode.QuotaReached,
        detail: 'HTTP 429',
        quota: { rateLimitRemaining: 0 },
      }),
    )
    const { service } = serviceWith({ stopDepartures })

    expect(await service.departuresAt([belAir], [])).toEqual({
      outcome: DeparturesOutcome.QuotaReached,
      retryAfterSeconds: 60,
    })
    await service.departuresAt([cornavin], [])
    expect(stopDepartures).toHaveBeenCalledTimes(1)
  })

  it('pauses one minute, not sixty, when the six first pages of a board are refused together (005 R2)', async () => {
    const refusing = { value: false }
    const stopDepartures = vi.fn<OjpClient['stopDepartures']>(() =>
      Promise.resolve(
        refusing.value
          ? {
              outcome: OjpCallOutcome.Failed,
              code: ApiErrorCode.QuotaReached,
              detail: 'HTTP 429',
              quota: { rateLimitRemaining: 0 },
            }
          : pageOf([]),
      ),
    )
    let now = recordedAt
    const { service, guard } = serviceWith({ stopDepartures }, () => now)
    await service.departuresAt([belAir], [])
    refusing.value = true
    now += minute

    expect(await service.departuresAt(stopsNamed(6), [])).toEqual({
      outcome: DeparturesOutcome.QuotaReached,
      retryAfterSeconds: 60,
    })
    expect(stopDepartures).toHaveBeenCalledTimes(7)
    expect(guard.peek(now + 59_000).outcome).toBe(GuardOutcome.Refused)
    expect(guard.peek(now + minute).outcome).toBe(GuardOutcome.Allowed)
  })

  it('keeps the pause step when the probe after a pause gets no answer (review A, owner decision of 2026-11-19)', async () => {
    const answers: OjpCallResult[] = [
      pageOf([]),
      {
        outcome: OjpCallOutcome.Failed,
        code: ApiErrorCode.QuotaReached,
        detail: 'HTTP 429',
        quota: { rateLimitRemaining: 0 },
      },
      { outcome: OjpCallOutcome.Failed, code: ApiErrorCode.ProviderUnavailable, detail: 'Timeout', quota: {} },
      {
        outcome: OjpCallOutcome.Failed,
        code: ApiErrorCode.QuotaReached,
        detail: 'HTTP 429',
        quota: { rateLimitRemaining: 0 },
      },
    ]
    const stopDepartures = vi.fn<OjpClient['stopDepartures']>(() => Promise.resolve(answers.shift() ?? pageOf([])))
    let now = recordedAt
    const { service } = serviceWith({ stopDepartures }, () => now)
    const [opening = [], refused = [], probed = [], refusedAgain = []] = stopsNamed(4).map((stop) => [stop])

    await service.departuresAt(opening, [])
    await service.departuresAt(refused, [])
    now += minute
    expect((await service.departuresAt(probed, [])).outcome).toBe(DeparturesOutcome.ProviderUnavailable)

    expect(await service.departuresAt(refusedAgain, [])).toEqual({
      outcome: DeparturesOutcome.QuotaReached,
      retryAfterSeconds: 300,
    })
  })

  it('prefers QuotaReached, which carries a retry time, when stops fail in both ways', async () => {
    const [opening] = stopsNamed(1)
    const ojpClient: OjpClient = {
      stopDepartures: ({ stop }) =>
        Promise.resolve(
          stop.id === opening?.id
            ? pageOf([])
            : {
                outcome: OjpCallOutcome.Failed,
                code: stop.id === belAir.id ? ApiErrorCode.QuotaReached : ApiErrorCode.ProviderUnavailable,
                detail: 'failed',
                quota: {},
              },
        ),
    }
    const { service } = serviceWith(ojpClient)
    await service.departuresAt(stopsNamed(1), [])
    expect((await service.departuresAt([cornavin, belAir], [])).outcome).toBe(DeparturesOutcome.QuotaReached)
  })

  it('feeds the provider quota headers to the guard', async () => {
    const { service, guard } = serviceWith(serving({ [belAir.id]: belAirDepartures }))
    await service.departuresAt([belAir], [])
    expect(guard.budget(recordedAt)).toMatchObject({ callsInLastMinute: 1, quotaRemaining: 19_000 })
  })
})

describe('departures service cache (FR-029, research R8)', () => {
  it('serves a second request within 20 s from the cache, filtered again at its own time', async () => {
    let now = recordedAt
    const ojpClient = serving({ [belAir.id]: [departureAt(recordedAt - 4 * minute - 50_000)] })
    const { service } = serviceWith(ojpClient, () => now)

    expect(departuresOf(await service.departuresAt([belAir], []))).toHaveLength(1)
    now += 15_000
    expect(departuresOf(await service.departuresAt([belAir], []))).toHaveLength(0)
    expect(ojpClient.calls).toEqual([belAir.id])
  })

  it('shares one provider call per stop between concurrent requests', async () => {
    const ojpClient = serving({ [belAir.id]: belAirDepartures })
    const { service } = serviceWith(ojpClient)
    await Promise.all([service.departuresAt([belAir], []), service.departuresAt([belAir], [TransportMode.Bus])])
    expect(ojpClient.calls).toEqual([belAir.id])
  })

  it('does not keep a failure, so the next request calls the provider again', async () => {
    const stopDepartures = vi
      .fn<OjpClient['stopDepartures']>()
      .mockResolvedValueOnce({
        outcome: OjpCallOutcome.Failed,
        code: ApiErrorCode.ProviderUnavailable,
        detail: 'timeout',
        quota: {},
      })
      .mockResolvedValue({
        outcome: OjpCallOutcome.Departures,
        departures: [],
        coverage: { resultCount: 0 },
        quota: {},
      })
    const { service } = serviceWith({ stopDepartures })

    await service.departuresAt([belAir], [])
    expect((await service.departuresAt([belAir], [])).outcome).toBe(DeparturesOutcome.Departures)
    expect(stopDepartures).toHaveBeenCalledTimes(2)
  })

  it('answers from the cache even while the guard refuses new calls', async () => {
    const ojpClient = serving({ [belAir.id]: belAirDepartures })
    const { service, guard } = serviceWith(ojpClient)
    await service.departuresAt([belAir], [])
    readingObserved(guard, recordedAt, { quotaRemaining: 0, quotaResetAt: recordedAt + minute })

    expect((await service.departuresAt([belAir], [])).outcome).toBe(DeparturesOutcome.Departures)
  })

  it('answers an empty list of stops without calling the provider', async () => {
    const stopDepartures = vi.fn<OjpClient['stopDepartures']>()
    const { service } = serviceWith({ stopDepartures })
    expect(departuresOf(await service.departuresAt([], []))).toEqual([])
    expect(stopDepartures).not.toHaveBeenCalled()
  })
})

describe('departures service line colours (FR-011a)', () => {
  const tpgColours = new Map([
    ['12', '#F5A300'],
    ['10', '#006E3D'],
  ])
  const colourSource = {
    colourOf: (operatorId: string | undefined, lineCode: string) =>
      operatorId === 'ojp:881' ? tpgColours.get(lineCode) : undefined,
  }

  function colouredService(ojpClient: OjpClient, lineColours = colourSource) {
    return createDeparturesService({ ojpClient, guard: createQuotaGuard(), now: () => recordedAt, lineColours })
  }

  it('gives the TPG departures of the recorded Bel-Air board their line colour, and no other one', async () => {
    const service = colouredService(serving({ [belAir.id]: belAirDepartures }))
    const departures = departuresOf(await service.departuresAt([belAir], []))

    const tram12 = departures.filter(({ lineCode, operatorId }) => lineCode === '12' && operatorId === 'ojp:881')
    expect(tram12.length).toBeGreaterThan(0)
    for (const departure of tram12) {
      expect(departure.lineColour).toBe('#F5A300')
    }

    for (const departure of departures) {
      expect(departure.lineColour).toBe(
        departure.operatorId === 'ojp:881' ? tpgColours.get(departure.lineCode) : undefined,
      )
    }

    expect(departures.filter(({ lineColour }) => lineColour === undefined).length).toBeGreaterThan(0)
  })

  it('leaves a line of another operator uncoloured, even with a TPG line code', async () => {
    const other = { ...departureAt(recordedAt + 5 * minute), lineCode: '12', operatorId: 'ojp:11' }
    const service = colouredService(serving({ [belAir.id]: [other] }))
    const [departure] = departuresOf(await service.departuresAt([belAir], []))
    expect(departure).toEqual(other)
  })

  it('sends no colour without a colour source', async () => {
    const { service } = serviceWith(serving({ [belAir.id]: belAirDepartures }))
    const departures = departuresOf(await service.departuresAt([belAir], []))
    expect(departures.some((departure) => Object.hasOwn(departure, 'lineColour'))).toBe(false)
  })

  it('looks the colours up at each answer, so cached departures take a table loaded later', async () => {
    let loaded = false
    const lateSource = {
      colourOf: (operatorId: string | undefined, lineCode: string) =>
        loaded ? colourSource.colourOf(operatorId, lineCode) : undefined,
    }
    const ojpClient = serving({ [belAir.id]: belAirDepartures })
    const service = colouredService(ojpClient, lateSource)

    const before = departuresOf(await service.departuresAt([belAir], []))
    loaded = true
    const after = departuresOf(await service.departuresAt([belAir], []))
    expect(ojpClient.calls).toEqual([belAir.id])
    expect(before.some(({ lineColour }) => lineColour !== undefined)).toBe(false)
    expect(after.some(({ lineColour }) => lineColour === '#F5A300')).toBe(true)
  })
})

describe('departures service counts (004 data-model "Totals", FR-028a)', () => {
  const refusal: OjpCallResult = {
    outcome: OjpCallOutcome.Failed,
    code: ApiErrorCode.QuotaReached,
    detail: 'HTTP 429',
    quota: { rateLimitRemaining: 0 },
  }

  it('counts one ProviderRequestsSent per request that leaves, and nothing else', async () => {
    const totals = recordingTotals()
    const { service } = serviceWith(serving({ [belAir.id]: belAirDepartures }), () => recordedAt, totals)

    await service.departuresAt([belAir, cornavin], [])

    expect(totals.counted).toEqual([TotalKind.ProviderRequestsSent, TotalKind.ProviderRequestsSent])
  })

  it('counts ProviderRefusals, and sends and counts nothing more, when the guard refuses', async () => {
    const totals = recordingTotals()
    const ojpClient = serving({ [belAir.id]: belAirDepartures })
    const { service, guard } = serviceWith(ojpClient, () => recordedAt, totals)
    readingObserved(guard, recordedAt, { quotaRemaining: 100, quotaResetAt: recordedAt + 30 * minute })

    await service.departuresAt([belAir], [])

    expect(totals.counted).toEqual([TotalKind.ProviderRefusals])
    expect(ojpClient.calls).toEqual([])
  })

  it('counts the request sent and a ProviderRefusals when the provider answers a refusal', async () => {
    const totals = recordingTotals()
    const { service } = serviceWith({ stopDepartures: () => Promise.resolve(refusal) }, () => recordedAt, totals)

    await service.departuresAt([belAir], [])

    expect(totals.counted).toEqual([TotalKind.ProviderRequestsSent, TotalKind.ProviderRefusals])
  })

  it('counts no refusal when the provider fails another way', async () => {
    const totals = recordingTotals()
    const failing: OjpClient = {
      stopDepartures: () =>
        Promise.resolve({
          outcome: OjpCallOutcome.Failed,
          code: ApiErrorCode.ProviderUnavailable,
          detail: 'x',
          quota: {},
        }),
    }
    const { service } = serviceWith(failing, () => recordedAt, totals)

    await service.departuresAt([belAir], [])

    expect(totals.counted).toEqual([TotalKind.ProviderRequestsSent])
  })

  it('counts StopsFromKeptCopy for a stop answered from the 20-second copy', async () => {
    const totals = recordingTotals()
    const { service } = serviceWith(serving({ [belAir.id]: belAirDepartures }), () => recordedAt, totals)

    await service.departuresAt([belAir], [])
    await service.departuresAt([belAir, cornavin], [])

    expect(totals.countOf(TotalKind.StopsFromKeptCopy)).toBe(1)
    expect(totals.countOf(TotalKind.ProviderRequestsSent)).toBe(2)
  })

  it('counts StopsFromKeptCopy for a stop answered by a request already in flight that answered with departures', async () => {
    const totals = recordingTotals()
    const { service } = serviceWith(serving({ [belAir.id]: belAirDepartures }), () => recordedAt, totals)

    await Promise.all([service.departuresAt([belAir], []), service.departuresAt([belAir], [])])

    expect(totals.countOf(TotalKind.StopsFromKeptCopy)).toBe(1)
    expect(totals.countOf(TotalKind.ProviderRequestsSent)).toBe(1)
  })

  it('counts no StopsFromKeptCopy when the shared request was refused', async () => {
    const totals = recordingTotals()
    const { service } = serviceWith({ stopDepartures: () => Promise.resolve(refusal) }, () => recordedAt, totals)

    await Promise.all([service.departuresAt([belAir], []), service.departuresAt([belAir], [])])

    expect(totals.countOf(TotalKind.StopsFromKeptCopy)).toBe(0)
    expect(totals.counted).toEqual([TotalKind.ProviderRequestsSent, TotalKind.ProviderRefusals])
  })
})
