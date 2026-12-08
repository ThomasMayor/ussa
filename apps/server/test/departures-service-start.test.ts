import { ApiErrorCode } from '@nearby-departures/core'
import { type OjpCallResult, OjpCallOutcome, type OjpClient } from '@nearby-departures/ojp'
import { describe, expect, it } from 'vitest'
import { createDeparturesService, DeparturesOutcome } from '../src/departures/departures-service.ts'
import { createQuotaGuard } from '../src/departures/quota-guard.ts'
import { minute, pageOf, recordedAt, stopsNamed } from './support/departures.ts'

interface HeldCall {
  stopId: string
  answer(result: OjpCallResult): void
}

function heldClient(): OjpClient & { held: HeldCall[]; asked: string[] } {
  const held: HeldCall[] = []
  const asked: string[] = []

  return {
    held,
    asked,
    stopDepartures: ({ stop }) =>
      new Promise((resolve) => {
        asked.push(stop.id)
        held.push({ stopId: stop.id, answer: resolve })
      }),
  }
}

async function settled(): Promise<void> {
  for (let round = 0; round < 10; round += 1) {
    await Promise.resolve()
  }
}

const answeredWithoutHeaders: OjpCallResult = { ...pageOf([]), quota: {} }
const refused: OjpCallResult = {
  outcome: OjpCallOutcome.Failed,
  code: ApiErrorCode.QuotaReached,
  detail: 'HTTP 429',
  quota: { rateLimitRemaining: 0 },
}

function unavailable(detail: string): OjpCallResult {
  return { outcome: OjpCallOutcome.Failed, code: ApiErrorCode.ProviderUnavailable, detail, quota: {} }
}

function startedService(client: OjpClient, now: () => number = () => recordedAt, guard = createQuotaGuard()) {
  return createDeparturesService({ ojpClient: client, guard, now })
}

function answerAll(client: { held: HeldCall[] }, result: OjpCallResult): void {
  for (const call of client.held.splice(0)) {
    call.answer(result)
  }
}

