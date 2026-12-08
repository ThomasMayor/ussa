import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { apiErrorBodySchema, ApiErrorCode } from '@nearby-departures/core'
import Fastify, { type FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { accessesFileName, createAccessListSource } from '../src/accesses/accesses-file.ts'
import { buildApp } from '../src/app.ts'
import { type AcceptedAccess, accessGuard, isAuthorised } from '../src/auth.ts'
import { annaAccess, annaToken, benAccess, benToken, replaceFile, sha256Of, writeAccesses } from './support/accesses.ts'
import { fixedServerRun } from './support/server-run.ts'

const sharedToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const now = Date.parse('2026-12-10T12:00:00+01:00')

let dataDirectory: string
let problems: string[]

beforeEach(async () => {
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-auth-'))
  problems = []
})

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true })
})

function withoutSharedToken(): AcceptedAccess {
  return {
    accesses: createAccessListSource({
      dataDirectory,
      onProblem: (problem) => {
        problems.push(problem)
      },
    }),
    now: () => now,
  }
}

function accepted(): AcceptedAccess {
  return { sharedToken, ...withoutSharedToken() }
}

describe('the shared token (001 FR-032, 006 FR-064)', () => {
  it('is accepted as a bearer token, the scheme in any case, without an accesses file', () => {
    expect(isAuthorised(`Bearer ${sharedToken}`, accepted())).toBe(true)
    expect(isAuthorised(`bearer ${sharedToken}`, accepted())).toBe(true)
  })

  it.each([
    undefined,
    '',
    'Bearer',
    'Bearer ',
    sharedToken,
    `Basic ${sharedToken}`,
    `Bearer ${sharedToken}x`,
    `Bearer ${sharedToken.slice(0, -1)}`,
    `Bearer  ${sharedToken}`,
    `Bearer ${sharedToken} `,
  ])('rejects the authorization header %j', (header) => {
    expect(isAuthorised(header, accepted())).toBe(false)
  })

  it('is accepted beside the accesses, and beside an unusable file', () => {
    writeAccesses(dataDirectory, [annaAccess])
    expect(isAuthorised(`Bearer ${sharedToken}`, accepted())).toBe(true)

    replaceFile(dataDirectory, '{')
    expect(isAuthorised(`Bearer ${sharedToken}`, accepted())).toBe(true)
  })

  it('is refused once it is no longer configured, whatever the file holds', () => {
    expect(isAuthorised(`Bearer ${sharedToken}`, withoutSharedToken())).toBe(false)

    writeAccesses(dataDirectory, [annaAccess])
    expect(isAuthorised(`Bearer ${sharedToken}`, withoutSharedToken())).toBe(false)

    replaceFile(dataDirectory, '{')
    expect(isAuthorised(`Bearer ${sharedToken}`, withoutSharedToken())).toBe(false)
    expect(isAuthorised('Bearer undefined', withoutSharedToken())).toBe(false)
  })
})

