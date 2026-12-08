import { never } from '@nearby-departures/core'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { AccessCheck } from '../api/api-client.ts'
import { type Access, AccessWrite } from './access.ts'

export enum ReplaceState {
  Editing = 'Editing',
  Checking = 'Checking',
  Replaced = 'Replaced',
  Cancelled = 'Cancelled',
}

export enum ReplaceRefusal {
  Refused = 'Refused',
  Unreachable = 'Unreachable',
  NotKept = 'NotKept',
}

export type ReplaceOutcome =
  | { state: ReplaceState.Editing; refusal: ReplaceRefusal }
  | { state: ReplaceState.Replaced }
  | { state: ReplaceState.Cancelled }

export type ReplaceProgress =
  ReplaceOutcome | { state: ReplaceState.Editing; refusal?: undefined } | { state: ReplaceState.Checking }

function refused(refusal: ReplaceRefusal): ReplaceOutcome {
  return { state: ReplaceState.Editing, refusal }
}

function untilCancelled(signal: AbortSignal): Promise<undefined> {
  return new Promise((resolve) => {
    signal.addEventListener('abort', () => {
      resolve(undefined)
    })
  })
}

async function writtenOutcome(token: string, access: Access, signal: AbortSignal): Promise<ReplaceOutcome> {
  await access.catchUp()
  if (signal.aborted) {
    return { state: ReplaceState.Cancelled }
  }

  if (token === access.token()) {
    access.askAgain()
    return { state: ReplaceState.Replaced }
  }

  const write = await access.replace(token, signal)

  switch (write) {
    case AccessWrite.Kept:
      return { state: ReplaceState.Replaced }
    case AccessWrite.NotKept:
      return refused(ReplaceRefusal.NotKept)
    case AccessWrite.Cancelled:
      return { state: ReplaceState.Cancelled }
    default:
      return never(write)
  }
}

export async function replaceActivation(token: string, access: Access, signal: AbortSignal): Promise<ReplaceOutcome> {
  const check = await Promise.race([access.check(token, signal), untilCancelled(signal)])
  if (check === undefined || signal.aborted) {
    return { state: ReplaceState.Cancelled }
  }

  switch (check) {
    case AccessCheck.Accepted:
      return writtenOutcome(token, access, signal)
    case AccessCheck.Refused:
      return refused(ReplaceRefusal.Refused)
    case AccessCheck.Unreachable:
      return refused(ReplaceRefusal.Unreachable)
    default:
      return never(check)
  }
}

export interface ReplaceFlow {
  progress: ReplaceProgress
  start: (token: string) => void
  cancel: () => void
}

export function useReplaceActivation(access: Access): ReplaceFlow {
  const [progress, setProgress] = useState<ReplaceProgress>({ state: ReplaceState.Editing })
  const checkRef = useRef<AbortController | undefined>(undefined)

  const cancel = useCallback(() => {
    checkRef.current?.abort()
  }, [])

  useEffect(() => cancel, [cancel])

  const start = useCallback(
    (token: string) => {
      const check = access.startAttempt(token)
      checkRef.current = check
      setProgress({ state: ReplaceState.Checking })
      void replaceActivation(token, access, check.signal).then((outcome) => {
        if (checkRef.current === check) {
          setProgress(outcome)
        }
      })
    },
    [access],
  )

  return { progress, start, cancel }
}
