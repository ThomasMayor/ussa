import { type BigIntStats, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'

export const accessesFileName = 'accesses.json'

const settledAfterMilliseconds = 1000
const unusableFileProblem = 'the accesses file is unusable: every per-person access is refused'

export const accessLabelSchema = z.string().regex(/^\P{C}{1,40}$/u)
export const accessDaySchema = z.iso.date()

const accessSchema = z
  .strictObject({
    id: z.int().check(z.gte(1)),
    label: accessLabelSchema.exactOptional(),
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
    createdOn: accessDaySchema,
    endsOn: accessDaySchema.exactOptional(),
  })
  .check(z.refine(({ createdOn, endsOn }) => endsOn === undefined || endsOn >= createdOn, 'It ends before it starts'))

function areUnique(values: readonly unknown[]): boolean {
  return new Set(values).size === values.length
}

export const accessesFileSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    nextId: z.int().check(z.gte(1)),
    accesses: z.array(accessSchema),
  })
  .check(
    z.refine(({ accesses, nextId }) => accesses.every(({ id }) => id < nextId), 'An id is not below the next one'),
    z.refine(({ accesses }) => areUnique(accesses.map(({ id }) => id)), 'An id is used twice'),
    z.refine(({ accesses }) => areUnique(accesses.map(({ fingerprint }) => fingerprint)), 'A token is used twice'),
  )

export type Access = z.infer<typeof accessSchema>
export type AccessesFile = z.infer<typeof accessesFileSchema>

export enum AccessListState {
  Absent = 'Absent',
  Usable = 'Usable',
  Unusable = 'Unusable',
}

export type AccessList =
  | { state: AccessListState.Absent }
  | { state: AccessListState.Usable; file: AccessesFile }
  | { state: AccessListState.Unusable }

export interface AccessListSource {
  current(): AccessList
}

export interface AccessListSourceOptions {
  dataDirectory: string
  onProblem: (problem: string) => void
  readText?: (path: string) => string
  now?: () => number
}

function parsedFile(text: string): AccessList {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { state: AccessListState.Unusable }
  }

  const file = accessesFileSchema.safeParse(json)
  return file.success ? { state: AccessListState.Usable, file: file.data } : { state: AccessListState.Unusable }
}

// Two replacements within one clock tick can reuse an inode, so a version is trusted only once it has aged.
function isSettled({ ctimeMs }: BigIntStats, time: number): boolean {
  return time - Number(ctimeMs) >= settledAfterMilliseconds
}

function identityOf({ dev, ino, size, mtimeNs, ctimeNs }: BigIntStats): string {
  return [dev, ino, size, mtimeNs, ctimeNs].join(':')
}

export function readAccessList(dataDirectory: string): AccessList {
  return createAccessListSource({ dataDirectory, onProblem: () => undefined }).current()
}

export function createAccessListSource({
  dataDirectory,
  onProblem,
  readText = (path) => readFileSync(path, 'utf8'),
  now = Date.now,
}: AccessListSourceOptions): AccessListSource {
  const path = join(dataDirectory, accessesFileName)
  let held: { identity: string; list: AccessList } | undefined
  let warnedIdentity: string | undefined

  function unusable(identity: string): AccessList {
    if (warnedIdentity !== identity) {
      warnedIdentity = identity
      onProblem(unusableFileProblem)
    }

    return { state: AccessListState.Unusable }
  }

  function readVersion(stats: BigIntStats): AccessList {
    const identity = identityOf(stats)
    let text: string
    try {
      text = readText(path)
    } catch {
      held = undefined
      return unusable(identity)
    }

    const list = parsedFile(text)
    held = isSettled(stats, now()) ? { identity, list } : undefined
    if (list.state === AccessListState.Unusable) {
      return unusable(identity)
    }

    warnedIdentity = undefined
    return list
  }

  return {
    current() {
      let stats: BigIntStats | undefined
      try {
        stats = statSync(path, { bigint: true, throwIfNoEntry: false })
      } catch {
        held = undefined
        return unusable('')
      }

      if (stats === undefined) {
        held = undefined
        warnedIdentity = undefined
        return { state: AccessListState.Absent }
      }

      return held?.identity === identityOf(stats) ? held.list : readVersion(stats)
    },
  }
}
