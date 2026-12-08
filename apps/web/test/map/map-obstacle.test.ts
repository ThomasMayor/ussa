import { distanceMeters } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { createStopsObstacle } from '../../src/map/map-obstacle.ts'
import { type MapOrigin, MapOriginKind } from '../../src/map/map-origin.ts'
import { belAir, pointAt } from '../support/map.ts'

function riderAt(eastMeters: number): MapOrigin {
  return { kind: MapOriginKind.Rider, fix: { ...pointAt(belAir, eastMeters, 0), accuracyMeters: 12, observedAt: 1000 } }
}

const emPixels = 16

describe('what the squares of the stops step aside from (003 rule 12, 006 R12)', () => {
  it('is the marker with its ring at the reported position, and moves only once that is 10 px away', () => {
    const obstacle = createStopsObstacle(distanceMeters)
    obstacle.refresh({ origin: riderAt(0), emPixels })
    expect(obstacle.now({ origin: riderAt(0), emPixels })).toEqual([{ point: pointAt(belAir, 0, 0), radiusPixels: 12 }])

    obstacle.refreshIfItDrifted({ origin: riderAt(9.9), emPixels })
    expect(obstacle.now({ origin: riderAt(9.9), emPixels })[0]?.point).toEqual(pointAt(belAir, 0, 0))

    obstacle.refreshIfItDrifted({ origin: riderAt(10.1), emPixels })
    expect(obstacle.now({ origin: riderAt(10.1), emPixels })[0]?.point).toEqual(pointAt(belAir, 10.1, 0))
  })

  it('is the head of the pin around a place, and nothing without a position', () => {
    const obstacle = createStopsObstacle(distanceMeters)
    const place: MapOrigin = { kind: MapOriginKind.Place, point: belAir }
    obstacle.refreshIfItDrifted({ origin: place, emPixels })
    expect(obstacle.now({ origin: place, emPixels })).toEqual([
      { point: belAir, radiusPixels: 12, offsetPixels: { x: 0, y: -19.52 } },
    ])

    obstacle.refreshIfItDrifted({ origin: { kind: MapOriginKind.Looking }, emPixels })
    expect(obstacle.now({ origin: { kind: MapOriginKind.Looking }, emPixels })).toEqual([])
  })
})