describe('the prudent start, global to the server (005 research R3, owner at the plan approval)', () => {
  it('keeps one provider call in flight for the whole server until the first answer', async () => {
    const client = heldClient()
    const service = startedService(client)
    const [first, second] = [stopsNamed(6), stopsNamed(12).slice(6)]

    const boards = Promise.all([service.departuresAt(first, []), service.departuresAt(second, [])])
    await settled()
    expect(client.held.map((call) => call.stopId)).toEqual([first[0]?.id])

    answerAll(client, pageOf([]))
    await settled()
    expect(client.held).toHaveLength(11)
    answerAll(client, pageOf([]))

    expect((await boards).map((board) => board.outcome)).toEqual([
      DeparturesOutcome.Departures,
      DeparturesOutcome.Departures,
    ])
  })

  it('sends the first pages of a later board together', async () => {
    const client = heldClient()
    let now = recordedAt
    const service = startedService(client, () => now)
    const opening = service.departuresAt(stopsNamed(1), [])
    await settled()
    answerAll(client, pageOf([]))
    await opening

    now += minute
    const later = service.departuresAt(stopsNamed(7).slice(1), [])
    await settled()
    expect(client.held).toHaveLength(6)
    answerAll(client, pageOf([]))
    expect((await later).outcome).toBe(DeparturesOutcome.Departures)
  })

  it('ends the wait on an answer without quota headers', async () => {
    const client = heldClient()
    const service = startedService(client)
    const board = service.departuresAt(stopsNamed(3), [])
    await settled()

    answerAll(client, answeredWithoutHeaders)
    await settled()
    expect(client.held).toHaveLength(2)
    answerAll(client, answeredWithoutHeaders)
    expect((await board).outcome).toBe(DeparturesOutcome.Departures)
  })

  it.each([['Timeout'], ['TypeError'], ['HTTP 503'], ['InvalidXml: unreadable']])(
    'sends none of the waiting calls when the first call ends unavailable (%s), and the next call is alone again',
    async (detail) => {
      const client = heldClient()
      let now = recordedAt
      const service = startedService(client, () => now)
      const boards = Promise.all([
        service.departuresAt(stopsNamed(3), []),
        service.departuresAt(stopsNamed(6).slice(3), []),
      ])
      await settled()

      answerAll(client, unavailable(detail))
      expect((await boards).map((board) => board.outcome)).toEqual([
        DeparturesOutcome.ProviderUnavailable,
        DeparturesOutcome.ProviderUnavailable,
      ])
      expect(client.asked).toHaveLength(1)

      now += minute
      const next = service.departuresAt(stopsNamed(3), [])
      await settled()
      expect(client.held).toHaveLength(1)
      answerAll(client, pageOf([]))
      await settled()
      answerAll(client, pageOf([]))
      expect((await next).outcome).toBe(DeparturesOutcome.Departures)
    },
  )

  it('answers QuotaReached with the guard time for the calls that waited on a refused first call, without calling', async () => {
    const client = heldClient()
    const service = startedService(client)
    const boards = Promise.all([
      service.departuresAt(stopsNamed(3), []),
      service.departuresAt(stopsNamed(6).slice(3), []),
    ])
    await settled()

    answerAll(client, refused)
    expect(await boards).toEqual([
      { outcome: DeparturesOutcome.QuotaReached, retryAfterSeconds: 60 },
      { outcome: DeparturesOutcome.QuotaReached, retryAfterSeconds: 60 },
    ])
    expect(client.asked).toHaveLength(1)
  })

  it('refuses no board for having waited', async () => {
    const client = heldClient()
    const service = startedService(client)
    const boards = Promise.all([service.departuresAt(stopsNamed(6), []), service.departuresAt(stopsNamed(6), [])])
    await settled()

    answerAll(client, pageOf([]))
    await settled()
    answerAll(client, pageOf([]))
    expect((await boards).every((board) => board.outcome === DeparturesOutcome.Departures)).toBe(true)
  })

  it('refuses the calls during a pause restored from the file without starting the wait, then probes alone', async () => {
    const client = heldClient()
    let now = recordedAt
    const guard = createQuotaGuard({ restored: { pausedUntil: recordedAt + minute, step: 1 } })
    const service = startedService(client, () => now, guard)

    expect(await service.departuresAt(stopsNamed(3), [])).toEqual({
      outcome: DeparturesOutcome.QuotaReached,
      retryAfterSeconds: 60,
    })
    expect(client.asked).toHaveLength(0)

    now += minute
    const board = service.departuresAt(stopsNamed(3), [])
    await settled()
    expect(client.asked).toHaveLength(1)
    answerAll(client, pageOf([]))
    await settled()
    answerAll(client, pageOf([]))
    expect((await board).outcome).toBe(DeparturesOutcome.Departures)
  })

  it.each([
    ['an answer, then a time-out', [pageOf([]), unavailable('Timeout')]],
    ['a time-out, then an answer', [unavailable('Timeout'), pageOf([])]],
  ])(
    'never goes back to one call at a time once a provider answer came, the released calls ending with %s (review A)',
    async (_case, endings) => {
      const client = heldClient()
      let now = recordedAt
      const service = startedService(client, () => now)
      const opening = service.departuresAt(stopsNamed(3), [])
      await settled()
      answerAll(client, pageOf([]))
      await settled()
      const released = client.held.splice(0)
      for (const [index, call] of released.entries()) {
        const ending = endings[index]
        if (ending !== undefined) {
          call.answer(ending)
        }

        await settled()
      }

      await opening

      now += minute
      const later = service.departuresAt(stopsNamed(6).slice(3), [])
      await settled()
      expect(client.held).toHaveLength(3)
      answerAll(client, pageOf([]))
      expect((await later).outcome).toBe(DeparturesOutcome.Departures)
    },
  )

  it('frees the waiting calls when the first call throws, and lets the next call go alone again', async () => {
    const asked: string[] = []
    const failing: OjpClient = {
      stopDepartures: ({ stop }) => {
        asked.push(stop.id)
        return asked.length === 1 ? Promise.reject(new Error('client failure')) : Promise.resolve(pageOf([]))
      },
    }
    const service = startedService(failing)
    const opening = service.departuresAt(stopsNamed(3), [])
    const other = service.departuresAt(stopsNamed(6).slice(3), [])

    await expect(opening).rejects.toThrow('client failure')
    expect((await other).outcome).toBe(DeparturesOutcome.ProviderUnavailable)
    expect(asked).toHaveLength(1)
    expect((await service.departuresAt(stopsNamed(3), [])).outcome).toBe(DeparturesOutcome.Departures)
  })
})
