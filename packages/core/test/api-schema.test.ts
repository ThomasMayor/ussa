import { describe, expect, it } from 'vitest'
import {
  accessTokenSchema,
  apiErrorBodySchema,
  appVersionSchema,
  departureSchema,
  healthResponseSchema,
  maximumNearbyStops,
  maximumSearchResults,
  nearbyBoardSchema,
  nearbyRequestSchema,
  nearbyStopSchema,
  stopBoardSchema,
  stopIdSchema,
  stopSchema,
  stopSearchRequestSchema,
  stopSearchResponseSchema,
} from '../src/api-schema.ts'
import { ApiErrorCode, HealthStatus, SearchRadius } from '../src/enums.ts'
import { knownTransportModes, TransportMode } from '../src/transport-mode.ts'

function without(record: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key))
}

const sharedBase64Token = 'q+3J/k9Lm2Nb7Vc4Xz8Wa1Sd6Fg0Hh5Jk7Ll9Pp2OoA='
const base64urlToken = 'q-3J_k9Lm2Nb7Vc4Xz8Wa1Sd6Fg0Hh5Jk7Ll9Pp2OoA'

describe("the access token's form (006 research R2, data-model Access token)", () => {
  it("accepts today's shared token (44 characters of base64) and a token made by the server (43 of base64url)", () => {
    expect(sharedBase64Token).toHaveLength(44)
    expect(base64urlToken).toHaveLength(43)
    expect(accessTokenSchema.safeParse(sharedBase64Token).success).toBe(true)
    expect(accessTokenSchema.safeParse(base64urlToken).success).toBe(true)
  })

  it.each([
    [31, false],
    [32, true],
    [256, true],
    [257, false],
  ])('reads %i characters as a token: %s', (length, accepted) => {
    expect(accessTokenSchema.safeParse('a'.repeat(length)).success).toBe(accepted)
  })

  it.each(['#', ':', '.', '%', '?', '&', ' ', '\n', 'é', '"', '~'])('refuses the character %j', (character) => {
    expect(accessTokenSchema.safeParse(`${base64urlToken}${character}`).success).toBe(false)
    expect(accessTokenSchema.safeParse(`${character}${base64urlToken}`).success).toBe(false)
  })

  it('refuses a link, to this app or to another site', () => {
    expect(accessTokenSchema.safeParse(`https://ussa.ch/#token=${base64urlToken}`).success).toBe(false)
    expect(accessTokenSchema.safeParse('https://example.ch/a/long/page/without/any/token').success).toBe(false)
  })
})

const contractRequest = {
  latitude: 46.2047,
  longitude: 6.143,
  radiusMeters: 300,
  maxStops: 6,
  hiddenModes: ['Boat'],
}

const contractStop = {
  id: 'ch:1:sloid:87387',
  name: 'Genève, Bel-Air',
  latitude: 46.2047,
  longitude: 6.143,
  modes: ['Bus', 'Tram'],
}

const contractNearbyStop = { ...contractStop, distanceMeters: 12, walkingDistanceMeters: 20 }

const contractDeparture = {
  stopId: 'ch:1:sloid:87387',
  platform: 'C',
  lineId: 'ojp:91014:_x0020_',
  directionId: 'H',
  lineCode: '14',
  mode: 'Tram',
  destination: 'P+R Bernex',
  destinationId: 'ch:1:sloid:93085',
  timetabledAt: '2026-11-19T07:44:00+01:00',
  estimatedAt: '2026-11-19T07:45:12+01:00',
  cancelled: false,
  extraTrip: false,
  tripId: '2026-11-19|ch:1:sjyid:100680:HAS-26-17-81-Lun-Ven-36300063',
  situationIds: [],
  operatorId: 'ojp:881',
  lineColour: '#5A1E82',
}

const contractNearbyBoard = {
  generatedAt: '2026-11-19T07:42:10.512+01:00',
  stops: [contractNearbyStop],
  departures: [contractDeparture],
  hiddenModes: ['Boat'],
}

