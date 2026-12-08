import { never } from '@nearby-departures/core'

export const liveCallCap = 50
export const liveCallWindowInMilliseconds = 24 * 60 * 60 * 1000

export enum LiveCallDecision {
  Allowed = 'allowed',
  CapReached = 'cap-reached',
  OverCapByOwner = 'over-cap-by-owner',
}

const requestTimestamp = /<siri:RequestTimestamp>([^<]+)<\/siri:RequestTimestamp>/

export function isRecordedRequestFile(fileName: string): boolean {
  return fileName.endsWith('.request.xml')
}

export function isClaudeCodeEnvironment(environment: Readonly<Record<string, string | undefined>>): boolean {
  return environment.CLAUDECODE !== undefined || environment.CLAUDE_CODE_ENTRYPOINT !== undefined
}

export function requestTimeOf(requestXml: string): number | undefined {
  const match = requestTimestamp.exec(requestXml)
  const time = match?.[1] === undefined ? Number.NaN : Date.parse(match[1])

  return Number.isFinite(time) ? time : undefined
}

export function recentLiveCallCount(requestTimes: readonly (number | undefined)[], now: number): number {
  return requestTimes.filter((time) => time === undefined || time > now - liveCallWindowInMilliseconds).length
}

export interface LiveCallRequest {
  callsIncludingThisOne: number
  allowOverCap: boolean
  runByClaudeCode: boolean
}

export function decideLiveCall(request: LiveCallRequest): LiveCallDecision {
  if (request.callsIncludingThisOne <= liveCallCap) {
    return LiveCallDecision.Allowed
  }

  return request.allowOverCap && !request.runByClaudeCode
    ? LiveCallDecision.OverCapByOwner
    : LiveCallDecision.CapReached
}

export function liveCallCountMessage(recentCalls: number): string {
  return `${String(recentCalls)} live OJP calls recorded in the last 24 h (cap ${String(liveCallCap)})`
}

export function liveCallMessage(decision: LiveCallDecision, callsIncludingThisOne: number): string {
  const earlierCalls = liveCallCountMessage(callsIncludingThisOne - 1)

  switch (decision) {
    case LiveCallDecision.Allowed:
      return `${earlierCalls}; this is call ${String(callsIncludingThisOne)}.`
    case LiveCallDecision.CapReached:
      return `${earlierCalls}: refused. Only the owner can go over the cap, with --allow-over-cap in their own terminal (CLAUDE.md rule 5).`
    case LiveCallDecision.OverCapByOwner:
      return `${earlierCalls}: over the cap at the owner's request (--allow-over-cap).`
    default:
      return never(decision)
  }
}
