import { chmod, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import { ApiErrorCode, never } from '@nearby-departures/core'
import { createOjpClient, firstPageAt, OjpCallOutcome, type OjpCallResult } from '@nearby-departures/ojp'
import type { FastifyInstance, FastifyPluginCallback } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { buildApp } from '../src/app.ts'
import { fixedServerRun } from './support/server-run.ts'
import {
  createDebugLog,
  DebugExchangeKind,
  debugFetch,
  DebugLogFileOutcome,
  openDebugLogFile,
} from '../src/debug-log.ts'
import { boundedDownload } from '../src/remote-files/bounded-download.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const apiKey = 'ojp-key-that-must-never-be-printed'
const position = { latitude: 46.2047, longitude: 6.143 }
const recordedAt = Date.parse('2026-11-28T11:00:00.000+01:00')

const entrySchema = z.looseObject({ at: z.string(), kind: z.enum(DebugExchangeKind) })

function capture() {
  let text = ''
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      text += chunk.toString()
      done()
    },
  })

  return {
    stream,
    text: () => text,
    entries: () =>
      text
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => entrySchema.parse(JSON.parse(line))),
  }
}

function quietLog(stream: Writable) {
  return createDebugLog(
    stream,
    () => undefined,
    () => recordedAt,
  )
}

describe('createDebugLog (Phase 27: the opt-in local debug log)', () => {
  it('writes one JSON line per exchange, stamped with the time', () => {
    const output = capture()
    quietLog(output.stream).write({ kind: DebugExchangeKind.Incoming, method: 'GET', url: '/health' })

    expect(output.entries()).toEqual([
      { at: '2026-11-28T10:00:00.000Z', kind: DebugExchangeKind.Incoming, method: 'GET', url: '/health' },
    ])
  })

  it('reports a write failure once, then stops writing, without crashing the server (review cycle 31)', async () => {
    const write = vi.fn((_chunk: unknown, _encoding: unknown, done: (error?: Error) => void) => {
      done(new Error('ENOSPC: no space left on device, write'))
    })
    const onProblem = vi.fn<(problem: string) => void>()
    const log = createDebugLog(new Writable({ write }), onProblem, () => recordedAt)

    log.write({ kind: DebugExchangeKind.Incoming, method: 'GET', url: '/health' })
    await vi.waitFor(() => {
      expect(onProblem).toHaveBeenCalledOnce()
    })
    log.write({ kind: DebugExchangeKind.Incoming, method: 'GET', url: '/health' })
    log.write({ kind: DebugExchangeKind.Incoming, method: 'GET', url: '/health' })
    await new Promise(setImmediate)

    expect(onProblem).toHaveBeenCalledExactlyOnceWith('ENOSPC: no space left on device, write')
    expect(write).toHaveBeenCalledOnce()
  })
})

describe('openDebugLogFile (review cycle 31: a clean start or a clean refusal, owner-only)', () => {
  let directory: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'nearby-departures-debug-log-'))
  })

  afterEach(async () => {
    await chmod(directory, 0o700)
    await rm(directory, { recursive: true, force: true })
  })

  async function writeThrough(path: string, line: string): Promise<void> {
    const opened = await openDebugLogFile(path)
    if (opened.outcome !== DebugLogFileOutcome.Opened) {
      throw new Error('Expected the debug log file to open')
    }

    await new Promise<void>((resolve) => {
      opened.stream.end(line, resolve)
    })
  }

  it('creates the file readable and writable by its owner only', async () => {
    const path = join(directory, 'debug.jsonl')
    await writeThrough(path, 'x\n')

    expect(await readFile(path, 'utf8')).toBe('x\n')
    expect((await stat(path)).mode & 0o777).toBe(0o600)
  })

  it('appends to a file kept from an earlier session, and makes it owner-only', async () => {
    const path = join(directory, 'debug.jsonl')
    await writeFile(path, 'old\n', { mode: 0o664 })
    await writeThrough(path, 'x\n')

    expect(await readFile(path, 'utf8')).toBe('old\nx\n')
    expect((await stat(path)).mode & 0o777).toBe(0o600)
  })

  it.each([
    ['a path in a missing folder', (folder: string) => join(folder, 'missing', 'debug.jsonl'), 'ENOENT'],
    ['a folder', (folder: string) => folder, 'EISDIR'],
  ])('refuses %s, saying why', async (_case, pathOf, code) => {
    const opened = await openDebugLogFile(pathOf(directory))
    expect(opened.outcome).toBe(DebugLogFileOutcome.Unwritable)
    expect(JSON.stringify(opened)).toContain(code)
  })

  it('refuses a folder it may not write into', async () => {
    await chmod(directory, 0o500)
    const opened = await openDebugLogFile(join(directory, 'debug.jsonl'))
    expect(opened.outcome).toBe(DebugLogFileOutcome.Unwritable)
  })
})

