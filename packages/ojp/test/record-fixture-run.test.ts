import { describe, expect, it } from 'vitest'
import { liveCallCap } from '../scripts/live-call-budget.ts'
import { type LiveResponse, type RecordingDependencies, recordLiveFixture } from '../scripts/record-fixture-run.ts'

const now = new Date('2026-11-29T12:00:00.000Z')
const baseName = 'stop-events__test__2026-11-29T130000'

function earlierRequests(count: number): Map<string, string> {
  return new Map(
    Array.from({ length: count }, (_, index) => [
      `stop-events__call-${String(index)}__2026-11-29T${String(100000 + index)}.request.xml`,
      `<siri:RequestTimestamp>${new Date(now.getTime() - 60_000).toISOString()}</siri:RequestTimestamp>`,
    ]),
  )
}

const success: LiveResponse = { status: 200, ok: true, text: '<OJP/>', headers: { 'content-type': 'application/xml' } }

function fakeRecorder(
  files: Map<string, string>,
  options: { allowOverCap?: boolean; runByClaudeCode?: boolean; answer?: () => Promise<LiveResponse> } = {},
) {
  const events: string[] = []
  const lines: string[] = []

  const dependencies: RecordingDependencies = {
    now: () => now,
    listFixtureFiles: () => Promise.resolve([...files.keys()]),
    readFixture: (fileName) => Promise.resolve(files.get(fileName) ?? ''),
    createFixture: (fileName, content) => {
      if (files.has(fileName)) {
        return Promise.reject(new Error(`EEXIST: ${fileName}`))
      }

      events.push(`create ${fileName}`)
      files.set(fileName, content)

      return Promise.resolve()
    },
    writeFixture: (fileName, content) => {
      events.push(`write ${fileName}`)
      files.set(fileName, content)

      return Promise.resolve()
    },
    removeFixture: (fileName) => {
      events.push(`remove ${fileName}`)
      files.delete(fileName)

      return Promise.resolve()
    },
    callProvider: () => {
      events.push('call')

      return options.answer?.() ?? Promise.resolve(success)
    },
    elapsedMilliseconds: () => 0,
    log: (line) => {
      lines.push(line)
    },
    allowOverCap: options.allowOverCap ?? false,
    runByClaudeCode: options.runByClaudeCode ?? true,
  }

  return { files, events, lines, dependencies }
}

const prepare = (requestedAt: Date) => ({
  baseName,
  body: `<siri:RequestTimestamp>${requestedAt.toISOString()}</siri:RequestTimestamp>`,
})

