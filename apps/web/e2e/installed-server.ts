import { readdirSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import {
  ApiErrorCode,
  type HealthResponse,
  HealthStatus,
  hiddenModesSchema,
  nearbyBoardSchema,
  never,
  withoutHiddenModes,
} from '@nearby-departures/core'
import { z } from 'zod'
import {
  InstalledBuild,
  installedBuildDirectory,
  installedBuildVersion,
  installedServerPort,
} from './installed-builds.ts'
import {
  InstalledControl,
  InstalledDataAnswer,
  InstalledFileAnswer,
  installedControlPrefix,
} from './installed-control-paths.ts'

const fixturesDirectory = join(import.meta.dirname, 'fixtures')
const tilesDirectory = join(fixturesDirectory, 'map-tiles')
const tilePath = /^\/v1\/map\/tiles\/(\d+)\/(\d+)\/(\d+)$/
const startedAt = new Date().toISOString()
const appVersion = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'))).version
const stopBoardSchema = z.object({ stops: z.array(z.object({ id: z.string() }).loose()) }).loose()
const stopBoards = readdirSync(fixturesDirectory)
  .filter((name) => name.startsWith('stop-board.') && name.endsWith('.json'))
  .map((name) => stopBoardSchema.parse(JSON.parse(readFileSync(join(fixturesDirectory, name), 'utf8'))))
const nearbyBoard = nearbyBoardSchema.parse(
  JSON.parse(readFileSync(join(fixturesDirectory, 'nearby.bel-air.json'), 'utf8')),
)
const nearbyRequestSchema = z.object({ hiddenModes: z.unknown() }).loose()

const contentTypes: Readonly<Record<string, string>> = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.pbf': 'application/x-protobuf',
}

const askedAgainEachTime = /^\/(?:index\.html|sw\.js|workbox-[\w-]+\.js|manifest\.webmanifest)?$/

interface ServerState {
  online: InstalledBuild
  dataAnswer: InstalledDataAnswer
  fileAnswer: InstalledFileAnswer
  pageBuildOnceWorkerServed: InstalledBuild | undefined
  workerServed: boolean
  counts: Map<string, number>
}

const heldAnswers: ServerResponse[] = []

function releaseHeldAnswers(): void {
  for (const response of heldAnswers.splice(0)) {
    sendJson(response, 503, { error: { code: ApiErrorCode.ServerError, message: 'Test server file held' } })
  }
}

const state: ServerState = {
  online: InstalledBuild.First,
  dataAnswer: InstalledDataAnswer.Normal,
  fileAnswer: InstalledFileAnswer.Normal,
  pageBuildOnceWorkerServed: undefined,
  workerServed: false,
  counts: new Map(),
}

function cacheControlOf(path: string): string | undefined {
  if (path.startsWith('/assets/')) {
    return 'public, max-age=31536000, immutable'
  }

  return askedAgainEachTime.test(path) ? 'no-cache' : undefined
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  response.end(JSON.stringify(body))
}

function sendFile(response: ServerResponse, path: string, content: Buffer): void {
  const cacheControl = cacheControlOf(path)
  response.writeHead(200, {
    'content-type': contentTypes[extname(path)] ?? 'application/octet-stream',
    ...(cacheControl === undefined ? {} : { 'cache-control': cacheControl }),
  })
  response.end(content)
}

function fileOf(build: InstalledBuild, path: string): Buffer | undefined {
  const root = installedBuildDirectory(build)
  const file = normalize(join(root, path === '/' ? 'index.html' : path))
  if (file !== root && !file.startsWith(`${root}${sep}`)) {
    return undefined
  }

  try {
    return readFileSync(file)
  } catch {
    return undefined
  }
}

function bodyOf(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })
    request.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
    request.on('error', reject)
  })
}

function healthAnswer(): HealthResponse {
  return {
    status: HealthStatus.Ok,
    version: installedBuildVersion(state.online, appVersion),
    startedAt,
    stopIndex: { loadedAt: startedAt, stopCount: 1 },
  }
}

async function answerData(request: IncomingMessage, response: ServerResponse, path: string): Promise<void> {
  switch (state.dataAnswer) {
    case InstalledDataAnswer.Error:
      sendJson(response, 503, { error: { code: ApiErrorCode.ServerError, message: 'Test server error' } })
      return
    case InstalledDataAnswer.Normal:
      break
    default:
      return never(state.dataAnswer)
  }

  if (request.method === 'POST' && path === '/v1/nearby') {
    const hiddenModes = hiddenModesSchema.parse(
      nearbyRequestSchema.parse(JSON.parse(await bodyOf(request))).hiddenModes,
    )
    sendJson(response, 200, { ...withoutHiddenModes(nearbyBoard, hiddenModes), hiddenModes })
    return
  }

  const [, zoom, x, y] = tilePath.exec(path) ?? []
  const tile =
    request.method === 'GET' && zoom !== undefined ? fixtureTile(`${zoom}-${String(x)}-${String(y)}`) : undefined
  if (tile !== undefined) {
    response.writeHead(200, { 'content-type': 'application/vnd.mapbox-vector-tile', 'cache-control': 'no-store' })
    response.end(tile)
    return
  }

  if (request.method === 'GET' && path === '/v1/access') {
    response.writeHead(204, { 'cache-control': 'no-store' })
    response.end()
    return
  }

  const stopId = /^\/v1\/stops\/([^/]+)\/departures$/.exec(path)?.[1]
  const board = stopBoards.find((candidate) => candidate.stops[0]?.id === stopId)
  if (request.method === 'GET' && board !== undefined) {
    sendJson(response, 200, board)
    return
  }

  sendJson(response, 404, { error: { code: ApiErrorCode.InvalidRequest, message: 'Not served by the test server' } })
}

