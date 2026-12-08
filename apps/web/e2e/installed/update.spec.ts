import type { Page } from '@playwright/test'
import { messageHoldMilliseconds, reloadLimitMilliseconds, updateBoundMilliseconds } from '../../src/app/app-update.ts'
import { t } from '../../src/i18n/t.ts'
import { ComponentMark, componentMarkSelector } from '../../src/ui/dom-marks.ts'
import { rows } from '../announcements.ts'
import { expectNoViolations } from '../axe.ts'
import { plainpalaisFavourite } from '../favourites.ts'
import { menuControl, menuEntry } from '../header.ts'
import { creditsToggle, openAboutFromTheMenu, webPackageVersion } from '../help-about.ts'
import { InstalledBuild, installedBuildVersion } from '../installed-builds.ts'
import { InstalledFileAnswer } from '../installed-control-paths.ts'
import { answerFilesWith, expect, openActivatedUnderTheWorker, putOnline, test } from '../installed-control.ts'
import { appScriptOf, builtAppScriptOf } from '../installed-pages.ts'
import { startErrorTitle } from '../internal-error.ts'
import { mapControl } from '../map.ts'
import { favouriteOpen, favouritesHeading } from '../start.ts'
import { storeFavouritesFromThePage } from '../store.ts'
import { applyTextSize } from '../text-size.ts'

function updateBand(page: Page) {
  return page.locator(componentMarkSelector(ComponentMark.UpdateMessage))
}

async function versionOf(build: InstalledBuild): Promise<string> {
  return installedBuildVersion(build, await webPackageVersion())
}

async function expectTheVersion(page: Page, build: InstalledBuild): Promise<void> {
  await menuControl(page).tap()
  await menuEntry(page, t('about.title')).tap()
  await expect(page.getByText(t('about.version', { version: await versionOf(build) }), { exact: true })).toBeVisible()
}

function countLoads(page: Page): () => number {
  let loads = 0
  page.on('load', () => {
    loads += 1
  })

  return () => loads
}

async function comeBackToTheApp(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const state of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }
  })
}

async function lookForANewVersionWithoutOpening(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())?.update()
  })
}

const dropTheTakeOverMessage = `
  const send = ServiceWorker.prototype.postMessage
  ServiceWorker.prototype.postMessage = function (message, ...rest) {
    if (message !== null && typeof message === 'object' && message.type === 'SKIP_WAITING') {
      return
    }
    return send.call(this, message, ...rest)
  }
`

async function neverLetTheNewVersionTakeOver(page: Page): Promise<void> {
  await page.addInitScript({ content: dropTheTakeOverMessage })
}

async function makeTheStartFailOn(page: Page, builds: readonly InstalledBuild[]): Promise<void> {
  const scripts = await Promise.all(builds.map(builtAppScriptOf))
  await page.addInitScript((failing) => {
    Object.defineProperty(Navigator.prototype, 'geolocation', {
      get() {
        const script = document.querySelector<HTMLScriptElement>('script[type="module"]')?.src ?? ''
        if (failing.some((name) => name !== undefined && script.includes(name))) {
          throw new Error('a secret technical text')
        }

        return undefined
      },
    })
  }, scripts)
}

test.describe('006 US8 a version that cannot start gives way to the next one (006 FR-050, Review J, I2)', () => {
  test('the corrected version arrives by itself, without a tap', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    await putOnline(InstalledBuild.Second)
    await makeTheStartFailOn(page, [InstalledBuild.First])
    const loads = countLoads(page)
    await page.goto('/')

    await expect(startErrorTitle(page)).toBeVisible()
    await expect.poll(loads).toBe(2)
    await expect(startErrorTitle(page)).toHaveCount(0)
    expect(await appScriptOf(page)).toBe(await builtAppScriptOf(InstalledBuild.Second))
  })

  test('when the next one cannot start either, the display stays, after one reload', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    await putOnline(InstalledBuild.Second)
    await makeTheStartFailOn(page, [InstalledBuild.First, InstalledBuild.Second])
    const loads = countLoads(page)
    await page.goto('/')

    await expect.poll(loads).toBe(2)
    await expect(startErrorTitle(page)).toBeVisible()
    await page.waitForTimeout(messageHoldMilliseconds + reloadLimitMilliseconds)
    expect(loads()).toBe(2)
    expect(await appScriptOf(page)).toBe(await builtAppScriptOf(InstalledBuild.Second))
  })
})

