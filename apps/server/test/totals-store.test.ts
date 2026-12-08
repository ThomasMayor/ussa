import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import { applyPrivateFilesRule } from '../src/private-files.ts'
import { type FilesWriteResult, FilesWriteOutcome, writeFilesAtomically } from '../src/remote-files/atomic-files.ts'
import { TotalKind, totalsFileSchema } from '../src/totals/totals.ts'
import {
  createTotalsStore,
  type TotalsStore,
  totalsFileName,
  totalsWriteIntervalMilliseconds,
} from '../src/totals/totals-store.ts'

const hour = 60 * 60_000
const start = Date.parse('2026-12-10T10:00:00+01:00')

type WriteFiles = typeof writeFilesAtomically

let dataDirectory: string
let problems: string[]
let store: TotalsStore | undefined
let umaskBefore: number

beforeEach(async () => {
  problems = []
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-totals-'))
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(start)
  umaskBefore = process.umask(0o022)
})

afterEach(async () => {
  await store?.stop()
  store = undefined
  vi.useRealTimers()
  process.umask(umaskBefore)
  await rm(dataDirectory, { recursive: true, force: true })
})

function storeWith(writeFiles: WriteFiles = writeFilesAtomically): TotalsStore {
  store = createTotalsStore({ dataDirectory, writeFiles, onProblem: (problem) => problems.push(problem) })
  return store
}

function spying(): Mock<WriteFiles> {
  return vi.fn<WriteFiles>((directory, files) => writeFilesAtomically(directory, files))
}

async function writtenDays(): Promise<unknown> {
  return totalsFileSchema.parse(JSON.parse(await readFile(join(dataDirectory, totalsFileName), 'utf8'))).days
}

async function eventuallyWritten(days: unknown): Promise<void> {
  await vi.waitFor(async () => {
    expect(await writtenDays()).toEqual(days)
  })
}

describe('loading the totals (004 contracts/totals-file.md "Read")', () => {
  it('starts from an empty record when there is no file, without a warning', async () => {
    const totals = storeWith()
    await totals.load()

    expect(totals.record()).toEqual(new Map())
    expect(problems).toEqual([])
  })

  it('goes on from the days of the file', async () => {
    await writeFile(
      join(dataDirectory, totalsFileName),
      JSON.stringify({ schemaVersion: 1, days: { '2026-12-09': { SearchesAnswered: 3 } } }),
    )
    const totals = storeWith()
    await totals.load()
    totals.count(TotalKind.SearchesAnswered)

    expect(totals.record()).toEqual(
      new Map([
        ['2026-12-09', new Map([[TotalKind.SearchesAnswered, 3]])],
        ['2026-12-10', new Map([[TotalKind.SearchesAnswered, 1]])],
      ]),
    )
  })

  it('drops the days older than a year at load, and writes the file without them at the next hour though nothing is counted', async () => {
    await writeFile(
      join(dataDirectory, totalsFileName),
      JSON.stringify({
        schemaVersion: 1,
        days: { '2025-12-10': { SearchesAnswered: 5 }, '2026-12-09': { SearchesAnswered: 3 } },
      }),
    )
    const totals = storeWith()
    await totals.load()
    totals.start()

    expect(totals.record()).toEqual(new Map([['2026-12-09', new Map([[TotalKind.SearchesAnswered, 3]])]]))
    await vi.advanceTimersByTimeAsync(hour)
    await eventuallyWritten({ '2026-12-09': { SearchesAnswered: 3 } })
  })

  it.each([
    ['a refused file', JSON.stringify({ schemaVersion: 1, days: { '2026-12-09': { Positions: 3 } } })],
    ['a file that is not JSON', 'not json'],
  ])('starts from an empty record and warns once, naming no path, on %s', async (_case, content) => {
    await writeFile(join(dataDirectory, totalsFileName), content)
    const totals = storeWith()
    await totals.load()

    expect(totals.record()).toEqual(new Map())
    expect(problems).toHaveLength(1)
    expect(problems.join(' ')).not.toContain(dataDirectory)
    expect(problems.join(' ')).not.toContain(totalsFileName)
  })

  it('starts from an empty record and warns once, naming no path, when the file cannot be read', async () => {
    await mkdir(join(dataDirectory, totalsFileName))
    const totals = storeWith()
    await totals.load()

    expect(totals.record()).toEqual(new Map())
    expect(problems).toHaveLength(1)
    expect(problems.join(' ')).not.toContain(dataDirectory)
  })
})

