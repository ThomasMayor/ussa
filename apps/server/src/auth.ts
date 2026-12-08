import { timingSafeEqual } from 'node:crypto'
import { ApiErrorCode } from '@nearby-departures/core'
import type { onRequestAsyncHookHandler } from 'fastify'
import { AccessState, accessStateOf } from './accesses/access-state.ts'
import { type Access, type AccessListSource, AccessListState } from './accesses/accesses-file.ts'
import { tokenDigest } from './accesses/token-digest.ts'
import { errorBody } from './error-body.ts'

const bearerHeader = /^bearer (\S+)$/i

export interface AcceptedAccess {
  sharedToken?: string
  accesses: AccessListSource
  now: () => number
}

function activeAccessesOf({ accesses, now }: AcceptedAccess): readonly Access[] {
  const list = accesses.current()
  const time = now()

  return list.state === AccessListState.Usable
    ? list.file.accesses.filter((access) => accessStateOf(access, time) === AccessState.Active)
    : []
}

export function isAuthorised(authorization: string | undefined, accepted: AcceptedAccess): boolean {
  const presentedToken = bearerHeader.exec(authorization ?? '')?.[1]
  if (presentedToken === undefined) {
    return false
  }

  const presented = tokenDigest(presentedToken)
  const acceptedDigests = [
    ...(accepted.sharedToken === undefined ? [] : [tokenDigest(accepted.sharedToken)]),
    ...activeAccessesOf(accepted).map(({ fingerprint }) => Buffer.from(fingerprint, 'hex')),
  ]
  const matches = acceptedDigests.filter((acceptedDigest) => timingSafeEqual(presented, acceptedDigest))

  return matches.length > 0
}

export function accessGuard(accepted: AcceptedAccess): onRequestAsyncHookHandler {
  return async (request, reply) => {
    if (isAuthorised(request.headers.authorization, accepted)) {
      return
    }

    await reply
      .code(401)
      .header('www-authenticate', 'Bearer')
      .header('cache-control', 'no-store')
      .send(errorBody(ApiErrorCode.Unauthorized, 'Missing or invalid access token'))
  }
}
