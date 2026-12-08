import { type ApiErrorBody, ApiErrorCode, type RetryFreeApiErrorCode } from '@nearby-departures/core'

export function errorBody(code: RetryFreeApiErrorCode, message: string): ApiErrorBody {
  return { error: { code, message } }
}

export function quotaReachedBody(message: string, retryAfterSeconds: number): ApiErrorBody {
  return { error: { code: ApiErrorCode.QuotaReached, message, retryAfterSeconds } }
}
