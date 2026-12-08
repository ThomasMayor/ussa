import type { Writable } from 'node:stream'
import { z } from 'zod'
import { type FastifyReply, type FastifyRequest, type FastifyServerOptions, LogController } from 'fastify'

const unmatchedRoute = 'unmatched'
const queryString = /\?[^\s"'`)]*/g

const loggedErrorSchema = z.looseObject({ err: z.instanceof(Error) })

function withoutQueryStrings(text: string): string {
  return text.replace(queryString, '')
}

function routePattern(request: FastifyRequest): string {
  return request.routeOptions.url ?? unmatchedRoute
}

class PrivacyLogController extends LogController {
  override incomingRequest(): void {
    return
  }

  override requestCompleted(error: Error | null | undefined, request: FastifyRequest, reply: FastifyReply): void {
    const line = {
      method: request.method,
      route: routePattern(request),
      statusCode: reply.statusCode,
      responseTime: reply.elapsedTime,
    }
    if (error) {
      reply.log.error({ ...line, err: error }, 'request completed')
    } else {
      reply.log.info(line, 'request completed')
    }
  }

  override defaultErrorLog(error: Error, request: FastifyRequest, reply: FastifyReply): void {
    if (reply.statusCode >= 500) {
      reply.log.error({ route: routePattern(request), err: error }, 'request failed')
    }
  }

  override routeNotFound(): void {
    return
  }

  override writeHeadError(error: Error, request: FastifyRequest, reply: FastifyReply): void {
    reply.log.warn({ route: routePattern(request), err: error }, 'writing the response head failed')
  }
}

export function privacyLogging(stream?: Writable): Pick<FastifyServerOptions, 'logger' | 'logController'> {
  return {
    logger: {
      level: 'info',
      ...(stream === undefined ? {} : { stream }),
      serializers: {
        req: (request) => ({ method: request.method }),
        res: (reply) => ({ statusCode: reply.statusCode }),
        err: (error) => ({
          type: error.name,
          message: withoutQueryStrings(error.message),
          stack: withoutQueryStrings(error.stack ?? ''),
          code: error.code,
        }),
      },
      hooks: {
        logMethod(inputArguments, method) {
          const cleaned = inputArguments.map((argument) =>
            typeof argument === 'string' ? withoutQueryStrings(argument) : argument,
          )
          const loggedError = loggedErrorSchema.safeParse(cleaned[0])
          if (cleaned.length === 1 && loggedError.success) {
            cleaned.push(withoutQueryStrings(loggedError.data.err.message))
          }

          Reflect.apply(method, this, cleaned)
        },
      },
    },
    logController: new PrivacyLogController(),
  }
}
