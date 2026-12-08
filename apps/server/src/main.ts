import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { stopSchema } from '@nearby-departures/core'
import { createOjpClient } from '@nearby-departures/ojp'
import { z } from 'zod'
import { accessesArgument, runAccessesCommand } from './accesses/accesses-command.ts'
import { createAccessListSource } from './accesses/accesses-file.ts'
import { createAccessesTerminal } from './accesses/accesses-terminal.ts'
import { buildApp } from './app.ts'
import { appVersion } from './app-version.ts'
import { ConfigOutcome, loadConfig } from './config.ts'
import { createDebugLog, debugFetch, DebugLogFileOutcome, openDebugLogFile } from './debug-log.ts'
import { createDeparturesService } from './departures/departures-service.ts'
import { createQuotaGuard } from './departures/quota-guard.ts'
import { DeliveredColourCopyOutcome, readDeliveredColourCopy } from './line-colours/delivered-colour-copy.ts'
import { createLineColours } from './line-colours/line-colours.ts'
import { createTileCache } from './map/tile-cache.ts'
import { createTileRelay } from './map/tile-relay.ts'
import { createUpstreamGate } from './map/upstream-gate.ts'
import { applyPrivateFilesRule } from './private-files.ts'
import { loadProviderPauses, PauseSource } from './provider-pauses/provider-pauses.ts'
import { v1Routes } from './routes/v1-routes.ts'
import { createStopIndexStore, isWritableDirectory } from './stop-index/stop-index.ts'
import { createTrafficPointsSource } from './stop-index/traffic-points-download.ts'
import { createTotalsStore } from './totals/totals-store.ts'
import { totalsSumsArgument, totalsSumsReport } from './totals/totals-sums-command.ts'

applyPrivateFilesRule()

const configResult = loadConfig(process.env)
if (configResult.outcome === ConfigOutcome.Invalid) {
  console.error(configResult.message)
  process.exit(1)
}

const { config } = configResult
if (!(await isWritableDirectory(config.dataDirectory))) {
  console.error('DATA_DIR is not a writable directory')
  process.exit(1)
}

if (process.argv[2] === totalsSumsArgument) {
  const report = await totalsSumsReport(config.dataDirectory, process.argv.slice(3))
  console.log(report.text)
  process.exit(report.exitCode)
}

if (process.argv[2] === accessesArgument) {
  const exitCode = await runAccessesCommand(process.argv.slice(3), {
    dataDirectory: config.dataDirectory,
    isSharedTokenAccepted: config.appAccessToken !== undefined,
    terminal: createAccessesTerminal(process.stdin, process.stdout),
    ...(config.publicOrigin === undefined ? {} : { publicOrigin: config.publicOrigin }),
  })
  process.exit(exitCode)
}

const frenchStations = z
  .array(stopSchema)
  .parse(JSON.parse(await readFile(join(import.meta.dirname, '..', 'data', 'french-railway-stations.json'), 'utf8')))
const webRoot = join(import.meta.dirname, '..', '..', 'web', 'dist')
const deliveredColourCopy = await readDeliveredColourCopy(
  join(import.meta.dirname, '..', 'data', 'tpg-line-colours.json'),
)

const debugLogFile = config.debugLogFile === undefined ? undefined : await openDebugLogFile(config.debugLogFile)
if (debugLogFile?.outcome === DebugLogFileOutcome.Unwritable) {
  console.error(`DEBUG_LOG_FILE is not a writable file: ${debugLogFile.problem}`)
  process.exit(1)
}

const debugLog =
  debugLogFile === undefined
    ? undefined
    : createDebugLog(debugLogFile.stream, (problem) => {
        app.log.warn({ problem }, 'debug log stopped: DEBUG_LOG_FILE could not be written')
      })
