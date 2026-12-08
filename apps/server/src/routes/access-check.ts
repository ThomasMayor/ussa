import type { FastifyPluginCallback } from 'fastify'

export const accessCheckRoute: FastifyPluginCallback = (v1, _options, done) => {
  v1.get('/access', async (_request, reply) => {
    await reply.code(204).header('cache-control', 'no-store').send()
  })
  done()
}