describe('nearbyRequestSchema (POST /v1/nearby body)', () => {
  it('accepts the body of the contract', () => {
    expect(nearbyRequestSchema.parse(contractRequest)).toEqual({
      latitude: 46.2047,
      longitude: 6.143,
      radiusMeters: SearchRadius.Nearby,
      maxStops: 6,
      hiddenModes: [TransportMode.Boat],
    })
  })

  it.each([SearchRadius.Nearby, SearchRadius.Wider, SearchRadius.Widest])('accepts the radius %i m', (radius) => {
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, radiusMeters: radius }).success).toBe(true)
  })

  it.each([0, 299, 400, 1500, '300', 'Nearby'])('rejects the radius %s', (radius) => {
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, radiusMeters: radius }).success).toBe(false)
  })

  it.each([1, 3, maximumNearbyStops])('accepts maxStops %i', (maxStops) => {
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, maxStops }).success).toBe(true)
  })

  it.each([0, 7, 2.5, -1])('rejects maxStops %s', (maxStops) => {
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, maxStops }).success).toBe(false)
  })

  it.each([
    ['latitude', 90.1],
    ['latitude', -90.1],
    ['latitude', '46.2'],
    ['longitude', 180.1],
    ['longitude', -180.1],
  ])('rejects %s %s', (field, value) => {
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, [field]: value }).success).toBe(false)
  })

  it.each(['latitude', 'longitude', 'radiusMeters', 'maxStops', 'hiddenModes'])('requires %s', (field) => {
    expect(nearbyRequestSchema.safeParse(without(contractRequest, field)).success).toBe(false)
  })

  it('accepts no hidden mode', () => {
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, hiddenModes: [] }).success).toBe(true)
  })

  it('accepts every known mode but one hidden', () => {
    const allButTrain = knownTransportModes.filter((mode) => mode !== TransportMode.Train)
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, hiddenModes: allButTrain }).success).toBe(true)
  })

  it('rejects hiding every mode (FR-014: at least one mode stays on)', () => {
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, hiddenModes: knownTransportModes }).success).toBe(false)
  })

  it.each([[['Unknown']], [['Ferry']], [['Boat', 'Boat']]])('rejects the hidden modes %j', (hiddenModes) => {
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, hiddenModes }).success).toBe(false)
  })

  it('rejects fields outside the contract', () => {
    expect(nearbyRequestSchema.safeParse({ ...contractRequest, accuracyMeters: 12 }).success).toBe(false)
  })
})

describe('stopIdSchema (data-model Stop.id)', () => {
  it.each(['ch:1:sloid:87387', 'ch:1:sloid:8501008', '8774549'])('accepts the stop id %s', (id) => {
    expect(stopIdSchema.safeParse(id).success).toBe(true)
  })

  it.each(['ch:1:sloid:87387:0:547827', 'ch:1:sloid:', 'ch:1:sloid:87a', '87745490', '877454', '', ' 8774549'])(
    'rejects %j, which is neither a stop SLOID nor a BPUIC',
    (id) => {
      expect(stopIdSchema.safeParse(id).success).toBe(false)
    },
  )
})

