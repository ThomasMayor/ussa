import { chmodSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type AccessList,
  AccessListState,
  accessesFileName,
  accessesFileSchema,
  createAccessListSource,
} from '../src/accesses/accesses-file.ts'
import {
  accessesFileOf,
  annaAccess,
  annaAccessWithoutLabel,
  benAccess,
  replaceFile,
  writeAccesses,
} from './support/accesses.ts'

const unusableProblem = 'the accesses file is unusable: every per-person access is refused'

let dataDirectory: string
let problems: string[]

beforeEach(async () => {
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-accesses-'))
  problems = []
})

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true })
})

function source(readText?: (path: string) => string, now?: () => number) {
  return createAccessListSource({
    dataDirectory,
    onProblem: (problem) => {
      problems.push(problem)
    },
    ...(readText === undefined ? {} : { readText }),
    ...(now === undefined ? {} : { now }),
  })
}

function inAMinute(): number {
  return Date.now() + 60_000
}

function idsOf(list: AccessList): number[] | undefined {
  return list.state === AccessListState.Usable ? list.file.accesses.map(({ id }) => id) : undefined
}

describe("the accesses file's schema (006 contracts/accesses-file.md)", () => {
  it('takes the accesses as the commands write them', () => {
    const file = accessesFileOf([annaAccess, { ...benAccess, endsOn: '2027-01-31' }], 3)

    expect(accessesFileSchema.parse(file)).toEqual(file)
    expect(accessesFileSchema.safeParse(accessesFileOf([], 1)).success).toBe(true)
  })

  it('takes an access without a label, and one that ends the day it was created', () => {
    expect(accessesFileSchema.safeParse(accessesFileOf([annaAccessWithoutLabel])).success).toBe(true)
    expect(accessesFileSchema.safeParse(accessesFileOf([{ ...annaAccess, endsOn: '2026-12-07' }])).success).toBe(true)
  })

  it.each([
    ['another version', { schemaVersion: 2, nextId: 2, accesses: [] }],
    ['an unknown key', { schemaVersion: 1, nextId: 2, accesses: [], sharedToken: false }],
    ['an unknown key of an access', accessesFileOf([{ ...annaAccess, lastUsed: '2026-12-07' }])],
    ['an id used twice', accessesFileOf([annaAccess, { ...benAccess, id: annaAccess.id }])],
    ['an id equal to the next one', accessesFileOf([annaAccess], annaAccess.id)],
    ['an id of 0', accessesFileOf([{ ...annaAccess, id: 0 }])],
    ['a next id of 0', { schemaVersion: 1, nextId: 0, accesses: [] }],
    ['a fingerprint used twice', accessesFileOf([annaAccess, { ...benAccess, fingerprint: annaAccess.fingerprint }])],
    ['a fingerprint in capitals', accessesFileOf([{ ...annaAccess, fingerprint: 'A'.repeat(64) }])],
    ['a fingerprint of 63 characters', accessesFileOf([{ ...annaAccess, fingerprint: 'a'.repeat(63) }])],
    ['an empty label', accessesFileOf([{ ...annaAccess, label: '' }])],
    ['a label of 41 characters', accessesFileOf([{ ...annaAccess, label: 'a'.repeat(41) }])],
    ['an escape character in a label', accessesFileOf([{ ...annaAccess, label: 'Anna\u001B[2J' }])],
    ['a line break in a label', accessesFileOf([{ ...annaAccess, label: 'Anna\nBen' }])],
    ['a direction mark in a label', accessesFileOf([{ ...annaAccess, label: 'Anna‮' }])],
    ['a day that does not exist', accessesFileOf([{ ...annaAccess, createdOn: '2026-02-30' }])],
    ['an end before the creation', accessesFileOf([{ ...annaAccess, endsOn: '2026-12-06' }])],
  ])('refuses %s', (_case, file) => {
    expect(accessesFileSchema.safeParse(file).success).toBe(false)
  })

  it('counts the characters of a label, not their bytes', () => {
    expect(accessesFileSchema.safeParse(accessesFileOf([{ ...annaAccess, label: 'é'.repeat(40) }])).success).toBe(true)
  })
})

