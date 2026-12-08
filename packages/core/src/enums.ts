import { never } from './never.ts'
export enum TimeSource {
  RealTime = 'RealTime',
  Timetabled = 'Timetabled',
}

export enum BoardFreshness {
  Live = 'Live',
  Stale = 'Stale',
  Offline = 'Offline',
}

export enum BoardView {
  ByLine = 'ByLine',
  ByStop = 'ByStop',
}

export enum FavouriteKind {
  Stop = 'Stop',
  Place = 'Place',
}

export enum Reach {
  FromRider = 'FromRider',
  NotJudged = 'NotJudged',
}

export enum StartChoiceKind {
  Nearby = 'Nearby',
  Favourite = 'Favourite',
  Place = 'Place',
}

export enum ApiErrorCode {
  InvalidRequest = 'InvalidRequest',
  Unauthorized = 'Unauthorized',
  ProviderUnavailable = 'ProviderUnavailable',
  QuotaReached = 'QuotaReached',
  StopIndexUnavailable = 'StopIndexUnavailable',
  MapUnavailable = 'MapUnavailable',
  ServerError = 'ServerError',
}

export enum BoardScreenState {
  NotActivated = 'NotActivated',
  Locating = 'Locating',
  Loading = 'Loading',
  Live = 'Live',
  Stale = 'Stale',
  Offline = 'Offline',
  LocationDenied = 'LocationDenied',
  NoPositionFix = 'NoPositionFix',
  NoStopNearby = 'NoStopNearby',
  ProviderUnavailable = 'ProviderUnavailable',
  QuotaReached = 'QuotaReached',
  ServerError = 'ServerError',
  EmptyBoard = 'EmptyBoard',
  StopNotFound = 'StopNotFound',
}

export enum HealthStatus {
  Ok = 'ok',
  Degraded = 'degraded',
}

export enum LineTextColour {
  Black = 'Black',
  White = 'White',
}

export enum SearchRadius {
  Nearby = 300,
  Wider = 600,
  Widest = 1000,
}

export function widerRadiusThan(radius: SearchRadius): SearchRadius | undefined {
  switch (radius) {
    case SearchRadius.Nearby:
      return SearchRadius.Wider
    case SearchRadius.Wider:
      return SearchRadius.Widest
    case SearchRadius.Widest:
      return undefined
    default:
      return never(radius)
  }
}
