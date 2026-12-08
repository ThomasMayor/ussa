import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { boxAround, type GeoPoint, type MapStopsResponse, mapStopsResponseSchema } from '@nearby-departures/core'
import { AtlasParseOutcome, parseAtlasCsv } from '../../server/src/stop-index/atlas-parse.ts'
import { findMapStops } from '../../server/src/stop-index/map-stops.ts'
import {
  parseTrafficPointsCsv,
  platformsByStopIdOf,
  TrafficPointsParseOutcome,
} from '../../server/src/stop-index/traffic-points-parse.ts'

interface MapStopsScenario {
  name: string
  centre: GeoPoint
}

const serverFixtures = join(import.meta.dirname, '..', '..', 'server', 'test', 'fixtures')
const outputDirectory = join(import.meta.dirname, 'fixtures')
const boxReachMeters = 500
const scenarios: MapStopsScenario[] = [
  { name: 'bel-air', centre: { latitude: 46.20473053612, longitude: 6.14304938909 } },
  { name: 'cornavin', centre: { latitude: 46.20973474672, longitude: 6.14243773412 } },
]

const atlas = parseAtlasCsv(await readFile(join(serverFixtures, 'atlas-sample-map.csv'), 'utf8'))
const trafficPoints = parseTrafficPointsCsv(await readFile(join(serverFixtures, 'traffic-points.geneva.csv'), 'utf8'))

if (atlas.outcome !== AtlasParseOutcome.Parsed || trafficPoints.outcome !== TrafficPointsParseOutcome.Parsed) {
  throw new Error('The server map fixtures do not parse')
}

const index = { stops: atlas.stops, platformsByStopId: platformsByStopIdOf(trafficPoints.platforms) }

for (const { name, centre } of scenarios) {
  const response: MapStopsResponse = { stops: findMapStops(index, boxAround(centre, boxReachMeters)) }

  mapStopsResponseSchema.parse(response)
  await writeFile(join(outputDirectory, `map-stops.${name}.json`), `${JSON.stringify(response, null, 2)}\n`)
  console.log(`map-stops.${name}.json: ${String(response.stops.length)} stops`)
}