test.describe('004 US3 a new version arrives by itself (AS-1 to AS-8, FR-015, FR-015a, FR-016)', () => {
  test('at the next open the message shows, the page reloads once into the new version, still activated with its favourites (AS-1, AS-7, US4 AS-1)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await storeFavouritesFromThePage(page, [plainpalaisFavourite])
    await putOnline(InstalledBuild.Second)
    const loads = countLoads(page)

    await page.goto('/')

    await expect(updateBand(page)).toBeVisible()
    await expect.poll(loads).toBe(2)
    await expect(updateBand(page)).toHaveCount(0)
    await expect(rows(page).first()).toBeVisible()
    await expectTheVersion(page, InstalledBuild.Second)
    await menuControl(page).tap()
    await menuEntry(page, t('favourites.title')).tap()
    await expect(favouritesHeading(page)).toBeVisible()
    await expect(favouriteOpen(page, plainpalaisFavourite)).toBeVisible()
    expect(loads()).toBe(2)
  })

  test('right after the reload the app is on its launch board, its kept board shown before any fresh answer (FR-015a)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await putOnline(InstalledBuild.Second)
    const loads = countLoads(page)
    let answerTheBoard: (() => void) | undefined
    await page.route('**/v1/nearby', async (route) => {
      if (loads() < 2) {
        await route.continue()
        return
      }

      await new Promise<void>((resolve) => {
        answerTheBoard = resolve
      })
      await route.continue()
    })

    await page.goto('/')
    await expect.poll(loads).toBe(2)
    await expect.poll(() => answerTheBoard !== undefined).toBe(true)

    await expect(rows(page).first()).toBeVisible()
    answerTheBoard?.()
  })

  test('a return to the app, with another screen open and no tap since, shows the message, reloads once and shows that screen on the new version (AS-1)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await menuControl(page).tap()
    await menuEntry(page, t('help.title')).tap()
    await expect(page.getByRole('heading', { level: 1, name: t('help.title'), exact: true })).toBeVisible()
    await putOnline(InstalledBuild.Second)
    const loads = countLoads(page)

    await comeBackToTheApp(page)

    await expect(updateBand(page)).toBeVisible()
    await expect.poll(loads).toBe(1)
    await expect(page.getByRole('heading', { level: 1, name: t('help.title'), exact: true })).toBeVisible()
    await expectTheVersion(page, InstalledBuild.Second)
  })

  test('with no new version nothing shows (AS-2)', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    const loads = countLoads(page)

    await page.goto('/')
    await expect(rows(page).first()).toBeVisible()
    await page.clock.fastForward(messageHoldMilliseconds + reloadLimitMilliseconds)

    await expect(updateBand(page)).toHaveCount(0)
    expect(loads()).toBe(1)
  })

  test("when the new version's files fail, the message goes and the held version works; the next open ends on the new version (AS-3)", async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await answerFilesWith(InstalledFileAnswer.Held)
    await putOnline(InstalledBuild.Second)
    const loads = countLoads(page)
    await page.goto('/')
    await expect(updateBand(page)).toBeVisible()

    await answerFilesWith(InstalledFileAnswer.Error)

    await expect(updateBand(page)).toHaveCount(0)
    expect(loads()).toBe(1)
    await expect(rows(page).first()).toBeVisible()
    await expectTheVersion(page, InstalledBuild.First)

    await answerFilesWith(InstalledFileAnswer.Normal)
    await page.goto('/')
    await expect(updateBand(page)).toBeVisible()
    await expect(updateBand(page)).toHaveCount(0, { timeout: 10_000 })
    await expectTheVersion(page, InstalledBuild.Second)
  })

  test('when the new version is not ready 10 seconds after it was found, the message goes and the held version works (AS-3, FR-015a)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await answerFilesWith(InstalledFileAnswer.Held)
    await putOnline(InstalledBuild.Second)
    const loads = countLoads(page)
    await page.goto('/')
    await expect(updateBand(page)).toBeVisible()

    await page.clock.fastForward(updateBoundMilliseconds)

    await expect(updateBand(page)).toHaveCount(0)
    expect(loads()).toBe(1)
    await expect(rows(page).first()).toBeVisible()
    await expectTheVersion(page, InstalledBuild.First)
  })

  test('when the take-over brings no reload, the message goes 5 seconds later and the page still works', async ({
    page,
  }) => {
    await neverLetTheNewVersionTakeOver(page)
    await openActivatedUnderTheWorker(page)
    await putOnline(InstalledBuild.Second)
    const loads = countLoads(page)

    await page.goto('/')
    await expect(updateBand(page)).toBeVisible()

    await expect(updateBand(page)).toHaveCount(0, { timeout: messageHoldMilliseconds + reloadLimitMilliseconds + 2000 })
    expect(loads()).toBe(1)
    await expectTheVersion(page, InstalledBuild.First)
  })

  test('after a tap, a version found shows no message and reloads nothing; the next open is on the new version (AS-4)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await menuControl(page).tap()
    await menuControl(page).tap()
    await putOnline(InstalledBuild.Second)
    const loads = countLoads(page)

    await lookForANewVersionWithoutOpening(page)
    await page.clock.fastForward(messageHoldMilliseconds + reloadLimitMilliseconds)

    await expect(updateBand(page)).toHaveCount(0)
    expect(loads()).toBe(0)
    await page.goto('/')
    await expect(updateBand(page)).toHaveCount(0, { timeout: 10_000 })
    await expect.poll(loads).toBe(2)
    await expectTheVersion(page, InstalledBuild.Second)
  })

  test('a page left open across the switch still shows the map for the first time and opens every screen (AS-5)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await putOnline(InstalledBuild.Second)

    await mapControl(page).tap()
    await expect(page.locator(componentMarkSelector(ComponentMark.MapPanel))).toBeVisible()
    for (const screen of [t('favourites.title'), t('settings.title'), t('help.title'), t('about.title')]) {
      await menuControl(page).tap()
      await menuEntry(page, screen).tap()
      await expect(page.getByRole('heading', { level: 1, name: screen, exact: true })).toBeVisible()
    }

    await expect(
      page.getByText(t('about.version', { version: await versionOf(InstalledBuild.First) }), { exact: true }),
    ).toBeVisible()
    await expect(updateBand(page)).toHaveCount(0)
  })

  test('without network the held version opens (AS-8)', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    await putOnline(InstalledBuild.Second)
    await page.context().setOffline(true)

    await page.reload()

    await expect(rows(page).first()).toBeVisible()
    await expect(updateBand(page)).toHaveCount(0)
    await expectTheVersion(page, InstalledBuild.First)
  })

  test('two pages open at the switch: the one that updates ends on the new version; the other is never blank and ends whole on one version', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    const other = await page.context().newPage()
    await other.clock.install({ time: await page.evaluate(() => Date.now()) })
    await other.goto('/')
    await expect(rows(other).first()).toBeVisible()
    const otherLoads = countLoads(other)
    await putOnline(InstalledBuild.Second)

    await page.goto('/')
    await expect(updateBand(page)).toBeVisible()
    await expect(updateBand(page)).toHaveCount(0, { timeout: 10_000 })
    await expectTheVersion(page, InstalledBuild.Second)

    await expect(rows(other).first()).toBeVisible()
    await menuControl(other).tap()
    await menuEntry(other, t('help.title')).tap()
    await expect(other.getByRole('heading', { level: 1, name: t('help.title'), exact: true })).toBeVisible()
    await other.goBack()
    await mapControl(other).tap()
    await expect
      .poll(
        async () =>
          otherLoads() > 0 || (await other.locator(componentMarkSelector(ComponentMark.MapCanvas)).count()) > 0,
        { timeout: 15_000 },
      )
      .toBe(true)
    const reloaded = otherLoads() > 0
    await expect(rows(other).first()).toBeVisible()
    test.info().annotations.push({
      type: 'the other page',
      description: reloaded
        ? 'reloaded once, for a part of the first version it could no longer load'
        : 'went on with the version it loaded',
    })
    await expectTheVersion(other, reloaded ? InstalledBuild.Second : InstalledBuild.First)
  })

  test('with a third version put online between the find and the reload, the page ends on the version online (Edge Cases)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await putOnline(InstalledBuild.Second)

    await page.goto('/')
    await expect(updateBand(page)).toBeVisible()
    await putOnline(InstalledBuild.Third)

    await expect
      .poll(
        async () => {
          if ((await appScriptOf(page)) === (await builtAppScriptOf(InstalledBuild.Third))) {
            return true
          }

          if ((await updateBand(page).count()) === 0) {
            await page.goto('/')
          }

          return false
        },
        { timeout: 45_000, intervals: [2000] },
      )
      .toBe(true)
    await expect(updateBand(page)).toHaveCount(0, { timeout: 10_000 })
    await expectTheVersion(page, InstalledBuild.Third)
  })
})

