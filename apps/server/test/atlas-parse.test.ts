import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Stop, stopSchema, TransportMode, never } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { AtlasParseOutcome, type AtlasParseResult, parseAtlasCsv } from '../src/stop-index/atlas-parse.ts'

const sample = readFileSync(join(import.meta.dirname, 'fixtures', 'atlas-sample.csv'), 'utf8')
const [header = '', ...sampleRows] = sample
  .replace(/^\uFEFF/, '')
  .trimEnd()
  .split('\n')
const columns = header.split(';')

function stopsOf(result: AtlasParseResult): Stop[] {
  switch (result.outcome) {
    case AtlasParseOutcome.Parsed:
      return result.stops
    case AtlasParseOutcome.Invalid:
      throw new Error(`Expected stops, got: ${result.reason}`)
    default:
      return never(result)
  }
}

function reasonOf(result: AtlasParseResult): string {
  switch (result.outcome) {
    case AtlasParseOutcome.Parsed:
      throw new Error(`Expected a failure, got ${String(result.stops.length)} stops`)
    case AtlasParseOutcome.Invalid:
      return result.reason
    default:
      return never(result)
  }
}

function rowOf(sloid: string): string {
  const row = sampleRows.find((line) => line.split(';')[columns.indexOf('sloid')] === sloid)
  if (row === undefined) {
    throw new Error(`No sample row ${sloid}`)
  }

  return row
}

function withField(row: string, column: string, value: string): string {
  const fields = row.split(';')
  fields[columns.indexOf(column)] = value
  return fields.join(';')
}

function csvOf(...rows: string[]): string {
  return [header, ...rows].join('\n')
}

const belAir = rowOf('ch:1:sloid:87387')
const sampleStops = stopsOf(parseAtlasCsv(sample))
const sampleStopIds = new Set(sampleStops.map((stop) => stop.id))

describe('parseAtlasCsv (FR-007, research R6)', () => {
  it('reads every stop kept by the filter as a valid stop', () => {
    expect(sampleStops).toHaveLength(47)
    for (const stop of sampleStops) {
      expect(stopSchema.safeParse(stop).success).toBe(true)
    }
  })

  it('reads the id, official name, WGS84 position and modes of a stop', () => {
    expect(sampleStops.find((stop) => stop.id === 'ch:1:sloid:87387')).toEqual({
      id: 'ch:1:sloid:87387',
      name: 'Genève, Bel-Air',
      latitude: 46.20473053612,
      longitude: 6.14304938909,
      modes: [TransportMode.Bus, TransportMode.Tram],
    })
  })

  it('keeps both Geneva stations, which are two separate stops (AS-3.3)', () => {
    expect(sampleStopIds).toContain('ch:1:sloid:1008')
    expect(sampleStopIds).toContain('ch:1:sloid:87057')
  })

  it.each([
    ['ch:1:sloid:11853', 'REVOKED'],
    ['ch:1:sloid:10502', 'DRAFT'],
    ['ch:1:sloid:79307', 'OUT_OF_ORDER'],
    ['ch:1:sloid:1187', 'not a stop point'],
    ['ch:1:sloid:1109679', 'without geolocation'],
    ['ch:1:sloid:30019', 'served only by an elevator'],
  ])('leaves out %s, %s', (sloid) => {
    expect(sample).toContain(`;${sloid};`)
    expect(sampleStopIds).not.toContain(sloid)
  })

  it('keeps a stop whose official modes are unknown, as Unknown', () => {
    expect(sampleStops.find((stop) => stop.id === 'ch:1:sloid:1400340')?.modes).toEqual([TransportMode.Unknown])
  })

  it('keeps Unknown next to a known mode', () => {
    expect(sampleStops.find((stop) => stop.id === 'ch:1:sloid:1400518')?.modes).toEqual([
      TransportMode.Bus,
      TransportMode.Unknown,
    ])
  })

  it.each([
    ['ch:1:sloid:1400019', "Ambilly, Croix-d'Ambilly", [TransportMode.Bus, TransportMode.Tram, TransportMode.Unknown]],
    ['ch:1:sloid:1401710', 'Chens-sur-Léman (F) (lac)', [TransportMode.Boat, TransportMode.Unknown]],
    ['ch:1:sloid:1110362', 'Zugspitze (Bergstation)', [TransportMode.CableTransport, TransportMode.Unknown]],
    ['ch:1:sloid:1400340', 'Annemasse, Lycée des Glières', [TransportMode.Unknown]],
    ['ch:1:sloid:1400518', 'Contamine-sur-Arve, H Findrol', [TransportMode.Bus, TransportMode.Unknown]],
  ])(
    'adds Unknown to the modes of %s (%s), outside Switzerland, where atlas lists only the modes of Swiss operators (owner decision, Phase 10)',
    (sloid, _name, modes) => {
      expect(sampleStops.find((stop) => stop.id === sloid)?.modes).toEqual(modes)
    },
  )

  it('adds Unknown to a stop without a country', () => {
    const stops = stopsOf(parseAtlasCsv(csvOf(withField(belAir, 'isoCountryCode', ''))))
    expect(stops[0]?.modes).toEqual([TransportMode.Bus, TransportMode.Tram, TransportMode.Unknown])
  })

  it.each([
    ['BUS', [TransportMode.Bus]],
    ['TRAM', [TransportMode.Tram]],
    ['TRAIN', [TransportMode.Train]],
    ['RACK_RAILWAY', [TransportMode.Train]],
    ['METRO', [TransportMode.Train]],
    ['BOAT', [TransportMode.Boat]],
    ['CABLE_RAILWAY', [TransportMode.CableTransport]],
    ['CABLE_CAR', [TransportMode.CableTransport]],
    ['CHAIRLIFT', [TransportMode.CableTransport]],
    ['UNKNOWN', [TransportMode.Unknown]],
    ['BUS|ELEVATOR', [TransportMode.Bus]],
    ['CABLE_CAR|CHAIRLIFT', [TransportMode.CableTransport]],
    ['TRAIN|BUS|TRAM', [TransportMode.Train, TransportMode.Bus, TransportMode.Tram]],
  ])('maps the atlas modes %s to %j', (meansOfTransport, modes) => {
    const stops = stopsOf(parseAtlasCsv(csvOf(withField(belAir, 'meansOfTransport', meansOfTransport))))
    expect(stops[0]?.modes).toEqual(modes)
  })

  it('reads a file with Windows line endings, with or without a BOM, and a final empty line', () => {
    const crlf = `${csvOf(belAir).replaceAll('\n', '\r\n')}\r\n`
    expect(stopsOf(parseAtlasCsv(crlf))).toHaveLength(1)
    expect(stopsOf(parseAtlasCsv(`\uFEFF${crlf}`))).toHaveLength(1)
  })

  it('reads a file with columns in another order', () => {
    const reversed = [header, belAir].map((line) => line.split(';').reverse().join(';')).join('\n')
    expect(stopsOf(parseAtlasCsv(reversed))[0]?.id).toBe('ch:1:sloid:87387')
  })
})

