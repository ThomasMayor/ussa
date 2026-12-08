import { never } from '@nearby-departures/core'

export enum UpdatePhase {
  Idle = 'Idle',
  Updating = 'Updating',
  Reloading = 'Reloading',
  Postponed = 'Postponed',
}

export enum UpdateEvent {
  Found = 'Found',
  Ready = 'Ready',
  Failed = 'Failed',
  BoundPassed = 'BoundPassed',
  MessageHeld = 'MessageHeld',
  ReloadMissed = 'ReloadMissed',
  RiderActed = 'RiderActed',
  CameBack = 'CameBack',
  TakenElsewhere = 'TakenElsewhere',
}

export interface UpdateState {
  phase: UpdatePhase
  acted: boolean
  waiting: boolean
  held: boolean
  takeOverAsked: boolean
}

export const updateBoundMilliseconds = 10_000
export const messageHoldMilliseconds = 1_000
export const reloadLimitMilliseconds = 5_000

export const initialUpdateState: UpdateState = {
  phase: UpdatePhase.Idle,
  acted: false,
  waiting: false,
  held: false,
  takeOverAsked: false,
}

export function showsUpdateMessage(phase: UpdatePhase): boolean {
  switch (phase) {
    case UpdatePhase.Updating:
    case UpdatePhase.Reloading:
      return true
    case UpdatePhase.Idle:
    case UpdatePhase.Postponed:
      return false
    default:
      return never(phase)
  }
}

function postponed(state: UpdateState): UpdateState {
  return { ...state, phase: UpdatePhase.Postponed, held: false }
}

function fromIdle(state: UpdateState, event: UpdateEvent): UpdateState {
  switch (event) {
    case UpdateEvent.Found:
      return state.acted ? postponed(state) : { ...state, phase: UpdatePhase.Updating }
    case UpdateEvent.Ready:
      return state.acted
        ? postponed({ ...state, waiting: true })
        : { ...state, phase: UpdatePhase.Updating, waiting: true }
    case UpdateEvent.Failed:
    case UpdateEvent.BoundPassed:
    case UpdateEvent.MessageHeld:
    case UpdateEvent.ReloadMissed:
      return state
    case UpdateEvent.RiderActed:
      return { ...state, acted: true }
    case UpdateEvent.CameBack:
      return { ...state, acted: false }
    case UpdateEvent.TakenElsewhere:
      return { ...state, waiting: false }
    default:
      return never(event)
  }
}

function fromUpdating(state: UpdateState, event: UpdateEvent): UpdateState {
  switch (event) {
    case UpdateEvent.Found:
    case UpdateEvent.ReloadMissed:
    case UpdateEvent.CameBack:
      return state
    case UpdateEvent.Ready:
      return state.held ? { ...state, phase: UpdatePhase.Reloading, waiting: true } : { ...state, waiting: true }
    case UpdateEvent.MessageHeld:
      return state.waiting ? { ...state, phase: UpdatePhase.Reloading, held: true } : { ...state, held: true }
    case UpdateEvent.Failed:
    case UpdateEvent.BoundPassed:
      return postponed(state)
    case UpdateEvent.RiderActed:
      return postponed({ ...state, acted: true })
    case UpdateEvent.TakenElsewhere:
      return state.waiting ? postponed({ ...state, waiting: false }) : state
    default:
      return never(event)
  }
}

function fromPostponed(state: UpdateState, event: UpdateEvent): UpdateState {
  switch (event) {
    case UpdateEvent.Found:
    case UpdateEvent.Failed:
    case UpdateEvent.BoundPassed:
    case UpdateEvent.MessageHeld:
    case UpdateEvent.ReloadMissed:
      return state
    case UpdateEvent.Ready:
      return { ...state, waiting: true }
    case UpdateEvent.RiderActed:
      return { ...state, acted: true }
    case UpdateEvent.CameBack:
      if (state.takeOverAsked) {
        return state
      }

      return { ...state, phase: state.waiting ? UpdatePhase.Updating : UpdatePhase.Idle, acted: false }
    case UpdateEvent.TakenElsewhere:
      return { ...state, waiting: false }
    default:
      return never(event)
  }
}

function fromReloading(state: UpdateState, event: UpdateEvent): UpdateState {
  switch (event) {
    case UpdateEvent.ReloadMissed:
      return { ...postponed(state), waiting: false, takeOverAsked: true }
    case UpdateEvent.Found:
    case UpdateEvent.Ready:
    case UpdateEvent.Failed:
    case UpdateEvent.BoundPassed:
    case UpdateEvent.MessageHeld:
    case UpdateEvent.RiderActed:
    case UpdateEvent.CameBack:
    case UpdateEvent.TakenElsewhere:
      return state
    default:
      return never(event)
  }
}

export function nextUpdateState(state: UpdateState, event: UpdateEvent): UpdateState {
  switch (state.phase) {
    case UpdatePhase.Idle:
      return fromIdle(state, event)
    case UpdatePhase.Updating:
      return fromUpdating(state, event)
    case UpdatePhase.Postponed:
      return fromPostponed(state, event)
    case UpdatePhase.Reloading:
      return fromReloading(state, event)
    default:
      return never(state.phase)
  }
}