describe('the per-person accesses (006 FR-060 to FR-062)', () => {
  it.each([
    ['with the shared token configured', accepted],
    ['without it', withoutSharedToken],
  ])('accepts each active access, whatever its place in the list, %s', (_case, access) => {
    writeAccesses(dataDirectory, [annaAccess, benAccess])

    expect(isAuthorised(`Bearer ${annaToken}`, access())).toBe(true)
    expect(isAuthorised(`Bearer ${benToken}`, access())).toBe(true)
  })

  it('refuses an access from the request that follows its withdrawal or its renewal', () => {
    writeAccesses(dataDirectory, [annaAccess, benAccess])
    const access = accepted()
    expect(isAuthorised(`Bearer ${annaToken}`, access)).toBe(true)

    writeAccesses(dataDirectory, [{ ...annaAccess, fingerprint: sha256Of('a'.repeat(43)) }, benAccess])
    expect(isAuthorised(`Bearer ${annaToken}`, access)).toBe(false)

    writeAccesses(dataDirectory, [annaAccess])
    expect(isAuthorised(`Bearer ${annaToken}`, access)).toBe(true)
    expect(isAuthorised(`Bearer ${benToken}`, access)).toBe(false)
  })

  it('refuses an access after its end day only', () => {
    writeAccesses(dataDirectory, [
      { ...annaAccess, endsOn: '2026-12-09' },
      { ...benAccess, endsOn: '2026-12-10' },
    ])

    expect(isAuthorised(`Bearer ${annaToken}`, accepted())).toBe(false)
    expect(isAuthorised(`Bearer ${benToken}`, accepted())).toBe(true)
  })

  it('refuses what the file itself holds: a fingerprint, an id or a label is no token (docs/debt.md D23)', () => {
    const label = 'a'.repeat(40)
    writeAccesses(dataDirectory, [{ ...annaAccess, label }])

    for (const held of [annaAccess.fingerprint, String(annaAccess.id), label, annaAccess.createdOn]) {
      expect(isAuthorised(`Bearer ${held}`, accepted())).toBe(false)
    }
  })

  it('refuses every per-person access while the file is unusable, and accepts them again once it is fixed', () => {
    writeAccesses(dataDirectory, [annaAccess])
    const access = accepted()
    expect(isAuthorised(`Bearer ${annaToken}`, access)).toBe(true)

    replaceFile(dataDirectory, JSON.stringify({ schemaVersion: 1, nextId: 1, accesses: [annaAccess] }))
    expect(isAuthorised(`Bearer ${annaToken}`, access)).toBe(false)
    expect(isAuthorised(`Bearer ${benToken}`, access)).toBe(false)
    expect(problems).toHaveLength(1)

    writeAccesses(dataDirectory, [annaAccess])
    expect(isAuthorised(`Bearer ${annaToken}`, access)).toBe(true)
  })
})

describe('accessGuard', () => {
  let app: FastifyInstance

  beforeEach(async () => {
    app = Fastify()
    await app.register(
      (scope) => {
        scope.addHook('onRequest', accessGuard(accepted()))
        scope.get('/protected', () => ({ ok: true }))
      },
      { prefix: '/v1' },
    )
    app.get('/open', () => ({ ok: true }))
    await app.ready()
  })

  afterEach(async () => {
    await app.close()
  })

  it('lets a request with the shared token or an access through', async () => {
    writeAccesses(dataDirectory, [annaAccess])

    for (const token of [sharedToken, annaToken]) {
      const response = await app.inject({
        method: 'GET',
        url: '/v1/protected',
        headers: { authorization: `Bearer ${token}` },
      })
      expect(response.statusCode).toBe(200)
    }
  })

  it.each([{}, { authorization: 'Bearer wrong-token-of-the-same-kind-0000000' }])(
    'answers 401 with the contract error body, never kept by a cache, to %j',
    async (headers) => {
      const response = await app.inject({ method: 'GET', url: '/v1/protected', headers })
      expect(response.statusCode).toBe(401)
      expect(response.headers['www-authenticate']).toBe('Bearer')
      expect(response.headers['cache-control']).toBe('no-store')
      expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.Unauthorized)
      expect(response.body).not.toContain(sharedToken)
    },
  )

  it('leaves routes outside the scope open', async () => {
    expect((await app.inject({ method: 'GET', url: '/open' })).statusCode).toBe(200)
  })
})

