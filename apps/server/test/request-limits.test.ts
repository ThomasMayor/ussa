import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { request as httpRequest } from 'node:http'
import { connect, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { brotliCompressSync, brotliDecompressSync, deflateSync, gunzipSync, gzipSync } from 'node:zlib'
import {
  apiErrorBodySchema,
  ApiErrorCode,
  knownTransportModes,
  mapStopsRequestSchema,
  maximumSearchQueryLength,
  nearbyRequestSchema,
  stopSearchRequestSchema,
} from '@nearby-departures/core'
import type { FastifyInstance, FastifyPluginCallback } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { largestRequestBodyBytes, requestLimits } from '../src/request-limits.ts'
import { fixedServerRun } from './support/server-run.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const authorised = { authorization: `Bearer ${accessToken}` }
const json = { 'content-type': 'application/json' }
const receptionMilliseconds = 400
const answer = { text: 'nearby departures '.repeat(2000) }

const testRoutes: FastifyPluginCallback = (v1, _options, done) => {
  v1.post('/echo', (request) => ({ received: request.body }))
  v1.post('/large-answer', () => answer)
  v1.route({
    method: ['GET', 'POST'],
    url: '/slow-answer',
    handler: async () => {
      await delay(receptionMilliseconds * 3)

      return answer
    },
  })
  done()
}

let app: FastifyInstance
let webRoot: string
let port: number
let logOutput: string
let sockets: Socket[]

beforeEach(async () => {
  logOutput = ''
  sockets = []
  webRoot = await mkdtemp(join(tmpdir(), 'nearby-departures-limits-'))
  await writeFile(join(webRoot, 'index.html'), '<!doctype html><title>test</title>')
  app = await buildApp({
    ...fixedServerRun,
    accessToken,
    stopIndex: { current: () => undefined },
    webRoot,
    v1Routes: testRoutes,
    requestReceptionMilliseconds: receptionMilliseconds,
    logStream: new Writable({
      write(chunk: Buffer, _encoding, done) {
        logOutput += chunk.toString()
        done()
      },
    }),
  })
  port = Number(new URL(await app.listen({ host: '127.0.0.1', port: 0 })).port)
})

afterEach(async () => {
  for (const socket of sockets) {
    socket.destroy()
  }

  await app.close()
  await rm(webRoot, { recursive: true, force: true })
})

interface RawExchange {
  socket: Socket
  received: () => string
  closed: Promise<unknown>
}

async function sendRaw(text: string): Promise<RawExchange> {
  const socket = connect(port, '127.0.0.1')
  sockets.push(socket)
  let received = ''
  socket.on('data', (data: Buffer) => {
    received += data.toString('latin1')
  })
  socket.on('error', () => undefined)
  const closed = once(socket, 'close')
  await once(socket, 'connect')
  socket.write(text)

  return { socket, received: () => received, closed }
}

function head(path: string, lines: Readonly<Record<string, string>>): string {
  const headers = Object.entries({ host: '127.0.0.1', ...lines }).map(([name, value]) => `${name}: ${value}\r\n`)

  return `POST ${path} HTTP/1.1\r\n${headers.join('')}\r\n`
}

async function isClosedWithin(exchange: RawExchange, milliseconds: number): Promise<boolean> {
  return Promise.race([exchange.closed.then(() => true), delay(milliseconds, false)])
}

async function openConnections(): Promise<number> {
  return promisify(app.server.getConnections.bind(app.server))()
}

const deadlineWithMargin = receptionMilliseconds * 2.5

describe('the size of a request body (docs/changes/2026-12-request-limits.md)', () => {
  const longestNumber = -123.45678901234567
  const largestRequests = [
    [
      'nearby',
      nearbyRequestSchema,
      {
        latitude: -12.345678901234567,
        longitude: longestNumber,
        radiusMeters: 1000,
        maxStops: 6,
        hiddenModes: knownTransportModes.slice(1),
      },
    ],
    [
      'stop search',
      stopSearchRequestSchema,
      {
        q: '\uD83D'.repeat(maximumSearchQueryLength),
        position: { latitude: -12.345678901234567, longitude: longestNumber },
      },
    ],
    [
      'map stops',
      mapStopsRequestSchema,
      { south: 46.19012345678901, west: 6.130123456789012, north: 46.20012345678901, east: 6.140123456789012 },
    ],
  ] as const

  it.each(largestRequests)('leaves four times the room of the largest %s request of the app', (_name, schema, body) => {
    expect(schema.safeParse(body).success).toBe(true)
    expect(Buffer.byteLength(JSON.stringify(body)) * 4).toBeLessThan(largestRequestBodyBytes)
  })

  it('accepts a body of the largest size, whichever way it is sent', async () => {
    const body = JSON.stringify({ padding: 'x'.repeat(largestRequestBodyBytes - 14) })
    const path = { method: 'POST', url: '/v1/echo', headers: { ...authorised, ...json } } as const

    expect(Buffer.byteLength(body)).toBe(largestRequestBodyBytes)
    expect((await app.inject({ ...path, payload: body })).statusCode).toBe(200)
    expect((await chunked('/v1/echo', [body.slice(0, 1000), body.slice(1000)])).status).toBe(200)
  })

  function chunked(path: string, chunks: readonly string[]): Promise<{ status: number | undefined; body: string }> {
    return new Promise((resolve, reject) => {
      const request = httpRequest(
        { port, host: '127.0.0.1', path, method: 'POST', headers: { ...authorised, ...json }, agent: false },
        (response) => {
          let body = ''
          response.on('data', (data: Buffer) => {
            body += data.toString()
          })
          response.on('end', () => {
            resolve({ status: response.statusCode, body })
          })
        },
      )
      request.on('error', reject)
      for (const chunk of chunks) {
        request.write(chunk)
      }

      request.end()
    })
  }

  it.each(['/v1/echo', '/anything'])('refuses a longer one sent with its length, to %s', async (url) => {
    const response = await app.inject({
      method: 'POST',
      url,
      headers: { ...authorised, ...json },
      payload: JSON.stringify({ padding: 'x'.repeat(largestRequestBodyBytes) }),
    })

    expect(response.statusCode).toBe(413)
    expect(apiErrorBodySchema.parse(response.json()).error.code).toBe(ApiErrorCode.InvalidRequest)
  })

  it.each(['/v1/echo', '/anything'])('refuses a longer one sent in pieces without a length, to %s', async (path) => {
    const piece = 'x'.repeat(1000)

    expect((await chunked(path, ['{"padding":"', piece, piece, piece, piece, piece, '"}'])).status).toBe(413)
  })

  it('refuses a longer one from the length it announces, without waiting for it, and closes the connection', async () => {
    const exchange = await sendRaw(head('/anything', { ...json, 'content-length': '1000000' }))

    await exchange.closed

    expect(exchange.received()).toMatch(/^HTTP\/1\.1 413 /)
  })

  it.each([
    ['br', brotliCompressSync],
    ['gzip', gzipSync],
    ['deflate', deflateSync],
  ])('never expands a body compressed with %s', async (encoding, compress) => {
    const large = JSON.stringify({ hiddenModes: Array.from({ length: 400_000 }, () => 0) })
    const payload = compress(Buffer.from(large))
    const response = await app.inject({
      method: 'POST',
      url: '/v1/echo',
      headers: { ...authorised, ...json, 'content-encoding': encoding },
      payload: compress(Buffer.from('{"a":1}')),
    })

    expect(payload.length).toBeLessThan(largestRequestBodyBytes)
    expect(response.statusCode).toBe(400)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/echo',
          headers: { ...authorised, ...json, 'content-encoding': encoding },
          payload,
        })
      ).statusCode,
    ).toBe(400)
  })
})

