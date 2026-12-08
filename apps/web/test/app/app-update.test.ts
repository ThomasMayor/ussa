import { describe, expect, it } from 'vitest'
import {
  initialUpdateState,
  messageHoldMilliseconds,
  nextUpdateState,
  reloadLimitMilliseconds,
  showsUpdateMessage,
  updateBoundMilliseconds,
  UpdateEvent,
  UpdatePhase,
  type UpdateState,
} from '../../src/app/app-update.ts'

function state(phase: UpdatePhase, marks: Partial<Omit<UpdateState, 'phase'>> = {}): UpdateState {
  return { ...initialUpdateState, phase, ...marks }
}

const allEvents = Object.values(UpdateEvent)
const allPhases = Object.values(UpdatePhase)

describe('004 the update rule (data-model.md "Update phases", FR-015, FR-015a)', () => {
  it('starts idle with no mark', () => {
    expect(initialUpdateState).toEqual({
      phase: UpdatePhase.Idle,
      acted: false,
      waiting: false,
      held: false,
      takeOverAsked: false,
    })
  })

  it('holds its three constants: the 10-second bound, the 1-second hold, the 5-second reload limit', () => {
    expect(updateBoundMilliseconds).toBe(10_000)
    expect(messageHoldMilliseconds).toBe(1_000)
    expect(reloadLimitMilliseconds).toBe(5_000)
  })

  it('shows the message in Updating and Reloading only', () => {
    expect(allPhases.filter((phase) => showsUpdateMessage(phase))).toEqual([
      UpdatePhase.Updating,
      UpdatePhase.Reloading,
    ])
  })
})

describe('Idle', () => {
  it('found before the rider acted gives Updating; after, Postponed with no message', () => {
    expect(nextUpdateState(state(UpdatePhase.Idle), UpdateEvent.Found)).toEqual(state(UpdatePhase.Updating))
    expect(nextUpdateState(state(UpdatePhase.Idle, { acted: true }), UpdateEvent.Found)).toEqual(
      state(UpdatePhase.Postponed, { acted: true }),
    )
  })

  it('ready with no found before it shows the message, waiting for the hold; after the rider acted, Postponed and waiting', () => {
    expect(nextUpdateState(state(UpdatePhase.Idle), UpdateEvent.Ready)).toEqual(
      state(UpdatePhase.Updating, { waiting: true }),
    )
    expect(nextUpdateState(state(UpdatePhase.Idle, { acted: true }), UpdateEvent.Ready)).toEqual(
      state(UpdatePhase.Postponed, { acted: true, waiting: true }),
    )
  })

  it('stays on failed, boundPassed, messageHeld and reloadMissed', () => {
    for (const event of [
      UpdateEvent.Failed,
      UpdateEvent.BoundPassed,
      UpdateEvent.MessageHeld,
      UpdateEvent.ReloadMissed,
    ]) {
      expect(nextUpdateState(state(UpdatePhase.Idle), event), event).toEqual(state(UpdatePhase.Idle))
    }
  })

  it('marks the rider acting, and clears it at a return', () => {
    expect(nextUpdateState(state(UpdatePhase.Idle), UpdateEvent.RiderActed)).toEqual(
      state(UpdatePhase.Idle, { acted: true }),
    )
    expect(nextUpdateState(state(UpdatePhase.Idle, { acted: true }), UpdateEvent.CameBack)).toEqual(
      state(UpdatePhase.Idle),
    )
  })
})

describe('Updating', () => {
  it('stays on a second found, on reloadMissed and on a return', () => {
    for (const event of [UpdateEvent.Found, UpdateEvent.ReloadMissed, UpdateEvent.CameBack]) {
      expect(nextUpdateState(state(UpdatePhase.Updating), event), event).toEqual(state(UpdatePhase.Updating))
    }
  })

  it('ready before the hold stays Updating, waiting; ready after the hold gives Reloading', () => {
    expect(nextUpdateState(state(UpdatePhase.Updating), UpdateEvent.Ready)).toEqual(
      state(UpdatePhase.Updating, { waiting: true }),
    )
    expect(nextUpdateState(state(UpdatePhase.Updating, { held: true }), UpdateEvent.Ready)).toEqual(
      state(UpdatePhase.Reloading, { held: true, waiting: true }),
    )
  })

  it('the hold marks held, or gives Reloading when the version is already waiting', () => {
    expect(nextUpdateState(state(UpdatePhase.Updating), UpdateEvent.MessageHeld)).toEqual(
      state(UpdatePhase.Updating, { held: true }),
    )
    expect(nextUpdateState(state(UpdatePhase.Updating, { waiting: true }), UpdateEvent.MessageHeld)).toEqual(
      state(UpdatePhase.Reloading, { held: true, waiting: true }),
    )
  })

  it('a failed fetch or the bound gives Postponed and clears the hold, also during the hold', () => {
    for (const event of [UpdateEvent.Failed, UpdateEvent.BoundPassed]) {
      expect(nextUpdateState(state(UpdatePhase.Updating, { held: true }), event), event).toEqual(
        state(UpdatePhase.Postponed),
      )
      expect(nextUpdateState(state(UpdatePhase.Updating), event), event).toEqual(state(UpdatePhase.Postponed))
    }
  })

  it('the rider acting gives Postponed and acted, also during the hold with a version waiting', () => {
    expect(nextUpdateState(state(UpdatePhase.Updating, { held: true }), UpdateEvent.RiderActed)).toEqual(
      state(UpdatePhase.Postponed, { acted: true }),
    )
    expect(nextUpdateState(state(UpdatePhase.Updating, { waiting: true }), UpdateEvent.RiderActed)).toEqual(
      state(UpdatePhase.Postponed, { acted: true, waiting: true }),
    )
  })
})