describe('debugFetch (Phase 27: every OJP and TPG request and response)', () => {
  const requestXml = '<OJP><StopEventRequest/></OJP>'
  const responseXml = '<OJP><StopEventResult/></OJP>'
  const smallLimits = { maximumBytes: 8, timeoutMilliseconds: 20 }

  function answering(status = 200) {
    return vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(responseXml, {
          status,
          headers: { 'content-type': 'application/xml', 'x-quota-remaining': '19980', 'set-cookie': 'session=1' },
        }),
      ),
    )
  }

  async function exchange(fetchFunction: typeof fetch) {
    const output = capture()
    const logged = debugFetch(fetchFunction, quietLog(output.stream), () => recordedAt)
    const response = await logged('https://api.opentransportdata.swiss/ojp20', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/xml' },
      body: requestXml,
    })

    return { output, response }
  }

  async function oneEntry(output: ReturnType<typeof capture>) {
    await vi.waitFor(() => {
      expect(output.entries()).toHaveLength(1)
    })
    return output.entries()[0]
  }

  function streamOf(chunks: readonly string[], { closes }: { closes: boolean }) {
    const cancelled = vi.fn()
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) {
          controller.enqueue(new TextEncoder().encode(chunk))
        }

        if (closes) {
          controller.close()
        }
      },
      cancel: cancelled,
    })
    return { stream, cancelled }
  }

  it('logs the request and the whole response, and still hands the response body to the caller', async () => {
    const { output, response } = await exchange(answering())

    expect(await response.text()).toBe(responseXml)
    expect(await oneEntry(output)).toEqual(
      expect.objectContaining({
        kind: DebugExchangeKind.Outgoing,
        method: 'POST',
        url: 'https://api.opentransportdata.swiss/ojp20',
        requestHeaders: { 'content-type': 'application/xml' },
        requestBody: requestXml,
        statusCode: 200,
        responseHeaders: { 'content-type': 'application/xml', 'x-quota-remaining': '19980' },
        responseBody: responseXml,
      }),
    )
    expect(output.entries()[0]?.durationMilliseconds).toEqual(expect.any(Number))
  })

  it('never writes the API key nor a cookie', async () => {
    const { output } = await exchange(answering())
    await oneEntry(output)
    expect(output.text()).not.toContain(apiKey)
    expect(output.text().toLowerCase()).not.toContain('authorization')
    expect(output.text()).not.toContain('session=1')
  })

  it('logs a refused call with its status and body', async () => {
    const { output, response } = await exchange(answering(429))
    expect(response.status).toBe(429)
    expect(await oneEntry(output)).toMatchObject({ statusCode: 429, responseBody: responseXml })
  })

  it('hands the response over at once, and logs at most the byte cap of its body', async () => {
    const { stream } = streamOf(['abcde', 'fghij', 'klmno'], { closes: true })
    const output = capture()
    const logged = debugFetch(
      () => Promise.resolve(new Response(stream)),
      quietLog(output.stream),
      () => recordedAt,
      smallLimits,
    )
    const response = await logged('https://www.tpg.ch/fr/lignes')

    expect(await response.text()).toBe('abcdefghijklmno')
    expect(await oneEntry(output)).toMatchObject({ responseBody: 'abcdefgh', responseBodyTruncated: true })
  })

  it('stops reading a stalled body at its own deadline, so the caller can still cancel it (review cycle 31)', async () => {
    const { stream, cancelled } = streamOf(['quota '], { closes: false })
    const output = capture()
    const logged = debugFetch(
      () => Promise.resolve(new Response(stream, { status: 429 })),
      quietLog(output.stream),
      () => recordedAt,
      smallLimits,
    )
    const response = await logged('https://api.opentransportdata.swiss/ojp20')
    expect(output.entries()).toEqual([])

    await response.body?.cancel()
    expect(cancelled).toHaveBeenCalledOnce()
    expect(await oneEntry(output)).toMatchObject({
      statusCode: 429,
      responseBody: 'quota ',
      responseBodyTruncated: true,
    })
  })

  it('logs a body that fails while it is read', async () => {
    let fail: (error: Error) => void = () => undefined
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        fail = (error) => {
          controller.error(error)
        }
      },
    })
    const output = capture()
    const logged = debugFetch(
      () => Promise.resolve(new Response(stream)),
      quietLog(output.stream),
      () => recordedAt,
    )
    await logged('https://api.opentransportdata.swiss/ojp20')
    fail(new Error('reset'))

    expect(await oneEntry(output)).toMatchObject({ error: 'reset' })
  })

  it('keeps the OJP client reporting a stalled refusal as the quota, as without the log (review cycle 31)', async () => {
    const { stream } = streamOf(['quota '], { closes: false })
    const client = createOjpClient({
      apiKey,
      fetch: debugFetch(
        () => Promise.resolve(new Response(stream, { status: 429 })),
        quietLog(capture().stream),
        () => recordedAt,
        smallLimits,
      ),
      timeoutMilliseconds: 1000,
    })
    const result: OjpCallResult = await client.stopDepartures({
      stop: { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air' },
      now: recordedAt,
      page: firstPageAt(recordedAt),
    })

    switch (result.outcome) {
      case OjpCallOutcome.Departures:
        throw new Error('Expected a refusal')
      case OjpCallOutcome.Failed:
        expect(result.code).toBe(ApiErrorCode.QuotaReached)
        return
      default:
        never(result)
    }
  })

  it('keeps the TPG download refusing a page over its size limit, as without the log (review cycle 31)', async () => {
    const { stream, cancelled } = streamOf(['<html>'], { closes: false })
    const output = capture()
    const download = boundedDownload(
      debugFetch(
        () => Promise.resolve(new Response(stream, { headers: { 'content-length': '5000000' } })),
        quietLog(output.stream),
        () => recordedAt,
        smallLimits,
      ),
      'https://www.tpg.ch/fr/lignes',
      'TPG',
      { timeoutMilliseconds: 1000, maximumBytes: 2_000_000 },
    )

    await expect(download).rejects.toThrow('TPG larger than 2000000 bytes')
    expect(cancelled).toHaveBeenCalledOnce()
    expect((await oneEntry(output))?.responseBody).toBe('<html>')
  })

  it('logs a network failure with its cause, then lets it through to the caller', async () => {
    const output = capture()
    const failing = vi.fn<typeof fetch>(() =>
      Promise.reject(new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED 127.0.0.1:443') })),
    )
    const logged = debugFetch(failing, quietLog(output.stream), () => recordedAt)

    await expect(
      logged('https://api.opentransportdata.swiss/ojp20', { method: 'POST', body: requestXml }),
    ).rejects.toThrow('fetch failed')
    expect(output.entries()[0]).toMatchObject({
      kind: DebugExchangeKind.Outgoing,
      requestBody: requestXml,
      error: 'fetch failed (connect ECONNREFUSED 127.0.0.1:443)',
    })
  })
})