describe('nothing tells one access from another (006 FR-061, FR-062, constitution III)', () => {
  const endedToken = 'E'.repeat(43)
  const withdrawnToken = 'W'.repeat(43)
  const renewedToken = 'R'.repeat(43)
  const endedAccess = {
    id: 3,
    label: 'Chloé',
    fingerprint: sha256Of(endedToken),
    createdOn: '2026-12-01',
    endsOn: '2026-12-02',
  }
  const withdrawnAccess = { id: 4, label: 'Denis', fingerprint: sha256Of(withdrawnToken), createdOn: '2026-12-01' }
  const renewedAccess = { id: 5, label: 'Elsa', fingerprint: sha256Of(renewedToken), createdOn: '2026-12-01' }
  const loggedLineSchema = z.looseObject({ time: z.number(), responseTime: z.number(), reqId: z.string() })
  let app: FastifyInstance
  let logOutput: string

  beforeEach(async () => {
    logOutput = ''
    writeAccesses(dataDirectory, [annaAccess, benAccess, endedAccess, withdrawnAccess, renewedAccess])
    app = await buildApp({
      accessToken: sharedToken,
      ...fixedServerRun,
      accesses: accepted().accesses,
      now: () => now,
      stopIndex: { current: () => undefined },
      v1Routes: (v1, _options, done) => {
        v1.get('/ok', () => ({ ok: true }))
        done()
      },
      logStream: new Writable({
        write(chunk: Buffer, _encoding, done) {
          logOutput += chunk.toString()
          done()
        },
      }),
    })
    logOutput = ''
  })

  afterEach(async () => {
    await app.close()
  })

  async function answerTo(token: string) {
    logOutput = ''
    const response = await app.inject({ method: 'GET', url: '/v1/ok', headers: { authorization: `Bearer ${token}` } })
    const headers = Object.fromEntries(Object.entries(response.headers).filter(([name]) => name !== 'date'))
    const lines = logOutput
      .trim()
      .split('\n')
      .map((line) => ({ ...loggedLineSchema.parse(JSON.parse(line)), time: 0, responseTime: 0, reqId: '' }))

    return { statusCode: response.statusCode, headers, body: response.body, lines }
  }

  it('answers and logs the same for the shared token and for each access', async () => {
    const answers = [await answerTo(sharedToken), await answerTo(annaToken), await answerTo(benToken)]

    expect(answers[0]?.statusCode).toBe(200)
    expect(answers[0]?.lines).toHaveLength(1)
    expect(answers[1]).toEqual(answers[0])
    expect(answers[2]).toEqual(answers[0])
  })

  it('refuses the same way an unknown, withdrawn, renewed, ended or malformed token', async () => {
    expect((await answerTo(withdrawnToken)).statusCode).toBe(200)
    expect((await answerTo(renewedToken)).statusCode).toBe(200)
    writeAccesses(dataDirectory, [
      annaAccess,
      benAccess,
      endedAccess,
      { ...renewedAccess, fingerprint: sha256Of('N'.repeat(43)) },
    ])
    const answers = []
    for (const token of [
      'U'.repeat(43),
      withdrawnToken,
      renewedToken,
      endedToken,
      'short',
      annaAccess.fingerprint,
      '~'.repeat(500),
    ]) {
      answers.push(await answerTo(token))
    }

    expect(answers[0]?.statusCode).toBe(401)
    expect(answers[0]?.lines).toHaveLength(1)
    for (const answer of answers) {
      expect(answer).toEqual(answers[0])
    }
  })

  it('logs no token, fingerprint or label, and leaves the file as it was', async () => {
    const path = join(dataDirectory, accessesFileName)
    const [contentBefore, statBefore] = [await readFile(path, 'utf8'), await stat(path)]
    let logged = ''

    for (const token of [sharedToken, annaToken, benToken, endedToken, withdrawnToken]) {
      await answerTo(token)
      logged += logOutput
    }

    for (const secret of [
      sharedToken,
      ...[annaToken, benToken, endedToken, withdrawnToken].flatMap((token) => [token, sha256Of(token)]),
      'Anna',
      'Ben',
      'Chloé',
      'Denis',
      'Elsa',
    ]) {
      expect(logged).not.toContain(secret)
    }

    const statAfter = await stat(path)
    expect(await readFile(path, 'utf8')).toBe(contentBefore)
    expect([statAfter.ino, statAfter.mtimeMs, statAfter.ctimeMs]).toEqual([
      statBefore.ino,
      statBefore.mtimeMs,
      statBefore.ctimeMs,
    ])
  })
})