describe('writing the totals (004 contracts/totals-file.md "Written")', () => {
  it('writes nothing when nothing changed, neither each hour nor at stop', async () => {
    const writeFiles = spying()
    const totals = storeWith(writeFiles)
    await totals.load()
    totals.start()

    await vi.advanceTimersByTimeAsync(3 * hour)
    await totals.stop()

    expect(writeFiles).not.toHaveBeenCalled()
    expect(await readdir(dataDirectory)).toEqual([])
  })

  it('writes once an hour at most when something changed, through the atomic writes, and once at stop', async () => {
    expect(totalsWriteIntervalMilliseconds).toBe(hour)
    const writeFiles = spying()
    const totals = storeWith(writeFiles)
    await totals.load()
    totals.start()

    totals.count(TotalKind.NearbyBoardsAnswered)
    totals.count(TotalKind.NearbyBoardsAnswered)
    await vi.advanceTimersByTimeAsync(hour - 1)
    expect(writeFiles).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(writeFiles).toHaveBeenCalledTimes(1)
    expect(writeFiles.mock.calls[0]?.[0]).toBe(dataDirectory)
    expect(writeFiles.mock.calls[0]?.[1].map(([name]) => name)).toEqual([totalsFileName])
    await eventuallyWritten({ '2026-12-10': { NearbyBoardsAnswered: 2 } })

    await vi.advanceTimersByTimeAsync(hour)
    expect(writeFiles).toHaveBeenCalledTimes(1)

    totals.count(TotalKind.SearchesAnswered)
    await totals.stop()
    expect(writeFiles).toHaveBeenCalledTimes(2)
    expect(await writtenDays()).toEqual({ '2026-12-10': { NearbyBoardsAnswered: 2, SearchesAnswered: 1 } })
  })

  it('drops a day at the first hour after it turns a year old, and writes the file without it though nothing is counted', async () => {
    await writeFile(
      join(dataDirectory, totalsFileName),
      JSON.stringify({
        schemaVersion: 1,
        days: { '2025-12-11': { SearchesAnswered: 5 }, '2026-12-09': { SearchesAnswered: 3 } },
      }),
    )
    const writeFiles = spying()
    const totals = storeWith(writeFiles)
    await totals.load()
    totals.start()

    await vi.advanceTimersByTimeAsync(13 * hour)
    expect(writeFiles).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(hour)
    expect(totals.record()).toEqual(new Map([['2026-12-09', new Map([[TotalKind.SearchesAnswered, 3]])]]))
    await eventuallyWritten({ '2026-12-09': { SearchesAnswered: 3 } })
  })

  it('writes a file readable by the server user only once the private-files rule is applied', async () => {
    applyPrivateFilesRule()
    const totals = storeWith()
    await totals.load()
    totals.count(TotalKind.MapPiecesAnswered)
    await totals.stop()

    expect((await stat(join(dataDirectory, totalsFileName))).mode & 0o777).toBe(0o600)
  })

  it('keeps the counts in memory and warns once when a write fails, then writes them at the next hour', async () => {
    const full = vi.fn<WriteFiles>(() =>
      Promise.resolve<FilesWriteResult>({
        outcome: FilesWriteOutcome.Failed,
        reason: 'ENOSPC: no space left on device',
      }),
    )
    const totals = storeWith(full)
    await totals.load()
    totals.start()
    totals.count(TotalKind.ProviderRequestsSent)

    await vi.advanceTimersByTimeAsync(hour)
    expect(problems).toHaveLength(1)
    expect(totals.record()).toEqual(new Map([['2026-12-10', new Map([[TotalKind.ProviderRequestsSent, 1]])]]))

    full.mockImplementation((directory, files) => writeFilesAtomically(directory, files))
    await vi.advanceTimersByTimeAsync(hour)
    await eventuallyWritten({ '2026-12-10': { ProviderRequestsSent: 1 } })
  })
})

describe('one write at a time (004 contracts/totals-file.md "Written", security checklist CHK003)', () => {
  function slowWrites(): { writeFiles: Mock<WriteFiles>; finish: () => void } {
    let finish: () => void = () => undefined
    const writeFiles = vi.fn<WriteFiles>(
      (directory, files) =>
        new Promise<FilesWriteResult>((resolve) => {
          finish = () => {
            void writeFilesAtomically(directory, files).then(resolve)
          }
        }),
    )

    return {
      writeFiles,
      finish: () => {
        finish()
      },
    }
  }

  it('makes a stop during an hourly write wait for it, then write the record as it stands', async () => {
    const slow = slowWrites()
    const totals = storeWith(slow.writeFiles)
    await totals.load()
    totals.start()
    totals.count(TotalKind.SearchesAnswered)
    await vi.advanceTimersByTimeAsync(hour)
    expect(slow.writeFiles).toHaveBeenCalledTimes(1)

    totals.count(TotalKind.SearchesAnswered)
    const stopping = totals.stop()
    await vi.advanceTimersByTimeAsync(0)
    expect(slow.writeFiles).toHaveBeenCalledTimes(1)

    slow.writeFiles.mockImplementation((directory, files) => writeFilesAtomically(directory, files))
    slow.finish()
    await stopping
    store = undefined

    expect(slow.writeFiles).toHaveBeenCalledTimes(2)
    expect(await writtenDays()).toEqual({ '2026-12-10': { SearchesAnswered: 2 } })
  })

  it('puts a count made during a write, at 23:59:59 with the write ending after 00:00, in the next write under its own day', async () => {
    vi.setSystemTime(Date.parse('2026-12-10T22:59:59.000+01:00'))
    const slow = slowWrites()
    const totals = storeWith(slow.writeFiles)
    await totals.load()
    totals.start()
    totals.count(TotalKind.MapStopsAnswered)
    await vi.advanceTimersByTimeAsync(hour)
    expect(slow.writeFiles).toHaveBeenCalledTimes(1)

    totals.count(TotalKind.MapStopsAnswered)
    vi.setSystemTime(Date.parse('2026-12-11T00:00:01+01:00'))
    slow.writeFiles.mockImplementation((directory, files) => writeFilesAtomically(directory, files))
    slow.finish()
    await eventuallyWritten({ '2026-12-10': { MapStopsAnswered: 1 } })

    await totals.stop()
    store = undefined
    expect(await writtenDays()).toEqual({ '2026-12-10': { MapStopsAnswered: 2 } })
  })
})
