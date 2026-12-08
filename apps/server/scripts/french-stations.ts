import { type Stop, stopSchema, TransportMode } from '@nearby-departures/core'
import { z } from 'zod'

const sncfStationPrefix = '8774'
const coachOnlyStops: ReadonlySet<string> = new Set(['8774514', '8774516', '8774517', '8774946', '8774947'])
const lemanExpressArea = { south: 45.85, north: 46.45, west: 5.75, east: 6.75 }
const quote = '"'
const separator = ','

const gtfsStopSchema = z.object({
  stop_id: z.string(),
  stop_name: z.string(),
  stop_lat: z
    .string()
    .regex(/^-?\d+(\.\d+)?$/)
    .transform(Number),
  stop_lon: z
    .string()
    .regex(/^-?\d+(\.\d+)?$/)
    .transform(Number),
  location_type: z.string(),
})

function csvFields(line: string): string[] {
  const fields: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const character = line.charAt(index)
    if (quoted) {
      if (character !== quote) {
        field += character
      } else if (line.charAt(index + 1) === quote) {
        field += quote
        index += 1
      } else {
        quoted = false
      }
    } else if (character === quote) {
      quoted = true
    } else if (character === separator) {
      fields.push(field)
      field = ''
    } else {
      field += character
    }
  }

  if (quoted) {
    throw new Error(`Unterminated quote in: ${line}`)
  }

  fields.push(field)
  return fields
}

function isInLemanExpressArea(latitude: number, longitude: number): boolean {
  return (
    latitude >= lemanExpressArea.south &&
    latitude <= lemanExpressArea.north &&
    longitude >= lemanExpressArea.west &&
    longitude <= lemanExpressArea.east
  )
}

export function extractFrenchStations(stopsTxt: string): Stop[] {
  const [headerLine = '', ...lines] = stopsTxt.replace(/^\uFEFF/, '').split(/\r?\n/)
  const header = csvFields(headerLine)
  const stations: Stop[] = []
  for (const line of lines) {
    if (line === '') {
      continue
    }

    const fields = csvFields(line)
    const gtfsStop = gtfsStopSchema.parse(Object.fromEntries(header.map((column, index) => [column, fields[index]])))
    const isStation = gtfsStop.location_type === '' || gtfsStop.location_type === '0'
    if (!isStation || !/^\d{7}$/.test(gtfsStop.stop_id) || !gtfsStop.stop_id.startsWith(sncfStationPrefix)) {
      continue
    }

    if (!isInLemanExpressArea(gtfsStop.stop_lat, gtfsStop.stop_lon)) {
      continue
    }

    stations.push(
      stopSchema.parse({
        id: gtfsStop.stop_id,
        name: gtfsStop.stop_name,
        latitude: gtfsStop.stop_lat,
        longitude: gtfsStop.stop_lon,
        modes: [coachOnlyStops.has(gtfsStop.stop_id) ? TransportMode.Bus : TransportMode.Train],
      }),
    )
  }

  return stations.sort((first, second) => first.id.localeCompare(second.id))
}