describe('the server with a debug log (Phase 27: every request the server receives)', () => {
  let app: FastifyInstance | undefined

  afterEach(async () => {
    await app?.close()
  })

  const echo: FastifyPluginCallback = (v1, _options, done) => {
    v1.post('/echo', (request) => ({ received: request.body }))
    done()
  }

  async function appLogging(debugOutput: ReturnType<typeof capture> | undefined, normalOutput = capture()) {
    app = await buildApp({
      accessToken,
      ...fixedServerRun,
      stopIndex: { current: () => undefined },
      v1Routes: echo,
      logStream: normalOutput.stream,
      ...(debugOutput === undefined ? {} : { debugLog: quietLog(debugOutput.stream) }),
    })
    return app
  }

  async function postEcho(server: FastifyInstance, headers: Record<string, string>) {
    return server.inject({
      method: 'POST',
      url: '/v1/echo?near=1',
      headers: { ...headers, 'content-type': 'application/json' },
      payload: JSON.stringify(position),
    })
  }

  it('logs the method, the full URL, the body, the status, the time and the answer of each request', async () => {
    const debugOutput = capture()
    const server = await appLogging(debugOutput)
    await postEcho(server, { authorization: `Bearer ${accessToken}` })

    expect(debugOutput.entries()).toEqual([
      expect.objectContaining({
        kind: DebugExchangeKind.Incoming,
        method: 'POST',
        url: '/v1/echo?near=1',
        requestBody: position,
        statusCode: 200,
        responseBody: JSON.stringify({ received: position }),
      }),
    ])
    expect(debugOutput.entries()[0]?.responseTimeMilliseconds).toEqual(expect.any(Number))
  })

  it('never writes the access token, even on a refused request', async () => {
    const debugOutput = capture()
    const server = await appLogging(debugOutput)
    await postEcho(server, { authorization: 'Bearer wrong-token-that-must-not-be-printed-at-all' })
    await postEcho(server, { authorization: `Bearer ${accessToken}` })

    expect(debugOutput.entries().map((entry) => entry.statusCode)).toEqual([401, 200])
    expect(debugOutput.text()).not.toContain(accessToken)
    expect(debugOutput.text()).not.toContain('wrong-token')
    expect(debugOutput.text().toLowerCase()).not.toContain('authorization')
  })

  it('logs the answer before compression, and never a cookie of the rider', async () => {
    const debugOutput = capture()
    const server = await appLogging(debugOutput)
    const large = { latitude: 46.2047, longitude: 6.143, padding: 'x'.repeat(3000) }
    const response = await server.inject({
      method: 'POST',
      url: '/v1/echo',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
        'accept-encoding': 'br',
        cookie: 'session=rider-cookie',
      },
      payload: JSON.stringify(large),
    })

    expect(response.headers['content-encoding']).toBe('br')
    expect(debugOutput.entries()[0]?.responseBody).toBe(JSON.stringify({ received: large }))
    expect(debugOutput.text()).not.toContain('rider-cookie')
  })

  it('keeps the normal log free of the position and the query string while the debug log is on (SC-006)', async () => {
    const normalOutput = capture()
    const server = await appLogging(capture(), normalOutput)
    await postEcho(server, { authorization: `Bearer ${accessToken}` })

    expect(normalOutput.text()).toContain('/v1/echo')
    for (const forbidden of ['46.2047', '6.143', 'near=1', 'latitude']) {
      expect(normalOutput.text()).not.toContain(forbidden)
    }
  })

  it('writes nothing anywhere else when the debug log is off', async () => {
    const normalOutput = capture()
    const server = await appLogging(undefined, normalOutput)
    const response = await postEcho(server, { authorization: `Bearer ${accessToken}` })

    expect(response.statusCode).toBe(200)
    expect(normalOutput.text()).not.toContain('46.2047')
  })
})
