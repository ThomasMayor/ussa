import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTileCache } from '../src/map/tile-cache.ts'

const openFailure = vi.hoisted(() => ({ code: 'EPERM' }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()

  return {
    ...actual,
    open: () =>
      Promise.reject(
        Object.assign(new Error('operation not permitted, open /data/map-tiles/14-8471-5815.mvt.gz'), {
          code: openFailure.code,
        }),
      ),
  }
})

const belAir = { zoom: 14, x: 8471, y: 5815 }

let dataDirectory: string

beforeEach(async () => {
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-tile-owner-'))
})

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true })
})

describe('a cached tile the server cannot read without changing its access time (review D, research R4)', () => {
  it('treats it as no copy and says so once, in fixed words', async () => {
    const problems: string[] = []
    const cache = createTileCache({ dataDirectory, onProblem: (problem) => problems.push(problem) })
    openFailure.code = 'EPERM'

    await expect(cache.read(belAir)).resolves.toBeUndefined()
    await expect(cache.read(belAir)).resolves.toBeUndefined()

    expect(problems).toEqual(['a cached map tile belongs to another user: it is fetched again'])
  })

  it('says nothing of a tile that is simply not there', async () => {
    const problems: string[] = []
    const cache = createTileCache({ dataDirectory, onProblem: (problem) => problems.push(problem) })
    openFailure.code = 'ENOENT'

    await expect(cache.read(belAir)).resolves.toBeUndefined()

    expect(problems).toEqual([])
  })
})
