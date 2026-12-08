const millisecondsPerMinute = 60_000

export const clockThresholdMinutes = 30

export enum TimeDisplayKind {
  Now = 'Now',
  Minutes = 'Minutes',
  Clock = 'Clock',
}

export type TimeDisplay =
  | { kind: TimeDisplayKind.Now }
  | { kind: TimeDisplayKind.Minutes; minutes: number }
  | { kind: TimeDisplayKind.Clock; clock: string }

const swissClock = new Intl.DateTimeFormat('fr-CH', {
  timeZone: 'Europe/Zurich',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function swissClockTime(epochMilliseconds: number): string {
  return swissClock.format(epochMilliseconds)
}

export function timeDisplayOf(effectiveAt: number, now: number): TimeDisplay {
  const minutes = Math.floor((effectiveAt - now) / millisecondsPerMinute)
  if (minutes < 1) {
    return { kind: TimeDisplayKind.Now }
  }

  if (minutes > clockThresholdMinutes) {
    return { kind: TimeDisplayKind.Clock, clock: swissClockTime(effectiveAt) }
  }

  return { kind: TimeDisplayKind.Minutes, minutes }
}

export enum DepartedMarkKind {
  Departed = 'Departed',
  Cancelled = 'Cancelled',
}

export type DepartedMark =
  { kind: DepartedMarkKind.Departed; minutesAgo: number } | { kind: DepartedMarkKind.Cancelled; clock: string }

export function departedMarkOf(effectiveAt: number, cancelled: boolean, now: number): DepartedMark {
  if (cancelled) {
    return { kind: DepartedMarkKind.Cancelled, clock: swissClockTime(effectiveAt) }
  }

  return {
    kind: DepartedMarkKind.Departed,
    minutesAgo: Math.max(1, Math.floor((now - effectiveAt) / millisecondsPerMinute)),
  }
}