async function loseTheFile(page: Page, start: string): Promise<void> {
  await page.evaluate(async (lost) => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        if (new URL(request.url).pathname.startsWith(lost)) {
          await cache.delete(request)
        }
      }
    }
  }, start)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.clearBrowserCache')
  await answerFilesWith(InstalledFileAnswer.Error)
}

test.describe('004 a part of the app that fails to load (FR-016, research R7)', () => {
  test('« Licences et crédits »: the message, one reload without an error in between, then the failure said (006)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await openAboutFromTheMenu(page)
    await loseTheFile(page, '/assets/credits-section-')
    const loads = countLoads(page)
    const errors: string[] = []
    page.on('pageerror', (error) => {
      errors.push(error.message)
    })

    await creditsToggle(page).tap()
    await expect(updateBand(page)).toBeVisible()
    await expect(page.getByText(t('about.credits.loading'), { exact: true })).toBeVisible()
    await expect.poll(loads).toBe(1)
    expect(errors).toEqual([])

    await expect(creditsToggle(page)).toHaveAttribute('aria-expanded', 'false')
    await creditsToggle(page).tap()
    await expect(page.locator('.about-credits-failure')).toContainText(t('about.credits.failed'))
    expect(loads()).toBe(1)
  })

  test('on a page a worker controls: the message, one reload, and never a second one in a row', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    await loseTheFile(page, '/assets/map-entry-')
    const loads = countLoads(page)

    await mapControl(page).tap()

    await expect(updateBand(page)).toBeVisible()
    await expect.poll(loads).toBe(1)
    await expect(rows(page).first()).toBeVisible()
    await expect(page.locator('.map-strip')).toBeVisible()
    await page.clock.fastForward(messageHoldMilliseconds + reloadLimitMilliseconds)
    expect(loads()).toBe(1)
    await expect(updateBand(page)).toHaveCount(0)
  })
})

