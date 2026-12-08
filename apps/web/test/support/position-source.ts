import { vi } from 'vitest'
import {
  createPositionSource,
  type PositionContinuity,
  type PositionFix,
  type PositionProblem,
} from '../../src/position/position-source.ts'
import { fakeGeolocation } from './fake-geolocation.ts'

const metresPerDegreeOfLatitude = 111_194.926_644_558_73
const belAir = { latitude: 46.2047, longitude: 6.143 }

export function north(metres: number, accuracyMeters = 10): PositionFix {
  return { latitude: belAir.latitude + metres / metresPerDegreeOfLatitude, longitude: belAir.longitude, accuracyMeters }
}

export function positionSourceHarness() {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-19T07:42:00+01:00'))
  const geolocation = fakeGeolocation()
  const queries: PositionFix[] = []
  const queryTimes: number[] = []
  const fixes: PositionFix[] = []
  const problems: PositionProblem[] = []
  const continuities: PositionContinuity[] = []
  const awaited: boolean[] = []

  function newSource() {
    return createPositionSource({
      geolocation,
      onQueryPosition: (fix) => {
        queries.push(fix)
        queryTimes.push(Date.now())
      },
      onFix: (fix) => fixes.push(fix),
      onProblem: (problem) => problems.push(problem),
      onContinuity: (continuity) => continuities.push(continuity),
      onAwaitsNewPosition: (awaits) => awaited.push(awaits),
    })
  }

  function startedSource() {
    const source = newSource()
    source.start()
    return source
  }

  return { geolocation, queries, queryTimes, fixes, problems, continuities, awaited, newSource, startedSource }
}

export type PositionSourceHarness = ReturnType<typeof positionSourceHarness>
