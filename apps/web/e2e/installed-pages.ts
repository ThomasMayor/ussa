import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { type InstalledBuild, installedBuildDirectory } from './installed-builds.ts'

const moduleScriptOfPage = /<script type="module"[^>]*src="([^"]+)"/

export async function appScriptOf(page: Page): Promise<string | undefined> {
  return page
    .evaluate(() => document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? undefined)
    .catch(() => undefined)
}

export async function builtAppScriptOf(build: InstalledBuild): Promise<string | undefined> {
  const page = await readFile(join(installedBuildDirectory(build), 'index.html'), 'utf8')

  return moduleScriptOfPage.exec(page)?.[1]
}
