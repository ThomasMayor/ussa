import { type NearbyBoard, type NearbyRequest, TransportMode } from '@nearby-departures/core'
import { ApiOutcome, type ApiResult } from '../../src/api/api-client.ts'
import type { NearbyAsker, NearbyOrigin } from '../../src/favourites/favourite-answers.ts'

export function nearbyBoardAt(stopName: string, generatedAt: number): NearbyBoard {
  return {
    generatedAt: new Date(generatedAt).toISOString(),
    stops: [
      {
        id: 'ch:1:sloid:87387',
        name: stopName,
        latitude: 46.2047,
        longitude: 6.143,
        modes: [TransportMode.Tram],
        distanceMeters: 12,
        walkingDistanceMeters: 20,
      },
    ],
    departures: [
      {
        stopId: 'ch:1:sloid:87387',
        lineId: 'ojp:91014:_x0020_',
        directionId: 'H',
        lineCode: '14',
        mode: TransportMode.Tram,
        destination: 'P+R Bernex',
        destinationId: 'ch:1:sloid:93085',
        timetabledAt: new Date(generatedAt + 4 * 60_000).toISOString(),
        cancelled: false,
        extraTrip: false,
        tripId: '2026-11-19|1',
        situationIds: [],
      },
    ],
    hiddenModes: [],
  }
}

export interface FakeApi {
  nearby: NearbyAsker
  requests: NearbyRequest[]
  origins: (NearbyOrigin | undefined)[]
  answer(result: ApiResult<NearbyBoard>): void
  hold(): void
  release(): void
  rejectWith(error: Error): void
}

export function fakeNearbyApi(firstBoard: NearbyBoard): FakeApi {
  let result: ApiResult<NearbyBoard> = { outcome: ApiOutcome.Ok, value: firstBoard }
  let held: (() => void)[] | undefined
  let rejection: Error | undefined
  const fake: FakeApi = {
    requests: [],
    origins: [],
    answer: (next) => {
      result = next
    },
    hold: () => {
      held = []
    },
    release: () => {
      const waiting = held ?? []
      held = undefined
      for (const resume of waiting) {
        resume()
      }
    },
    rejectWith: (error) => {
      rejection = error
    },
    nearby: (request, _signal, origin) => {
      fake.requests.push(request)
      fake.origins.push(origin)
      if (rejection !== undefined) {
        return Promise.reject(rejection)
      }

      const answered = result
      if (held === undefined) {
        return Promise.resolve(answered)
      }

      const waiting = held
      return new Promise((resolve) => {
        waiting.push(() => {
          resolve(answered)
        })
      })
    },
  }
  return fake
}
