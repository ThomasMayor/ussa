import { ApiErrorCode, hiddenModesSchema, type StopBoard } from '@nearby-departures/core'
import type { FastifyPluginCallback } from 'fastify'
import { z } from 'zod'
import type { DeparturesService } from '../departures/departures-service.ts'
import { errorBody } from '../error-body.ts'
import type { StopIndexStore } from '../stop-index/stop-index.ts'
import { notCounting, TotalKind, type TotalsCounter } from '../totals/totals.ts'
import { replyWithBoard, stopIndexUnavailable } from './departures-reply.ts'

export interface StopDeparturesRouteDependencies {
  stopIndex: Pick<StopIndexStore, 'current'>
  departures: DeparturesService
  totals?: TotalsCounter
}

const invalidRequestStatus = 400
const notFoundStatus = 404

const paramsSchema = z.object({ stopId: z.string() })
const querySchema = z.object({ hiddenModes: z.string().optional() })

function hiddenModesOf(text: string | undefined) {
  return hiddenModesSchema.safeParse(text === undefined || text === '' ? [] : text.split(','))
}

export function stopDeparturesRoutes({
  stopIndex,
  departures,
  totals = notCounting,
}: StopDeparturesRouteDependencies): FastifyPluginCallback {
  return (v1, _options, done) => {
    v1.get('/stops/:stopId/departures', { exposeHeadRoute: false }, async (request, reply) => {
      totals.count(TotalKind.StopBoardsAnswered)
      const params = paramsSchema.safeParse(request.params)
      const query = querySchema.safeParse(request.query)
      const hiddenModes = hiddenModesOf(query.data?.hiddenModes)
      if (!params.success || !query.success || !hiddenModes.success) {
        return reply.code(invalidRequestStatus).send(errorBody(ApiErrorCode.InvalidRequest, 'Invalid stop request'))
      }

      const index = stopIndex.current()
      if (index === undefined) {
        return stopIndexUnavailable(reply)
      }

      const stop = index.stops.find(({ id }) => id === params.data.stopId)
      if (stop === undefined) {
        return reply.code(notFoundStatus).send(errorBody(ApiErrorCode.InvalidRequest, 'Unknown stop'))
      }

      const result = await departures.departuresAt([stop], hiddenModes.data)
      return replyWithBoard(request, reply, result, (assembled): StopBoard => ({
        generatedAt: assembled.generatedAt,
        stops: [stop],
        departures: assembled.departures,
        hiddenModes: hiddenModes.data,
        partialStopIds: assembled.partialStopIds,
      }))
    })
    done()
  }
}