test.describe('004 the update message on screen (design evaluation rules 1 to 9)', () => {
  async function holdTheMessage(page: Page): Promise<void> {
    await openActivatedUnderTheWorker(page)
    await answerFilesWith(InstalledFileAnswer.Held)
    await putOnline(InstalledBuild.Second)
    await page.goto('/')
    await expect(updateBand(page)).toBeVisible()
  }

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`passes the axe audit in the ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await holdTheMessage(page)

      await expectNoViolations(page)
      await expect(updateBand(page)).toBeVisible()
    })

    test(`holds at 200 % text in the ${colorScheme} theme, whole and clear of the map control`, async ({ page }) => {
      await page.emulateMedia({ colorScheme })
      await holdTheMessage(page)

      await applyTextSize(page, 200)

      const band = await updateBand(page).boundingBox()
      const control = await mapControl(page).boundingBox()
      const viewport = page.viewportSize()
      expect(band).not.toBeNull()
      expect((band?.x ?? 0) + (band?.width ?? 0)).toBeLessThanOrEqual(control?.x ?? viewport?.width ?? 0)
      expect(
        await updateBand(page).evaluate((element) =>
          [...element.querySelectorAll('span')].every((part) => part.scrollWidth <= part.clientWidth + 1),
        ),
      ).toBe(true)
    })
  }
})
