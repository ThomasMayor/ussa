import { ApiErrorCode, never, tileTouchesCoveredArea } from '@nearby-departures/core'
import type { FastifyPluginCallback, FastifyReply } from 'fastify'
import { z } from 'zod'
import { errorBody } from '../error-body.ts'
import { type TileAnswer, TileAnswerKind, type TileRelay } from '../map/tile-relay.ts'
import { notCounting, TotalKind, type TotalsCounter } from '../totals/totals.ts'

const notFoundStatus = 404
const unavailableStatus = 503
const canonicalIntegerSchema = z
  .string()
  .regex(/^(0|[1-9]\d{0,8})$/)
  .transform((digits) => Number(digits))
const tileParametersSchema = z.object({
  z: canonicalIntegerSchema,
  x: canonicalIntegerSchema,
  y: canonicalIntegerSchema,
})

function replyWith(reply: FastifyReply, answer: TileAnswer): FastifyReply {
  switch (answer.kind) {
    case TileAnswerKind.Tile:
      return reply
        .header('content-type', 'application/vnd.mapbox-vector-tile')
        .header('content-encoding', 'gzip')
        .send(answer.body)
    case TileAnswerKind.Unavailable:
      return reply.code(unavailableStatus).send(errorBody(ApiErrorCode.MapUnavailable, 'The map is unavailable'))
    default:
      return never(answer)
  }
}

export function mapTilesRoutes({
  tileRelay,
  totals = notCounting,
}: {
  tileRelay: Pick<TileRelay, 'tile'>
  totals?: TotalsCounter
}): FastifyPluginCallback {
  return (v1, _options, done) => {
    v1.get('/map/tiles/:z/:x/:y', { exposeHeadRoute: false }, async (request, reply) => {
      totals.count(TotalKind.MapPiecesAnswered)
      const tile = tileParametersSchema.safeParse(request.params)
      reply.header('cache-control', 'no-store')

      if (!tile.success || !tileTouchesCoveredArea(tile.data.z, tile.data.x, tile.data.y)) {
        totals.count(TotalKind.MapPiecesUnavailable)
        return reply.code(notFoundStatus).send(errorBody(ApiErrorCode.InvalidRequest, 'Not found'))
      }

      const answer = await tileRelay
        .tile({ zoom: tile.data.z, x: tile.data.x, y: tile.data.y })
        .catch((): TileAnswer => ({ kind: TileAnswerKind.Unavailable }))

      if (answer.kind === TileAnswerKind.Unavailable) {
        totals.count(TotalKind.MapPiecesUnavailable)
      }

      return replyWith(reply, answer)
    })
    done()
  }
}