describe('Postponed', () => {
  it('stays on found, failed, boundPassed, messageHeld and reloadMissed', () => {
    for (const event of [
      UpdateEvent.Found,
      UpdateEvent.Failed,
      UpdateEvent.BoundPassed,
      UpdateEvent.MessageHeld,
      UpdateEvent.ReloadMissed,
    ]) {
      expect(nextUpdateState(state(UpdatePhase.Postponed, { waiting: true }), event), event).toEqual(
        state(UpdatePhase.Postponed, { waiting: true }),
      )
    }
  })

  it('ready only marks waiting; the rider acting only marks acted', () => {
    expect(nextUpdateState(state(UpdatePhase.Postponed), UpdateEvent.Ready)).toEqual(
      state(UpdatePhase.Postponed, { waiting: true }),
    )
    expect(nextUpdateState(state(UpdatePhase.Postponed), UpdateEvent.RiderActed)).toEqual(
      state(UpdatePhase.Postponed, { acted: true }),
    )
  })

  it('a return with a version waiting shows the message again, waiting for the hold; without one, Idle', () => {
    expect(nextUpdateState(state(UpdatePhase.Postponed, { acted: true, waiting: true }), UpdateEvent.CameBack)).toEqual(
      state(UpdatePhase.Updating, { waiting: true }),
    )
    expect(nextUpdateState(state(UpdatePhase.Postponed, { acted: true }), UpdateEvent.CameBack)).toEqual(
      state(UpdatePhase.Idle),
    )
  })

  it('once a take-over was asked, a return and a later ready never lead back to the message', () => {
    const asked = state(UpdatePhase.Postponed, { takeOverAsked: true })

    expect(nextUpdateState(asked, UpdateEvent.CameBack)).toEqual(asked)
    expect(nextUpdateState(nextUpdateState(asked, UpdateEvent.Ready), UpdateEvent.CameBack)).toEqual(
      state(UpdatePhase.Postponed, { takeOverAsked: true, waiting: true }),
    )
  })
})

describe('Reloading', () => {
  const reloading = state(UpdatePhase.Reloading, { held: true, waiting: true })

  it('stays on every event but reloadMissed, the rider acting included', () => {
    for (const event of allEvents.filter((candidate) => candidate !== UpdateEvent.ReloadMissed)) {
      expect(nextUpdateState(reloading, event), event).toEqual(reloading)
    }
  })

  it('reloadMissed gives Postponed, not waiting, with the take-over asked', () => {
    expect(nextUpdateState(reloading, UpdateEvent.ReloadMissed)).toEqual(
      state(UpdatePhase.Postponed, { takeOverAsked: true }),
    )
  })
})

describe('reloadMissed elsewhere', () => {
  it('changes nothing in Idle, Updating and Postponed', () => {
    for (const phase of [UpdatePhase.Idle, UpdatePhase.Updating, UpdatePhase.Postponed]) {
      expect(nextUpdateState(state(phase), UpdateEvent.ReloadMissed), phase).toEqual(state(phase))
    }
  })
})

describe('a take-over made by another window (owner decision of 2026-12-05, Review F S2)', () => {
  it('forgets the waiting version in Idle and Postponed', () => {
    expect(nextUpdateState(state(UpdatePhase.Idle), UpdateEvent.TakenElsewhere)).toEqual(state(UpdatePhase.Idle))
    expect(
      nextUpdateState(state(UpdatePhase.Postponed, { waiting: true, acted: true }), UpdateEvent.TakenElsewhere),
    ).toEqual(state(UpdatePhase.Postponed, { acted: true }))
  })

  it('takes the message away when it showed only for that waiting version, and keeps a fetch of its own going', () => {
    expect(
      nextUpdateState(state(UpdatePhase.Updating, { waiting: true, held: true }), UpdateEvent.TakenElsewhere),
    ).toEqual(state(UpdatePhase.Postponed))
    expect(nextUpdateState(state(UpdatePhase.Updating, { held: true }), UpdateEvent.TakenElsewhere)).toEqual(
      state(UpdatePhase.Updating, { held: true }),
    )
  })

  it('changes nothing while this page reloads', () => {
    const reloading = state(UpdatePhase.Reloading, { held: true, waiting: true })

    expect(nextUpdateState(reloading, UpdateEvent.TakenElsewhere)).toEqual(reloading)
  })
})
