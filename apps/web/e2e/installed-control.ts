import { expect, test as base, type Page } from '@playwright/test'
import { z } from 'zod'
import { rows } from './announcements.ts'
import { accessToken, fixtureGeneratedAt, NearbyFixture } from './api-fixtures.ts'
import { type InstalledBuild, installedServerPort } from './installed-builds.ts'
import {
  InstalledControl,
  type InstalledDataAnswer,
  type InstalledFileAnswer,
  installedControlPrefix,
} from './installed-control-paths.ts'

const controlOrigin = `http://localhost:${String(installedServerPort)}`

async function askTheTestServer(control: InstalledControl, query = ''): Promise<unknown> {
  const response = await fetch(`${controlOrigin}${installedControlPrefix}${control}${query}`, { method: 'POST' })
  expect(response.ok).toBe(true)

  return response.json()
}

export async function resetTheTestServer(): Promise<void> {
  await askTheTestServer(InstalledControl.Reset)
}

export async function putOnline(build: InstalledBuild): Promise<void> {
  await askTheTestServer(InstalledControl.Online, `?build=${build}`)
}

export async function answerDataWith(answer: InstalledDataAnswer): Promise<void> {
  await askTheTestServer(InstalledControl.DataAnswer, `?answer=${answer}`)
}

export async function answerFilesWith(answer: InstalledFileAnswer): Promise<void> {
  await askTheTestServer(InstalledControl.FileAnswer, `?answer=${answer}`)
}

export async function answerTheBuildsPageOnceTheWorkerIsServed(build: InstalledBuild): Promise<void> {
  await askTheTestServer(InstalledControl.PageOnceWorkerServed, `?build=${build}`)
}

export async function requestCounts(): Promise<ReadonlyMap<string, number>> {
  return new Map(
    Object.entries(z.record(z.string(), z.number()).parse(await askTheTestServer(InstalledControl.Counts))),
  )
}

const opensUntilControlled = 5
const controlWaitMilliseconds = 2000

async function isControlled(page: Page): Promise<boolean> {
  return page
    .waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: controlWaitMilliseconds,
    })
    .then(
      () => true,
      () => false,
    )
}

export async function openUnderTheWorker(page: Page, path = '/'): Promise<void> {
  await page.goto(path)
  await page.waitForFunction(
    async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated',
  )

  for (let open = 0; open < opensUntilControlled; open += 1) {
    await page.goto(path)
    if (await isControlled(page)) {
      return
    }
  }

  throw new Error('The page never came under the worker (research R6, "Seen by T047")')
}

export async function openActivatedUnderTheWorker(page: Page): Promise<void> {
  await page.clock.install({ time: new Date(await fixtureGeneratedAt(NearbyFixture.BelAir)) })
  await page.goto(`/#token=${accessToken}`)
  await expect(rows(page).first()).toBeVisible()
  await openUnderTheWorker(page)
  await expect(rows(page).first()).toBeVisible()
}

export const test = base.extend<{ installedServerReset: undefined }>({
  installedServerReset: [
    async ({ baseURL }, use) => {
      expect(baseURL).toBe(controlOrigin)
      await resetTheTestServer()
      await use(undefined)
    },
    { auto: true },
  ],
})

export { expect }
