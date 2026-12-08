import type { Page } from '@playwright/test'
import { t } from '../../src/i18n/t.ts'
import { storedToken } from '../activation.ts'
import { rows, stateTitle } from '../announcements.ts'
import { accessToken, fixtureGeneratedAt, NearbyFixture } from '../api-fixtures.ts'
import { CameraAnswer, expectTheCameraReleased, scanControl, standInForTheCamera } from '../camera.ts'
import { menuControl, menuEntry } from '../header.ts'
import { Licence, licenceText, openAboutFromTheMenu, openCredits, openLicence } from '../help-about.ts'
import { InstalledDataAnswer } from '../installed-control-paths.ts'
import { loadedWeights } from '../fonts.ts'
import {
  answerDataWith,
  expect,
  openActivatedUnderTheWorker,
  openUnderTheWorker,
  requestCounts,
  test,
} from '../installed-control.ts'
import { mapControl } from '../map.ts'

const updateBoundMilliseconds = 15_000
const builtMapEntry = /\/assets\/map-entry-[\w-]+\.js$/

function banner(page: Page) {
  return page.locator('.status-banner')
}

function theMapSaysItCannotLoad(page: Page) {
  return page.locator('.map-strip').or(page.getByText(t('map.incomplete')))
}

async function cutTheNetwork(page: Page): Promise<void> {
  await page.context().setOffline(true)
}

async function expectTheAppNotTheBrowsersErrorPage(page: Page): Promise<void> {
  await expect(menuControl(page)).toBeVisible()
}

test.describe('004 US2 the installed app without network (AS-4 to AS-7, FR-011, FR-012, US4 AS-3)', () => {
  test('after one open with network, opens without it on the kept board with its age (AS-4, FR-012)', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)

    await cutTheNetwork(page)
    await page.clock.fastForward('02:01')
    await page.reload()

    await expectTheAppNotTheBrowsersErrorPage(page)
    await expect(rows(page).first()).toBeVisible()
    await expect(banner(page)).toHaveText(t('board.banner.offline', { age: t('age.minutes', { n: 2 }) }))
  })

  test('with no kept board, opens without network on the offline state', async ({ page }) => {
    await answerDataWith(InstalledDataAnswer.Error)
    await page.clock.install({ time: new Date(await fixtureGeneratedAt(NearbyFixture.BelAir)) })
    await page.goto(`/#token=${accessToken}`)
    await expect(stateTitle(page, 1, t('state.serverError.title'))).toBeVisible()
    await openUnderTheWorker(page)

    await cutTheNetwork(page)
    await page.reload()

    await expect(stateTitle(page, 1, t('state.offline.title'))).toBeVisible()
  })

  for (const screen of [
    t('start.title'),
    t('favourites.title'),
    t('settings.title'),
    t('help.title'),
    t('about.title'),
  ]) {
    test(`without network, ${screen} opens from the menu with the app's own faces (AS-5)`, async ({ page }) => {
      await openActivatedUnderTheWorker(page)
      await cutTheNetwork(page)
      await page.reload()
      await expectTheAppNotTheBrowsersErrorPage(page)

      await menuControl(page).tap()
      await menuEntry(page, screen).tap()

      await expect(page.getByRole('heading', { level: 1, name: screen, exact: true })).toBeVisible()
      expect((await loadedWeights(page)).length).toBeGreaterThan(0)
    })
  }

  test('without network, « Licences et crédits » opens after one open with network (006 SC-004)', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    await cutTheNetwork(page)
    await page.reload()
    await expectTheAppNotTheBrowsersErrorPage(page)
    await openAboutFromTheMenu(page)

    await openCredits(page)
    await openLicence(page, Licence.Agpl)

    await expect(licenceText(page, Licence.Agpl)).toContainText('GNU AFFERO GENERAL PUBLIC LICENSE')
  })

  test('without network, a scan starts and reads after one open with network (006 SC-004)', async ({ page }) => {
    await standInForTheCamera(page, CameraAnswer.Granted, `http://localhost:4318/#token=${accessToken}`)
    await openUnderTheWorker(page)
    await cutTheNetwork(page)
    await page.reload()

    await scanControl(page).tap()

    await expect(stateTitle(page, 1, t('state.offline.title'))).toBeVisible()
    await expectTheCameraReleased(page)
    expect(await storedToken(page)).toBe(accessToken)
  })

  test('without network, the map says it cannot load and the board stays (AS-6)', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    await cutTheNetwork(page)
    await page.reload()
    await expect(rows(page).first()).toBeVisible()

    await mapControl(page).tap()
    await page.clock.fastForward(3500)

    await expect(theMapSaysItCannotLoad(page)).toBeVisible()
    await expect(rows(page).first()).toBeVisible()
  })

  test('when the network comes back, the board refreshes by itself (AS-7)', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    await cutTheNetwork(page)
    await page.clock.fastForward('02:01')
    await page.reload()
    await expect(banner(page)).toHaveText(t('board.banner.offline', { age: t('age.minutes', { n: 2 }) }))

    const nearbyAskedWhileOffline = (await requestCounts()).get('/v1/nearby') ?? 0

    await page.context().setOffline(false)
    await page.clock.fastForward('01:00')

    await expect
      .poll(async () => (await requestCounts()).get('/v1/nearby') ?? 0)
      .toBeGreaterThan(nearbyAskedWhileOffline)
    await expect(banner(page)).toHaveText(t('board.banner.stale'))
    await expect(rows(page).first()).toBeVisible()
  })

  test('an app never activated says so without network (US4 AS-3)', async ({ page }) => {
    await page.goto('/')
    await expect(stateTitle(page, 1, t('state.notActivated.title'))).toBeVisible()
    await openUnderTheWorker(page)

    await cutTheNetwork(page)
    await page.reload()

    await expect(stateTitle(page, 1, t('state.notActivated.title'))).toBeVisible()
  })

  test('without network, any path of the app opens the app', async ({ page }) => {
    await openActivatedUnderTheWorker(page)
    await cutTheNetwork(page)

    await page.goto('/an/old/link')

    await expectTheAppNotTheBrowsersErrorPage(page)
  })

  test('with the network on and our server failing, opens from its copy on the kept board and the card of our server', async ({
    page,
  }) => {
    await openActivatedUnderTheWorker(page)
    await answerDataWith(InstalledDataAnswer.Error)
    await page.clock.fastForward('02:01')

    await page.reload()

    await expect(rows(page).first()).toBeVisible()
    await expect(banner(page)).toHaveText(t('board.banner.serverError', { age: t('age.minutes', { n: 2 }) }))
  })

  test('on a page no worker controls yet, the map failing without network shows its strip, no message and no reload', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(await fixtureGeneratedAt(NearbyFixture.BelAir)) })
    await page.goto(`/#token=${accessToken}`)
    await expect(rows(page).first()).toBeVisible()
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull()
    let navigations = 0
    page.on('framenavigated', () => {
      navigations += 1
    })

    await page.route(builtMapEntry, (route) => route.abort('internetdisconnected'))
    await cutTheNetwork(page)
    await mapControl(page).tap()

    await expect(page.locator('.map-strip')).toBeVisible()
    await page.clock.fastForward(updateBoundMilliseconds)
    await expect(rows(page).first()).toBeVisible()
    expect(navigations).toBe(0)
  })
})
