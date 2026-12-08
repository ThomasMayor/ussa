import { ApiErrorCode, mapStopsRequestSchema, type MapStopsResponse } from '@nearby-departures/core'
import type { FastifyPluginCallback } from 'fastify'
import { errorBody } from '../error-body.ts'
import { findMapStops } from '../stop-index/map-stops.ts'
import type { StopIndexStore } from '../stop-index/stop-index.ts'
import { notCounting, TotalKind, type TotalsCounter } from '../totals/totals.ts'
import { stopIndexUnavailable } from './departures-reply.ts'

const invalidRequestStatus = 400

export function mapStopsRoutes({
  stopIndex,
  totals = notCounting,
}: {
  stopIndex: Pick<StopIndexStore, 'current'>
  totals?: TotalsCounter
}): FastifyPluginCallback {
  return (v1, _options, done) => {
    v1.post('/map-stops', async (request, reply) => {
      totals.count(TotalKind.MapStopsAnswered)
      reply.header('cache-control', 'no-store')
      const parsed = mapStopsRequestSchema.safeParse(request.body)

      if (!parsed.success) {
        return reply
          .code(invalidRequestStatus)
          .send(errorBody(ApiErrorCode.InvalidRequest, 'Invalid map stops request'))
      }

      const index = stopIndex.current()

      if (index === undefined) {
        return stopIndexUnavailable(reply)
      }

      const response: MapStopsResponse = { stops: findMapStops(index, parsed.data) }

      return response
    })
    done()
  }
}
