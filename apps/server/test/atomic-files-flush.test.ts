import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted((): string[] => [])

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs/promises')>()

  return {
    ...original,
    writeFile: (...writeArguments: Parameters<typeof original.writeFile>) => {
      calls.push(`write flush=${JSON.stringify(writeArguments[2])}`)

      return original.writeFile(...writeArguments)
    },
    rename: (...renameArguments: Parameters<typeof original.rename>) => {
      calls.push('rename')

      return original.rename(...renameArguments)
    },
  }
})

const { writeFilesAtomically } = await import('../src/remote-files/atomic-files.ts')

let directory: string | undefined

afterEach(async () => {
  if (directory !== undefined) {
    await rm(directory, { recursive: true, force: true })
  }
})

describe('writeFilesAtomically flushes before it renames (003 research R4: a final name always holds a whole file)', () => {
  it('asks for every file to reach the disk before any takes its name', async () => {
    directory = await mkdtemp(join(tmpdir(), 'nearby-departures-flush-'))

    await writeFilesAtomically(directory, [
      ['first.txt', 'one'],
      ['tile.mvt.gz', new Uint8Array([0x1f, 0x8b])],
    ])

    expect(calls).toEqual(['write flush={"flush":true}', 'write flush={"flush":true}', 'rename', 'rename'])
  })
})
