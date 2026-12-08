import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  LiveCallDecision,
  decideLiveCall,
  isClaudeCodeEnvironment,
  isRecordedRequestFile,
  liveCallCap,
  liveCallCountMessage,
  liveCallMessage,
  liveCallWindowInMilliseconds,
  recentLiveCallCount,
  requestTimeOf,
} from '../scripts/live-call-budget.ts'

const fixturesDirectory = join(import.meta.dirname, 'fixtures')
const now = Date.parse('2026-11-29T12:00:00Z')

describe('isRecordedRequestFile', () => {
  it('counts every request file, whatever its stamp', () => {
    expect(isRecordedRequestFile('stop-events__cornavin__2026-11-19T081500.request.xml')).toBe(true)
    expect(isRecordedRequestFile('stop-events__cornavin.request.xml')).toBe(true)
    expect(isRecordedRequestFile('stop-events__cornavin__2026-11-19T081500.response.xml')).toBe(false)
    expect(isRecordedRequestFile('stop-events__cornavin__2026-11-19T081500.meta.json')).toBe(false)
    expect(isRecordedRequestFile('stop-events__cornavin__2026-11-19T081500.failed-response.txt')).toBe(false)
    expect(isRecordedRequestFile('README.md')).toBe(false)
  })
})

describe('isClaudeCodeEnvironment', () => {
  it('sees Claude Code through CLAUDECODE, even empty, or CLAUDE_CODE_ENTRYPOINT', () => {
    expect(isClaudeCodeEnvironment({ CLAUDECODE: '1' })).toBe(true)
    expect(isClaudeCodeEnvironment({ CLAUDECODE: '' })).toBe(true)
    expect(isClaudeCodeEnvironment({ CLAUDE_CODE_ENTRYPOINT: 'cli' })).toBe(true)
  })

  it('sees the owner terminal when neither is set', () => {
    expect(isClaudeCodeEnvironment({ PATH: '/usr/bin' })).toBe(false)
  })
})

describe('requestTimeOf', () => {
  it('reads the request timestamp', () => {
    expect(requestTimeOf('<siri:RequestTimestamp>2026-11-29T11:00:00.000Z</siri:RequestTimestamp>')).toBe(
      Date.parse('2026-11-29T11:00:00.000Z'),
    )
  })

  it('gives nothing for a file without a readable timestamp', () => {
    expect(requestTimeOf('<OJP/>')).toBeUndefined()
    expect(requestTimeOf('<siri:RequestTimestamp>soon</siri:RequestTimestamp>')).toBeUndefined()
  })

  it('reads every recorded request in the fixtures', () => {
    const requestFiles = readdirSync(fixturesDirectory).filter(isRecordedRequestFile)

    expect(requestFiles.length).toBeGreaterThan(0)

    for (const fileName of requestFiles) {
      expect(requestTimeOf(readFileSync(join(fixturesDirectory, fileName), 'utf8')), fileName).toBeTypeOf('number')
    }
  })
})

describe('recentLiveCallCount', () => {
  it('counts the calls of the last 24 h, the window start excluded', () => {
    const times = [now - liveCallWindowInMilliseconds, now - liveCallWindowInMilliseconds + 1, now - 1, now]

    expect(recentLiveCallCount(times, now)).toBe(3)
  })

  it('counts a request without a readable time, and one from the future', () => {
    expect(recentLiveCallCount([undefined, now + 60_000], now)).toBe(2)
  })
})

describe('decideLiveCall', () => {
  it('allows the call that reaches the cap', () => {
    expect(decideLiveCall({ callsIncludingThisOne: liveCallCap, allowOverCap: false, runByClaudeCode: true })).toBe(
      LiveCallDecision.Allowed,
    )
  })

  it('refuses the call past the cap', () => {
    expect(
      decideLiveCall({ callsIncludingThisOne: liveCallCap + 1, allowOverCap: false, runByClaudeCode: false }),
    ).toBe(LiveCallDecision.CapReached)
  })

  it('lets only the owner go over the cap, outside Claude Code', () => {
    expect(decideLiveCall({ callsIncludingThisOne: liveCallCap + 1, allowOverCap: true, runByClaudeCode: true })).toBe(
      LiveCallDecision.CapReached,
    )
    expect(
      decideLiveCall({ callsIncludingThisOne: liveCallCap + 10, allowOverCap: true, runByClaudeCode: false }),
    ).toBe(LiveCallDecision.OverCapByOwner)
  })

  it('is 50 calls in 24 h', () => {
    expect(liveCallCap).toBe(50)
    expect(liveCallWindowInMilliseconds).toBe(86_400_000)
  })
})

describe('liveCallMessage', () => {
  it('states the earlier calls, the cap and the number of this call', () => {
    expect(liveCallMessage(LiveCallDecision.Allowed, 8)).toBe(
      '7 live OJP calls recorded in the last 24 h (cap 50); this is call 8.',
    )
    expect(liveCallMessage(LiveCallDecision.CapReached, 51)).toBe(
      '50 live OJP calls recorded in the last 24 h (cap 50): refused. Only the owner can go over the cap, with --allow-over-cap in their own terminal (CLAUDE.md rule 5).',
    )
    expect(liveCallMessage(LiveCallDecision.OverCapByOwner, 52)).toBe(
      "51 live OJP calls recorded in the last 24 h (cap 50): over the cap at the owner's request (--allow-over-cap).",
    )
    expect(liveCallCountMessage(3)).toBe('3 live OJP calls recorded in the last 24 h (cap 50)')
  })
})
