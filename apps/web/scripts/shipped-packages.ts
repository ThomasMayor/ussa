import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import {
  packageFolderOf,
  packageOfVirtualModule,
  packagesInSourceMap,
  type ShippedPackage,
  workboxPackagesIn,
} from './licence-inventory.ts'

const manifestSchema = z.object({
  name: z.string(),
  version: z.string(),
  license: z.optional(z.string()),
  author: z.optional(z.union([z.string(), z.object({ name: z.string() })])),
})
const dependenciesSchema = z.object({
  dependencies: z.optional(z.record(z.string(), z.string())),
  optionalDependencies: z.optional(z.record(z.string(), z.string())),
})
const sourceMapSchema = z.object({ sources: z.array(z.string()) })
const readmeName = /^readme(?:\.md)?$/i
const licenceFileName = /^(?:licen[cs]e|copying)(?:[.-][\w.-]+)?$/i

function jsonOf(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function folderOfDependency(from: string, name: string): string | undefined {
  const folder = join(from, 'node_modules', name)

  if (existsSync(join(folder, 'package.json'))) {
    return realpathSync(folder)
  }

  const parent = dirname(from)

  return parent === from ? undefined : folderOfDependency(parent, name)
}

function requiredFolder(from: string, ...names: readonly string[]): string {
  return names.reduce((folder, name) => {
    const found = folderOfDependency(folder, name)

    if (found === undefined) {
      throw new Error(`${name}, which ${folder} ships or uses, is not installed: its licence cannot be read`)
    }

    return found
  }, from)
}

export function readPackage(folder: string): ShippedPackage {
  const names = readdirSync(folder)
  const readme = names.find((name) => readmeName.test(name))
  const licenceFiles = names
    .filter((name) => licenceFileName.test(name))
    .sort()
    .map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8') }))

  return {
    manifest: manifestSchema.parse(jsonOf(join(folder, 'package.json'))),
    licenceFiles,
    readme: readme === undefined ? undefined : readFileSync(join(folder, readme), 'utf8'),
  }
}

function foldersInside(moduleId: string, folder: string): string[] {
  const map = `${moduleId.split('?')[0] ?? moduleId}.map`

  if (!existsSync(map)) {
    return []
  }

  const { sources } = sourceMapSchema.parse(jsonOf(map))

  return packagesInSourceMap(sources).map((name) => requiredFolder(folder, name))
}

interface Build {
  moduleIds: readonly string[]
  workspace: string
  buildTools: (packageName: string) => string
}

export function packageFoldersOf({ moduleIds, workspace, buildTools }: Build): string[] {
  return moduleIds.flatMap((id) => {
    const folder = packageFolderOf(id)

    if (folder !== undefined) {
      return [folder, ...foldersInside(id, folder)]
    }

    return id.startsWith(`${workspace}/`) ? [] : [buildTools(packageOfVirtualModule(id))]
  })
}

export function buildToolsOf(webFolder: string): (packageName: string) => string {
  return (name) => (name === 'rolldown' ? requiredFolder(webFolder, 'vite', name) : requiredFolder(webFolder, name))
}

export function workboxFoldersOf(webFolder: string, workerSources: readonly string[]): string[] {
  const names = workboxPackagesIn(workerSources)

  if (names.length === 0) {
    throw new Error("The worker's files name no Workbox module: their markers changed, or the worker was not built")
  }

  return names.map((name) => requiredFolder(webFolder, 'vite-plugin-pwa', 'workbox-build', name))
}

export function installedFoldersOf(appFolder: string): string[] {
  const reached: string[] = []
  const pending = [appFolder]

  for (let folder = pending.shift(); folder !== undefined; folder = pending.shift()) {
    const from = folder
    const { dependencies, optionalDependencies } = dependenciesSchema.parse(jsonOf(join(from, 'package.json')))
    const needed = Object.keys(dependencies ?? {}).map((name) => requiredFolder(from, name))
    const optional = Object.keys(optionalDependencies ?? {}).flatMap((name) => folderOfDependency(from, name) ?? [])
    const fresh = [...needed, ...optional].filter((found) => !reached.includes(found))
    reached.push(...fresh)
    pending.push(...fresh)
  }

  return reached
}

export function packagesIn(folders: readonly string[]): ShippedPackage[] {
  return [...new Set(folders)].sort().map(readPackage)
}
