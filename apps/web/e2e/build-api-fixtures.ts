import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  type Departure,
  distanceMeters,
  type GeoPoint,
  isInDepartureWindow,
  type NearbyBoard,
  nearbyBoardSchema,
  type Stop,
  type StopBoard,
  stopBoardSchema,
  TransportMode,
  walkingDistanceMeters,
} from '@nearby-departures/core'
import { parseStopEvents, StopEventsOutcome } from '@nearby-departures/ojp'
import { z } from 'zod'
import { createLineColours, type LineColourSource, withLineColour } from '../../server/src/line-colours/line-colours.ts'

interface RecordedStop {
  label: string
  recording: string
  stop: Stop
}

interface NearbyScenario {
  name: string
  position: GeoPoint
  labels: string[]
  generatedAt?: number
}

const recordingsDirectory = join(import.meta.dirname, '..', '..', '..', 'packages', 'ojp', 'test', 'fixtures')
const outputDirectory = join(import.meta.dirname, 'fixtures')
const metaSchema = z.object({ requestedAt: z.iso.datetime() })
const tpgPageOfTheTests = join(import.meta.dirname, '..', '..', 'server', 'test', 'fixtures', 'tpg-lignes.html')

const recordedStops: RecordedStop[] = [
  {
    label: 'bel-air',
    recording: 'stop-events__bel-air-250__2026-11-19T073156',
    stop: {
      id: 'ch:1:sloid:87387',
      name: 'Genève, Bel-Air',
      latitude: 46.20473053612,
      longitude: 6.14304938909,
      modes: [TransportMode.Bus, TransportMode.Tram],
    },
  },
  {
    label: 'cornavin-tpg',
    recording: 'stop-events__cornavin-tpg-250__2026-11-19T073158',
    stop: {
      id: 'ch:1:sloid:87057',
      name: 'Genève, gare Cornavin',
      latitude: 46.20973474672,
      longitude: 6.14243773412,
      modes: [TransportMode.Bus, TransportMode.Tram],
    },
  },
  {
    label: 'cornavin-cff',
    recording: 'stop-events__cornavin-cff-250__2026-11-19T081513',
    stop: {
      id: 'ch:1:sloid:1008',
      name: 'Genève',
      latitude: 46.21021289876,
      longitude: 6.14245159514,
      modes: [TransportMode.Train],
    },
  },
  {
    label: 'cornavin-tpg-0729',
    recording: 'stop-events__cornavin-tpg__2026-11-19T072941',
    stop: {
      id: 'ch:1:sloid:87057',
      name: 'Genève, gare Cornavin',
      latitude: 46.20973474672,
      longitude: 6.14243773412,
      modes: [TransportMode.Bus, TransportMode.Tram],
    },
  },
  {
    label: 'cornavin-cff-0729',
    recording: 'stop-events__cornavin-cff__2026-11-19T072941',
    stop: {
      id: 'ch:1:sloid:1008',
      name: 'Genève',
      latitude: 46.21021289876,
      longitude: 6.14245159514,
      modes: [TransportMode.Train],
    },
  },
  {
    label: 'plainpalais',
    recording: 'stop-events__plainpalais-250__2026-11-19T081509',
    stop: {
      id: 'ch:1:sloid:87907',
      name: 'Genève, Plainpalais',
      latitude: 46.19803835721,
      longitude: 6.1428146601,
      modes: [TransportMode.Bus, TransportMode.Tram],
    },
  },
  {
    label: 'champel-cff',
    recording: 'stop-events__champel-cff-250__2026-11-19T081512',
    stop: {
      id: 'ch:1:sloid:16272',
      name: 'Genève-Champel',
      latitude: 46.1921933443,
      longitude: 6.15349872414,
      modes: [TransportMode.Train],
    },
  },
  {
    label: 'vernier-village',
    recording: 'stop-events__vernier-village-250__2026-11-19T081510',
    stop: {
      id: 'ch:1:sloid:93177',
      name: 'Vernier, village',
      latitude: 46.21269609255,
      longitude: 6.07909745938,
      modes: [TransportMode.Bus],
    },
  },
  {
    label: 'annemasse-deffaugt',
    recording: 'stop-events__annemasse-deffaugt-250__2026-11-19T081514',
    stop: {
      id: 'ch:1:sloid:1402658',
      name: 'Annemasse, Place Deffaugt',
      latitude: 46.1944760512,
      longitude: 6.23672432201,
      modes: [TransportMode.Tram, TransportMode.Unknown],
    },
  },
]

