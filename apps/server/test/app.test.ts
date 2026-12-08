import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { gunzipSync, brotliDecompressSync } from 'node:zlib'
import { apiErrorBodySchema, ApiErrorCode, healthResponseSchema, TransportMode } from '@nearby-departures/core'
import type { FastifyInstance, FastifyPluginCallback } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { buildApp } from '../src/app.ts'
import type { StopIndex } from '../src/stop-index/stop-index.ts'
import { fixedServerRun } from './support/server-run.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const loadedAt = Date.parse('2026-11-19T04:00:12.120+01:00')
const loadedIndex: StopIndex = {
  stops: [
    {
      id: 'ch:1:sloid:87387',
      name: 'Genève, Bel-Air',
      latitude: 46.2047,
      longitude: 6.143,
      modes: [TransportMode.Bus],
    },
  ],
  normalisedNames: ['geneve bel air'],
  platformsByStopId: new Map(),
  atlasStopCount: 1,
  loadedAt,
}
const script = `console.log(${JSON.stringify('nearby departures '.repeat(300))})\n`

const authorised = { authorization: `Bearer ${accessToken}` }
const { version, startedAt, accesses } = fixedServerRun
const page = '<!doctype html><title>test</title>'

class FailureWithPosition extends Error {
  readonly position = { latitude: 46.2047, longitude: 6.143 }
}

const testRoutes: FastifyPluginCallback = (v1, _options, done) => {
  v1.post('/echo', (request) => ({ received: request.body }))
  v1.get('/failing', () => {
    throw new FailureWithPosition('Unexpected failure')
  })
  done()
}

let index: StopIndex | undefined
let webRoot: string
let app: FastifyInstance
let logOutput: string

beforeEach(async () => {
  index = loadedIndex
  logOutput = ''
  webRoot = await mkdtemp(join(tmpdir(), 'nearby-departures-web-'))
  await writeFile(join(webRoot, 'index.html'), page)
  await writeFile(join(webRoot, 'app.js'), script)
  await mkdir(join(webRoot, 'assets'))
  await writeFile(join(webRoot, 'assets', 'index-AbC123.js'), script)
  await mkdir(join(webRoot, 'v1'))
  await writeFile(join(webRoot, 'v1', 'file.txt'), 'must stay behind the token')
  app = await buildApp({
    accessToken,
    version,
    startedAt,
    accesses,
    stopIndex: { current: () => index },
    webRoot,
    v1Routes: testRoutes,
    logStream: new Writable({
      write(chunk: Buffer, _encoding, done) {
        logOutput += chunk.toString()
        done()
      },
    }),
  })
})

afterEach(async () => {
  await app.close()
  await rm(webRoot, { recursive: true, force: true })
})

describe('GET /health (contracts/http-api.md)', () => {
  it('reports a loaded index, without authentication', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' })
    expect(response.statusCode).toBe(200)
    expect(healthResponseSchema.parse(response.json())).toEqual({
      status: 'ok',
      version,
      startedAt: '2026-12-10T07:15:02.000Z',
      stopIndex: { loadedAt: '2026-11-19T03:00:12.120Z', stopCount: 1 },
    })
  })

  it('reports a failed refresh as degraded, with its time', async () => {
    index = { ...loadedIndex, lastRefreshFailedAt: Date.parse('2026-11-20T04:00:31.004+01:00') }
    const response = await app.inject({ method: 'GET', url: '/health' })
    expect(healthResponseSchema.parse(response.json())).toEqual({
      status: 'degraded',
      version,
      startedAt: '2026-12-10T07:15:02.000Z',
      stopIndex: {
        loadedAt: '2026-11-19T03:00:12.120Z',
        stopCount: 1,
        lastRefreshFailedAt: '2026-11-20T03:00:31.004Z',
      },
    })
  })

  it('reports degraded without an index before the first one is loaded', async () => {
    index = undefined
    const response = await app.inject({ method: 'GET', url: '/health' })
    expect(response.statusCode).toBe(200)
    expect(healthResponseSchema.parse(response.json())).toEqual({
      status: 'degraded',
      version,
      startedAt: '2026-12-10T07:15:02.000Z',
    })
  })

  it('carries no secret', async () => {
    expect((await app.inject({ method: 'GET', url: '/health' })).body).not.toContain(accessToken)
  })
})

