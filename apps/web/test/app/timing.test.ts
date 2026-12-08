import { describe, expect, it } from 'vitest'
import { BoardTiming, createTiming, type PerformanceMarks } from '../../src/app/timing.ts'

function fakePerformance(): PerformanceMarks & { marks: string[] } {
  const marks: string[] = []
  return {
    marks,
    mark: (name) => {
      marks.push(name)
    },
    getEntriesByName: (name) => marks.filter((each) => each === name).map(() => ({})),
  }
}

describe('client timing marks (T105, research R14, SC-001, SC-002)', () => {
  it('marks the app start', () => {
    const performance = fakePerformance()
    createTiming(performance).markStart()
    expect(performance.marks).toEqual(['nearby-departures:start'])
  })

  it('marks the first last-board render and the first fresh-board render, once each', () => {
    const performance = fakePerformance()
    const timing = createTiming(performance)
    timing.markBoard(BoardTiming.LastBoard)
    timing.markBoard(BoardTiming.LastBoard)
    timing.markBoard(BoardTiming.FreshBoard)
    timing.markBoard(BoardTiming.FreshBoard)
    expect(performance.marks).toEqual(['nearby-departures:last-board', 'nearby-departures:fresh-board'])
  })

  it('marks the first draw of the map once, after the board when the board came first (003 SC-001)', () => {
    const performance = fakePerformance()
    const timing = createTiming(performance)
    timing.markBoard(BoardTiming.LastBoard)
    timing.markMap()
    timing.markMap()
    timing.markBoard(BoardTiming.FreshBoard)
    expect(performance.marks).toEqual([
      'nearby-departures:last-board',
      'nearby-departures:map',
      'nearby-departures:fresh-board',
    ])
  })

  it('does nothing where the browser has no performance marks', () => {
    const timing = createTiming(undefined)
    expect(() => {
      timing.markStart()
      timing.markBoard(BoardTiming.FreshBoard)
      timing.markMap()
    }).not.toThrow()
  })
})
