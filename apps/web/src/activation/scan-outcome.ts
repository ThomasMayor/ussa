export enum CameraRefusal {
  Denied = 'Denied',
  Absent = 'Absent',
  Unavailable = 'Unavailable',
}

export enum ScanEnd {
  Read = 'Read',
  Cancelled = 'Cancelled',
  CameraRefused = 'CameraRefused',
  NotLoaded = 'NotLoaded',
}

export type ScanFailure = { end: ScanEnd.CameraRefused; refusal: CameraRefusal } | { end: ScanEnd.NotLoaded }

export type ScanOutcome = { end: ScanEnd.Read; token: string } | { end: ScanEnd.Cancelled } | ScanFailure
