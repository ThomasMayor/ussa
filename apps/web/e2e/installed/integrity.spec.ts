import type { Page } from '@playwright/test'
import { rows } from '../announcements.ts'
import { InstalledBuild } from '../installed-builds.ts'
import {
  answerTheBuildsPageOnceTheWorkerIsServed,
  expect,
  openActivatedUnderTheWorker,
  putOnline,
  requestCounts,
  test,
} from '../installed-control.ts'
import { appScriptOf, builtAppScriptOf } from '../installed-pages.ts'

async function scriptOfBuild(build: InstalledBuild): Promise<string> {
  const script = await builtAppScriptOf(build)
  if (script === undefined) {
    throw new Error(`No module script in the ${build} build's page`)
  }

  return script
}

async function installSettled(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()

    return registration?.installing === null && registration.waiting === null
  })
}

async function tryTheNewVersion(page: Page): Promise<void> {
  const pageRequestsBefore = countOf(await requestCounts(), '/index.html')
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())?.update().catch(() => undefined)
  })
  await expect.poll(async () => countOf(await requestCounts(), '/index.html')).toBeGreaterThan(pageRequestsBefore)
  await expect.poll(() => installSettled(page)).toBe(true)
}

async function keptPagesHolding(page: Page, appScript: string): Promise<number> {
  return page.evaluate(async (script) => {
    let pages = 0
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        const response = await cache.match(request)
        if (new URL(request.url).pathname === '/index.html' && (await response?.text())?.includes(script) === true) {
          pages += 1
        }
      }
    }

    return pages
  }, appScript)
}

function countOf(counts: ReadonlyMap<string, number>, path: string): number {
  return counts.get(path) ?? 0
}

test.describe("005 D64 an install that receives another version's page fails whole (research R7)", () => {
  test("the second version, receiving the third version's page during its install, is not installed; the first stays and opens without network", async ({
    page,
    context,
  }) => {
    await openActivatedUnderTheWorker(page)
    await answerTheBuildsPageOnceTheWorkerIsServed(InstalledBuild.Third)
    await putOnline(InstalledBuild.Second)

    await tryTheNewVersion(page)

    expect(await keptPagesHolding(page, await scriptOfBuild(InstalledBuild.Third))).toBe(0)
    expect(await keptPagesHolding(page, await scriptOfBuild(InstalledBuild.First))).toBe(1)

    await context.setOffline(true)
    await page.reload()
    await expect(rows(page).first()).toBeVisible()
    expect(await appScriptOf(page)).toBe(await scriptOfBuild(InstalledBuild.First))
  })

  test("each try stops at the page: it asks the page again, and neither the files the installed version holds nor the new version's own code (review B)", async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await answerTheBuildsPageOnceTheWorkerIsServed(InstalledBuild.Third)
    await putOnline(InstalledBuild.Second)
    const secondVersionCode = await scriptOfBuild(InstalledBuild.Second)
    await tryTheNewVersion(page)
    const afterTheFirstTry = await requestCounts()

    await tryTheNewVersion(page)
    const afterTheSecondTry = await requestCounts()

    expect(countOf(afterTheSecondTry, '/index.html')).toBe(countOf(afterTheFirstTry, '/index.html') + 1)
    expect(countOf(afterTheSecondTry, secondVersionCode)).toBe(0)
    for (const path of ['/icons/icon-512.png', '/fonts/nearby-sans-semi-condensed-500.woff2']) {
      expect(countOf(afterTheSecondTry, path)).toBe(countOf(afterTheFirstTry, path))
    }

    expect(await keptPagesHolding(page, await scriptOfBuild(InstalledBuild.Third))).toBe(0)
  })
})