describe('/v1/* access (FR-032)', () => {
  it('requires the access token', async () => {
    const response = await app.inject({ method: 'POST', url: '/v1/nearby', payload: {} })
    expect(response.statusCode).toBe(401)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.Unauthorized)
  })

  it('lets an authorised request through to the routes', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/nearby',
      payload: {},
      headers: { authorization: `Bearer ${accessToken}` },
    })
    expect(response.statusCode).toBe(404)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.InvalidRequest)
  })
})

describe('/v1/* access with a web app folder (contract: every /v1 route requires the token)', () => {
  it.each(['GET', 'HEAD'] as const)('asks for the token on an unknown %s path', async (method) => {
    expect((await app.inject({ method, url: '/v1/anything' })).statusCode).toBe(401)
  })

  it('never serves a web app file under /v1 without the token', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/file.txt' })
    expect(response.statusCode).toBe(401)
    expect(response.body).not.toContain('must stay behind the token')
  })

  it('answers an unknown /v1 path with the contract error body once authorised', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/file.txt', headers: authorised })
    expect(response.statusCode).toBe(404)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.InvalidRequest)
  })
})

describe('error bodies follow the contract (contracts/http-api.md, constitution IV)', () => {
  it('answers a malformed URL with InvalidRequest, without echoing it', async () => {
    const response = await app.inject({ method: 'GET', url: '/%E0%A4%A?latitude=46.2047' })
    expect(response.statusCode).toBe(400)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.InvalidRequest)
    expect(response.body).not.toContain('46.2047')
  })

  it('answers an unparseable JSON body with InvalidRequest', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/echo',
      headers: { ...authorised, 'content-type': 'application/json' },
      payload: '{"latitude": 46.2047,',
    })
    expect(response.statusCode).toBe(400)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.InvalidRequest)
    expect(response.body).not.toContain('46.2047')
  })

  it('answers an unsupported content type with InvalidRequest and its status', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/echo',
      headers: { ...authorised, 'content-type': 'application/xml' },
      payload: '<position/>',
    })
    expect(response.statusCode).toBe(415)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.InvalidRequest)
  })

  it('answers an unexpected failure with ServerError, without its message', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/failing', headers: authorised })
    expect(response.statusCode).toBe(500)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.ServerError)
    expect(response.body).not.toContain('Unexpected failure')
  })

  it('logs none of the coordinates, query strings or bodies of these requests', async () => {
    await app.inject({ method: 'GET', url: '/%E0%A4%A?latitude=46.2047' })
    await app.inject({
      method: 'POST',
      url: '/v1/echo?longitude=6.143',
      headers: { ...authorised, 'content-type': 'application/json' },
      payload: '{"latitude": 46.2047,',
    })
    await app.inject({ method: 'GET', url: '/v1/failing?latitude=46.2047', headers: authorised })
    await app.inject({ method: 'GET', url: '/v1/nearby?latitude=46.2047' })

    expect(logOutput).toContain('request completed')
    for (const forbidden of ['46.2', '6.14', 'latitude', 'longitude', '?']) {
      expect(logOutput).not.toContain(forbidden)
    }
  })
})

