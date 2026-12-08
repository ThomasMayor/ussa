import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { never } from '@nearby-departures/core'
import { z } from 'zod'
import { FilesWriteOutcome, writeFilesAtomically } from '../remote-files/atomic-files.ts'

export const providerPausesFileName = 'provider-pauses.json'

const longestRestoredPauseMilliseconds = 24 * 60 * 60_000
const unusableFileProblem = 'the provider pauses file is unusable: it is ignored'
const unwritableFileProblem = 'the provider pauses file could not be written'

export enum PauseSource {
  Departures = 'Departures',
  MapTiles = 'MapTiles',
}

export interface ProviderPause {
  pausedUntil: number
  step: number
}

export interface ProviderPausesWriter {
  write(content: string): Promise<boolean>
  remove(): Promise<boolean>
}

export interface ProviderPauses {
  loadProblem: string | undefined
  pauseOf(source: PauseSource): ProviderPause | undefined
  update(source: PauseSource, pause: ProviderPause | undefined): void
  settled(): Promise<void>
}

export interface ProviderPausesOptions {
  dataDirectory: string
  now: number
  onProblem: (problem: string) => void
  writer?: ProviderPausesWriter
}

const pauseSchema = z.strictObject({
  pausedUntil: z.int().check(z.gte(0)),
  step: z.int().check(z.gte(1)),
})

const providerPausesFileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  departures: pauseSchema.optional(),
  mapTiles: pauseSchema.optional(),
})

type ProviderPausesFile = z.infer<typeof providerPausesFileSchema>

function filePauseOf(file: ProviderPausesFile, source: PauseSource): ProviderPause | undefined {
  switch (source) {
    case PauseSource.Departures:
      return file.departures
    case PauseSource.MapTiles:
      return file.mapTiles
    default:
      return never(source)
  }
}

function fileOf(state: ReadonlyMap<PauseSource, ProviderPause>): ProviderPausesFile {
  const departures = state.get(PauseSource.Departures)
  const mapTiles = state.get(PauseSource.MapTiles)

  return {
    schemaVersion: 1,
    ...(departures === undefined ? {} : { departures }),
    ...(mapTiles === undefined ? {} : { mapTiles }),
  }
}

function fileWriter(dataDirectory: string): ProviderPausesWriter {
  return {
    write: async (content) =>
      (await writeFilesAtomically(dataDirectory, [[providerPausesFileName, content]])).outcome ===
      FilesWriteOutcome.Written,
    remove: () =>
      rm(join(dataDirectory, providerPausesFileName), { force: true }).then(
        () => true,
        () => false,
      ),
  }
}

async function readState(
  dataDirectory: string,
  now: number,
): Promise<ReadonlyMap<PauseSource, ProviderPause> | undefined> {
  let text: string
  try {
    text = await readFile(join(dataDirectory, providerPausesFileName), 'utf8')
  } catch (error) {
    return z.object({ code: z.literal('ENOENT') }).safeParse(error).success ? new Map() : undefined
  }

  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return undefined
  }

  const file = providerPausesFileSchema.safeParse(json)
  if (!file.success) {
    return undefined
  }

  const state = new Map(
    Object.values(PauseSource).flatMap((source): [PauseSource, ProviderPause][] => {
      const pause = filePauseOf(file.data, source)

      return pause === undefined ? [] : [[source, pause]]
    }),
  )
  const isBelievable = [...state.values()].every((pause) => pause.pausedUntil <= now + longestRestoredPauseMilliseconds)

  return isBelievable ? state : undefined
}

export async function loadProviderPauses({
  dataDirectory,
  now,
  onProblem,
  writer = fileWriter(dataDirectory),
}: ProviderPausesOptions): Promise<ProviderPauses> {
  const read = await readState(dataDirectory, now)
  const state = new Map(read)
  let writing = Promise.resolve()

  async function writeState(): Promise<void> {
    const written = state.size === 0 ? await writer.remove() : await writer.write(JSON.stringify(fileOf(state)))
    if (!written) {
      onProblem(unwritableFileProblem)
    }
  }

  return {
    loadProblem: read === undefined ? unusableFileProblem : undefined,
    pauseOf: (source) => state.get(source),
    update(source, pause) {
      if (pause === undefined) {
        state.delete(source)
      } else {
        state.set(source, pause)
      }

      writing = writing.then(writeState)
    },
    settled: () => writing,
  }
}
