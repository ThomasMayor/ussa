import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createTrafficPointsSource,
  downloadTrafficPoints,
  trafficPointsPermalink,
} from '../src/stop-index/traffic-points-download.ts'
import {
  parseTrafficPointsCsv,
  platformsByStopIdOf,
  type TrafficPoint,
  TrafficPointsParseOutcome,
} from '../src/stop-index/traffic-points-parse.ts'

const fixture = await readFile(join(import.meta.dirname, 'fixtures', 'traffic-points.geneva.csv'), 'utf8')
const [headerLine = '', ...fixtureRows] = fixture.trimEnd().split('\n')
const header = headerLine.replace(/^\uFEFF/, '').split(';')
const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'
const station = 'ch:1:sloid:1008'
const montessuit = 'ch:1:sloid:1400021'
const lachenal = 'ch:1:sloid:1400027'
const keptRowsOfTheFixture = 82
const cachedCsvName = 'atlas-traffic-points.csv'

type FetchFunction = typeof fetch

function parsedPoints(csv: string): TrafficPoint[] {
  const parsed = parseTrafficPointsCsv(csv)

  if (parsed.outcome !== TrafficPointsParseOutcome.Parsed) {
    throw new Error(`The file was refused: ${parsed.reason}`)
  }

  return parsed.platforms
}

function rowWith(fields: Record<string, string>): string {
  const [firstBelAirRow = ''] = fixtureRows.filter((row) => row.includes(`;${belAir};`))
  const values = firstBelAirRow.split(';')

  return header.map((column, index) => fields[column] ?? values[index] ?? '').join(';')
}

function fileWith(...rows: string[]): string {
  return `${headerLine}\n${rows.join('\n')}\n`
}

function designationsAt(points: readonly TrafficPoint[], stopId: string): string[] {
  return (platformsByStopIdOf(points).get(stopId) ?? []).map(({ designation }) => designation)
}

describe('parseTrafficPointsCsv (data-model TrafficPoint, research R7)', () => {
  const points = parsedPoints(fixture)

  it('reads the file with its byte order mark and its semicolons', () => {
    expect(fixture.startsWith('\uFEFF')).toBe(true)
    expect(points).toHaveLength(keptRowsOfTheFixture)
    expect(parseTrafficPointsCsv(fixture)).toMatchObject({ skippedRows: 0 })
  })

  it('gives each platform its stop, its designation and its point', () => {
    expect(points.find((point) => point.servicePointSloid === belAir && point.designation === 'A')).toEqual({
      servicePointSloid: belAir,
      designation: 'A',
      latitude: 46.20486923237,
      longitude: 6.14346458213,
    })
  })

  it('keeps only boarding platforms that have a designation and a position', () => {
    const stopIds = new Set(points.map(({ servicePointSloid }) => servicePointSloid))

    expect(fixture).toContain('BOARDING_AREA')
    expect(fixture).toContain('Annemasse, Louis Lachenal')
    expect(fixture).toContain('Basel SBB')
    expect(stopIds.has(lachenal)).toBe(false)
    expect(stopIds.has('ch:1:sloid:10')).toBe(false)
    expect(points.every(({ designation }) => designation !== '' && designation !== 'Alle')).toBe(true)
    expect(designationsAt(points, station)).not.toContain('Perron 1')
    expect(parsedPoints(fileWith(rowWith({ trafficPointElementType: 'BOARDING_AREA' })))).toHaveLength(0)
    expect(parsedPoints(fileWith(rowWith({ trafficPointElementType: 'BOARDING_PLATFORM' })))).toHaveLength(1)
  })

  it('leaves out a designation that is no platform name: longer than 8 characters', () => {
    expect(fixture).toContain('Ascenseur extérieur quai 2')
    expect(points.some(({ designation }) => designation.length > 8)).toBe(false)
    expect(parsedPoints(fileWith(rowWith({ designation: '12345678' })))).toHaveLength(1)
    expect(parsedPoints(fileWith(rowWith({ designation: '123456789' })))).toHaveLength(0)
  })

  it('keeps a row whose status is VALIDATED, and every row of a file that has no status column', () => {
    const withoutStatus = fixture
      .trimEnd()
      .split('\n')
      .map((line) => line.split(';').slice(0, -1).join(';'))
      .join('\n')

    expect(header.at(-1)).toBe('status')
    expect(parsedPoints(fileWith(rowWith({ status: 'DRAFT' }), rowWith({ status: 'REVOKED' })))).toHaveLength(0)
    expect(parsedPoints(withoutStatus)).toHaveLength(keptRowsOfTheFixture)
  })

  it('leaves out a platform that names no stop', () => {
    expect(parsedPoints(fileWith(rowWith({ parentSloidServicePoint: '' })))).toHaveLength(0)
  })

  it('skips a malformed row, counts it, and keeps the others', () => {
    const cut = rowWith({}).split(';').slice(0, 5).join(';')
    const parsed = parseTrafficPointsCsv(fileWith(rowWith({ designation: 'A' }), cut, rowWith({ designation: 'B' })))

    expect(parsed).toMatchObject({ outcome: TrafficPointsParseOutcome.Parsed, skippedRows: 1 })
    expect(parsedPoints(fileWith(rowWith({ designation: 'A' }), cut, rowWith({ designation: 'B' })))).toHaveLength(2)
  })

  it('skips and counts a row whose position is no number or is nowhere', () => {
    const parsed = parseTrafficPointsCsv(
      fileWith(rowWith({ wgs84North: 'north' }), rowWith({ wgs84East: '181' }), rowWith({ wgs84North: '46,2' })),
    )

    expect(parsed).toMatchObject({ outcome: TrafficPointsParseOutcome.Parsed, platforms: [], skippedRows: 3 })
  })

  it('refuses a file without the columns it reads, naming them', () => {
    const parsed = parseTrafficPointsCsv('sloid;designation;wgs84East\nch:1:sloid:1;A;6.1\n')

    expect(parsed.outcome).toBe(TrafficPointsParseOutcome.Invalid)
    expect(parsed).toMatchObject({
      reason: 'missing columns: parentSloidServicePoint, trafficPointElementType, wgs84North',
    })
    expect(parseTrafficPointsCsv('').outcome).toBe(TrafficPointsParseOutcome.Invalid)
  })

  it('reads a file with Windows line ends', () => {
    expect(parsedPoints(fixture.replaceAll('\n', '\r\n'))).toHaveLength(keptRowsOfTheFixture)
  })
})