describe('parseAtlasCsv failures, which keep the previous index (FR-008)', () => {
  it.each(['sloid', 'designationOfficial', 'wgs84North', 'wgs84East', 'meansOfTransport', 'status'])(
    'names the missing required column %s',
    (column) => {
      const withoutColumn = [header, belAir]
        .map((line) =>
          line
            .split(';')
            .filter((_field, index) => index !== columns.indexOf(column))
            .join(';'),
        )
        .join('\n')
      expect(reasonOf(parseAtlasCsv(withoutColumn))).toContain(column)
    },
  )

  it('fails on an atlas mode it does not know, instead of guessing', () => {
    expect(reasonOf(parseAtlasCsv(csvOf(withField(belAir, 'meansOfTransport', 'HOVERCRAFT'))))).toContain('HOVERCRAFT')
  })

  it('fails on an empty file, and reads a file without stops as no stops (the store applies a floor)', () => {
    expect(parseAtlasCsv('').outcome).toBe(AtlasParseOutcome.Invalid)
    expect(stopsOf(parseAtlasCsv(header))).toEqual([])
  })
})

describe('parseAtlasCsv invalid rows (owner decision of 2026-11-19)', () => {
  const manyStops = Array.from({ length: 150 }, (_value, index) =>
    withField(belAir, 'sloid', `ch:1:sloid:${String(90_000 + index)}`),
  )

  it.each([
    ['wgs84North', 'north'],
    ['wgs84East', ''],
    ['sloid', 'ch:1:sloid:87387:0:1'],
    ['designationOfficial', ''],
  ])('skips and counts a kept stop with an invalid %s', (column, value) => {
    const result = parseAtlasCsv(csvOf(...manyStops, withField(belAir, column, value)))
    expect(result).toMatchObject({ outcome: AtlasParseOutcome.Parsed, skippedRows: 1 })
    expect(stopsOf(result)).toHaveLength(150)
  })

  it('skips and counts a row with a wrong number of fields', () => {
    expect(parseAtlasCsv(csvOf(...manyStops, `${belAir};extra`))).toMatchObject({ skippedRows: 1 })
  })

  it('fails when more than 1 % of the kept rows are invalid, and says how many', () => {
    const invalid = withField(belAir, 'wgs84North', 'north')
    expect(reasonOf(parseAtlasCsv(csvOf(...manyStops, invalid, invalid)))).toContain('2 invalid rows')
  })

  it('counts no skipped row in the recorded sample', () => {
    expect(parseAtlasCsv(sample)).toMatchObject({ skippedRows: 0 })
  })
})