function control(path: string, query: URLSearchParams, response: ServerResponse): void {
  const asked = z.enum(InstalledControl).safeParse(path.slice(installedControlPrefix.length))
  if (!asked.success) {
    sendJson(response, 404, { error: 'unknown control' })
    return
  }

  const controlAsked = asked.data
  switch (controlAsked) {
    case InstalledControl.Reset:
      state.online = InstalledBuild.First
      state.dataAnswer = InstalledDataAnswer.Normal
      state.fileAnswer = InstalledFileAnswer.Normal
      state.pageBuildOnceWorkerServed = undefined
      state.workerServed = false
      state.counts.clear()
      releaseHeldAnswers()
      sendJson(response, 200, { online: state.online })
      return
    case InstalledControl.Online:
      state.online = z.enum(InstalledBuild).parse(query.get('build'))
      sendJson(response, 200, { online: state.online })
      return
    case InstalledControl.DataAnswer:
      state.dataAnswer = z.enum(InstalledDataAnswer).parse(query.get('answer'))
      sendJson(response, 200, { dataAnswer: state.dataAnswer })
      return
    case InstalledControl.Counts:
      sendJson(response, 200, Object.fromEntries(state.counts))
      return
    case InstalledControl.FileAnswer:
      state.fileAnswer = z.enum(InstalledFileAnswer).parse(query.get('answer'))
      releaseHeldAnswers()
      sendJson(response, 200, { fileAnswer: state.fileAnswer })
      return
    case InstalledControl.PageOnceWorkerServed:
      state.pageBuildOnceWorkerServed = z.enum(InstalledBuild).parse(query.get('build'))
      state.workerServed = false
      sendJson(response, 200, { pageBuildOnceWorkerServed: state.pageBuildOnceWorkerServed })
      return
    default:
      return never(controlAsked)
  }
}

function namesHtml(accept: string | undefined): boolean {
  return (accept ?? '')
    .split(',')
    .some((mediaRange) => (mediaRange.split(';')[0] ?? '').trim().toLowerCase() === 'text/html')
}

function isLeftToTheServer(path: string): boolean {
  return path === '/v1' || path.startsWith('/v1/') || path === '/health' || path.startsWith('/health/')
}

function isNavigation(request: IncomingMessage, path: string): boolean {
  return request.method === 'GET' && namesHtml(request.headers.accept) && !isLeftToTheServer(path)
}

function decodedPath(pathname: string): string | undefined {
  try {
    return decodeURIComponent(pathname)
  } catch {
    return undefined
  }
}

function isPagePath(path: string): boolean {
  return path === '/' || path === '/index.html'
}

function pageBuildOf(): InstalledBuild {
  return state.workerServed && state.pageBuildOnceWorkerServed !== undefined
    ? state.pageBuildOnceWorkerServed
    : state.online
}

function answerWithheld(path: string, response: ServerResponse): boolean {
  if (!path.startsWith('/assets/')) {
    return false
  }

  switch (state.fileAnswer) {
    case InstalledFileAnswer.Error:
      sendJson(response, 503, { error: { code: ApiErrorCode.ServerError, message: 'Test server file error' } })
      return true
    case InstalledFileAnswer.Held:
      heldAnswers.push(response)
      return true
    case InstalledFileAnswer.Normal:
      return false
    default:
      return never(state.fileAnswer)
  }
}

function fixtureTile(name: string): Buffer | undefined {
  try {
    return readFileSync(join(tilesDirectory, `${name}.mvt`))
  } catch {
    return undefined
  }
}

async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://localhost')
  const path = decodedPath(url.pathname)
  if (path === undefined) {
    sendJson(response, 400, { error: { code: ApiErrorCode.InvalidRequest, message: 'Malformed path' } })
    return
  }

  if (path.startsWith(installedControlPrefix)) {
    control(path, url.searchParams, response)
    return
  }

  state.counts.set(path, (state.counts.get(path) ?? 0) + 1)

  if (path === '/health') {
    sendJson(response, 200, healthAnswer())
    return
  }

  if (isLeftToTheServer(path)) {
    await answerData(request, response, path)
    return
  }

  if (answerWithheld(path, response)) {
    return
  }

  const pageBuild = pageBuildOf()
  const file = isPagePath(path) ? fileOf(pageBuild, '/') : fileOf(state.online, path)
  if (file !== undefined) {
    if (path === '/sw.js') {
      state.workerServed = true
    }

    sendFile(response, path === '/' ? '/index.html' : path, file)
    return
  }

  const page = isNavigation(request, path) ? fileOf(pageBuild, '/') : undefined
  if (page !== undefined) {
    sendFile(response, '/index.html', page)
    return
  }

  sendJson(response, 404, { error: { code: ApiErrorCode.InvalidRequest, message: 'Not found' } })
}

createServer((request, response) => {
  answer(request, response).catch(() => {
    sendJson(response, 500, { error: { code: ApiErrorCode.ServerError, message: 'Test server failure' } })
  })
}).listen(installedServerPort)
