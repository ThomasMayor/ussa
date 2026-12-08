import { ApiErrorCode } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { t } from '../src/i18n/t.ts'
import { cardTitle, rows, serveEmptyBoard } from './announcements.ts'
import {
  expect,
  failNearbyRequestsWithNetworkError,
  failNearbyRequestsWithStatus,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  test,
} from './api-fixtures.ts'
import { menuControl } from './header.ts'
import { openAboutFromTheMenu } from './help-about.ts'
import {
  aboutScreenPart,
  appPart,
  boardScreenPart,
  breakTheApp,
  errorTitle,
  makeFail,
  mendTheApp,
  shellPart,
  startErrorTitle,
  startFallback,
  storagePart,
} from './internal-error.ts'
import { phoneInLandscape } from './landscape.ts'
import { boxOf } from './map.ts'
import { startHeading } from './start.ts'
import { setTextSize } from './text-size.ts'
import { alsoOnWebkit } from './webkit-tags.ts'

const retry = t('state.action.retry')
const homePage = t('start.title')
const reload = t('state.action.reload')

function actions(page: Page): Promise<string[]> {
  return page.locator('.state-action').allInnerTexts()
}

function drawing(page: Page) {
  return page.locator('.internal-error-drawing:visible')
}

async function storedData(page: Page): Promise<string> {
  return page.evaluate(() => JSON.stringify(Object.entries(window.localStorage)))
}

async function openTheBoard(page: Page): Promise<void> {
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
}

test.describe('006 US8 a screen that cannot be drawn (FR-046 to FR-050, SC-012)', () => {
  test(
    'À propos fails: the display says so with its drawing, the focus on its title; « Réessayer » brings the screen back',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await makeFail(page, aboutScreenPart)
      await openTheBoard(page)
      await page.getByRole('button', { name: t('menu.open'), exact: true }).tap()
      await page.getByRole('button', { name: t('about.title'), exact: true }).tap()

      await expect(errorTitle(page)).toBeFocused()
      await expect(page.locator('.state-text')).toHaveText(t('state.internalError.text'))
      await expect(drawing(page)).toHaveCount(1)
      await expect(menuControl(page)).toBeVisible()
      await expect(page.locator('body')).not.toContainText('technical')
      expect(await actions(page)).toEqual([retry, homePage])

      await mendTheApp(page)
      await page.getByRole('button', { name: retry }).tap()
      await expect(page.locator('main.about-screen')).toBeVisible()
      await expect(errorTitle(page)).toHaveCount(0)
    },
  )

  test('a second failure drops « Réessayer », sends nothing and changes nothing kept; the Page d’accueil works', async ({
    page,
  }) => {
    await makeFail(page, boardScreenPart)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(errorTitle(page)).toBeVisible()
    await page.waitForLoadState('networkidle')
    const before = await storedData(page)
    const sent: string[] = []
    page.on('request', (request) => {
      sent.push(request.url())
    })
    await page.getByRole('button', { name: retry }).tap()

    await expect(page.locator('.state-text')).toHaveText(t('state.internalError.again.text'))
    expect(await actions(page)).toEqual([homePage, reload])
    expect(sent).toEqual([])
    expect(await storedData(page)).toBe(before)

    await page.getByRole('button', { name: homePage }).tap()
    await expect(startHeading(page)).toBeFocused()
    await expect(errorTitle(page)).toHaveCount(0)
  })

  test('the way back leaves the display, and the next failure offers « Réessayer » again', async ({ page }) => {
    await makeFail(page, aboutScreenPart)
    await openTheBoard(page)
    for (let opening = 0; opening < 2; opening += 1) {
      await page.getByRole('button', { name: t('menu.open'), exact: true }).tap()
      await page.getByRole('button', { name: t('about.title'), exact: true }).tap()
      await expect(errorTitle(page)).toBeVisible()
      expect(await actions(page)).toEqual([retry, homePage])
      await page.goBack()
      await expect(rows(page).first()).toBeVisible()
    }
  })

  test('« Recharger l’app » loads the app again', async ({ page }) => {
    await makeFail(page, boardScreenPart)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await page.getByRole('button', { name: retry }).tap()
    await page.addInitScript(() => {
      Reflect.set(window, 'e2eMended', true)
    })
    await page.getByRole('button', { name: reload }).tap()

    await expect(rows(page).first()).toBeVisible()
  })

  test('what holds the screens fails once the app has started: the display, with the reload alone', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Reflect.set(window, 'e2eMended', true)
    })
    await makeFail(page, shellPart)
    await openTheBoard(page)
    await breakTheApp(page)
    await menuControl(page).tap()

    await expect(errorTitle(page)).toBeFocused()
    expect(await actions(page)).toEqual([reload])
  })

  test('on a small screen the drawing comes after the actions', async ({ page }) => {
    await makeFail(page, boardScreenPart)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(drawing(page)).toHaveCount(1)
    const text = await boxOf(page.locator('.state-text'))
    expect((await boxOf(drawing(page))).y).toBeLessThan(text.y)

    await setTextSize(page, 200)
    await expect(drawing(page)).toHaveCount(1)
    const last = await boxOf(page.locator('.state-action').last())
    expect((await boxOf(drawing(page))).y).toBeGreaterThanOrEqual(last.y + last.height)

    await setTextSize(page, 100)
    await page.setViewportSize(phoneInLandscape)
    await expect(drawing(page)).toHaveCount(1)
    expect((await boxOf(page.locator('.state-actions'))).x).toBeGreaterThan(
      (await boxOf(page.locator('.state-card'))).x + (await boxOf(page.locator('.state-card'))).width,
    )
  })
})

