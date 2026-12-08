import type { Server } from 'node:http'
import type { FastifyHttpOptions } from 'fastify'

export const largestRequestBodyBytes = 4096
const defaultReceptionMilliseconds = 10_000

// Both time limits together: Node gives a body the longer of the two, and headersTimeout is a minute by default.
export function requestLimits(receptionMilliseconds = defaultReceptionMilliseconds) {
  return {
    bodyLimit: largestRequestBodyBytes,
    requestTimeout: receptionMilliseconds,
    http: {
      headersTimeout: receptionMilliseconds,
      connectionsCheckingInterval: receptionMilliseconds / 10,
    },
  } satisfies FastifyHttpOptions<Server>
}
