import { ApiErrorCode, type Departure } from '@nearby-departures/core'
import { type OjpCallResult, OjpCallOutcome, type OjpClient, type StopEventPage } from '@nearby-departures/ojp'
import { describe, expect, it } from 'vitest'
import { DeparturesOutcome } from '../src/departures/departures-service.ts'
import {
  recordedAt,
  belAir,
  cornavin,
  minute,
  quota,
  pageOf,
  departuresOf,
  serviceWith,
  departureAt,
} from './support/departures.ts'
import { TotalKind } from '../src/totals/totals.ts'
import { recordingTotals } from './support/totals.ts'

describe('departures service pages (research R7, amended 2026-11-28: 80, then 170 only when needed)', () => {
  function everyTwentySecondsFrom(start: number, count: number): Departure[] {
    return Array.from({ length: count }, (_, index) => departureAt(start + index * 20_000))
  }

  function pagedClient(pages: OjpCallResult[]): OjpClient & { pages: StopEventPage[] } {
    const asked: StopEventPage[] = []
    return {
      pages: asked,
      stopDepartures: ({ page }) => {
        asked.push(page)
        return Promise.resolve(pages[asked.length - 1] ?? pageOf([]))
      },
    }
  }

  const fullFirstPage = everyTwentySecondsFrom(recordedAt - 5 * minute, 80)
  const latestOfFirstPage = Date.parse(fullFirstPage.at(-1)?.timetabledAt ?? '')

  it('makes one call for a quiet stop, whose first page is not full', async () => {
    const client = pagedClient([pageOf(everyTwentySecondsFrom(recordedAt, 30))])
    const { service } = serviceWith(client)
    await service.departuresAt([belAir], [])

    expect(client.pages).toEqual([{ departuresFrom: recordedAt - 5 * minute, numberOfResults: 80 }])
  })

  it('asks the rest of the hour from a minute before the latest time of a full first page, without duplicates', async () => {
    const secondPage = everyTwentySecondsFrom(latestOfFirstPage - minute, 44)
    const client = pagedClient([pageOf(fullFirstPage), pageOf(secondPage)])
    const { service } = serviceWith(client)
    const departures = departuresOf(await service.departuresAt([belAir], []))

    expect(client.pages).toEqual([
      { departuresFrom: recordedAt - 5 * minute, numberOfResults: 80 },
      { departuresFrom: latestOfFirstPage - minute, numberOfResults: 170 },
    ])
    expect(departures).toHaveLength(120)
    expect(new Set(departures.map((departure) => departure.tripId)).size).toBe(120)
  })

  it('keeps the first page alone when it took more than 2 s, so the board stays within the device deadline', async () => {
    const firstPageFromNow = everyTwentySecondsFrom(recordedAt, 80)
    const client = pagedClient([pageOf(firstPageFromNow), pageOf(everyTwentySecondsFrom(recordedAt + 30 * minute, 40))])
    const answeredAfter = [0, 2001]
    const { service } = serviceWith(client, () => recordedAt + (answeredAfter[client.pages.length] ?? 2001))
    const departures = departuresOf(await service.departuresAt([belAir], []))

    expect(client.pages).toHaveLength(1)
    expect(departures).toHaveLength(80)
  })

  it('still asks the second page when the first one took 2 s', async () => {
    const client = pagedClient([pageOf(fullFirstPage), pageOf([])])
    const answeredAfter = [0, 2000]
    const { service } = serviceWith(client, () => recordedAt + (answeredAfter[client.pages.length] ?? 2000))
    await service.departuresAt([belAir], [])

    expect(client.pages).toHaveLength(2)
  })

  it('makes one call when a full first page already reaches the end of the hour', async () => {
    const client = pagedClient([pageOf(everyTwentySecondsFrom(recordedAt + 50 * minute, 80))])
    const { service } = serviceWith(client)
    await service.departuresAt([belAir], [])

    expect(client.pages).toHaveLength(1)
  })

  it('counts a second page as a second ProviderRequestsSent (004 data-model "Totals")', async () => {
    const totals = recordingTotals()
    const { service } = serviceWith(pagedClient([pageOf(fullFirstPage), pageOf([])]), () => recordedAt, totals)

    await service.departuresAt([belAir], [])

    expect(totals.counted).toEqual([TotalKind.ProviderRequestsSent, TotalKind.ProviderRequestsSent])
  })

  it('counts a ProviderRefusals, and no second request, when the guard refuses the second page', async () => {
    const totals = recordingTotals()
    const client = pagedClient([pageOf(fullFirstPage), pageOf(everyTwentySecondsFrom(latestOfFirstPage + 20_000, 40))])
    const { guard, service } = serviceWith(client, () => recordedAt, totals)
    for (let used = 0; used < 39; used += 1) {
      guard.tryAcquire(recordedAt)
    }

    await service.departuresAt([belAir], [])

    expect(totals.counted).toEqual([TotalKind.ProviderRequestsSent, TotalKind.ProviderRefusals])
  })

  it('counts each page against the quota guard', async () => {
    const client = pagedClient([pageOf(fullFirstPage), pageOf([])])
    const { guard, service } = serviceWith(client)
    await service.departuresAt([belAir], [])

    expect(guard.budget(recordedAt).callsInLastMinute).toBe(2)
  })

  it('keeps the first page when the provider fails on the second', async () => {
    const failure: OjpCallResult = {
      outcome: OjpCallOutcome.Failed,
      code: ApiErrorCode.ProviderUnavailable,
      detail: 'HTTP 502',
      quota,
    }
    const { service } = serviceWith(pagedClient([pageOf(fullFirstPage), failure]))

    expect(departuresOf(await service.departuresAt([belAir], []))).toHaveLength(80)
  })

  it('keeps the first page when the provider refuses the second, and pauses the next calls', async () => {
    const refusal: OjpCallResult = {
      outcome: OjpCallOutcome.Failed,
      code: ApiErrorCode.QuotaReached,
      detail: 'HTTP 429',
      quota: {},
    }
    const client = pagedClient([pageOf(fullFirstPage), refusal])
    const { service } = serviceWith(client)

    expect(departuresOf(await service.departuresAt([belAir], []))).toHaveLength(80)
    expect(await service.departuresAt([cornavin], [])).toMatchObject({ outcome: DeparturesOutcome.QuotaReached })
    expect(client.pages).toHaveLength(2)
  })

  it('keeps the first page, without asking, when the guard refuses the second', async () => {
    const client = pagedClient([pageOf(fullFirstPage), pageOf(everyTwentySecondsFrom(latestOfFirstPage + 20_000, 40))])
    const { guard, service } = serviceWith(client)
    for (let used = 0; used < 39; used += 1) {
      guard.tryAcquire(recordedAt)
    }

    expect(departuresOf(await service.departuresAt([belAir], []))).toHaveLength(80)
    expect(client.pages).toHaveLength(1)
  })

  it('shares both pages with a concurrent request for the same stop', async () => {
    const client = pagedClient([pageOf(fullFirstPage), pageOf(everyTwentySecondsFrom(latestOfFirstPage + 20_000, 40))])
    const { service } = serviceWith(client)
    const [first, second] = await Promise.all([service.departuresAt([belAir], []), service.departuresAt([belAir], [])])

    expect(client.pages).toHaveLength(2)
    expect(departuresOf(first)).toEqual(departuresOf(second))
  })
})