describe('static web app and compression', () => {
  it('serves the web app files', async () => {
    const served = await app.inject({ method: 'GET', url: '/' })
    expect(served.statusCode).toBe(200)
    expect(served.body).toContain('<title>test</title>')
    expect((await app.inject({ method: 'GET', url: '/app.js' })).body).toBe(script)
  })

  it('lets the browser keep the content-hashed assets for a year (SC-002)', async () => {
    const asset = await app.inject({ method: 'GET', url: '/assets/index-AbC123.js' })
    expect(asset.headers['cache-control']).toBe('public, max-age=31536000, immutable')
  })

  it('serves the map worker as a script, kept for a year, and the glyphs of a font whose name holds spaces (003 R2, R3)', async () => {
    await writeFile(join(webRoot, 'assets', 'maplibre-gl-worker-AbC123.mjs'), script)
    await mkdir(join(webRoot, 'map-glyphs', 'Noto Sans Regular'), { recursive: true })
    await writeFile(
      join(webRoot, 'map-glyphs', 'Noto Sans Regular', '0-255.pbf'),
      Buffer.from([0x0a, 0x02, 0x08, 0x01]),
    )

    const worker = await app.inject({ method: 'GET', url: '/assets/maplibre-gl-worker-AbC123.mjs' })
    const glyphs = await app.inject({ method: 'GET', url: '/map-glyphs/Noto%20Sans%20Regular/0-255.pbf' })

    expect(worker.statusCode).toBe(200)
    expect(worker.headers['content-type']).toMatch(/javascript/)
    expect(worker.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(glyphs.statusCode).toBe(200)
    expect(glyphs.rawPayload).toEqual(Buffer.from([0x0a, 0x02, 0x08, 0x01]))
  })

  it.each([
    ['br', (body: Buffer) => brotliDecompressSync(body).toString()],
    ['gzip', (body: Buffer) => gunzipSync(body).toString()],
  ])('compresses responses with %s', async (encoding, decompress) => {
    const response = await app.inject({ method: 'GET', url: '/app.js', headers: { 'accept-encoding': encoding } })
    expect(response.headers['content-encoding']).toBe(encoding)
    expect(decompress(response.rawPayload)).toBe(script)
  })

  it('answers an unknown path with the contract error body', async () => {
    const response = await app.inject({ method: 'GET', url: '/missing.js' })
    expect(response.statusCode).toBe(404)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.InvalidRequest)
  })

  it('starts without a web app folder', async () => {
    const withoutWebApp = await buildApp({
      accessToken,
      version,
      startedAt,
      accesses,
      stopIndex: { current: () => index },
      logStream: new Writable({
        write: (_chunk, _encoding, done) => {
          done()
        },
      }),
    })
    expect((await withoutWebApp.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200)
    await withoutWebApp.close()
  })
})

describe('headers on every answer (004 contracts/api.md, FR-008)', () => {
  const everyAnswer = {
    'x-robots-tag': 'noindex',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'strict-transport-security': 'max-age=31536000',
  }

  it.each([
    ['the health answer', { method: 'GET', url: '/health' }, 200],
    ['a refused /v1 request', { method: 'GET', url: '/v1/nearby' }, 401],
    ['a file of the app', { method: 'GET', url: '/app.js' }, 200],
    ['the page', { method: 'GET', url: '/' }, 200],
    ['an unknown path', { method: 'GET', url: '/missing.js' }, 404],
    ['a malformed address, answered outside any route', { method: 'GET', url: '/%E0%A4%A' }, 400],
    ['an unexpected failure', { method: 'GET', url: '/v1/failing', headers: authorised }, 500],
  ] as const)('sets them on %s', async (_answer, request, status) => {
    const response = await app.inject(request)

    expect(response.statusCode).toBe(status)
    expect(response.headers).toMatchObject(everyAnswer)
    expect(response.headers).not.toHaveProperty('server')
    expect(Object.keys(response.headers).filter((name) => /powered|version|generator/.test(name))).toEqual([])
    expect(JSON.stringify(response.headers)).not.toMatch(/fastify|node/i)
    expect(Object.values(response.headers)).not.toContain(version)
  })

  it('asks browsers to keep the address on HTTPS for a year, and nothing more', async () => {
    const hsts = (await app.inject({ method: 'GET', url: '/health' })).headers['strict-transport-security']

    expect(hsts).toBe('max-age=31536000')
    expect(String(hsts)).not.toMatch(/includeSubDomains|preload/i)
  })

  it('sets them, and answers through the route, on a request that arrives while the server closes', async () => {
    const reached = Promise.withResolvers<undefined>()
    const held = Promise.withResolvers<undefined>()
    const closingApp = await buildApp({
      accessToken,
      version,
      startedAt,
      accesses,
      stopIndex: { current: () => index },
      v1Routes: (v1, _options, done) => {
        v1.get('/held', async () => {
          reached.resolve(undefined)
          await held.promise

          return { held: true }
        })
        done()
      },
      logStream: new Writable({
        write(_chunk, _encoding, done) {
          done()
        },
      }),
    })
    await closingApp.listen({ port: 0, host: '127.0.0.1' })
    const { port } = z.object({ port: z.number() }).parse(closingApp.server.address())

    const socket = connect(port, '127.0.0.1')
    const socketClosed = once(socket, 'close')
    let received = ''
    socket.on('data', (chunk: Buffer) => {
      received += chunk.toString()
    })
    socket.write(`GET /v1/held HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer ${accessToken}\r\n\r\n`)
    await reached.promise
    const closing = closingApp.close()
    await vi.waitFor(() => {
      expect(closingApp.server.listening).toBe(false)
    })
    socket.write('GET /health HTTP/1.1\r\nHost: localhost\r\n\r\n')
    held.resolve(undefined)
    await closing
    await socketClosed

    const secondAnswer = received.slice(received.indexOf('HTTP/1.1', 1)).toLowerCase()

    expect(secondAnswer).toMatch(/^http\/1\.1 200/)
    for (const [name, value] of Object.entries(everyAnswer)) {
      expect(secondAnswer).toContain(`${name}: ${value.toLowerCase()}`)
    }
  })
})

describe('cache rules of the app files (004 contracts/api.md)', () => {
  beforeEach(async () => {
    await writeFile(join(webRoot, 'sw.js'), script)
    await writeFile(join(webRoot, 'workbox-5a2b9c1d.js'), script)
    await writeFile(join(webRoot, 'manifest.webmanifest'), '{"name":"test"}')
  })

  it.each(['/', '/index.html', '/sw.js', '/workbox-5a2b9c1d.js', '/manifest.webmanifest'])(
    'asks the browser to check %s again at each use',
    async (url) => {
      const response = await app.inject({ method: 'GET', url })

      expect(response.statusCode).toBe(200)
      expect(response.headers['cache-control']).toBe('no-cache')
    },
  )

  it.each([
    ['/assets/index-AbC123.js', 'public, max-age=31536000, immutable'],
    ['/app.js', 'public, max-age=0'],
  ])('keeps the rule of %s as it was', async (url, cacheControl) => {
    expect((await app.inject({ method: 'GET', url })).headers['cache-control']).toBe(cacheControl)
  })
})

describe('the page answered to a navigation (004 contracts/api.md, spec Edge Cases "an old link")', () => {
  const navigation = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' }

  it.each(['/favourites', '/stops/ch:1:sloid:87387', '/some/old/screen', '/missing.js'])(
    'answers the page, checked again at each use, to a navigation to %s',
    async (url) => {
      const response = await app.inject({ method: 'GET', url, headers: navigation })

      expect(response.statusCode).toBe(200)
      expect(response.body).toBe(page)
      expect(response.headers['cache-control']).toBe('no-cache')
    },
  )

  it.each([
    ['a missing asset asked by a script, a fetch or the worker', '/assets/index-Missing.js', { accept: '*/*' }],
    ['a request with no Accept at all', '/favourites', {}],
    ['a request that names only another type', '/favourites', { accept: 'application/json' }],
  ])('answers the 404 body of today to %s', async (_request, url, headers) => {
    const response = await app.inject({ method: 'GET', url, headers })

    expect(response.statusCode).toBe(404)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.InvalidRequest)
  })

  it('never answers the page to a navigation that is not a GET', async () => {
    const response = await app.inject({ method: 'POST', url: '/favourites', headers: navigation, payload: {} })

    expect(response.statusCode).toBe(404)
  })

  it.each(['/v1', '/v1/nearby', '/v1/missing', '/health/details'])(
    'leaves %s to the server, never the page',
    async (url) => {
      const response = await app.inject({ method: 'GET', url, headers: navigation })

      expect(response.body).not.toBe(page)
      expect(response.statusCode).not.toBe(200)
    },
  )

  it('answers the 404 body to a navigation when there is no web app folder', async () => {
    const withoutWebApp = await buildApp({
      accessToken,
      version,
      startedAt,
      accesses,
      stopIndex: { current: () => index },
      logStream: new Writable({
        write: (_chunk, _encoding, done) => {
          done()
        },
      }),
    })

    const response = await withoutWebApp.inject({ method: 'GET', url: '/favourites', headers: navigation })

    expect(response.statusCode).toBe(404)
    await withoutWebApp.close()
  })
})
