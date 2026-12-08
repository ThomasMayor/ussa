import {
  type Departure,
  favouriteOf,
  type FavouriteStopEntry,
  groupWayOuts,
  type NearbyBoard,
  type NearbyStop,
  TransportMode,
  type WayOut,
  Reach,
} from '@nearby-departures/core'

export const helpSampleNow = Date.parse('2026-11-19T07:30:00+01:00')

export const sampleMinute = 60_000

export const sampleStopId = 'help:sample-stop'

export function sampleInstant(minutes: number): number {
  return helpSampleNow + minutes * sampleMinute
}

export function sampleTime(minutes: number): string {
  return new Date(sampleInstant(minutes)).toISOString()
}

export function nothing(): void {
  return undefined
}

export function refused(): Promise<boolean> {
  return Promise.resolve(false)
}

export function sampleDeparture(trip: string, timetabledInMinutes: number, extra: Partial<Departure> = {}): Departure {
  return {
    stopId: sampleStopId,
    lineId: 'help:sample-line',
    directionId: 'H',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination: 'P+R Bernex',
    destinationId: 'help:sample-destination',
    timetabledAt: sampleTime(timetabledInMinutes),
    cancelled: false,
    extraTrip: false,
    tripId: `help-${trip}`,
    situationIds: [],
    ...extra,
  }
}

const belAir: NearbyStop = {
  id: 'ch:1:sloid:7001',
  name: 'Genève, Bel-Air',
  latitude: 46.2045,
  longitude: 6.1426,
  modes: [TransportMode.Tram, TransportMode.Bus],
  distanceMeters: 120,
  walkingDistanceMeters: 150,
}

const stand: NearbyStop = {
  id: 'ch:1:sloid:7002',
  name: 'Genève, Stand',
  latitude: 46.2027,
  longitude: 6.1397,
  modes: [TransportMode.Bus],
  distanceMeters: 290,
  walkingDistanceMeters: 340,
}

function tram14(trip: string, timetabledInMinutes: number, estimatedInMinutes: number): Departure {
  return sampleDeparture(trip, timetabledInMinutes, {
    stopId: belAir.id,
    lineId: 'help:tram-14',
    estimatedAt: sampleTime(estimatedInMinutes),
  })
}

function bus5(trip: string, timetabledInMinutes: number): Departure {
  return sampleDeparture(trip, timetabledInMinutes, {
    stopId: stand.id,
    lineId: 'help:bus-5',
    lineCode: '5',
    mode: TransportMode.Bus,
    destination: 'Aéroport',
    destinationId: 'help:airport',
    estimatedAt: sampleTime(timetabledInMinutes + 1),
  })
}

export const sampleNearbyBoard: NearbyBoard = {
  generatedAt: sampleTime(-0.5),
  stops: [belAir, stand],
  departures: [
    tram14('first', 6, 4),
    tram14('second', 12, 12),
    tram14('third', 19, 20),
    bus5('first', 7),
    bus5('second', 17),
  ],
  hiddenModes: [],
}

export const sampleStops: readonly NearbyStop[] = sampleNearbyBoard.stops

export const sampleStopsById: ReadonlyMap<string, NearbyStop> = new Map(sampleStops.map((stop) => [stop.id, stop]))

export const sampleWayOut: WayOut | undefined = groupWayOuts(
  sampleNearbyBoard.departures,
  helpSampleNow,
  sampleStops,
  Reach.FromRider,
)[0]

export const sampleBelAirBoard: NearbyBoard = {
  ...sampleNearbyBoard,
  stops: [belAir],
  departures: sampleNearbyBoard.departures.filter((departure) => departure.stopId === belAir.id),
}

export const sampleBelAirStop = belAir

export const sampleFavourites: readonly FavouriteStopEntry[] = [
  favouriteOf({ id: belAir.id, name: belAir.name, modes: belAir.modes }),
  favouriteOf({ id: 'ch:1:sloid:7003', name: 'Genève, Plainpalais', modes: [TransportMode.Tram, TransportMode.Bus] }),
  favouriteOf({ id: 'ch:1:sloid:7004', name: 'Vernier, Village', modes: [TransportMode.Bus] }),
]
