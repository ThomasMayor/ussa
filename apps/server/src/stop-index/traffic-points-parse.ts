import { type MapPlatform, mapPlatformSchema } from '@nearby-departures/core'
import { z } from 'zod'

export interface TrafficPoint extends MapPlatform {
  servicePointSloid: string
}

export enum TrafficPointsParseOutcome {
  Parsed = 'Parsed',
  Invalid = 'Invalid',
}

export interface ParsedTrafficPoints {
  outcome: TrafficPointsParseOutcome.Parsed
  platforms: TrafficPoint[]
  skippedRows: number
}

export interface InvalidTrafficPoints {
  outcome: TrafficPointsParseOutcome.Invalid
  reason: string
}

export type TrafficPointsParseResult = ParsedTrafficPoints | InvalidTrafficPoints

interface Columns {
  stopId: number
  designation: number
  type: number
  east: number
  north: number
  status: number | undefined
}

const stopIdColumn = 'parentSloidServicePoint'
const designationColumn = 'designation'
const typeColumn = 'trafficPointElementType'
const eastColumn = 'wgs84East'
const northColumn = 'wgs84North'
const statusColumn = 'status'
const requiredColumns = [stopIdColumn, designationColumn, typeColumn, eastColumn, northColumn]
const fieldSeparator = ';'
const byteOrderMark = /^\uFEFF/
const boardingPlatform = 'BOARDING_PLATFORM'
const validated = 'VALIDATED'
const coordinateSchema = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/)
  .transform((value) => Number(value))
const platformNameSchema = mapPlatformSchema.shape.designation

function columnsOf(header: readonly string[]): Columns {
  const status = header.indexOf(statusColumn)

  return {
    stopId: header.indexOf(stopIdColumn),
    designation: header.indexOf(designationColumn),
    type: header.indexOf(typeColumn),
    east: header.indexOf(eastColumn),
    north: header.indexOf(northColumn),
    status: status === -1 ? undefined : status,
  }
}

function isPlatformWithAName(fields: readonly string[], columns: Columns): boolean {
  if (fields[columns.type] !== boardingPlatform) {
    return false
  }

  const status = columns.status === undefined ? validated : fields[columns.status]

  return (
    status === validated &&
    fields[columns.stopId] !== '' &&
    platformNameSchema.safeParse(fields[columns.designation]).success &&
    fields[columns.east] !== '' &&
    fields[columns.north] !== ''
  )
}

function trafficPointOf(fields: readonly string[], columns: Columns): TrafficPoint | undefined {
  const platform = mapPlatformSchema.safeParse({
    designation: fields[columns.designation],
    latitude: coordinateSchema.safeParse(fields[columns.north]).data,
    longitude: coordinateSchema.safeParse(fields[columns.east]).data,
  })

  return platform.success ? { servicePointSloid: fields[columns.stopId] ?? '', ...platform.data } : undefined
}

export function parseTrafficPointsCsv(csv: string): TrafficPointsParseResult {
  const [headerLine = '', ...rowLines] = csv.replace(byteOrderMark, '').split(/\r?\n/)
  const header = headerLine.split(fieldSeparator)
  const missingColumns = requiredColumns.filter((column) => !header.includes(column))

  if (missingColumns.length > 0) {
    return { outcome: TrafficPointsParseOutcome.Invalid, reason: `missing columns: ${missingColumns.join(', ')}` }
  }

  const columns = columnsOf(header)
  const platforms: TrafficPoint[] = []
  let skippedRows = 0

  for (const line of rowLines) {
    if (line === '') {
      continue
    }

    const fields = line.split(fieldSeparator)

    if (fields.length !== header.length) {
      skippedRows += 1
      continue
    }

    if (!isPlatformWithAName(fields, columns)) {
      continue
    }

    const trafficPoint = trafficPointOf(fields, columns)

    if (trafficPoint === undefined) {
      skippedRows += 1
    } else {
      platforms.push(trafficPoint)
    }
  }

  return { outcome: TrafficPointsParseOutcome.Parsed, platforms, skippedRows }
}

export function platformsByStopIdOf(trafficPoints: readonly TrafficPoint[]): Map<string, MapPlatform[]> {
  const byStopId = new Map<string, MapPlatform[]>()

  for (const { servicePointSloid, designation, latitude, longitude } of trafficPoints) {
    const platforms = byStopId.get(servicePointSloid) ?? []
    byStopId.set(servicePointSloid, platforms)
    platforms.push({ designation, latitude, longitude })
  }

  for (const platforms of byStopId.values()) {
    platforms.sort((first, second) => first.designation.localeCompare(second.designation, 'fr', { numeric: true }))
  }

  return byStopId
}