describe('stopSchema and nearbyStopSchema', () => {
  it('accepts the stop of the contract', () => {
    expect(stopSchema.parse(contractStop)).toEqual(contractStop)
  })

  it('accepts a stop whose official modes are unknown', () => {
    expect(stopSchema.safeParse({ ...contractStop, modes: ['Unknown'] }).success).toBe(true)
  })

  it.each([
    ['name', ''],
    ['modes', []],
    ['modes', ['Ferry']],
    ['latitude', 91],
    ['longitude', -181],
  ])('rejects a stop with %s %j', (field, value) => {
    expect(stopSchema.safeParse({ ...contractStop, [field]: value }).success).toBe(false)
  })

  it('accepts the nearby stop of the contract', () => {
    expect(nearbyStopSchema.safeParse(contractNearbyStop).success).toBe(true)
  })

  it.each([0, 10, 390])('accepts a walking distance of %i m, rounded to 10 m', (walkingDistanceMeters) => {
    expect(nearbyStopSchema.safeParse({ ...contractNearbyStop, walkingDistanceMeters }).success).toBe(true)
  })

  it.each([15, 16.9, -10])('rejects a walking distance of %s m', (walkingDistanceMeters) => {
    expect(nearbyStopSchema.safeParse({ ...contractNearbyStop, walkingDistanceMeters }).success).toBe(false)
  })

  it('rejects a negative distance', () => {
    expect(nearbyStopSchema.safeParse({ ...contractNearbyStop, distanceMeters: -1 }).success).toBe(false)
  })

  it.each(['distanceMeters', 'walkingDistanceMeters'])('requires %s', (field) => {
    expect(nearbyStopSchema.safeParse(without(contractNearbyStop, field)).success).toBe(false)
  })
})

describe('departureSchema (data-model Departure)', () => {
  it('accepts the departure of the contract', () => {
    expect(departureSchema.parse(contractDeparture)).toEqual(contractDeparture)
  })

  it('accepts a timetabled departure, without an estimate', () => {
    const timetabled = without(contractDeparture, 'estimatedAt')
    expect(departureSchema.parse(timetabled)).not.toHaveProperty('estimatedAt')
  })

  it('accepts a departure without a platform', () => {
    expect(departureSchema.safeParse(without(contractDeparture, 'platform')).success).toBe(true)
  })

  it.each(['operatorId', 'lineColour'])('accepts a departure without %s (FR-011a)', (field) => {
    expect(departureSchema.parse(without(contractDeparture, field))).not.toHaveProperty(field)
  })

  it.each(['#00ACE7', '#000000', '#FFFFFF'])('accepts the line colour %s', (lineColour) => {
    expect(departureSchema.safeParse({ ...contractDeparture, lineColour }).success).toBe(true)
  })

  it.each(['#00ace7', '00ACE7', '#0AE', '#00ACE7FF', 'cyan', ''])(
    'rejects the line colour %j, which is not an upper-case #RRGGBB',
    (lineColour) => {
      expect(departureSchema.safeParse({ ...contractDeparture, lineColour }).success).toBe(false)
    },
  )

  it.each(['platform', 'estimatedAt', 'operatorId', 'lineColour'])(
    'rejects %s set to undefined: an absent value is an absent key',
    (field) => {
      expect(departureSchema.safeParse({ ...contractDeparture, [field]: undefined }).success).toBe(false)
    },
  )

  it.each([
    '2026-11-19T06:44:00Z',
    '2026-11-19T07:44:00+01:00',
    '2026-11-19T07:44:00.512+01:00',
    '2026-11-19T07:44:00.3185811+01:00',
  ])('accepts the timestamp %s', (timetabledAt) => {
    expect(departureSchema.safeParse({ ...contractDeparture, timetabledAt }).success).toBe(true)
  })

  it.each(['2026-11-19T07:44:00', '2026-11-19T07:44+01:00', '2026-11-19', '2026-02-30T07:44:00Z', '19.11.2026 07:44'])(
    'rejects the timestamp %s, which lacks an offset or is not a valid ISO time',
    (timestamp) => {
      expect(departureSchema.safeParse({ ...contractDeparture, timetabledAt: timestamp }).success).toBe(false)
      expect(departureSchema.safeParse({ ...contractDeparture, estimatedAt: timestamp }).success).toBe(false)
    },
  )

  it.each(knownTransportModes)('accepts the mode %s', (mode) => {
    expect(departureSchema.safeParse({ ...contractDeparture, mode }).success).toBe(true)
  })

  it.each(['Unknown', 'Ferry', 'tram'])('rejects the mode %s, since a departure mode is always known', (mode) => {
    expect(departureSchema.safeParse({ ...contractDeparture, mode }).success).toBe(false)
  })

  it.each([
    'stopId',
    'lineId',
    'directionId',
    'lineCode',
    'mode',
    'destination',
    'destinationId',
    'timetabledAt',
    'cancelled',
    'extraTrip',
    'tripId',
    'situationIds',
  ])('requires %s', (field) => {
    expect(departureSchema.safeParse(without(contractDeparture, field)).success).toBe(false)
  })

  it.each([
    ['stopId', 'ch:1:sloid:87387:0:547827'],
    ['platform', ''],
    ['lineId', ''],
    ['directionId', ''],
    ['lineCode', ''],
    ['destination', ''],
    ['destinationId', ''],
    ['tripId', ''],
    ['cancelled', 'false'],
    ['situationIds', ['']],
    ['operatorId', ''],
  ])('rejects %s %j', (field, value) => {
    expect(departureSchema.safeParse({ ...contractDeparture, [field]: value }).success).toBe(false)
  })

  it('accepts the situation references of a departure', () => {
    const departure = { ...contractDeparture, situationIds: ['ski-ems-out-sx_prod|ch:1:sstid:100001:2195005243248-2'] }
    expect(departureSchema.safeParse(departure).success).toBe(true)
  })
})

