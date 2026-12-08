import { relative, sep } from 'node:path'
import type { Writable } from 'node:stream'
import fastifyCompress from '@fastify/compress'
import fastifyStatic from '@fastify/static'
import { ApiErrorCode, type HealthResponse, HealthStatus } from '@nearby-departures/core'
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyPluginCallback,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify'
import type { AccessListSource } from './accesses/accesses-file.ts'
import { accessGuard } from './auth.ts'
import { type DebugLog, logIncomingExchanges } from './debug-log.ts'
import { errorBody } from './error-body.ts'
import { privacyLogging } from './logging.ts'
import { requestLimits } from './request-limits.ts'
import type { StopIndexStore } from './stop-index/stop-index.ts'

const immutableAssetCaching = 'public, max-age=31536000, immutable'
const checkAtEachUse = 'no-cache'
const pageFile = 'index.html'

const headersOnEveryAnswer = {
  'x-robots-tag': 'noindex',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'strict-transport-security': 'max-age=31536000',
}

export interface AppDependencies {
  accessToken?: string
  accesses: AccessListSource
  now?: () => number
  version: string
  startedAt: Date
  stopIndex: Pick<StopIndexStore, 'current'>
  webRoot?: string
  logStream?: Writable
  v1Routes?: FastifyPluginCallback
  debugLog?: DebugLog
  requestReceptionMilliseconds?: number
}

interface ServerRun {
  version: string
  startedAt: string
}

function healthOf(stopIndex: Pick<StopIndexStore, 'current'>, run: ServerRun): HealthResponse {
  const index = stopIndex.current()
  if (index === undefined) {
    return { status: HealthStatus.Degraded, ...run }
  }

  const stopIndexHealth = {
    loadedAt: new Date(index.loadedAt).toISOString(),
    stopCount: index.stops.length,
  }
  return index.lastRefreshFailedAt === undefined
    ? { status: HealthStatus.Ok, ...run, stopIndex: stopIndexHealth }
    : {
        status: HealthStatus.Degraded,
        ...run,
        stopIndex: { ...stopIndexHealth, lastRefreshFailedAt: new Date(index.lastRefreshFailedAt).toISOString() },
      }
}

async function notFound(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await reply.code(404).send(errorBody(ApiErrorCode.InvalidRequest, 'Not found'))
}

function namesHtml(accept: string | undefined): boolean {
  return (accept ?? '')
    .split(',')
    .some((mediaRange) => (mediaRange.split(';')[0] ?? '').trim().toLowerCase() === 'text/html')
}

function isLeftToTheServer(path: string): boolean {
  return path === '/v1' || path.startsWith('/v1/') || path === '/health' || path.startsWith('/health/')
}

function isNavigation(request: FastifyRequest): boolean {
  const path = request.url.split('?')[0] ?? ''

  return request.method === 'GET' && namesHtml(request.headers.accept) && !isLeftToTheServer(path)
}

async function pageOrNotFound(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!isNavigation(request)) {
    await notFound(request, reply)
    return
  }

  await reply.header('cache-control', checkAtEachUse).sendFile(pageFile)
}

function cacheControlOf(relativePath: string): string | undefined {
  if (relativePath.startsWith(`assets${sep}`)) {
    return immutableAssetCaching
  }

  if (
    relativePath === pageFile ||
    relativePath === 'sw.js' ||
    relativePath === 'manifest.webmanifest' ||
    /^workbox-[^/\\]+\.js$/.test(relativePath)
  ) {
    return checkAtEachUse
  }

  return undefined
}

function isClientError(statusCode: number | undefined): statusCode is number {
  return statusCode !== undefined && statusCode >= 400 && statusCode < 500
}

async function sendError(error: FastifyError, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  reply.headers(headersOnEveryAnswer)
  if (isClientError(error.statusCode)) {
    await reply.code(error.statusCode).send(errorBody(ApiErrorCode.InvalidRequest, 'Invalid request'))
    return
  }

  reply.log.error({ route: request.routeOptions.url ?? 'unmatched', err: error }, 'request failed')
  await reply.code(500).send(errorBody(ApiErrorCode.ServerError, 'Internal server error'))
}

export async function buildApp({
  accessToken,
  accesses,
  now = Date.now,
  version,
  startedAt,
  stopIndex,
  webRoot,
  logStream,
  v1Routes,
  debugLog,
  requestReceptionMilliseconds,
}: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    ...privacyLogging(logStream),
    ...requestLimits(requestReceptionMilliseconds),
    return503OnClosing: false,
    frameworkErrors: (error, request, reply) => {
      void sendError(error, request, reply)
    },
  })
  app.setErrorHandler(sendError)
  app.addHook('onRequest', async (_request, reply) => {
    reply.headers(headersOnEveryAnswer)
  })
  if (debugLog !== undefined) {
    logIncomingExchanges(app, debugLog)
  }

  await app.register(fastifyCompress, { encodings: ['br', 'gzip'], globalDecompression: false })
  app.setNotFoundHandler(webRoot === undefined ? notFound : pageOrNotFound)
  const run = { version, startedAt: startedAt.toISOString() }
  app.get('/health', () => healthOf(stopIndex, run))
  await app.register(
    async (v1) => {
      v1.addHook(
        'onRequest',
        accessGuard({ ...(accessToken === undefined ? {} : { sharedToken: accessToken }), accesses, now }),
      )
      v1.setNotFoundHandler(notFound)
      v1.all('/*', notFound)
      if (v1Routes !== undefined) {
        await v1.register(v1Routes)
      }
    },
    { prefix: '/v1' },
  )
  if (webRoot !== undefined) {
    await app.register(fastifyStatic, {
      root: webRoot,
      setHeaders: (response, path) => {
        const cacheControl = cacheControlOf(relative(webRoot, path))
        if (cacheControl !== undefined) {
          response.header('cache-control', cacheControl)
        }
      },
    })
  }

  await app.ready()
  return app
}
