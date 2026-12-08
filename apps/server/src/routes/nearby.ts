import { ApiErrorCode, type NearbyBoard, nearbyRequestSchema } from '@nearby-departures/core'
import type { FastifyPluginCallback } from 'fastify'
import type { DeparturesService } from '../departures/departures-service.ts'
import { errorBody } from '../error-body.ts'
import { findNearbyStops } from '../stop-index/nearby.ts'
import type { StopIndexStore } from '../stop-index/stop-index.ts'
import { notCounting, TotalKind, type TotalsCounter } from '../totals/totals.ts'
import { replyWithBoard, stopIndexUnavailable } from './departures-reply.ts'

export interface NearbyRouteDependencies {
  stopIndex: Pick<StopIndexStore, 'current'>
  departures: DeparturesService
  now?: () => number
  totals?: TotalsCounter
}

const invalidRequestStatus = 400

export function nearbyRoutes({
  stopIndex,
  departures,
  now = Date.now,
  totals = notCounting,
}: NearbyRouteDependencies): FastifyPluginCallback {
  return (v1, _options, done) => {
    v1.post('/nearby', async (request, reply) => {
      totals.count(TotalKind.NearbyBoardsAnswered)
      const parsed = nearbyRequestSchema.safeParse(request.body)
      if (!parsed.success) {
        return reply.code(invalidRequestStatus).send(errorBody(ApiErrorCode.InvalidRequest, 'Invalid nearby request'))
      }

      const index = stopIndex.current()
      if (index === undefined) {
        return stopIndexUnavailable(reply)
      }

      const { hiddenModes } = parsed.data
      const stops = findNearbyStops(index.stops, parsed.data)
      if (stops.length === 0) {
        const emptyBoard: NearbyBoard = {
          generatedAt: new Date(now()).toISOString(),
          stops,
          departures: [],
          hiddenModes,
          partialStopIds: [],
        }
        return emptyBoard
      }

      const result = await departures.departuresAt(stops, hiddenModes)
      return replyWithBoard(request, reply, result, (assembled): NearbyBoard => ({
        generatedAt: assembled.generatedAt,
        stops,
        departures: assembled.departures,
        hiddenModes,
        partialStopIds: assembled.partialStopIds,
      }))
    })
    done()
  }
}
