import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'

export interface PrecacheEntry {
  url: string
  revision: string | null
  integrity?: string
  size: number
}

export interface BuildPlace {
  root: string
  build: { outDir: string }
}

export interface PrecacheIntegrity {
  plugin: Plugin
  manifestTransform: (entries: PrecacheEntry[]) => Promise<{ manifest: PrecacheEntry[] }>
}

export function integrityOf(bytes: Uint8Array): string {
  return `sha384-${createHash('sha384').update(bytes).digest('base64')}`
}

export function buildFolderOf({ root, build }: BuildPlace): string {
  return resolve(root, build.outDir)
}

export async function withIntegrities(
  entries: readonly PrecacheEntry[],
  buildFolder: string,
): Promise<PrecacheEntry[]> {
  return Promise.all(
    entries.map(async (entry) =>
      entry.revision === null
        ? entry
        : { ...entry, integrity: integrityOf(await readFile(join(buildFolder, entry.url))) },
    ),
  )
}

export function precacheIntegrity(): PrecacheIntegrity {
  const built: { folder: string | undefined } = { folder: undefined }

  return {
    plugin: {
      name: 'precache-integrity',
      configResolved(config) {
        built.folder = buildFolderOf(config)
      },
    },
    manifestTransform: async (entries) => {
      if (built.folder === undefined) {
        throw new Error('precache-integrity: the build folder is unknown, the plugin must run before the worker list')
      }

      return { manifest: await withIntegrities(entries, built.folder) }
    },
  }
}