describe('platformsByStopIdOf (the platforms of a stop, FR-005)', () => {
  const points = parsedPoints(fixture)

  it('joins the platforms to their stop by parentSloidServicePoint, sorted by designation', () => {
    expect(designationsAt(points, belAir)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'Z'])
    expect(designationsAt(points, montessuit)).toEqual(['A', 'M'])
    expect(designationsAt(points, lachenal)).toEqual([])
  })

  it('sorts numbered platforms as numbers and keeps two platforms that share a designation', () => {
    expect(designationsAt(points, station)).toEqual(['1', '2', '3', '4', '5', '5', '6', '7', '10'])
    expect(designationsAt(points, cornavin)).toEqual([
      'A',
      'B',
      'C',
      'D',
      'E',
      'F',
      'G',
      'G',
      'H',
      'I',
      'J',
      'K',
      'L',
      'P',
    ])
  })

  it('gives each platform its designation and its point only', () => {
    expect((platformsByStopIdOf(points).get(montessuit) ?? []).map((platform) => Object.keys(platform))).toEqual([
      ['designation', 'latitude', 'longitude'],
      ['designation', 'latitude', 'longitude'],
    ])
    expect(platformsByStopIdOf(points).size).toBe(17)
  })
})

describe('the traffic point file in DATA_DIR (research R7)', () => {
  let dataDirectory: string
  let problems: string[]

  function serving(csv: string, status = 200) {
    return vi.fn<FetchFunction>(() => Promise.resolve(new Response(csv, { status })))
  }

  function sourceWith(fetchFunction: FetchFunction, minimumPlatforms = 50) {
    return createTrafficPointsSource({
      dataDirectory,
      fetch: fetchFunction,
      minimumPlatforms,
      onProblem: (problem) => problems.push(problem),
    })
  }

  beforeEach(async () => {
    problems = []
    dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-traffic-points-'))
  })

  afterEach(async () => {
    await rm(dataDirectory, { recursive: true, force: true })
  })

  it('downloads the file through its permalink, with a size limit', async () => {
    const fetchFunction = serving(fixture)

    await expect(downloadTrafficPoints(fetchFunction)).resolves.toBe(fixture.replace(/^\uFEFF/, ''))
    expect(fetchFunction.mock.calls[0]?.[0]).toBe(trafficPointsPermalink)
    expect(trafficPointsPermalink).toBe(
      'https://data.opentransportdata.swiss/dataset/traffic-point-v2/resource_permalink/actual-date-world-traffic-point.csv',
    )
    await expect(downloadTrafficPoints(serving(fixture), { maximumBytes: 1000 })).rejects.toThrow(/larger than/)
  })

  it('loads nothing when DATA_DIR holds no copy, without downloading', async () => {
    const fetchFunction = serving(fixture)

    await expect(sourceWith(fetchFunction).load()).resolves.toBeUndefined()
    expect(fetchFunction).not.toHaveBeenCalled()
    expect(problems).toEqual([])
  })

  it('refreshes from the download and keeps the copy in DATA_DIR, which the next start loads', async () => {
    const refreshed = await sourceWith(serving(fixture)).refresh()

    expect(refreshed?.get(belAir)).toHaveLength(8)
    expect(await readFile(join(dataDirectory, cachedCsvName), 'utf8')).toBe(fixture.replace(/^\uFEFF/, ''))

    const offline = vi.fn<FetchFunction>(() => Promise.reject(new TypeError('fetch failed')))
    const loaded = await sourceWith(offline).load()

    expect(loaded?.get(belAir)).toHaveLength(8)
    expect(offline).not.toHaveBeenCalled()
  })

  it('keeps the last good copy and says so without an address when the download fails', async () => {
    await sourceWith(serving(fixture)).refresh()
    const source = sourceWith(serving('gone', 503))

    await expect(source.refresh()).resolves.toBeUndefined()
    expect(problems).toEqual(['platforms refresh failed: Traffic point file download failed with HTTP 503'])
    expect(problems.join(' ')).not.toMatch(/https?:|opentransportdata/)
    expect((await source.load())?.get(belAir)).toHaveLength(8)
  })

  it('refuses a file it cannot read or one with too few platforms, and keeps the copy it had', async () => {
    await sourceWith(serving(fixture)).refresh()

    await expect(sourceWith(serving('not a traffic point file')).refresh()).resolves.toBeUndefined()
    await expect(sourceWith(serving(fixture), 100).refresh()).resolves.toBeUndefined()
    expect(problems).toEqual([
      'platforms refresh failed: missing columns: parentSloidServicePoint, designation, trafficPointElementType, wgs84East, wgs84North',
      'platforms refresh failed: 82 platforms, below the minimum of 100',
    ])
    expect((await sourceWith(serving(fixture)).load())?.get(belAir)).toHaveLength(8)
  })

  it('refuses a file of fewer than 5,000 platforms by default', async () => {
    const source = createTrafficPointsSource({
      dataDirectory,
      fetch: serving(fixture),
      onProblem: (problem) => problems.push(problem),
    })

    await expect(source.refresh()).resolves.toBeUndefined()
    expect(problems).toEqual(['platforms refresh failed: 82 platforms, below the minimum of 5000'])
  })

  it('says how many rows it skipped, in a file it takes', async () => {
    const cut = rowWith({}).split(';').slice(0, 5).join(';')

    expect((await sourceWith(serving(`${fixture.trimEnd()}\n${cut}\n${cut}\n`)).refresh())?.get(belAir)).toHaveLength(8)
    expect(problems).toEqual(['2 invalid traffic point rows skipped'])
  })

  it('ignores a copy in DATA_DIR that it cannot read, and reports it', async () => {
    await writeFile(join(dataDirectory, cachedCsvName), 'not a traffic point file')

    await expect(sourceWith(serving(fixture)).load()).resolves.toBeUndefined()
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/^cached platforms copy ignored: /)
  })

  it('gives the platforms even when DATA_DIR cannot keep the copy, and reports it', async () => {
    const source = createTrafficPointsSource({
      dataDirectory: join(dataDirectory, 'missing', '\0'),
      fetch: serving(fixture),
      minimumPlatforms: 50,
      onProblem: (problem) => problems.push(problem),
    })

    expect((await source.refresh())?.get(belAir)).toHaveLength(8)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/^platforms copy not written: /)
  })

  it('stops a download when asked', async () => {
    const hanging: FetchFunction = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'))
        })
      })
    const stopping = new AbortController()
    const refreshing = sourceWith(hanging).refresh(stopping.signal)
    stopping.abort()

    await expect(refreshing).resolves.toBeUndefined()
    expect(problems).toEqual([])
  })
})
