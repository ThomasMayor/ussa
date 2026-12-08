import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { appVersion } from '../src/app-version.ts'

describe('the version /health gives (004 data-model "Version")', () => {
  it('is the version of apps/web/package.json, the one source of the number', async () => {
    const webManifest = z
      .object({ version: z.string() })
      .parse(JSON.parse(await readFile(join(import.meta.dirname, '..', '..', 'web', 'package.json'), 'utf8')))

    expect(appVersion).toBe(webManifest.version)
  })
})
