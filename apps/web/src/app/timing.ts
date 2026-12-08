import { never } from '@nearby-departures/core'
export enum BoardTiming {
  LastBoard = 'LastBoard',
  FreshBoard = 'FreshBoard',
}

export interface PerformanceMarks {
  mark(name: string): unknown
  getEntriesByName(name: string): readonly unknown[]
}

export interface Timing {
  markStart: () => void
  markBoard: (timing: BoardTiming) => void
  markMap: () => void
}

const prefix = 'nearby-departures'

function markName(timing: BoardTiming): string {
  switch (timing) {
    case BoardTiming.LastBoard:
      return `${prefix}:last-board`
    case BoardTiming.FreshBoard:
      return `${prefix}:fresh-board`
    default:
      return never(timing)
  }
}

export function createTiming(performance: PerformanceMarks | undefined): Timing {
  function markOnce(name: string): void {
    if (performance === undefined || performance.getEntriesByName(name).length > 0) {
      return
    }

    performance.mark(name)
  }

  return {
    markStart: () => {
      markOnce(`${prefix}:start`)
    },
    markBoard: (timing) => {
      markOnce(markName(timing))
    },
    markMap: () => {
      markOnce(`${prefix}:map`)
    },
  }
}

export function browserPerformance(): PerformanceMarks | undefined {
  return typeof globalThis.performance.mark === 'function' ? globalThis.performance : undefined
}