describe('nearbyBoardSchema (POST /v1/nearby 200)', () => {
  it('accepts the response of the contract', () => {
    expect(nearbyBoardSchema.safeParse(contractNearbyBoard).success).toBe(true)
  })

  it('accepts an empty stop list, which means no stop nearby', () => {
    const noStopNearby = { ...contractNearbyBoard, stops: [], departures: [] }
    expect(nearbyBoardSchema.safeParse(noStopNearby).success).toBe(true)
  })

  it('holds no position: Board.position is client-only', () => {
    const echoed = { ...contractNearbyBoard, position: { latitude: 46.2047, longitude: 6.143 } }
    expect(nearbyBoardSchema.parse(echoed)).not.toHaveProperty('position')
  })

  it('accepts at most 6 stops (FR-005)', () => {
    const stops = Array.from({ length: maximumNearbyStops }, () => contractNearbyStop)
    expect(nearbyBoardSchema.safeParse({ ...contractNearbyBoard, stops }).success).toBe(true)
    const tooMany = { ...contractNearbyBoard, stops: [...stops, contractNearbyStop] }
    expect(nearbyBoardSchema.safeParse(tooMany).success).toBe(false)
  })

  it('requires the distances of each stop', () => {
    const board = { ...contractNearbyBoard, stops: [contractStop] }
    expect(nearbyBoardSchema.safeParse(board).success).toBe(false)
  })

  it.each(['generatedAt', 'stops', 'departures', 'hiddenModes'])('requires %s', (field) => {
    expect(nearbyBoardSchema.safeParse(without(contractNearbyBoard, field)).success).toBe(false)
  })

  it('rejects a generatedAt without an offset', () => {
    const board = { ...contractNearbyBoard, generatedAt: '2026-11-19T07:42:10.512' }
    expect(nearbyBoardSchema.safeParse(board).success).toBe(false)
  })

  it('rejects an echoed hidden mode that is not a known mode', () => {
    const board = { ...contractNearbyBoard, hiddenModes: ['Unknown'] }
    expect(nearbyBoardSchema.safeParse(board).success).toBe(false)
  })
})

describe('stopBoardSchema (GET /v1/stops/{stopId}/departures 200)', () => {
  const stopBoard = { ...contractNearbyBoard, stops: [contractStop] }

  it('accepts one stop without distances', () => {
    expect(stopBoardSchema.parse(stopBoard).stops).toEqual([contractStop])
  })

  it('drops distances, which a chosen stop does not have', () => {
    expect(stopBoardSchema.parse({ ...stopBoard, stops: [contractNearbyStop] }).stops[0]).not.toHaveProperty(
      'distanceMeters',
    )
  })

  it.each([[[]], [[contractStop, contractStop]]])('rejects %j stops', (stops) => {
    expect(stopBoardSchema.safeParse({ ...stopBoard, stops }).success).toBe(false)
  })
})