test.describe('006 US8 a start that fails (FR-046, SC-012)', () => {
  for (const { name, part } of [
    { name: 'the storage cannot be opened', part: storagePart },
    { name: 'the first drawing fails', part: appPart },
  ]) {
    test(`${name}: the display says that the app could not start, with the reload`, async ({ page }) => {
      await makeFail(page, part)
      await page.goto('/')

      await expect(startErrorTitle(page)).toBeFocused()
      await expect(page.locator('.state-text')).toHaveText(t('state.internalError.start.text'))
      await expect(startFallback(page)).toHaveCount(0)
      await expect(drawing(page)).toHaveCount(1)
      expect(await actions(page)).toEqual([reload])

      await page.addInitScript(() => {
        Reflect.set(window, 'e2eMended', true)
      })
      await page.getByRole('button', { name: reload }).tap()
      await expect(cardTitle(page)).toHaveText(t('state.notActivated.title'))
    })
  }

  test(
    'a page whose script never runs says so by itself after 5 seconds, with a link that opens the app again',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await page.route('**/src/main.tsx', (route) => route.abort('failed'))
      await page.goto('/')
      await expect(startFallback(page)).toBeHidden()
      await page.waitForTimeout(3500)
      await expect(startFallback(page)).toBeHidden()

      await expect(startFallback(page)).toBeVisible({ timeout: 5000 })
      await expect(startErrorTitle(page)).toBeVisible()
      await page.unroute('**/src/main.tsx')
      await page.getByRole('link', { name: reload }).tap()
      await expect(cardTitle(page)).toHaveText(t('state.notActivated.title'))
      await expect(startFallback(page)).toHaveCount(0)
    },
  )
})

test.describe('006 US8 a state that names its cause never takes the display (FR-049)', () => {
  const providerDown = { error: { code: ApiErrorCode.ProviderUnavailable, message: 'The provider does not answer' } }
  const quota = { error: { code: ApiErrorCode.QuotaReached, message: 'Quota reached', retryAfterSeconds: 900 } }
  const serverError = { error: { code: ApiErrorCode.ServerError, message: 'Server error' } }

  for (const { title, arrange } of [
    { title: t('state.emptyBoard.title'), arrange: serveEmptyBoard },
    { title: t('state.offline.title'), arrange: failNearbyRequestsWithNetworkError },
    {
      title: t('state.providerDown.title'),
      arrange: (page: Page) => failNearbyRequestsWithStatus(page, { status: 503, body: providerDown }),
    },
    {
      title: t('state.quota.title'),
      arrange: (page: Page) => failNearbyRequestsWithStatus(page, { status: 429, body: quota }),
    },
    {
      title: t('state.serverError.title'),
      arrange: (page: Page) => failNearbyRequestsWithStatus(page, { status: 500, body: serverError }),
    },
    { title: t('state.locationDenied.title'), arrange: (page: Page) => page.context().clearPermissions() },
    { title: t('state.noFix.title'), arrange: (page: Page) => page.context().setGeolocation(null) },
  ]) {
    test(`« ${title} » keeps its words, without the drawing`, async ({ page, context }) => {
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await arrange(page)
      if (title === t('state.offline.title')) {
        await page.addInitScript(() => {
          Object.defineProperty(navigator, 'onLine', { get: () => false })
        })
      }

      await openActivated(page)
      await expect(cardTitle(page)).toHaveText(title)
      await expect(page.locator('.internal-error-drawing')).toHaveCount(0)
      await context.clearPermissions()
    })
  }
})

test('À propos opens as before when nothing fails', async ({ page }) => {
  await openTheBoard(page)
  await openAboutFromTheMenu(page)

  await expect(page.locator('main.about-screen')).toBeVisible()
})