describe('the list the server holds (006 data-model AccessListState)', () => {
  it('has no per-person access without a file, and says no problem', () => {
    expect(source().current()).toEqual({ state: AccessListState.Absent })
    expect(problems).toEqual([])
  })

  it('gives the accesses of a valid file, read again only when the file changes once it is a second old', () => {
    writeAccesses(dataDirectory, [annaAccess])
    const readText = vi.fn((path: string) => readFileSync(path, 'utf8'))
    const accesses = source(readText, inAMinute)

    expect(idsOf(accesses.current())).toEqual([1])
    expect(idsOf(accesses.current())).toEqual([1])
    expect(readText).toHaveBeenCalledTimes(1)

    writeAccesses(dataDirectory, [annaAccess, benAccess])
    expect(idsOf(accesses.current())).toEqual([1, 2])
    expect(readText).toHaveBeenCalledTimes(2)
    expect(problems).toEqual([])
  })

  it.each([
    ['cut JSON', '{"schemaVersion":1,'],
    ['an empty file', ''],
    ['an invalid list', JSON.stringify(accessesFileOf([annaAccess, annaAccess]))],
  ])('is unusable with %s, and warns once per version of the file, without its content', (_case, content) => {
    replaceFile(dataDirectory, content)
    const accesses = source()

    expect(accesses.current()).toEqual({ state: AccessListState.Unusable })
    expect(accesses.current()).toEqual({ state: AccessListState.Unusable })
    expect(problems).toEqual([unusableProblem])

    replaceFile(dataDirectory, `${content} `)
    expect(accesses.current()).toEqual({ state: AccessListState.Unusable })
    expect(problems).toEqual([unusableProblem, unusableProblem])
  })

  it('is unusable when a folder has the name of the file', () => {
    mkdirSync(join(dataDirectory, accessesFileName))

    expect(source().current()).toEqual({ state: AccessListState.Unusable })
    expect(problems).toEqual([unusableProblem])
  })

  it('is unusable when the file cannot even be looked at, and warns once', () => {
    const path = join(dataDirectory, accessesFileName)
    symlinkSync(path, path)
    const accesses = source()

    expect(accesses.current()).toEqual({ state: AccessListState.Unusable })
    expect(accesses.current()).toEqual({ state: AccessListState.Unusable })
    expect(problems).toEqual([unusableProblem])
  })

  it.each([
    ['replaced', () => [1]],
    ['removed', () => undefined],
  ])('warns again when the same problem comes back after the file was %s', (repair, expectedIds) => {
    const path = join(dataDirectory, accessesFileName)
    const accesses = source()
    symlinkSync(path, path)
    accesses.current()

    rmSync(path)
    if (repair === 'replaced') {
      writeAccesses(dataDirectory, [annaAccess])
    }

    expect(idsOf(accesses.current())).toEqual(expectedIds())

    rmSync(path, { force: true })
    symlinkSync(path, path)
    accesses.current()
    expect(problems).toEqual([unusableProblem, unusableProblem])
  })
})

describe('the list never goes back in time (006 research R1, owner precision)', () => {
  it('forgets a withdrawn access at the very next look', () => {
    writeAccesses(dataDirectory, [annaAccess, benAccess])
    const accesses = source()
    expect(idsOf(accesses.current())).toEqual([1, 2])

    writeAccesses(dataDirectory, [benAccess])
    expect(idsOf(accesses.current())).toEqual([2])
  })

  it('holds the last version of a file replaced twice in quick succession, even of the same size', () => {
    writeAccesses(dataDirectory, [annaAccess])
    const accesses = source()
    accesses.current()

    for (let round = 0; round < 50; round += 1) {
      writeAccesses(dataDirectory, [{ ...annaAccess, id: 1 }])
      writeAccesses(dataDirectory, [{ ...annaAccess, id: 2 }])
      expect(idsOf(accesses.current())).toEqual([2])

      writeAccesses(dataDirectory, [{ ...annaAccess, id: 3 }])
      expect(idsOf(accesses.current())).toEqual([3])
    }
  })

  it('reads a file changed less than a second ago at each look, and trusts it after', () => {
    writeAccesses(dataDirectory, [annaAccess])
    const changedAt = statSync(join(dataDirectory, accessesFileName)).ctimeMs
    const readText = vi.fn((path: string) => readFileSync(path, 'utf8'))
    let time = changedAt + 900
    const accesses = source(readText, () => time)
    accesses.current()
    accesses.current()
    expect(readText).toHaveBeenCalledTimes(2)

    time = changedAt + 1100
    accesses.current()
    accesses.current()
    expect(readText).toHaveBeenCalledTimes(3)
  })

  it('keeps no earlier list when a read fails, and reads the same file again until it can', () => {
    writeAccesses(dataDirectory, [annaAccess, benAccess])
    let isFailing = false
    const accesses = source((path) => {
      if (isFailing) {
        throw new Error('EIO')
      }

      return readFileSync(path, 'utf8')
    }, inAMinute)
    expect(idsOf(accesses.current())).toEqual([1, 2])

    isFailing = true
    writeAccesses(dataDirectory, [benAccess])
    expect(accesses.current()).toEqual({ state: AccessListState.Unusable })
    expect(accesses.current()).toEqual({ state: AccessListState.Unusable })
    expect(problems).toEqual([unusableProblem])

    isFailing = false
    expect(idsOf(accesses.current())).toEqual([2])
  })

  it('accepts nothing older than the version in place when the file is replaced during a read', () => {
    writeAccesses(dataDirectory, [annaAccess])
    let replacement: (() => void) | undefined
    const accesses = source((path) => {
      const text = readFileSync(path, 'utf8')
      replacement?.()
      replacement = undefined

      return text
    })
    replacement = () => {
      writeAccesses(dataDirectory, [benAccess])
    }

    accesses.current()
    expect(idsOf(accesses.current())).toEqual([2])
  })

  it('has no access left once the file is removed, and reads a new one', () => {
    writeAccesses(dataDirectory, [annaAccess])
    const accesses = source()
    accesses.current()

    rmSync(join(dataDirectory, accessesFileName))
    expect(accesses.current()).toEqual({ state: AccessListState.Absent })

    writeAccesses(dataDirectory, [benAccess])
    expect(idsOf(accesses.current())).toEqual([2])
  })

  it.skipIf(process.getuid?.() === 0)('reads the file again once its permissions let it', () => {
    writeAccesses(dataDirectory, [annaAccess])
    const path = join(dataDirectory, accessesFileName)
    const accesses = source()
    chmodSync(path, 0o000)
    expect(accesses.current()).toEqual({ state: AccessListState.Unusable })

    chmodSync(path, 0o600)
    expect(idsOf(accesses.current())).toEqual([1])
  })
})