describe('stopSearchRequestSchema (POST /v1/stops/search body, FR-027, spec session 2026-11-28)', () => {
  const position = { latitude: 46.2047, longitude: 6.143 }

  it('accepts a query alone, and a query with the position', () => {
    expect(stopSearchRequestSchema.parse({ q: 'cornavin' })).toEqual({ q: 'cornavin' })
    expect(stopSearchRequestSchema.parse({ q: 'cornavin', position })).toEqual({ q: 'cornavin', position })
  })

  it.each([
    ['a query of 1 character', { q: 'c' }],
    ['a query of 61 characters', { q: 'a'.repeat(61) }],
    ['no query', { position }],
    ['a position without its longitude', { q: 'cornavin', position: { latitude: 46.2047 } }],
    ['a latitude out of range', { q: 'cornavin', position: { latitude: 91, longitude: 6.143 } }],
    ['the position given flat', { q: 'cornavin', latitude: 46.2047, longitude: 6.143 }],
    ['an unknown field in the position', { q: 'cornavin', position: { ...position, accuracy: 12 } }],
  ])('refuses %s', (_case, body) => {
    expect(stopSearchRequestSchema.safeParse(body).success).toBe(false)
  })
})

describe('stopSearchResponseSchema (POST /v1/stops/search 200)', () => {
  it('accepts no match', () => {
    expect(stopSearchResponseSchema.safeParse({ stops: [] }).success).toBe(true)
  })

  it('accepts at most 20 stops', () => {
    const stops = Array.from({ length: maximumSearchResults }, () => contractStop)
    expect(maximumSearchResults).toBe(20)
    expect(stopSearchResponseSchema.safeParse({ stops }).success).toBe(true)
    expect(stopSearchResponseSchema.safeParse({ stops: [...stops, contractStop] }).success).toBe(false)
  })
})

describe('appVersionSchema (004 data-model "Version": three numbers, no suffix)', () => {
  it.each(['0.3.0', '0.4.0', '1.0.0', '10.20.30'])('accepts %s', (version) => {
    expect(appVersionSchema.safeParse(version).success).toBe(true)
  })

  it.each(['0.3', '0.3.0.1', 'v0.3.0', '0.3.0-beta', '0.3.0+build', '01.2.3', '1.02.3', '1.2.03', ' 0.3.0', ''])(
    'refuses %j',
    (version) => {
      expect(appVersionSchema.safeParse(version).success).toBe(false)
    },
  )
})

