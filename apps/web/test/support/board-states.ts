import { ApiErrorCode } from '@nearby-departures/core'
import { screen } from '@testing-library/preact'
import { ApiOutcome, type FailureScreenState } from '../../src/api/api-client.ts'
import type { FailureContext } from '../../src/states/state-copy.ts'
import { now } from './board-screen-fixtures.ts'
import { advanceFrame } from './frames.ts'

interface FailureShape {
  deviceOnline?: boolean
  code?: ApiErrorCode
  retryAfterSeconds?: number
  failedAt?: number
}

export function failureContextOf(
  state: FailureScreenState,
  { deviceOnline = true, code, retryAfterSeconds = 900, failedAt = now }: FailureShape = {},
): FailureContext {
  return {
    failure: {
      outcome: ApiOutcome.Failed,
      state,
      ...(code === ApiErrorCode.QuotaReached ? { code, retryAfterSeconds } : code === undefined ? {} : { code }),
    },
    failedAt,
    deviceOnline,
  }
}

export function stateCard(): HTMLElement {
  const found = document.querySelector<HTMLElement>('.state-message')
  if (found === null) {
    throw new Error('No state card')
  }

  return found
}

export function statusBanner(): Element | null {
  return document.querySelector('.status-banner')
}

export async function heardNext(): Promise<string> {
  await advanceFrame()

  return screen.getByRole('status').textContent.trim()
}
