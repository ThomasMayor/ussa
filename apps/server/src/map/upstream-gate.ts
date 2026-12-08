import { never } from '@nearby-departures/core'
import type { ProviderPause } from '../provider-pauses/provider-pauses.ts'

export enum GateAdmission {
  Pass = 'Pass',
  Probe = 'Probe',
  Wait = 'Wait',
  Closed = 'Closed',
}

export enum UpstreamFailure {
  Unreachable = 'Unreachable',
  Refused = 'Refused',
}

export interface GateTicket {
  admission: GateAdmission
  episode: number
}

export interface UpstreamGate {
  admit(now: number): GateTicket
  isClosed(now: number): boolean
  succeeded(ticket: GateTicket): void
  failed(ticket: GateTicket, failure: UpstreamFailure, now: number, retryAfterSeconds?: number): boolean
}

export interface UpstreamGateOptions {
  restored?: ProviderPause | undefined
  restoredAt?: number
  onPauseChange?: (pause: ProviderPause | undefined) => void
}

interface Pause {
  startedAt: number
  milliseconds: number
}

const second = 1000
const minute = 60 * second
const unreachablePauses = [15 * second, minute, 5 * minute, 15 * minute]
const refusedPauses = [5 * minute, 15 * minute, 60 * minute]
const shortestRetryAfter = 15 * second
const longestRetryAfter = 24 * 60 * minute

function pausesOf(failure: UpstreamFailure): readonly number[] {
  switch (failure) {
    case UpstreamFailure.Unreachable:
      return unreachablePauses
    case UpstreamFailure.Refused:
      return refusedPauses
    default:
      return never(failure)
  }
}

function pauseOf(failure: UpstreamFailure, step: number, retryAfterSeconds: number | undefined): number {
  if (retryAfterSeconds !== undefined && Number.isFinite(retryAfterSeconds)) {
    return Math.min(Math.max(retryAfterSeconds * second, shortestRetryAfter), longestRetryAfter)
  }

  const pauses = pausesOf(failure)

  return pauses[Math.min(step, pauses.length - 1)] ?? shortestRetryAfter
}

function carriesAVerdict(admission: GateAdmission): boolean {
  switch (admission) {
    case GateAdmission.Pass:
    case GateAdmission.Probe:
      return true
    case GateAdmission.Wait:
    case GateAdmission.Closed:
      return false
    default:
      return never(admission)
  }
}

function restoredPauseOf(restored: ProviderPause | undefined, now: number): Pause | undefined {
  return restored === undefined ? undefined : { startedAt: now, milliseconds: Math.max(0, restored.pausedUntil - now) }
}

export function createUpstreamGate({
  restored,
  restoredAt = Date.now(),
  onPauseChange,
}: UpstreamGateOptions = {}): UpstreamGate {
  let step = restored?.step ?? 0
  let episode = 0
  let pause: Pause | undefined = restoredPauseOf(restored, restoredAt)
  let probeRunning = false
  const spent = new WeakSet<GateTicket>()

  function isClosed(now: number): boolean {
    if (pause === undefined) {
      return false
    }

    const elapsed = now - pause.startedAt

    return elapsed >= 0 && elapsed < pause.milliseconds
  }

  function takesTheVerdictOf(ticket: GateTicket): boolean {
    if (spent.has(ticket) || ticket.episode !== episode || !carriesAVerdict(ticket.admission)) {
      return false
    }

    spent.add(ticket)

    return true
  }

  return {
    isClosed,
    admit(now) {
      if (pause === undefined) {
        return { admission: GateAdmission.Pass, episode }
      }

      if (isClosed(now)) {
        return { admission: GateAdmission.Closed, episode }
      }

      if (probeRunning) {
        return { admission: GateAdmission.Wait, episode }
      }

      probeRunning = true

      return { admission: GateAdmission.Probe, episode }
    },
    succeeded(ticket) {
      if (!takesTheVerdictOf(ticket)) {
        return
      }

      const wasPaused = pause !== undefined
      step = 0
      pause = undefined
      probeRunning = false
      if (wasPaused) {
        onPauseChange?.(undefined)
      }
    },
    failed(ticket, failure, now, retryAfterSeconds) {
      if (!takesTheVerdictOf(ticket)) {
        return false
      }

      pause = { startedAt: now, milliseconds: pauseOf(failure, step, retryAfterSeconds) }
      step += 1
      episode += 1
      probeRunning = false
      onPauseChange?.({ pausedUntil: pause.startedAt + pause.milliseconds, step })

      return true
    },
  }
}