describe('healthResponseSchema (GET /health 200)', () => {
  const health = {
    status: 'ok',
    version: '0.4.0',
    startedAt: '2026-12-10T07:15:02.000Z',
    stopIndex: { loadedAt: '2026-11-19T04:00:12.120+01:00', stopCount: 54_812 },
  }

  it('accepts the health of a loaded index', () => {
    expect(healthResponseSchema.parse(health)).toEqual(health)
  })

  it('accepts a degraded health with the failed refresh', () => {
    const degraded = {
      ...health,
      status: 'degraded',
      stopIndex: { ...health.stopIndex, lastRefreshFailedAt: '2026-11-19T04:00:31.004+01:00' },
    }
    expect(healthResponseSchema.parse(degraded).status).toBe(HealthStatus.Degraded)
  })

  it('accepts a degraded health without an index, before the first index is loaded', () => {
    const starting = { status: HealthStatus.Degraded, version: '0.4.0', startedAt: '2026-12-10T07:15:02.000Z' }
    expect(healthResponseSchema.parse(starting)).toEqual(starting)
  })

  it('requires the index when the health is ok', () => {
    expect(healthResponseSchema.safeParse(without(health, 'stopIndex')).success).toBe(false)
  })

  it.each([
    ['ok', health],
    ['degraded', { ...health, status: 'degraded' }],
    ['degraded without an index', without({ ...health, status: 'degraded' }, 'stopIndex')],
  ])('requires the version and the start time when the health is %s (004 contracts/api.md)', (_state, answer) => {
    expect(healthResponseSchema.safeParse(answer).success).toBe(true)
    expect(healthResponseSchema.safeParse(without(answer, 'version')).success).toBe(false)
    expect(healthResponseSchema.safeParse(without(answer, 'startedAt')).success).toBe(false)
  })

  it.each(['2026-12-10T07:15:02.000Z', '2026-12-10T08:15:02+01:00'])(
    'takes the start time %s, with its offset',
    (startedAt) => {
      expect(healthResponseSchema.safeParse({ ...health, startedAt }).success).toBe(true)
    },
  )

  it.each(['2026-12-10T07:15:02', '2026-12-10', 'yesterday', 1_765_350_902_000])(
    'refuses the start time %s, which names no offset',
    (startedAt) => {
      expect(healthResponseSchema.safeParse({ ...health, startedAt }).success).toBe(false)
    },
  )

  it('rejects an ok health that reports a failed refresh', () => {
    const contradictory = {
      status: 'ok',
      stopIndex: { ...health.stopIndex, lastRefreshFailedAt: '2026-11-19T04:00:31.004+01:00' },
    }
    expect(healthResponseSchema.safeParse(contradictory).success).toBe(false)
  })

  it.each([
    { ...health, status: 'Ok' },
    { ...health, stopIndex: { ...health.stopIndex, stopCount: -1 } },
    { ...health, stopIndex: { ...health.stopIndex, stopCount: 1.5 } },
    { ...health, stopIndex: without(health.stopIndex, 'loadedAt') },
  ])('rejects %j', (invalid) => {
    expect(healthResponseSchema.safeParse(invalid).success).toBe(false)
  })
})

describe('apiErrorBodySchema (every error response)', () => {
  it.each(Object.values(ApiErrorCode).filter((code) => code !== ApiErrorCode.QuotaReached))(
    'accepts the code %s without a retry time',
    (code) => {
      const body = { error: { code, message: 'details for logs' } }
      expect(apiErrorBodySchema.parse(body)).toEqual(body)
    },
  )

  it('accepts QuotaReached with its retry time', () => {
    const body = { error: { code: 'QuotaReached', message: 'guard refused', retryAfterSeconds: 42 } }
    expect(apiErrorBodySchema.parse(body)).toEqual(body)
  })

  it('drops a retry time sent with another code', () => {
    const body = { error: { code: 'ProviderUnavailable', message: 'timeout', retryAfterSeconds: 3 } }
    expect(apiErrorBodySchema.parse(body).error).not.toHaveProperty('retryAfterSeconds')
  })

  it('requires the retry time of QuotaReached', () => {
    const body = { error: { code: 'QuotaReached', message: 'guard refused' } }
    expect(apiErrorBodySchema.safeParse(body).success).toBe(false)
  })

  it.each([-1, 1.5, '42'])('rejects the retry time %j', (retryAfterSeconds) => {
    const body = { error: { code: 'QuotaReached', message: 'guard refused', retryAfterSeconds } }
    expect(apiErrorBodySchema.safeParse(body).success).toBe(false)
  })

  it.each([
    { error: { code: 'NotFound', message: 'unknown stop' } },
    { error: { code: 'InvalidRequest' } },
    { error: { code: 'InvalidRequest', message: '' } },
    { code: 'InvalidRequest', message: 'flat body' },
  ])('rejects %j', (invalid) => {
    expect(apiErrorBodySchema.safeParse(invalid).success).toBe(false)
  })
})
