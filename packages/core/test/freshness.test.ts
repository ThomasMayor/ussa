import { describe, expect, it } from 'vitest'
import { BoardFreshness } from '../src/enums.ts'
import {
  boardFreshnessOf,
  boardRefreshIntervalMilliseconds,
  dataAgeMilliseconds,
  isStaleData,
  staleAfterMilliseconds,
} from '../src/freshness.ts'

const second = 1000
const generatedAt = '2026-11-19T07:31:58.107+01:00'
const generated = Date.parse(generatedAt)

describe('dataAgeMilliseconds (FR-022)', () => {
  it('is the time since the server assembled the board', () => {
    expect(dataAgeMilliseconds(generatedAt, generated + 25 * second)).toBe(25 * second)
  })

  it('compares instants, whatever the offset of the timestamp', () => {
    expect(dataAgeMilliseconds('2026-11-19T06:31:58.107Z', generated + 25 * second)).toBe(25 * second)
  })

  it('is never negative when the device clock is behind the server', () => {
    expect(dataAgeMilliseconds(generatedAt, generated - 4 * second)).toBe(0)
  })
})

describe('the refresh interval (FR-020, FR-002, spec session 2026-11-23)', () => {
  it('is 60 s', () => {
    expect(boardRefreshIntervalMilliseconds).toBe(60 * second)
  })
})

describe('isStaleData (FR-022, constitution II, spec session 2026-11-23)', () => {
  it('is false up to 2 min, true beyond', () => {
    expect(staleAfterMilliseconds).toBe(120 * second)
    expect(isStaleData(generatedAt, generated + 120 * second)).toBe(false)
    expect(isStaleData(generatedAt, generated + 120 * second + 1)).toBe(true)
  })

  it('is false for a board stamped ahead of the device clock', () => {
    expect(isStaleData(generatedAt, generated - 200 * second)).toBe(false)
  })
})

describe('boardFreshnessOf (data-model Board.freshness, FR-022, SC-005)', () => {
  it('is Live while the board is at most 2 min old, one refresh missed included', () => {
    expect(boardFreshnessOf(generatedAt, generated, true)).toBe(BoardFreshness.Live)
    expect(boardFreshnessOf(generatedAt, generated + 90 * second + 1, true)).toBe(BoardFreshness.Live)
    expect(boardFreshnessOf(generatedAt, generated + 120 * second, true)).toBe(BoardFreshness.Live)
  })

  it('is Stale beyond 2 min, so a board older than the threshold is never live', () => {
    expect(boardFreshnessOf(generatedAt, generated + 120 * second + 1, true)).toBe(BoardFreshness.Stale)
    expect(boardFreshnessOf(generatedAt, generated + 14 * 3600 * second, true)).toBe(BoardFreshness.Stale)
  })

  it('is Offline when the network is down, however recent the board', () => {
    expect(boardFreshnessOf(generatedAt, generated, false)).toBe(BoardFreshness.Offline)
    expect(boardFreshnessOf(generatedAt, generated + 10 * 60 * second, false)).toBe(BoardFreshness.Offline)
  })

  it('is Live for a board stamped slightly ahead of the device clock', () => {
    expect(boardFreshnessOf(generatedAt, generated - 4 * second, true)).toBe(BoardFreshness.Live)
  })
})