describe('which stops the answer covers to the end of the hour (owner decision of 2026-12-01, Review E)', () => {
  function everyTwentySecondsFrom(start: number, count: number): Departure[] {
    return Array.from({ length: count }, (_, index) => departureAt(start + index * 20_000))
  }

  function pagedClient(pages: OjpCallResult[]): OjpClient {
    let asked = 0

    return {
      stopDepartures: () => {
        asked += 1

        return Promise.resolve(pages[asked - 1] ?? pageOf([]))
      },
    }
  }

  async function partialStopIdsOf(pages: OjpCallResult[], now: () => number = () => recordedAt): Promise<string[]> {
    const { service } = serviceWith(pagedClient(pages), now)
    const result = await service.departuresAt([belAir], [])

    return result.outcome === DeparturesOutcome.Departures ? result.partialStopIds : ['not answered']
  }

  const fullFirstPage = everyTwentySecondsFrom(recordedAt - 5 * minute, 80)
  const latestOfFirstPage = Date.parse(fullFirstPage.at(-1)?.timetabledAt ?? '')

  it('covers the hour at a quiet stop, whose first page is not full', async () => {
    await expect(partialStopIdsOf([pageOf(everyTwentySecondsFrom(recordedAt, 30))])).resolves.toEqual([])
  })

  it('covers the hour when the second page is not full, or reaches the end of the hour', async () => {
    await expect(
      partialStopIdsOf([pageOf(fullFirstPage), pageOf(everyTwentySecondsFrom(latestOfFirstPage - minute, 44))]),
    ).resolves.toEqual([])
    await expect(
      partialStopIdsOf([pageOf(fullFirstPage), pageOf(everyTwentySecondsFrom(recordedAt + 10 * minute, 170))]),
    ).resolves.toEqual([])
  })

  it('covers the hour when a full first page already reaches its end', async () => {
    await expect(partialStopIdsOf([pageOf(everyTwentySecondsFrom(recordedAt + 50 * minute, 80))])).resolves.toEqual([])
  })

  it('does not cover the hour when a full second page stops before its end', async () => {
    const busyHour = Array.from({ length: 170 }, (_, index) => departureAt(latestOfFirstPage - minute + index * 5000))

    await expect(partialStopIdsOf([pageOf(fullFirstPage), pageOf(busyHour)])).resolves.toEqual([belAir.id])
  })

  it('does not cover the hour when the second page fails', async () => {
    const failure: OjpCallResult = {
      outcome: OjpCallOutcome.Failed,
      code: ApiErrorCode.ProviderUnavailable,
      detail: 'HTTP 502',
      quota,
    }

    await expect(partialStopIdsOf([pageOf(fullFirstPage), failure])).resolves.toEqual([belAir.id])
  })

  it('does not cover the hour when a slow first page keeps the second from being asked', async () => {
    let calls = 0
    const answeredAfter = [0, 2001]

    await expect(
      partialStopIdsOf([pageOf(everyTwentySecondsFrom(recordedAt, 80))], () => {
        calls += 1

        return recordedAt + (answeredAfter[Math.min(calls - 1, 1)] ?? 2001)
      }),
    ).resolves.toEqual([belAir.id])
  })
})
