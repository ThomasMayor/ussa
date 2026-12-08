import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { extractFrenchStations } from './french-stations.ts'

const outputPath = join(import.meta.dirname, '..', 'data', 'french-railway-stations.json')
const stopsTxtPath = process.argv[2]
if (stopsTxtPath === undefined) {
  console.error('Usage: pnpm --filter @nearby-departures/server extract-french-stations <path to GTFS stops.txt>')
  process.exit(1)
}

const stations = extractFrenchStations(await readFile(stopsTxtPath, 'utf8'))
await writeFile(outputPath, `${JSON.stringify(stations, null, 2)}\n`)
console.log(`${String(stations.length)} stations written to ${outputPath}`)