describe('recordLiveFixture', () => {
  it('creates the request before counting and calling, then writes the response and its meta', async () => {
    const recorder = fakeRecorder(earlierRequests(3))

    await expect(recordLiveFixture(prepare, recorder.dependencies)).resolves.toBe(0)
    expect(recorder.events).toEqual([
      `create ${baseName}.request.xml`,
      'call',
      `write ${baseName}.response.xml`,
      `write ${baseName}.meta.json`,
    ])
    expect(recorder.lines[0]).toBe('3 live OJP calls recorded in the last 24 h (cap 50); this is call 4.')
    expect(recorder.files.get(`${baseName}.response.xml`)).toBe('<OJP/>')
    expect(recorder.files.get(`${baseName}.meta.json`)).toBe(
      '{\n  "requestedAt": "2026-11-29T12:00:00.000Z",\n  "httpStatus": 200,\n  "durationInMilliseconds": 0,\n' +
        '  "headers": {\n    "content-type": "application/xml"\n  }\n}\n',
    )
  })

  it('makes the call that reaches the cap', async () => {
    const recorder = fakeRecorder(earlierRequests(liveCallCap - 1))

    await expect(recordLiveFixture(prepare, recorder.dependencies)).resolves.toBe(0)
    expect(recorder.events).toContain('call')
  })

  it('never calls past the cap, and removes the request it created', async () => {
    const recorder = fakeRecorder(earlierRequests(liveCallCap))

    await expect(recordLiveFixture(prepare, recorder.dependencies)).resolves.toBe(1)
    expect(recorder.events).toEqual([`create ${baseName}.request.xml`, `remove ${baseName}.request.xml`])
    expect(recorder.files.size).toBe(liveCallCap)
    expect(recorder.lines[0]).toContain('refused')
  })

  it('refuses --allow-over-cap inside Claude Code', async () => {
    const recorder = fakeRecorder(earlierRequests(liveCallCap), { allowOverCap: true, runByClaudeCode: true })

    await expect(recordLiveFixture(prepare, recorder.dependencies)).resolves.toBe(1)
    expect(recorder.events).not.toContain('call')
  })

  it('goes over the cap for the owner outside Claude Code', async () => {
    const recorder = fakeRecorder(earlierRequests(liveCallCap), { allowOverCap: true, runByClaudeCode: false })

    await expect(recordLiveFixture(prepare, recorder.dependencies)).resolves.toBe(0)
    expect(recorder.events).toContain('call')
  })

  it('lets at most one of two runs started together at the last free call go ahead', async () => {
    const files = earlierRequests(liveCallCap - 1)
    const first = fakeRecorder(files)
    const second = fakeRecorder(files)
    const prepareOther = (requestedAt: Date) => ({ ...prepare(requestedAt), baseName: `${baseName}-other` })

    await Promise.all([
      recordLiveFixture(prepare, first.dependencies),
      recordLiveFixture(prepareOther, second.dependencies),
    ])

    expect([...first.events, ...second.events].filter((event) => event === 'call').length).toBeLessThanOrEqual(1)
  })

  it('never overwrites a request file of the same second, and makes no call then', async () => {
    const files = earlierRequests(0)
    files.set(`${baseName}.request.xml`, '<earlier/>')
    const recorder = fakeRecorder(files)

    await expect(recordLiveFixture(prepare, recorder.dependencies)).rejects.toThrow('EEXIST')
    expect(recorder.events).toEqual([])
    expect(files.get(`${baseName}.request.xml`)).toBe('<earlier/>')
  })

  it('keeps the request file when the call fails, so the next run counts it', async () => {
    const files = earlierRequests(liveCallCap - 1)
    const recorder = fakeRecorder(files, { answer: () => Promise.reject(new Error('network down')) })

    await expect(recordLiveFixture(prepare, recorder.dependencies)).rejects.toThrow('network down')
    expect(recorder.events).toEqual([`create ${baseName}.request.xml`, 'call'])

    const next = fakeRecorder(files)
    const prepareNext = (requestedAt: Date) => ({ ...prepare(requestedAt), baseName: `${baseName}-next` })

    await expect(recordLiveFixture(prepareNext, next.dependencies)).resolves.toBe(1)
    expect(next.events).not.toContain('call')
  })

  it('makes no call when a request file cannot be read', async () => {
    const recorder = fakeRecorder(earlierRequests(2))
    recorder.dependencies.readFixture = () => Promise.reject(new Error('EISDIR'))

    await expect(recordLiveFixture(prepare, recorder.dependencies)).rejects.toThrow('EISDIR')
    expect(recorder.events).not.toContain('call')
  })

  it('keeps a refused answer out of the parser fixtures', async () => {
    const recorder = fakeRecorder(earlierRequests(0), {
      answer: () => Promise.resolve({ status: 429, ok: false, text: '{"error":"quota"}', headers: {} }),
    })

    await expect(recordLiveFixture(prepare, recorder.dependencies)).resolves.toBe(1)
    expect(recorder.files.get(`${baseName}.failed-response.txt`)).toBe('{"error":"quota"}')
    expect([...recorder.files.keys()].some((fileName) => fileName.endsWith('.response.xml'))).toBe(false)
  })
})
