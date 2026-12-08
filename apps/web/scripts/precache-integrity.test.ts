import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  buildFolderOf,
  integrityOf,
  type PrecacheEntry,
  precacheIntegrity,
  withIntegrities,
} from './precache-integrity.ts'

let buildFolder: string

beforeEach(async () => {
  buildFolder = await mkdtemp(join(tmpdir(), 'nearby-departures-integrity-'))
  await mkdir(join(buildFolder, 'fonts'))
  await mkdir(join(buildFolder, 'assets'))
  await writeFile(join(buildFolder, 'index.html'), '<!doctype html><title>page</title>')
  await writeFile(join(buildFolder, 'fonts', 'sans-500.woff2'), Buffer.from([0x77, 0x4f, 0x46, 0x32]))
})

afterEach(async () => {
  await rm(buildFolder, { recursive: true, force: true })
})

function sha384Of(content: string | Uint8Array): string {
  return `sha384-${createHash('sha384').update(content).digest('base64')}`
}

const page: PrecacheEntry = { url: 'index.html', revision: 'r1', size: 34 }
const font: PrecacheEntry = { url: 'fonts/sans-500.woff2', revision: 'r2', size: 4 }
const contentNamed: PrecacheEntry = { url: 'assets/app-iYhwMr_u.js', revision: null, size: 1000 }

describe('the integrity of the copy files not named by their content (005 research R7, docs/debt.md D64)', () => {
  it('gives each entry with a revision the sha384 of its built file', async () => {
    expect(await withIntegrities([page, font], buildFolder)).toEqual([
      { ...page, integrity: sha384Of('<!doctype html><title>page</title>') },
      { ...font, integrity: sha384Of(Buffer.from([0x77, 0x4f, 0x46, 0x32])) },
    ])
  })

  it('gives none to a file named by its content', async () => {
    expect(await withIntegrities([contentNamed], buildFolder)).toEqual([contentNamed])
  })

  it('fails the build when a listed file is missing', async () => {
    await expect(withIntegrities([{ url: 'missing.html', revision: 'r3', size: 1 }], buildFolder)).rejects.toThrow()
  })

  it('writes the integrity as the browser checks it: sha384, then the base64 digest', () => {
    expect(integrityOf(Buffer.from('abc'))).toBe(
      'sha384-ywB1P0WjXou1oD1pmsZQBycsMqsO3tFjGotgWkP/W+2AhgcroefMI1i67KE0yCWn',
    )
  })

  it('reads the files from the build folder Vite resolved, the test builds folders included', () => {
    expect(buildFolderOf({ root: buildFolder, build: { outDir: 'installed-build' } })).toBe(
      join(buildFolder, 'installed-build'),
    )
    expect(buildFolderOf({ root: buildFolder, build: { outDir: '/elsewhere/dist' } })).toBe('/elsewhere/dist')
  })

  it('refuses to list the integrities before it knows the build folder', async () => {
    await expect(precacheIntegrity().manifestTransform([page])).rejects.toThrow('the build folder is unknown')
  })
})