const providerFetch = debugLog === undefined ? fetch : debugFetch(fetch, debugLog)
const currentStopIndex = { current: () => stopIndex.current() }
const lineColours = createLineColours({
  dataDirectory: config.dataDirectory,
  fetch: providerFetch,
  ...(deliveredColourCopy.outcome === DeliveredColourCopyOutcome.Read
    ? { deliveredCopy: deliveredColourCopy.colours }
    : {}),
  onProblem: (problem) => {
    app.log.warn({ problem }, 'line colours problem')
  },
})
const totals = createTotalsStore({
  dataDirectory: config.dataDirectory,
  onProblem: (problem) => {
    app.log.warn({ problem }, 'totals problem')
  },
})
const providerPauses = await loadProviderPauses({
  dataDirectory: config.dataDirectory,
  now: Date.now(),
  onProblem: (problem) => {
    app.log.warn({ problem }, 'provider pauses problem')
  },
})
const departures = createDeparturesService({
  ojpClient: createOjpClient({ apiKey: config.ojpApiKey, fetch: providerFetch }),
  guard: createQuotaGuard({
    restored: providerPauses.pauseOf(PauseSource.Departures),
    onPauseChange: (pause) => {
      providerPauses.update(PauseSource.Departures, pause)
    },
  }),
  lineColours,
  totals,
})

function mapTilesProblem(problem: string): void {
  app.log.warn({ problem }, 'map tiles problem')
}

const tileCache = createTileCache({ dataDirectory: config.dataDirectory, onProblem: mapTilesProblem })
const tileRelay = createTileRelay({
  cache: tileCache,
  fetch,
  gate: createUpstreamGate({
    restored: providerPauses.pauseOf(PauseSource.MapTiles),
    onPauseChange: (pause) => {
      providerPauses.update(PauseSource.MapTiles, pause)
    },
  }),
  contact: config.mapTilesContact,
  onProblem: mapTilesProblem,
  totals,
})

const app = await buildApp({
  ...(config.appAccessToken === undefined ? {} : { accessToken: config.appAccessToken }),
  accesses: createAccessListSource({
    dataDirectory: config.dataDirectory,
    onProblem: (problem) => {
      app.log.warn({ problem }, 'accesses problem')
    },
  }),
  version: appVersion,
  startedAt: new Date(performance.timeOrigin),
  stopIndex: currentStopIndex,
  v1Routes: v1Routes({ stopIndex: currentStopIndex, departures, tileRelay, totals }),
  ...(existsSync(webRoot) ? { webRoot } : {}),
  ...(debugLog === undefined ? {} : { debugLog }),
})
if (debugLog !== undefined) {
  app.log.warn('debug log on: every request and every OJP and TPG exchange, positions included, goes to DEBUG_LOG_FILE')
}

if (providerPauses.loadProblem !== undefined) {
  app.log.warn({ problem: providerPauses.loadProblem }, 'provider pauses problem')
}

if (deliveredColourCopy.outcome === DeliveredColourCopyOutcome.Unusable) {
  app.log.warn({ problem: deliveredColourCopy.problem }, 'line colours problem')
}

if (config.appAccessToken === undefined) {
  app.log.warn('APP_ACCESS_TOKEN is not set: only the per-person accesses are accepted')
}

if (config.mapTilesContact === undefined) {
  app.log.warn(
    'MAP_TILES_CONTACT is not set: no map tile is asked from OpenStreetMap, only the tiles on disk are served',
  )
}

const stopIndex = createStopIndexStore({
  dataDirectory: config.dataDirectory,
  fetch,
  frenchStations,
  platforms: createTrafficPointsSource({
    dataDirectory: config.dataDirectory,
    fetch,
    onProblem: (problem) => {
      app.log.warn({ problem }, 'platforms problem')
    },
  }),
  onProblem: (problem) => {
    app.log.warn({ problem }, 'stop index problem')
  },
})

async function shutDown(): Promise<void> {
  tileCache.stop()
  await totals.stop()
  await Promise.all([stopIndex.stop(), lineColours.stop()])
  await app.close()
  await tileRelay.settled()
  await providerPauses.settled()
}

process.once('SIGTERM', () => void shutDown())
process.once('SIGINT', () => void shutDown())

await totals.load()
totals.start()
await app.listen({ port: config.port, host: '0.0.0.0' })
tileCache.start()
await Promise.all([stopIndex.start(), lineColours.start()])