describe('the time to receive a request (docs/changes/2026-12-request-limits.md)', () => {
  const unfinished = [
    ['a length never reached', '/anything', { ...json, 'content-length': '100' }, '{"a":'],
    ['pieces that never end', '/anything', { ...json, 'transfer-encoding': 'chunked' }, '5\r\n{"a":\r\n'],
    ['a route of the app, with an access', '/v1/echo', { ...authorised, ...json, 'content-length': '100' }, '{"a":'],
    ['an address the server cannot read', '/%E0%A4%A', { ...json, 'content-length': '100' }, '{"a":'],
    ['a request refused for its access', '/v1/echo', { ...json, 'content-length': '100' }, '{"a":'],
    [
      'a kind of body the server does not read',
      '/anything',
      { 'content-type': 'application/xml', 'content-length': '100' },
      '<a',
    ],
  ] as const

  it.each(unfinished)('ends %s, and keeps no connection', async (_what, path, headers, start) => {
    const exchange = await sendRaw(`${head(path, headers)}${start}`)

    expect(await isClosedWithin(exchange, deadlineWithMargin)).toBe(true)
    await expect.poll(openConnections).toBe(0)
    expect((await fetch(`http://127.0.0.1:${String(port)}/health`)).status).toBe(200)
  })

  it('ends headers that never end', async () => {
    const exchange = await sendRaw('POST /anything HTTP/1.1\r\nhost: 127.0.0.1\r\n')

    expect(await isClosedWithin(exchange, deadlineWithMargin)).toBe(true)
    await expect.poll(openConnections).toBe(0)
  })

  it('answers a GET that announces a body, then closes the connection when the body does not come', async () => {
    const exchange = await sendRaw('GET /health HTTP/1.1\r\nhost: 127.0.0.1\r\ncontent-length: 100\r\n\r\n')

    expect(await isClosedWithin(exchange, deadlineWithMargin)).toBe(true)
    expect(exchange.received()).toMatch(/^HTTP\/1\.1 200 /)
  })

  it('gives ten seconds when nothing else is asked, checked every second', async () => {
    const usual = await buildApp({ ...fixedServerRun, accessToken, stopIndex: { current: () => undefined } })

    expect(usual.server.requestTimeout).toBe(10_000)
    expect(usual.server.headersTimeout).toBe(10_000)
    expect(requestLimits().http.connectionsCheckingInterval).toBe(1000)
    await usual.close()
  })

  it('ends a body sent drop by drop, which never stops and never ends', async () => {
    const exchange = await sendRaw(head('/anything', { ...json, 'content-length': '3000' }))
    const drops = setInterval(() => exchange.socket.write(' '), 40)
    const isClosed = await isClosedWithin(exchange, deadlineWithMargin)
    clearInterval(drops)

    expect(isClosed).toBe(true)
  })

  it('accepts a body that takes its time within the limit', async () => {
    const exchange = await sendRaw(
      `${head('/v1/echo', { ...authorised, ...json, 'content-length': '7', connection: 'close' })}{"a":`,
    )
    await delay(50)
    exchange.socket.write('1}')
    await exchange.closed

    expect(exchange.received()).toMatch(/^HTTP\/1\.1 200 /)
    expect(exchange.received()).toContain('{"received":{"a":1}}')
  })

  it.each(['GET', 'POST'])('never cuts an answer that takes longer than the limit, to a %s', async (method) => {
    const response = await fetch(`http://127.0.0.1:${String(port)}/v1/slow-answer`, {
      method,
      headers: method === 'POST' ? { ...authorised, ...json } : authorised,
      ...(method === 'POST' ? { body: '{"a":1}' } : {}),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(answer)
  })

  it('leaves a connection open between two requests, longer than the limit', async () => {
    const whole = `${head('/v1/echo', { ...authorised, ...json, 'content-length': '7' })}{"a":1}`
    const exchange = await sendRaw(whole)
    await delay(receptionMilliseconds * 2)
    exchange.socket.write(whole)

    await expect.poll(() => exchange.received().match(/HTTP\/1\.1 200 /g)?.length).toBe(2)
  })

  it('writes nothing of an expired request', async () => {
    const exchange = await sendRaw(
      `${head('/v1/echo', { ...authorised, ...json, 'content-length': '100' })}{"latitude":46.2`,
    )
    await exchange.closed
    await expect.poll(openConnections).toBe(0)

    expect(exchange.received()).toMatch(/^HTTP\/1\.1 408 /)
    expect(exchange.received()).not.toMatch(/fastify|node/i)
    expect(logOutput).not.toContain('request completed')
    expect(logOutput).not.toContain('46.2')
  })
})

describe('the compression of the answers stays', () => {
  it.each([
    ['br', brotliDecompressSync],
    ['gzip', gunzipSync],
  ])('compresses the answer to a POST with %s', async (encoding, decompress) => {
    const response = await app.inject({
      method: 'POST',
      url: '/v1/large-answer',
      headers: { ...authorised, ...json, 'accept-encoding': encoding },
      payload: '{}',
    })

    expect(response.headers['content-encoding']).toBe(encoding)
    expect(JSON.parse(decompress(response.rawPayload).toString())).toEqual(answer)
  })
})