const nearbyScenarios: NearbyScenario[] = [
  { name: 'bel-air', position: { latitude: 46.2047, longitude: 6.143 }, labels: ['bel-air'] },
  {
    name: 'cornavin-bel-air',
    position: { latitude: 46.2072, longitude: 6.1427 },
    labels: ['cornavin-tpg', 'bel-air'],
  },
  {
    name: 'cornavin-stations',
    position: { latitude: 46.2099, longitude: 6.1424 },
    labels: ['cornavin-cff'],
  },
  {
    name: 'cornavin-both',
    position: { latitude: 46.20997, longitude: 6.14244 },
    labels: ['cornavin-cff-0729', 'cornavin-tpg-0729'],
  },
  { name: 'annemasse-deffaugt', position: { latitude: 46.1947, longitude: 6.2365 }, labels: ['annemasse-deffaugt'] },
  {
    name: 'no-stop-nearby',
    position: { latitude: 46.4, longitude: 6.45 },
    labels: [],
    generatedAt: Date.parse('2026-11-19T06:31:58.301Z'),
  },
]

interface Recording {
  requestedAt: number
  departures: Departure[]
}

async function recordedLineColours(): Promise<LineColourSource> {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-fixture-colours-'))
  const problems: string[] = []
  try {
    await writeFile(join(dataDirectory, 'tpg-lines.html'), await readFile(tpgPageOfTheTests, 'utf8'))
    await writeFile(join(dataDirectory, 'tpg-lines.meta.json'), JSON.stringify({ fetchedAt: Date.now() }))
    const lineColours = createLineColours({
      dataDirectory,
      fetch: () => Promise.reject(new Error('the API fixtures never download the TPG page')),
      onProblem: (problem) => problems.push(problem),
    })
    await lineColours.start()
    await lineColours.stop()
    if (problems.length > 0) {
      throw new Error(`The recorded TPG page was not used: ${problems.join('; ')}`)
    }

    return lineColours
  } finally {
    await rm(dataDirectory, { recursive: true, force: true })
  }
}

const lineColours = await recordedLineColours()

async function recording(name: string): Promise<Recording> {
  const meta = metaSchema.parse(JSON.parse(await readFile(join(recordingsDirectory, `${name}.meta.json`), 'utf8')))
  const parsed = parseStopEvents(await readFile(join(recordingsDirectory, `${name}.response.xml`), 'utf8'))
  if (parsed.outcome !== StopEventsOutcome.Departures) {
    throw new Error(`${name} does not parse`)
  }

  return {
    requestedAt: Date.parse(meta.requestedAt),
    departures: parsed.departures.map((departure) => withLineColour(departure, lineColours)),
  }
}

function recordedStop(label: string): RecordedStop {
  const found = recordedStops.find((recorded) => recorded.label === label)
  if (found === undefined) {
    throw new Error(`Unknown recorded stop ${label}`)
  }

  return found
}

async function writeFixture(name: string, board: NearbyBoard | StopBoard): Promise<void> {
  await writeFile(join(outputDirectory, `${name}.json`), `${JSON.stringify(board, null, 2)}\n`)
}

for (const recorded of recordedStops) {
  const { requestedAt, departures } = await recording(recorded.recording)
  const board = stopBoardSchema.parse({
    generatedAt: new Date(requestedAt).toISOString(),
    stops: [recorded.stop],
    departures: departures.filter((departure) => isInDepartureWindow(departure, requestedAt)),
    hiddenModes: [],
  })
  await writeFixture(`stop-board.${recorded.label}`, board)
}

for (const scenario of nearbyScenarios) {
  const stops = scenario.labels.map(recordedStop)
  const recordings = await Promise.all(stops.map((recorded) => recording(recorded.recording)))
  const generatedAt = scenario.generatedAt ?? Math.max(...recordings.map((recorded) => recorded.requestedAt))
  const board = nearbyBoardSchema.parse({
    generatedAt: new Date(generatedAt).toISOString(),
    stops: stops
      .map(({ stop }) => ({ stop, straightLine: distanceMeters(scenario.position, stop) }))
      .sort((first, second) => first.straightLine - second.straightLine)
      .map(({ stop, straightLine }) => ({
        ...stop,
        distanceMeters: Math.round(straightLine),
        walkingDistanceMeters: walkingDistanceMeters(straightLine),
      })),
    departures: recordings.flatMap((recorded) =>
      recorded.departures.filter((departure) => isInDepartureWindow(departure, generatedAt)),
    ),
    hiddenModes: [],
  })
  await writeFixture(`nearby.${scenario.name}`, board)
}

console.log(`${String(recordedStops.length + nearbyScenarios.length)} API fixtures written to ${outputDirectory}`)
