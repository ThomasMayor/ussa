import { ApiErrorCode, type StopSearchResponse, stopSearchRequestSchema } from '@nearby-departures/core'
import type { FastifyPluginCallback } from 'fastify'
import { errorBody } from '../error-body.ts'
import { searchStops } from '../stop-index/search.ts'
import type { StopIndexStore } from '../stop-index/stop-index.ts'
import { notCounting, TotalKind, type TotalsCounter } from '../totals/totals.ts'
import { stopIndexUnavailable } from './departures-reply.ts'

const invalidRequestStatus = 400

export function stopSearchRoutes({
  stopIndex,
  totals = notCounting,
}: {
  stopIndex: Pick<StopIndexStore, 'current'>
  totals?: TotalsCounter
}): FastifyPluginCallback {
  return (v1, _options, done) => {
    v1.post('/stops/search', async (request, reply) => {
      totals.count(TotalKind.SearchesAnswered)
      const parsed = stopSearchRequestSchema.safeParse(request.body)
      if (!parsed.success) {
        return reply.code(invalidRequestStatus).send(errorBody(ApiErrorCode.InvalidRequest, 'Invalid stop search'))
      }

      const index = stopIndex.current()
      if (index === undefined) {
        return stopIndexUnavailable(reply)
      }

      const response: StopSearchResponse = { stops: searchStops(index, parsed.data.q, parsed.data.position) }
      return response
    })
    done()
  }
}
