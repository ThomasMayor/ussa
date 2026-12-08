import { ApiErrorCode, never } from '@nearby-departures/core'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { type AssembledDepartures, DeparturesOutcome, type DeparturesResult } from '../departures/departures-service.ts'
import { errorBody, quotaReachedBody } from '../error-body.ts'

const providerUnavailableStatus = 502
const unavailableStatus = 503

export function replyWithBoard<Board>(
  request: FastifyRequest,
  reply: FastifyReply,
  result: DeparturesResult,
  boardOf: (assembled: AssembledDepartures) => Board,
): Board | FastifyReply {
  switch (result.outcome) {
    case DeparturesOutcome.Departures:
      return boardOf(result)
    case DeparturesOutcome.ProviderUnavailable:
      request.log.warn({ detail: result.detail }, 'data provider unavailable')
      return reply
        .code(providerUnavailableStatus)
        .send(errorBody(ApiErrorCode.ProviderUnavailable, 'The data provider is unavailable'))
    case DeparturesOutcome.QuotaReached:
      return reply
        .code(unavailableStatus)
        .send(quotaReachedBody('The data budget is used up', result.retryAfterSeconds))
    default:
      return never(result)
  }
}

export function stopIndexUnavailable(reply: FastifyReply): FastifyReply {
  return reply
    .code(unavailableStatus)
    .send(errorBody(ApiErrorCode.StopIndexUnavailable, 'The stop index is not loaded yet'))
}
