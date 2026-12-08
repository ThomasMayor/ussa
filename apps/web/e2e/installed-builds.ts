import { join } from 'node:path'
import { never } from '@nearby-departures/core'
import { installedTestModePrefix, installedVersionOfMode } from '../scripts/installed-mode.ts'

export enum InstalledBuild {
  First = 'first',
  Second = 'second',
  Third = 'third',
}

export const installedBuilds: readonly InstalledBuild[] = [
  InstalledBuild.First,
  InstalledBuild.Second,
  InstalledBuild.Third,
]
export const installedServerPort = 4318

export function installedBuildDirectory(build: InstalledBuild): string {
  return join(import.meta.dirname, 'installed-builds', build, 'dist')
}

export function installedBuildMode(build: InstalledBuild): string | undefined {
  switch (build) {
    case InstalledBuild.First:
      return undefined
    case InstalledBuild.Second:
      return `${installedTestModePrefix}0.99.2`
    case InstalledBuild.Third:
      return `${installedTestModePrefix}0.99.3`
    default:
      return never(build)
  }
}

export function installedBuildVersion(build: InstalledBuild, appVersion: string): string {
  const mode = installedBuildMode(build)

  return (mode === undefined ? undefined : installedVersionOfMode(mode)) ?? appVersion
}
