import { describe, expect, it } from 'vitest'
import { createUpstreamGate, GateAdmission, type UpstreamGate, UpstreamFailure } from '../src/map/upstream-gate.ts'
import type { ProviderPause } from '../src/provider-pauses/provider-pauses.ts'

const second = 1000
const minute = 60 * second
const hour = 60 * minute
const start = Date.parse('2026-12-01T08:00:00+01:00')

function failOnce(gate: UpstreamGate, at: number, failure = UpstreamFailure.Unreachable, retryAfterSeconds?: number) {
  gate.failed(gate.admit(at), failure, at, retryAfterSeconds)
}

function pauseAfterFailuresOf(failure: UpstreamFailure, failures: number): number {
  const gate = createUpstreamGate()
  let at = start

  for (let done = 0; done < failures; done += 1) {
    failOnce(gate, at, failure)
    const pause = pauseOf(gate, at)

    if (done === failures - 1) {
      return pause
    }

    at += pause
  }

  return 0
}

function pauseOf(gate: UpstreamGate, since: number): number {
  let low = 0
  let high = 48 * hour

  expect(gate.admit(since).admission).toBe(GateAdmission.Closed)

  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2)

    if (gate.isClosed(since + middle)) {
      low = middle
    } else {
      high = middle
    }
  }

  return high
}

describe('the upstream gate (data-model UpstreamGate, research R4: one gate)', () => {
  it('lets every request pass while OpenStreetMap answers', () => {
    const gate = createUpstreamGate()
    const first = gate.admit(start)
    const second = gate.admit(start)

    expect(first.admission).toBe(GateAdmission.Pass)
    expect(second.admission).toBe(GateAdmission.Pass)
    gate.succeeded(first)
    expect(gate.admit(start + minute).admission).toBe(GateAdmission.Pass)
  })

  it('closes for every request after a failure, for 15 seconds', () => {
    const gate = createUpstreamGate()
    failOnce(gate, start)

    expect(gate.admit(start).admission).toBe(GateAdmission.Closed)
    expect(gate.admit(start + 15 * second - 1).admission).toBe(GateAdmission.Closed)
    expect(gate.isClosed(start + 15 * second - 1)).toBe(true)
    expect(gate.isClosed(start + 15 * second)).toBe(false)
  })

  it('lets one request probe when the pause ends, while the others wait for its verdict', () => {
    const gate = createUpstreamGate()
    failOnce(gate, start)
    const after = start + 15 * second

    expect(gate.admit(after).admission).toBe(GateAdmission.Probe)
    expect(gate.admit(after).admission).toBe(GateAdmission.Wait)
    expect(gate.admit(after + minute).admission).toBe(GateAdmission.Wait)
  })

  it('opens again for everyone when the probe succeeds, and starts its ladder over', () => {
    const gate = createUpstreamGate()
    failOnce(gate, start)
    const probe = gate.admit(start + 15 * second)

    gate.succeeded(probe)

    expect(gate.admit(start + 15 * second).admission).toBe(GateAdmission.Pass)
    failOnce(gate, start + hour)
    expect(pauseOf(gate, start + hour)).toBe(15 * second)
  })

  it('closes for longer when the probe fails', () => {
    const gate = createUpstreamGate()
    failOnce(gate, start)
    const after = start + 15 * second
    const probe = gate.admit(after)

    gate.failed(probe, UpstreamFailure.Unreachable, after)

    expect(gate.admit(after).admission).toBe(GateAdmission.Closed)
    expect(pauseOf(gate, after)).toBe(minute)
    expect(gate.admit(after + minute).admission).toBe(GateAdmission.Probe)
  })

  it.each([
    [1, 15 * second],
    [2, minute],
    [3, 5 * minute],
    [4, 15 * minute],
    [5, 15 * minute],
    [9, 15 * minute],
  ])('pauses after %i failures in a row of an unreachable service', (failures, pause) => {
    expect(pauseAfterFailuresOf(UpstreamFailure.Unreachable, failures)).toBe(pause)
  })

  it.each([
    [1, 5 * minute],
    [2, 15 * minute],
    [3, 60 * minute],
    [4, 60 * minute],
  ])('pauses after %i refusals in a row', (failures, pause) => {
    expect(pauseAfterFailuresOf(UpstreamFailure.Refused, failures)).toBe(pause)
  })

  it.each([
    [UpstreamFailure.Unreachable, 120, 2 * minute],
    [UpstreamFailure.Refused, 120, 2 * minute],
    [UpstreamFailure.Unreachable, 1, 15 * second],
    [UpstreamFailure.Refused, 0, 15 * second],
    [UpstreamFailure.Refused, 3600, hour],
    [UpstreamFailure.Unreachable, 7 * 24 * 3600, 24 * hour],
  ])('follows a numeric Retry-After for %s (%i s), between 15 seconds and 24 hours', (failure, retryAfter, pause) => {
    const gate = createUpstreamGate()
    failOnce(gate, start, failure, retryAfter)

    expect(pauseOf(gate, start)).toBe(pause)
  })

  it('ignores a Retry-After that is no number of seconds', () => {
    const gate = createUpstreamGate()
    failOnce(gate, start, UpstreamFailure.Refused, Number.NaN)

    expect(pauseOf(gate, start)).toBe(5 * minute)
  })

  it('counts the failures of one view once', () => {
    const gate = createUpstreamGate()
    const tickets = [gate.admit(start), gate.admit(start), gate.admit(start)]

    for (const ticket of tickets) {
      gate.failed(ticket, UpstreamFailure.Unreachable, start + second)
    }

    expect(pauseOf(gate, start + second)).toBe(15 * second)
    const probe = gate.admit(start + 20 * second)
    gate.failed(probe, UpstreamFailure.Unreachable, start + 20 * second)
    expect(pauseOf(gate, start + 20 * second)).toBe(minute)
  })

  it('stays closed when a request admitted before the failure succeeds after it', () => {
    const gate = createUpstreamGate()
    const slow = gate.admit(start)
    failOnce(gate, start)

    gate.succeeded(slow)

    expect(gate.admit(start + second).admission).toBe(GateAdmission.Closed)
  })

  it('never lengthens a pause when the clock jumps back: the pause is over', () => {
    const gate = createUpstreamGate()
    failOnce(gate, start)

    expect(gate.isClosed(start - hour)).toBe(false)
    expect(gate.admit(start - hour).admission).toBe(GateAdmission.Probe)
  })

  it('ends a pause when the clock jumps forward', () => {
    const gate = createUpstreamGate()
    failOnce(gate, start, UpstreamFailure.Refused)

    expect(gate.admit(start + 365 * 24 * hour).admission).toBe(GateAdmission.Probe)
  })

  it('never takes a verdict from a request that was told to wait or that the gate refused', () => {
    const gate = createUpstreamGate()
    failOnce(gate, start)
    const refused = gate.admit(start + second)
    const probe = gate.admit(start + 15 * second)
    const waiting = gate.admit(start + 15 * second)

    gate.succeeded(refused)
    gate.succeeded(waiting)
    gate.failed(waiting, UpstreamFailure.Refused, start + 16 * second)

    expect(probe.admission).toBe(GateAdmission.Probe)
    expect(gate.admit(start + 16 * second).admission).toBe(GateAdmission.Wait)
  })
})

