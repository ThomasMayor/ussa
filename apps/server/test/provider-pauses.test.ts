import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  loadProviderPauses,
  PauseSource,
  providerPausesFileName,
  type ProviderPausesWriter,
} from '../src/provider-pauses/provider-pauses.ts'

const now = Date.parse('2026-12-10T08:00:00+01:00')
const hour = 3_600_000
const permissionBits = 0o777

let dataDirectory: string
let umaskBefore: number
let problems: string[]

beforeEach(async () => {
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-pauses-'))
  umaskBefore = process.umask(0o077)
  problems = []
})

afterEach(async () => {
  process.umask(umaskBefore)
  await rm(dataDirectory, { recursive: true, force: true })
})

function fileAt(): string {
  return join(dataDirectory, providerPausesFileName)
}

async function writtenFile(): Promise<unknown> {
  return JSON.parse(await readFile(fileAt(), 'utf8'))
}

async function loaded(writer?: ProviderPausesWriter) {
  return loadProviderPauses({
    dataDirectory,
    now,
    onProblem: (problem) => {
      problems.push(problem)
    },
    ...(writer === undefined ? {} : { writer }),
  })
}

describe('the provider pauses file (005 contracts/provider-pauses.md, research R4)', () => {
  it('reports nothing while it loads: an unusable file is a returned problem, logged once the server exists (review A)', async () => {
    await writeFile(fileAt(), 'departures: soon')
    const pauses = await loadProviderPauses({
      dataDirectory,
      now,
      onProblem: () => {
        throw new Error('onProblem must not run while the file is loaded')
      },
    })

    expect(pauses.loadProblem).toBe('the provider pauses file is unusable: it is ignored')
  })

  it('holds no pause when the file is absent', async () => {
    const pauses = await loaded()

    expect(pauses.pauseOf(PauseSource.Departures)).toBeUndefined()
    expect(pauses.pauseOf(PauseSource.MapTiles)).toBeUndefined()
    expect(pauses.loadProblem).toBeUndefined()
    expect(problems).toEqual([])
  })

  it('reads both pauses of a valid file', async () => {
    await writeFile(
      fileAt(),
      JSON.stringify({
        schemaVersion: 1,
        departures: { pausedUntil: now + hour, step: 2 },
        mapTiles: { pausedUntil: now + 10 * hour, step: 1 },
      }),
    )
    const pauses = await loaded()

    expect(pauses.pauseOf(PauseSource.Departures)).toEqual({ pausedUntil: now + hour, step: 2 })
    expect(pauses.pauseOf(PauseSource.MapTiles)).toEqual({ pausedUntil: now + 10 * hour, step: 1 })
  })

  it.each([
    ['not JSON', 'departures: soon'],
    ['an unknown field', JSON.stringify({ schemaVersion: 1, departures: { pausedUntil: now, step: 1, stop: 'x' } })],
    ['an unknown entry', JSON.stringify({ schemaVersion: 1, positions: [] })],
    ['another schema version', JSON.stringify({ schemaVersion: 2 })],
    ['a step under 1', JSON.stringify({ schemaVersion: 1, departures: { pausedUntil: now, step: 0 } })],
    ['a fractional step', JSON.stringify({ schemaVersion: 1, departures: { pausedUntil: now, step: 1.5 } })],
    [
      'an end more than 24 hours ahead',
      JSON.stringify({
        schemaVersion: 1,
        departures: { pausedUntil: now + hour, step: 1 },
        mapTiles: { pausedUntil: now + 24 * hour + 1, step: 1 },
      }),
    ],
  ])('ignores the whole file when it holds %s, returning one problem without its content', async (_case, content) => {
    await writeFile(fileAt(), content)
    const pauses = await loaded()

    expect(pauses.pauseOf(PauseSource.Departures)).toBeUndefined()
    expect(pauses.pauseOf(PauseSource.MapTiles)).toBeUndefined()
    expect(pauses.loadProblem).toBe('the provider pauses file is unusable: it is ignored')
    expect(problems).toEqual([])
  })

  it('ignores a file it cannot read, as when a folder stands in its place', async () => {
    await mkdir(fileAt())
    const pauses = await loaded()

    expect(pauses.pauseOf(PauseSource.Departures)).toBeUndefined()
    expect(pauses.loadProblem).toBe('the provider pauses file is unusable: it is ignored')
    expect(problems).toEqual([])
  })

  it('writes the whole state, readable by the server only, with nothing but the contract fields', async () => {
    const pauses = await loaded()
    pauses.update(PauseSource.Departures, { pausedUntil: now + 60_000, step: 1 })
    await pauses.settled()

    expect(await writtenFile()).toEqual({ schemaVersion: 1, departures: { pausedUntil: now + 60_000, step: 1 } })
    expect((await stat(fileAt())).mode & permissionBits).toBe(0o600)
    expect(await readdir(dataDirectory)).toEqual([providerPausesFileName])
  })

  it('keeps both sources when they change at the same moment', async () => {
    const pauses = await loaded()
    pauses.update(PauseSource.Departures, { pausedUntil: now + 60_000, step: 1 })
    pauses.update(PauseSource.MapTiles, { pausedUntil: now + 300_000, step: 1 })
    await pauses.settled()

    expect(await writtenFile()).toEqual({
      schemaVersion: 1,
      departures: { pausedUntil: now + 60_000, step: 1 },
      mapTiles: { pausedUntil: now + 300_000, step: 1 },
    })
  })

  it('writes a change made during a slow write after it, so that no update is lost', async () => {
    const releases: (() => void)[] = []
    const written: string[] = []
    const slowWriter: ProviderPausesWriter = {
      write: (content) =>
        new Promise((resolve) => {
          releases.push(() => {
            written.push(content)
            resolve(true)
          })
        }),
      remove: () => Promise.resolve(true),
    }
    const pauses = await loaded(slowWriter)

    pauses.update(PauseSource.Departures, { pausedUntil: now + 60_000, step: 1 })
    await Promise.resolve()
    pauses.update(PauseSource.MapTiles, { pausedUntil: now + 300_000, step: 1 })
    expect(releases).toHaveLength(1)
    releases.shift()?.()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(releases).toHaveLength(1)
    releases.shift()?.()
    await pauses.settled()

    const lastWritten: unknown = JSON.parse(written.at(-1) ?? 'null')
    expect(lastWritten).toEqual({
      schemaVersion: 1,
      departures: { pausedUntil: now + 60_000, step: 1 },
      mapTiles: { pausedUntil: now + 300_000, step: 1 },
    })
  })

  it('removes an entry at its reset, and the file once it holds no entry', async () => {
    const pauses = await loaded()
    pauses.update(PauseSource.Departures, { pausedUntil: now + 60_000, step: 1 })
    pauses.update(PauseSource.MapTiles, { pausedUntil: now + 300_000, step: 1 })
    pauses.update(PauseSource.Departures, undefined)
    await pauses.settled()
    expect(await writtenFile()).toEqual({ schemaVersion: 1, mapTiles: { pausedUntil: now + 300_000, step: 1 } })

    pauses.update(PauseSource.MapTiles, undefined)
    await pauses.settled()
    expect(await readdir(dataDirectory)).toEqual([])
  })

  it('reports a write that fails, and keeps the state for the next write', async () => {
    const failing: ProviderPausesWriter = { write: () => Promise.resolve(false), remove: () => Promise.resolve(true) }
    const pauses = await loaded(failing)
    pauses.update(PauseSource.Departures, { pausedUntil: now + 60_000, step: 1 })
    await pauses.settled()

    expect(problems).toEqual(['the provider pauses file could not be written'])
    expect(pauses.pauseOf(PauseSource.Departures)).toEqual({ pausedUntil: now + 60_000, step: 1 })
  })
})
