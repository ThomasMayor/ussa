import { type FileHandle, open } from 'node:fs/promises'
import type { Writable } from 'node:stream'
import type { FastifyInstance } from 'fastify'
import { errorMessage } from './error-message.ts'

export enum DebugExchangeKind {
  Incoming = 'Incoming',
  Outgoing = 'Outgoing',
}

export interface DebugExchange {
  kind: DebugExchangeKind
  method: string
  url: string
  requestHeaders?: Record<string, string>
  requestBody?: unknown
  statusCode?: number
  responseHeaders?: Record<string, string>
  responseBody?: string
  responseBodyBytes?: number
  responseBodyTruncated?: boolean
  responseTimeMilliseconds?: number
  durationMilliseconds?: number
  error?: string
}

export interface DebugLog {
  write(exchange: DebugExchange): void
}

export enum DebugLogFileOutcome {
  Opened = 'Opened',
  Unwritable = 'Unwritable',
}

export interface OpenedDebugLogFile {
  outcome: DebugLogFileOutcome.Opened
  stream: Writable
}

export interface UnwritableDebugLogFile {
  outcome: DebugLogFileOutcome.Unwritable
  problem: string
}

export type DebugLogFile = OpenedDebugLogFile | UnwritableDebugLogFile

export interface DebugBodyLimits {
  maximumBytes: number
  timeoutMilliseconds: number
}

const debugLogFileMode = 0o600
const defaultBodyLimits: DebugBodyLimits = { maximumBytes: 2 * 1024 * 1024, timeoutMilliseconds: 10_000 }
const sensitiveHeader = /auth|cookie|token|key/i

export async function openDebugLogFile(path: string): Promise<DebugLogFile> {
  let file: FileHandle
  try {
    file = await open(path, 'a', debugLogFileMode)
  } catch (error) {
    return { outcome: DebugLogFileOutcome.Unwritable, problem: errorMessage(error) }
  }

  try {
    await file.chmod(debugLogFileMode)
  } catch (error) {
    await file.close()
    return { outcome: DebugLogFileOutcome.Unwritable, problem: errorMessage(error) }
  }

  return { outcome: DebugLogFileOutcome.Opened, stream: file.createWriteStream() }
}

export function createDebugLog(
  stream: Writable,
  onProblem: (problem: string) => void,
  now: () => number = Date.now,
): DebugLog {
  stream.on('error', (error) => {
    onProblem(errorMessage(error))
  })

  return {
    write(exchange) {
      stream.write(`${JSON.stringify({ at: new Date(now()).toISOString(), ...exchange })}\n`)
    },
  }
}

function publicHeaders(headers: Iterable<[string, string]>): Record<string, string> {
  return Object.fromEntries(
    [...headers]
      .map(([name, value]): [string, string] => [name.toLowerCase(), value])
      .filter(([name]) => !sensitiveHeader.test(name)),
  )
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === 'string') {
    return input
  }

  return input instanceof URL ? input.href : input.url
}

function failureOf(error: unknown): string {
  const cause = error instanceof Error ? error.cause : undefined
  return cause instanceof Error ? `${errorMessage(error)} (${cause.message})` : errorMessage(error)
}

interface LoggedBody {
  responseBody: string
  responseBodyTruncated?: boolean
  error?: string
}

async function loggedBody(
  body: ReadableStream<Uint8Array>,
  { maximumBytes, timeoutMilliseconds }: DebugBodyLimits,
): Promise<LoggedBody> {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  const reading = { truncated: false }
  const stopReading = (): void => {
    reading.truncated = true
    reader.cancel().catch(() => undefined)
  }

  const timeout = setTimeout(stopReading, timeoutMilliseconds)

  let error: string | undefined
  try {
    let read = await reader.read()
    while (!read.done) {
      const room = maximumBytes - bytes
      chunks.push(read.value.subarray(0, room))
      bytes += Math.min(read.value.byteLength, room)
      if (read.value.byteLength > room) {
        stopReading()
      }

      read = await reader.read()
    }
  } catch (readError) {
    error = failureOf(readError)
  } finally {
    clearTimeout(timeout)
  }

  return {
    responseBody: new TextDecoder().decode(Buffer.concat(chunks)),
    ...(reading.truncated ? { responseBodyTruncated: true } : {}),
    ...(error === undefined ? {} : { error }),
  }
}

async function logResponse(
  log: DebugLog,
  exchange: DebugExchange,
  body: ReadableStream<Uint8Array> | null,
  limits: DebugBodyLimits,
  durationMilliseconds: () => number,
): Promise<void> {
  const logged = body === null ? {} : await loggedBody(body, limits)
  log.write({ ...exchange, ...logged, durationMilliseconds: durationMilliseconds() })
}

export function debugFetch(
  fetchFunction: typeof fetch,
  log: DebugLog,
  now: () => number = Date.now,
  bodyLimits: DebugBodyLimits = defaultBodyLimits,
): typeof fetch {
  return async (input, init) => {
    const startedAt = now()
    const body = init?.body
    const request: DebugExchange = {
      kind: DebugExchangeKind.Outgoing,
      method: init?.method ?? 'GET',
      url: urlOf(input),
      requestHeaders: publicHeaders(new Headers(init?.headers)),
      ...(typeof body === 'string' ? { requestBody: body } : {}),
    }

    let response: Response
    try {
      response = await fetchFunction(input, init)
    } catch (error) {
      log.write({ ...request, durationMilliseconds: now() - startedAt, error: failureOf(error) })
      throw error
    }

    const exchange: DebugExchange = {
      ...request,
      statusCode: response.status,
      responseHeaders: publicHeaders(response.headers),
    }
    void logResponse(log, exchange, response.clone().body, bodyLimits, () => now() - startedAt)
    return response
  }
}

function headerEntries(headers: Record<string, string | string[] | undefined>): [string, string][] {
  return Object.entries(headers).flatMap(([name, value]): [string, string][] => {
    if (value === undefined) {
      return []
    }

    return [[name, typeof value === 'string' ? value : value.join(', ')]]
  })
}

export function logIncomingExchanges(app: FastifyInstance, log: DebugLog): void {
  app.addHook('onSend', async (request, reply, payload) => {
    log.write({
      kind: DebugExchangeKind.Incoming,
      method: request.method,
      url: request.url,
      requestHeaders: publicHeaders(headerEntries(request.headers)),
      ...(request.body === undefined ? {} : { requestBody: request.body }),
      statusCode: reply.statusCode,
      responseTimeMilliseconds: reply.elapsedTime,
      ...(typeof payload === 'string' ? { responseBody: payload } : {}),
      ...(Buffer.isBuffer(payload) ? { responseBodyBytes: payload.byteLength } : {}),
    })
    return payload
  })
}
