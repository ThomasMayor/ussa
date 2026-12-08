import { type Stop, stopSchema, TransportMode, never } from '@nearby-departures/core'
import { z } from 'zod'
import { withUnlistedModes } from './unlisted-modes.ts'

export enum AtlasParseOutcome {
  Parsed = 'Parsed',
  Invalid = 'Invalid',
}

export interface ParsedAtlas {
  outcome: AtlasParseOutcome.Parsed
  stops: Stop[]
  skippedRows: number
}

export interface InvalidAtlas {
  outcome: AtlasParseOutcome.Invalid
  reason: string
}

export type AtlasParseResult = ParsedAtlas | InvalidAtlas

enum AtlasMode {
  Bus = 'BUS',
  Tram = 'TRAM',
  Train = 'TRAIN',
  RackRailway = 'RACK_RAILWAY',
  Metro = 'METRO',
  Boat = 'BOAT',
  CableRailway = 'CABLE_RAILWAY',
  CableCar = 'CABLE_CAR',
  Chairlift = 'CHAIRLIFT',
  Unknown = 'UNKNOWN',
  Elevator = 'ELEVATOR',
}

const atlasRowSchema = z.object({
  sloid: z.string(),
  designationOfficial: z.string(),
  wgs84North: z.string(),
  wgs84East: z.string(),
  stopPoint: z.string(),
  stopPointType: z.string(),
  meansOfTransport: z.string(),
  status: z.string(),
  hasGeolocation: z.string(),
  isoCountryCode: z.string(),
})

type AtlasRow = z.infer<typeof atlasRowSchema>

const requiredColumns = atlasRowSchema.keyof().options

const swissCountryCode = 'CH'
const fieldSeparator = ';'
const modeSeparator = '|'
const byteOrderMark = /^\uFEFF/
const atlasModeSchema = z.enum(AtlasMode)
const coordinateSchema = z
  .string()
  .regex(/^-?\d+(\.\d+)?$/)
  .transform((value) => Number(value))

function transportModeOf(mode: AtlasMode): TransportMode | undefined {
  switch (mode) {
    case AtlasMode.Bus:
      return TransportMode.Bus
    case AtlasMode.Tram:
      return TransportMode.Tram
    case AtlasMode.Train:
    case AtlasMode.RackRailway:
    case AtlasMode.Metro:
      return TransportMode.Train
    case AtlasMode.Boat:
      return TransportMode.Boat
    case AtlasMode.CableRailway:
    case AtlasMode.CableCar:
    case AtlasMode.Chairlift:
      return TransportMode.CableTransport
    case AtlasMode.Unknown:
      return TransportMode.Unknown
    case AtlasMode.Elevator:
      return undefined
    default:
      return never(mode)
  }
}

function isKeptByFilter(row: AtlasRow): boolean {
  return (
    row.stopPoint === 'true' &&
    row.status === 'VALIDATED' &&
    row.hasGeolocation === 'true' &&
    row.stopPointType !== 'OUT_OF_ORDER'
  )
}

enum RowOutcome {
  Kept = 'Kept',
  FilteredOut = 'FilteredOut',
  Invalid = 'Invalid',
  UnknownMode = 'UnknownMode',
}

interface KeptRow {
  outcome: RowOutcome.Kept
  stop: Stop
}

interface FilteredOutRow {
  outcome: RowOutcome.FilteredOut
}

interface InvalidRow {
  outcome: RowOutcome.Invalid
}

interface UnknownModeRow {
  outcome: RowOutcome.UnknownMode
  mode: string
}

type RowResult = KeptRow | FilteredOutRow | InvalidRow | UnknownModeRow

const maximumInvalidRowShare = 0.01

function invalid(reason: string): InvalidAtlas {
  return { outcome: AtlasParseOutcome.Invalid, reason }
}

function rowResult(row: AtlasRow): RowResult {
  if (!isKeptByFilter(row)) {
    return { outcome: RowOutcome.FilteredOut }
  }

  const modes: TransportMode[] = []
  for (const value of row.meansOfTransport.split(modeSeparator)) {
    const atlasMode = atlasModeSchema.safeParse(value)
    if (!atlasMode.success) {
      return { outcome: RowOutcome.UnknownMode, mode: value }
    }

    const mode = transportModeOf(atlasMode.data)
    if (mode !== undefined && !modes.includes(mode)) {
      modes.push(mode)
    }
  }

  if (modes.length === 0) {
    return { outcome: RowOutcome.FilteredOut }
  }

  const latitude = coordinateSchema.safeParse(row.wgs84North)
  const longitude = coordinateSchema.safeParse(row.wgs84East)
  const stop = stopSchema.safeParse({
    id: row.sloid,
    name: row.designationOfficial,
    latitude: latitude.data,
    longitude: longitude.data,
    modes,
  })
  if (!stop.success) {
    return { outcome: RowOutcome.Invalid }
  }

  return {
    outcome: RowOutcome.Kept,
    stop: row.isoCountryCode === swissCountryCode ? stop.data : withUnlistedModes(stop.data),
  }
}

export function parseAtlasCsv(csv: string): AtlasParseResult {
  const [headerLine = '', ...rowLines] = csv.replace(byteOrderMark, '').split(/\r?\n/)
  const header = headerLine.split(fieldSeparator)
  const missingColumns = requiredColumns.filter((column) => !header.includes(column))
  if (missingColumns.length > 0) {
    return invalid(`missing columns: ${missingColumns.join(', ')}`)
  }

  const stops: Stop[] = []
  let skippedRows = 0
  for (const [index, line] of rowLines.entries()) {
    if (line === '') {
      continue
    }

    const fields = line.split(fieldSeparator)
    if (fields.length !== header.length) {
      skippedRows += 1
      continue
    }

    const row = atlasRowSchema.parse(Object.fromEntries(header.map((column, field) => [column, fields[field]])))
    const result = rowResult(row)
    switch (result.outcome) {
      case RowOutcome.Kept:
        stops.push(result.stop)
        break
      case RowOutcome.FilteredOut:
        break
      case RowOutcome.Invalid:
        skippedRows += 1
        break
      case RowOutcome.UnknownMode:
        return invalid(`line ${String(index + 2)}: unknown atlas mode ${JSON.stringify(result.mode)}`)
      default:
        return never(result)
    }
  }

  if (skippedRows > (stops.length + skippedRows) * maximumInvalidRowShare) {
    return invalid(`${String(skippedRows)} invalid rows of ${String(stops.length + skippedRows)} kept rows`)
  }

  return { outcome: AtlasParseOutcome.Parsed, stops, skippedRows }
}
