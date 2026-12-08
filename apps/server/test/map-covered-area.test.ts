import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isInsideCoveredArea, stopSchema } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { AtlasParseOutcome, parseAtlasCsv } from '../src/stop-index/atlas-parse.ts'
import { cachedCsvName, withoutByteOrderMark } from './support/stop-index-store.ts'

describe('the covered area of the map holds what it must (research R6, owner decision of 2026-12-01, T040)', () => {
  const liveDataDirectory = process.env.DATA_DIR

  async function stopsOutside(name: string): Promise<string[]> {
    const parsed = parseAtlasCsv(await readFile(join(import.meta.dirname, 'fixtures', name), 'utf8'))

    if (parsed.outcome !== AtlasParseOutcome.Parsed) {
      throw new Error(`${name} does not parse`)
    }

    return parsed.stops.filter((stop) => !isInsideCoveredArea(stop)).map(({ name: stopName }) => stopName)
  }

  it('holds every stop of the map fixture, around Geneva and in Annemasse', async () => {
    await expect(stopsOutside('atlas-sample-map.csv')).resolves.toEqual([])
  })

  it('holds every Swiss and Geneva-area stop of the atlas sample, and leaves out its stops far abroad', async () => {
    expect((await stopsOutside('atlas-sample.csv')).sort()).toEqual([
      'Stuttgart, Heslach Vogelrain',
      'Stuttgart, Pfaffenweg',
      'Stuttgart, Südheimer Platz',
      'Zugspitze (Bergstation)',
    ])
  })

  it('holds every French station of our own list, Bellegarde included', async () => {
    const stations = z
      .array(stopSchema)
      .parse(
        JSON.parse(await readFile(join(import.meta.dirname, '..', 'data', 'french-railway-stations.json'), 'utf8')),
      )

    expect(stations.map(({ name }) => name)).toContain('Bellegarde-sur-Valserine')
    expect(stations.filter((station) => !isInsideCoveredArea(station))).toEqual([])
  })

  it.skipIf(liveDataDirectory === undefined)('holds every Swiss stop of the real stop list in DATA_DIR', async () => {
    const csv = await readFile(join(liveDataDirectory ?? '', cachedCsvName), 'utf8').catch(() => undefined)

    if (csv === undefined) {
      return
    }

    const [headerLine = '', ...rows] = withoutByteOrderMark(csv).split(/\r?\n/)
    const header = headerLine.split(';')
    const column = (name: string) => header.indexOf(name)
    const swissOutside = rows
      .map((row) => row.split(';'))
      .filter((fields) => fields[column('isoCountryCode')] === 'CH' && fields[column('hasGeolocation')] === 'true')
      .filter(
        (fields) =>
          !isInsideCoveredArea({
            latitude: Number(fields[column('wgs84North')]),
            longitude: Number(fields[column('wgs84East')]),
          }),
      )

    expect(swissOutside).toEqual([])
  })
})
