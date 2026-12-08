import { ApiErrorCode, BoardScreenState } from '@nearby-departures/core'
import { type ApiFailure, ApiOutcome, type FailureScreenState } from '../../src/api/api-client.ts'
import type { FailureContext } from '../../src/states/state-copy.ts'

export const failedAt = Date.parse('2026-11-19T07:42:10+01:00')

export function contextOf(failure: Omit<ApiFailure, 'outcome'>, deviceOnline = true): FailureContext {
  return { failure: { outcome: ApiOutcome.Failed, ...failure }, failedAt, deviceOnline }
}

export function failed(state: FailureScreenState): FailureContext {
  return contextOf({ state })
}

export const offline = contextOf({ state: BoardScreenState.Offline }, false)
export const unreachable = contextOf({ state: BoardScreenState.Offline }, true)
export const stopIndexLoading = contextOf({
  state: BoardScreenState.ServerError,
  code: ApiErrorCode.StopIndexUnavailable,
})
export const serverError = contextOf({ state: BoardScreenState.ServerError, code: ApiErrorCode.ServerError })
