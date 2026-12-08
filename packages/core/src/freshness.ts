import { BoardFreshness } from './enums.ts'

export const boardRefreshIntervalMilliseconds = 60_000

export const staleAfterMilliseconds = 120_000

export function dataAgeMilliseconds(generatedAt: string, now: number): number {
  return Math.max(0, now - Date.parse(generatedAt))
}

export function isStaleData(generatedAt: string, now: number): boolean {
  return dataAgeMilliseconds(generatedAt, now) > staleAfterMilliseconds
}

export function boardFreshnessOf(generatedAt: string, now: number, networkUp: boolean): BoardFreshness {
  if (!networkUp) {
    return BoardFreshness.Offline
  }

  return isStaleData(generatedAt, now) ? BoardFreshness.Stale : BoardFreshness.Live
}
