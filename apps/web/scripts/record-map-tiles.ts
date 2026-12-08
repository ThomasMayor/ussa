import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod/mini'

interface Tile {
  zoom: number
  x: number
  y: number
  why: string
}

const recordedSchema = z.array(
  z.object({
    tile: z.string(),
    status: z.number(),
    bytes: z.number(),
    headers: z.record(z.string(), z.string()),
  }),
)

type Recorded = z.infer<typeof recordedSchema>

const origin = 'https://vector.openstreetmap.org'
const tileSet = 'shortbread_v1'
const outputDirectory = join(import.meta.dirname, '..', 'e2e', 'fixtures', 'map-tiles')
const recordedPath = join(outputDirectory, 'recorded.json')
const pauseBetweenRequestsMilliseconds = 1000
const downloadLimitMilliseconds = 20_000
const keptHeaders = [
  'content-type',
  'content-encoding',
  'content-length',
  'cache-control',
  'expires',
  'etag',
  'last-modified',
  'age',
]

const aroundBelAirAndCornavin: Tile[] = [8470, 8471, 8472].flatMap((x) =>
  [5814, 5815, 5816, 5817].map((y) => ({ zoom: 14, x, y, why: 'around Bel-Air and Cornavin' })),
)
const tiles: Tile[] = [
  ...aroundBelAirAndCornavin,
  { zoom: 14, x: 8475, y: 5816, why: 'Annemasse' },
  { zoom: 13, x: 4235, y: 2907, why: 'Geneva at zoom 13' },
  { zoom: 12, x: 2117, y: 1453, why: 'Geneva at zoom 12' },
  { zoom: 11, x: 1058, y: 726, why: 'Geneva at zoom 11' },
  { zoom: 10, x: 529, y: 363, why: 'Geneva at zoom 10' },
  { zoom: 9, x: 264, y: 181, why: 'Geneva at zoom 9' },
  { zoom: 14, x: 6000, y: 6000, why: 'open Atlantic, expected to hold no feature' },
]

function nameOf({ zoom, x, y }: Tile): string {
  return `${String(zoom)}-${String(x)}-${String(y)}`
}

function contactOf(argumentsGiven: readonly string[]): string | undefined {
  const at = argumentsGiven.indexOf('--contact')
  const contact = at === -1 ? undefined : argumentsGiven[at + 1]

  return contact !== undefined && /^[\x20-\x7E]{1,200}$/.test(contact) ? contact : undefined
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  )
}

async function alreadyRecorded(): Promise<Recorded> {
  return recordedSchema.parse(JSON.parse(await readFile(recordedPath, 'utf8').catch(() => '[]')))
}

const contact = contactOf(process.argv.slice(2))

if (contact === undefined) {
  console.error(
    'Usage: pnpm --filter @nearby-departures/web record-map-tiles --contact <address>\n' +
      `Records ${String(tiles.length)} map tiles, one request each, from ${origin} (OpenStreetMap Foundation).\n` +
      'The contact (1 to 200 printable ASCII characters, the value of MAP_TILES_CONTACT) travels in the User-Agent\n' +
      'of every request. A tile already recorded is never asked again.',
  )
  process.exit(1)
}

await mkdir(outputDirectory, { recursive: true })
const recorded = await alreadyRecorded()

for (const tile of tiles) {
  const name = nameOf(tile)

  if (recorded.some((entry) => entry.tile === name) || (await exists(join(outputDirectory, `${name}.mvt`)))) {
    console.log(`${name}: already recorded, not asked again`)
    continue
  }

  const response = await fetch(`${origin}/${tileSet}/${String(tile.zoom)}/${String(tile.x)}/${String(tile.y)}.mvt`, {
    headers: { 'User-Agent': `nearby-departures (+${contact})` },
    signal: AbortSignal.timeout(downloadLimitMilliseconds),
  })
  const body = Buffer.from(await response.arrayBuffer())
  const headers = Object.fromEntries(
    keptHeaders.flatMap((header): [string, string][] => {
      const value = response.headers.get(header)

      return value === null ? [] : [[header, value]]
    }),
  )

  recorded.push({ tile: name, status: response.status, bytes: body.byteLength, headers })
  await writeFile(recordedPath, `${JSON.stringify(recorded, null, 2)}\n`)

  if (response.ok && body.byteLength > 0) {
    await writeFile(join(outputDirectory, `${name}.mvt`), body, { flag: 'wx' })
  }

  console.log(`${name} (${tile.why}): HTTP ${String(response.status)}, ${String(body.byteLength)} bytes`)
  await new Promise((resolve) => setTimeout(resolve, pauseBetweenRequestsMilliseconds))
}

console.log(`Done: ${String(recorded.length)} tiles in recorded.json. Write the date into the README beside them.`)
