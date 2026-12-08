import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import Fastify, { type FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import { createAccessListSource } from '../src/accesses/accesses-file.ts'
import { buildApp } from '../src/app.ts'
import type { DeparturesService } from '../src/departures/departures-service.ts'
import type { TileRelay } from '../src/map/tile-relay.ts'
import { v1Routes } from '../src/routes/v1-routes.ts'
import { annaAccess, annaToken, benToken, replaceFile, sha256Of, writeAccesses } from './support/accesses.ts'
import { fixedServerRun } from './support/server-run.ts'
import { recordingTotals } from './support/totals.ts'

const sharedToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const endedToken = 'E'.repeat(43)
const stopIndex = { current: () => undefined }

function neverAsked() {
  return vi.fn(() => {
    throw new Error('Asked by the check route')
  })
}

let dataDirectory: string
let app: FastifyInstance
let totals: ReturnType<typeof recordingTotals>
let departuresAt: Mock<DeparturesService['departuresAt']>
let tile: Mock<TileRelay['tile']>

beforeEach(async () => {
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-access-check-'))
  writeAccesses(dataDirectory, [
    annaAccess,
    { id: 2, fingerprint: sha256Of(endedToken), createdOn: '2026-12-01', endsOn: '2026-12-02' },
  ])
  totals = recordingTotals()
  departuresAt = neverAsked()
  tile = neverAsked()
  app = await buildApp({
    accessToken: sharedToken,
    ...fixedServerRun,
    accesses: createAccessListSource({ dataDirectory, onProblem: () => undefined }),
    now: () => Date.parse('2026-12-10T12:00:00+01:00'),
    stopIndex,
    v1Routes: v1Routes({ stopIndex, departures: { departuresAt }, tileRelay: { tile }, totals }),
    logStream: new Writable({
      write: (_chunk, _encoding, done) => {
        done()
      },
    }),
  })
})

afterEach(async () => {
  await app.close()
  await rm(dataDirectory, { recursive: true, force: true })
})

async function check(token?: string) {
  const response = await app.inject({
    method: 'GET',
    url: '/v1/access',
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
  })
  const headers = Object.fromEntries(Object.entries(response.headers).filter(([name]) => name !== 'date'))

  return { statusCode: response.statusCode, headers, body: response.body }
}

describe('GET /v1/access (006 contracts/access-check.md)', () => {
  it('answers 204 without a body, never kept by a cache, the same for the shared token and an active access', async () => {
    const shared = await check(sharedToken)

    expect(shared).toMatchObject({ statusCode: 204, body: '', headers: { 'cache-control': 'no-store' } })
    expect(await check(annaToken)).toEqual(shared)
  })

  it('refuses every other token the same way, never kept by a cache', async () => {
    const unknown = await check(benToken)
    expect(unknown).toMatchObject({ statusCode: 401, headers: { 'cache-control': 'no-store' } })

    for (const token of [undefined, endedToken, 'short', annaAccess.fingerprint]) {
      expect(await check(token)).toEqual(unknown)
    }

    replaceFile(dataDirectory, '{')
    expect(await check(annaToken)).toEqual(unknown)
  })

  it('asks no provider and no map piece, and counts nothing', async () => {
    await check(sharedToken)
    await check(annaToken)
    await check(benToken)

    expect(departuresAt).not.toHaveBeenCalled()
    expect(tile).not.toHaveBeenCalled()
    expect(totals.counted).toEqual([])
  })
})

describe('the routes under /v1 (006 FR-059: no account, no administration route)', () => {
  it('are the known ones and the check', async () => {
    const routes: string[] = []
    const inventory = Fastify()
    inventory.addHook('onRoute', ({ method, url }) => {
      routes.push(`${String(method)} ${url}`)
    })
    await inventory.register(v1Routes({ stopIndex, departures: { departuresAt }, tileRelay: { tile }, totals }), {
      prefix: '/v1',
    })
    await inventory.ready()
    await inventory.close()

    expect(routes.filter((route) => !route.startsWith('HEAD ')).toSorted()).toEqual([
      'GET /v1/access',
      'GET /v1/map/tiles/:z/:x/:y',
      'GET /v1/stops/:stopId/departures',
      'POST /v1/map-stops',
      'POST /v1/nearby',
      'POST /v1/stops/search',
    ])
  })
})
