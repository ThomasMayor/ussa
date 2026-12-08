import {
  LiveCallDecision,
  decideLiveCall,
  isRecordedRequestFile,
  liveCallMessage,
  recentLiveCallCount,
  requestTimeOf,
} from './live-call-budget.ts'

export interface PreparedRecording {
  baseName: string
  body: string
}

export interface LiveResponse {
  status: number
  ok: boolean
  text: string
  headers: Record<string, string>
}

export interface RecordingDependencies {
  now: () => Date
  listFixtureFiles: () => Promise<readonly string[]>
  readFixture: (fileName: string) => Promise<string>
  createFixture: (fileName: string, content: string) => Promise<void>
  writeFixture: (fileName: string, content: string) => Promise<void>
  removeFixture: (fileName: string) => Promise<void>
  callProvider: (body: string) => Promise<LiveResponse>
  elapsedMilliseconds: () => number
  log: (line: string) => void
  allowOverCap: boolean
  runByClaudeCode: boolean
}

export async function recentLiveCalls(dependencies: RecordingDependencies, now: Date): Promise<number> {
  const requestFiles = (await dependencies.listFixtureFiles()).filter(isRecordedRequestFile)
  const requestTimes = await Promise.all(
    requestFiles.map(async (fileName) => requestTimeOf(await dependencies.readFixture(fileName))),
  )

  return recentLiveCallCount(requestTimes, now.getTime())
}

export async function recordLiveFixture(
  prepare: (requestedAt: Date) => PreparedRecording,
  dependencies: RecordingDependencies,
): Promise<number> {
  const requestedAt = dependencies.now()
  const { baseName, body } = prepare(requestedAt)
  const requestFileName = `${baseName}.request.xml`
  await dependencies.createFixture(requestFileName, body)

  const callsIncludingThisOne = await recentLiveCalls(dependencies, requestedAt)
  const decision = decideLiveCall({
    callsIncludingThisOne,
    allowOverCap: dependencies.allowOverCap,
    runByClaudeCode: dependencies.runByClaudeCode,
  })
  dependencies.log(liveCallMessage(decision, callsIncludingThisOne))

  if (decision === LiveCallDecision.CapReached) {
    await dependencies.removeFixture(requestFileName)

    return 1
  }

  const startedAt = dependencies.elapsedMilliseconds()
  const response = await dependencies.callProvider(body)
  const durationInMilliseconds = Math.round(dependencies.elapsedMilliseconds() - startedAt)
  const responseFileName = response.ok ? `${baseName}.response.xml` : `${baseName}.failed-response.txt`

  await dependencies.writeFixture(responseFileName, response.text)
  await dependencies.writeFixture(
    `${baseName}.meta.json`,
    `${JSON.stringify(
      {
        requestedAt: requestedAt.toISOString(),
        httpStatus: response.status,
        durationInMilliseconds,
        headers: response.headers,
      },
      null,
      2,
    )}\n`,
  )
  dependencies.log(
    `${responseFileName}: HTTP ${String(response.status)}, ${String(response.text.length)} chars, ${String(durationInMilliseconds)} ms`,
  )

  return response.ok ? 0 : 1
}