describe('the upstream gate, its pause kept across a restart (005 research R4)', () => {
  it('stays closed until a restored pause ends, then lets one probe through, the next failure using the next step', () => {
    const gate = createUpstreamGate({ restored: { pausedUntil: start + 10 * hour, step: 1 }, restoredAt: start })

    expect(gate.admit(start + 10 * hour - 1).admission).toBe(GateAdmission.Closed)
    const probe = gate.admit(start + 10 * hour)
    expect(probe.admission).toBe(GateAdmission.Probe)
    expect(gate.admit(start + 10 * hour).admission).toBe(GateAdmission.Wait)
    gate.failed(probe, UpstreamFailure.Refused, start + 10 * hour)
    expect(pauseOf(gate, start + 10 * hour)).toBe(15 * minute)
  })

  it('lets one probe through at once when the restored pause has already ended', () => {
    const gate = createUpstreamGate({ restored: { pausedUntil: start - minute, step: 2 }, restoredAt: start })

    expect(gate.admit(start).admission).toBe(GateAdmission.Probe)
  })

  it('reports a pause when a failure starts one and its end at the success that ends it, nothing else', () => {
    const reported: (ProviderPause | undefined)[] = []
    const gate = createUpstreamGate({ onPauseChange: (pause) => reported.push(pause) })
    const passing = gate.admit(start)
    const late = gate.admit(start)
    gate.succeeded(passing)
    gate.failed(gate.admit(start), UpstreamFailure.Refused, start, 3600)
    gate.failed(late, UpstreamFailure.Refused, start + second)
    gate.succeeded(late)
    const probe = gate.admit(start + hour)
    gate.succeeded(probe)
    gate.succeeded(gate.admit(start + hour + second))

    expect(reported).toEqual([{ pausedUntil: start + hour, step: 1 }, undefined])
  })
})
