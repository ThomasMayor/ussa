import { readFile } from 'node:fs/promises'
import {
  clockThresholdMinutes,
  type Departure,
  groupWayOuts,
  type NearbyBoard,
  nearbyBoardSchema,
  sortWayOuts,
  walkingMilliseconds,
  type WayOut,
  wayOutKeys,
  Reach,
} from '@nearby-departures/core'
import { fixturePath } from './announcements.ts'
import type { NearbyFixture } from './api-fixtures.ts'

export const rowsKeptAsRecorded = 8
export const rowsWithALateFourthTime = 2

const millisecondsPerMinute = 60_000
const fourthTimeDelayMilliseconds = (clockThresholdMinutes + 1.5) * millisecondsPerMinute
const tooLateShareOfTheWalk = [0.25, 0.5, 0.75]

function lateFourthTimesOf(wayOut: WayOut, board: NearbyBoard, now: number): Departure[] {
  const template = wayOut.nextDepartures[0]
  const walkingDistanceMeters = board.stops.find((stop) => stop.id === wayOut.attachedStopId)?.walkingDistanceMeters
  if (template === undefined || walkingDistanceMeters === undefined) {
    throw new Error(`Row ${wayOut.lineCode} has no departure or no walk to build a late 4th time from`)
  }

  const walk = walkingMilliseconds(walkingDistanceMeters)
  const times = [...tooLateShareOfTheWalk.map((share) => now + share * walk), now + fourthTimeDelayMilliseconds]

  return times.map((at, index) => {
    const timestamp = new Date(at).toISOString()

    return {
      ...template,
      timetabledAt: timestamp,
      estimatedAt: timestamp,
      cancelled: false,
      tripId: `${template.tripId}|late-fourth-${String(index)}`,
    }
  })
}

export async function boardWithLateFourthTimes(fixture: NearbyFixture): Promise<NearbyBoard> {
  const board = nearbyBoardSchema.parse(JSON.parse(await readFile(fixturePath(fixture), 'utf8')))
  const now = Date.parse(board.generatedAt)
  const wayOuts = sortWayOuts(groupWayOuts(board.departures, now, board.stops, Reach.FromRider))
  const keyOf = wayOutKeys(board.departures)
  const keptKeys = new Set(wayOuts.slice(0, rowsKeptAsRecorded).map(({ key }) => key))
  const rebuilt = wayOuts.slice(rowsKeptAsRecorded, rowsKeptAsRecorded + rowsWithALateFourthTime)

  return {
    ...board,
    departures: [
      ...board.departures.filter((departure) => keptKeys.has(keyOf(departure))),
      ...rebuilt.flatMap((wayOut) => lateFourthTimesOf(wayOut, board, now)),
    ],
  }
}
