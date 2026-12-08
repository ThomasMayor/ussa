import { Writable } from 'node:stream'
import Fastify, { type FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { privacyLogging } from '../src/logging.ts'

const latitude = '46.2047'
const longitude = '6.1430'
const position = { latitude: 46.2047, longitude: 6.143 }

const logLineSchema = z.looseObject({ msg: z.string().optional() })

let output: string
let app: FastifyInstance

function capturingStream(): Writable {
  return new Writable({
    write(chunk: Buffer, _encoding, done) {
      output += chunk.toString()
      done()
    },
  })
}

function logLines(): z.infer<typeof logLineSchema>[] {
  return output
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => logLineSchema.parse(JSON.parse(line)))
}

beforeEach(async () => {
  output = ''
  app = Fastify(privacyLogging(capturingStream()))
  app.post('/v1/test/:stopId', () => ({ ok: true }))
  app.post('/v1/map-stops', (request) => ({ asked: request.body }))
  app.post('/v1/failing', () => {
    throw new Error('Unexpected failure')
  })
  app.post('/v1/leaking-failure', () => {
    throw Object.assign(new Error('Failure at /v1/test?latitude=46.2047'), { position })
  })
  app.get('/v1/double', async (_request, reply) => {
    await reply.send({ first: true })
    return { second: true }
  })
  await app.ready()
})

afterEach(async () => {
  await app.close()
})

describe('request logging (SC-006, FR-004, research R3)', () => {
  it('logs the method, the route pattern, the status and the response time of a request', async () => {
    await app.inject({ method: 'POST', url: '/v1/test/ch:1:sloid:87387', payload: position })
    const requestLines = logLines().filter((line) => line.msg === 'request completed')
    expect(requestLines).toHaveLength(1)
    expect(requestLines[0]).toMatchObject({ method: 'POST', route: '/v1/test/:stopId', statusCode: 200 })
    expect(requestLines[0]?.responseTime).toEqual(expect.any(Number))
  })

  it('leaves no coordinate, query string, body or address in the log output', async () => {
    await app.inject({
      method: 'POST',
      url: `/v1/test/ch:1:sloid:87387?latitude=${latitude}&longitude=${longitude}`,
      payload: position,
      remoteAddress: '203.0.113.7',
    })
    await app.inject({ method: 'POST', url: `/v1/failing?latitude=${latitude}`, payload: position })
    await app.inject({ method: 'GET', url: `/unknown?longitude=${longitude}` })

    expect(output).not.toBe('')
    for (const forbidden of ['46.2', '6.14', 'latitude', 'longitude', '?', '87387', '203.0.113.7']) {
      expect(output).not.toContain(forbidden)
    }
  })

  it('keeps a thrown error to its type and message, without its properties or the query strings it quotes', async () => {
    await app.inject({ method: 'POST', url: '/v1/leaking-failure', payload: position })
    expect(output).toContain('Error')
    for (const forbidden of ['46.2', '6.14', 'latitude', 'longitude', 'position']) {
      expect(output).not.toContain(forbidden)
    }
  })

  it('strips the query string from the warnings Fastify writes itself, such as a reply sent twice', async () => {
    await app.inject({ method: 'GET', url: `/v1/double?latitude=${latitude}` })
    expect(output).toContain('/v1/double')
    expect(output).not.toContain('latitude')
  })

  it('logs a map stops request by its route pattern only, never the box of its body (003 FR-005, research R7)', async () => {
    const box = { south: 46.20134, west: 6.13712, north: 46.20956, east: 6.15023 }
    const response = await app.inject({ method: 'POST', url: '/v1/map-stops', payload: box })

    expect(response.json()).toEqual({ asked: box })
    expect(logLines().find((line) => line.msg === 'request completed')).toMatchObject({
      method: 'POST',
      route: '/v1/map-stops',
      statusCode: 200,
    })

    for (const forbidden of [...Object.values(box).map(String), 'south', 'west', 'north', 'east']) {
      expect(output).not.toContain(forbidden)
    }
  })

  it('logs a server error with its route pattern, never its URL', async () => {
    await app.inject({ method: 'POST', url: `/v1/failing?latitude=${latitude}`, payload: position })
    expect(logLines().find((line) => line.msg === 'request completed')).toMatchObject({
      route: '/v1/failing',
      statusCode: 500,
    })
  })

  it('logs an unknown route without its path', async () => {
    await app.inject({ method: 'GET', url: '/v1/stops/ch:1:sloid:87387/whatever' })
    expect(logLines().find((line) => line.msg === 'request completed')).toMatchObject({
      method: 'GET',
      route: 'unmatched',
      statusCode: 404,
    })
  })
})
