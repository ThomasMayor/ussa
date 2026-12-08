import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyPrivateFilesRule } from '../src/private-files.ts'
import { FilesWriteOutcome, writeFilesAtomically } from '../src/remote-files/atomic-files.ts'

const permissionBits = 0o777

let umaskBefore: number
let directory: string

beforeEach(async () => {
  umaskBefore = process.umask(0o022)
  directory = await mkdtemp(join(tmpdir(), 'nearby-departures-private-'))
})

afterEach(async () => {
  process.umask(umaskBefore)
  await rm(directory, { recursive: true, force: true })
})

describe('the private-files rule (004 data-model "Configuration", FR-003, 003 T087)', () => {
  it('sets the umask to 077', () => {
    applyPrivateFilesRule()

    expect(process.umask(0o022)).toBe(0o077)
  })

  it('makes a file written through the atomic writes readable by the server user only, and a folder it creates its own', async () => {
    applyPrivateFilesRule()

    const folder = join(directory, 'map-tiles')
    const written = await writeFilesAtomically(folder, [['14-8471-5815.mvt', 'tile']])

    expect(written.outcome).toBe(FilesWriteOutcome.Written)
    expect((await stat(join(folder, '14-8471-5815.mvt'))).mode & permissionBits).toBe(0o600)
    expect((await stat(folder)).mode & permissionBits).toBe(0o700)
  })
})
