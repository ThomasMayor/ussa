import { never } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  failNearbyRequestsWithStatus,
  failureAnswer,
  NearbyFixture,
  openActivated,
  type RouteAnswer,
  serveNearbyBoard,
  StopBoardFixture,
  test,
} from './api-fixtures.ts'
import {
  boardAnswerOfAge,
  departures,
  heardSince,
  heardTexts,
  holdGeolocation,
  holdNearbyRequests,
  openStopBoardThroughTheSearch,
  recordHeard,
  refreshOnce,
  rows,
  searchField,
  serveBoardOfAge,
  stopSearch,
  updatedNow,
} from './announcements.ts'
import { expectNoViolations } from './axe.ts'
import { forbiddenColoursOnTheBand, lightBand } from './band-colours.ts'
import { bannerFitOf, cutProblems } from './banner-fit.ts'
import { Face, loadedWeights, shippedWeights, serveFallbackFace, watchFaces } from './fonts.ts'
import { pullDown } from './gestures.ts'
import {
  brandHeader,
  failureBanner,
  HeaderLayout,
  headerDataAge,
  layoutAtTextSize,
  menuControl,
  openTheMenu,
  nearbyHeader,
  nearbyHeaderHouse,
  nearbyHeaderProblems,
  nearbyHeaderSearch,
  isLeftOf,
  problemsInside,
  rectOf,
  searchHeader,
  searchHeaderProblems,
  stopHeader,
  stopHeaderProblems,
  stopRefresh,
  stopRingOf,
} from './header.ts'
import { expectTheNearbyBoard, morningFavourites, openWithFavourites, startHeading } from './start.ts'
import { applyTextSize } from './text-size.ts'
import { FocusMark, focusMarkSelector } from '../src/ui/dom-marks.ts'

const minute = 60_000
const textSizesAroundTheSwitch = [102, 103, 104, 115, 125, 130]
const stopHeaderTextSizes = [100, 103, 104, 115, 125, 130, 150, 200]
const searchHeaderTextSizes = [85, 100, 104, 130, 200]
const largeTextSizes = [115, 125, 130, 150, 200]
const nearbyHeaderControlCount = 6

const serverFailure = { status: 500, body: { error: { code: 'ServerError', message: 'Server error' } } }
const stopIndexFailure = { status: 503, body: { error: { code: 'StopIndexUnavailable', message: 'Loading' } } }
const longestBannerText = t('board.banner.stopIndexLoading', { age: t('age.minutes', { n: 58 }) })
const loadingBanner = t('board.banner.loading')

const serverErrorText = t('board.banner.serverErrorRecent')
const serverErrorName = t('board.banner.retry', { banner: serverErrorText })
const serverErrorHeard = announce(serverErrorText)

function faceName(face: Face): string {
  switch (face) {
    case Face.Shipped:
      return 'shipped'
    case Face.Fallback:
      return 'fallback'
    default:
      return never(face)
  }
}

function layoutName(layout: HeaderLayout): string {
  switch (layout) {
    case HeaderLayout.OneLine:
      return 'one line'
    case HeaderLayout.TwoLines:
      return 'two lines'
    default:
      return never(layout)
  }
}

async function openLiveBoard(page: Page, face: Face): Promise<void> {
  const faces = watchFaces(page)
  if (face === Face.Fallback) {
    await serveFallbackFace(page)
  }

  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()

  expect(await loadedWeights(page)).toEqual(shippedWeights)
  expect(new Set(faces.served())).toEqual(new Set([face]))
}

async function openCornavinThroughTheSearch(page: Page): Promise<void> {
  await openStopBoardThroughTheSearch(page, StopBoardFixture.CornavinTpg, 'cornavin')
}

type BannerNode = Awaited<ReturnType<Locator['elementHandle']>>

async function isStillTheNode(page: Page, node: BannerNode): Promise<boolean> {
  return page.evaluate((element) => element === document.querySelector('.status-banner'), node)
}

for (const face of [Face.Shipped, Face.Fallback]) {
  test.describe(`The nearby header under the ${faceName(face)} face (decision 41, Round 3: header, large text)`, () => {
    for (const percent of textSizesAroundTheSwitch) {
      const layout = layoutAtTextSize(percent)

      test(`is on ${layoutName(layout)} at ${String(percent)} %, the house first, the data age clear of every control`, async ({
        page,
      }) => {
        await openLiveBoard(page, face)
        await applyTextSize(page, percent)

        await expect(nearbyHeader(page)).toBeVisible()
        expect(await nearbyHeaderProblems(page, layout)).toEqual([])
      })
    }
  })
}

test.describe('The stop header across text sizes (002 design rule 9: two lines below 25em, superseding Round 3\'s "never wraps")', () => {
  test.use({ permissions: [] })

  for (const percent of stopHeaderTextSizes) {
    const layout = layoutAtTextSize(percent)
    const form =
      layout === HeaderLayout.OneLine
        ? 'back, title block, search and menu on one line'
        : 'back and title block on line 1, search and menu on line 2, pushed to the right'

    test(`keeps ${form} at ${String(percent)} %`, async ({ page }) => {
      await openCornavinThroughTheSearch(page)
      await applyTextSize(page, percent)

      await expect(stopSearch(page)).toBeVisible()
      expect(await stopHeaderProblems(page, layout)).toEqual([])
    })
  }
})

test.describe('The search header across text sizes (002 design rule 9: it never wraps)', () => {
  test.use({ permissions: [] })

  for (const percent of searchHeaderTextSizes) {
    test(`keeps back, field and menu on one line at ${String(percent)} %`, async ({ page }) => {
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await openActivated(page)
      await page.getByRole('button', { name: t('search.placeholder'), exact: true }).tap()
      await expect(searchField(page)).toBeFocused()
      await applyTextSize(page, percent)

      await expect(searchHeader(page)).toBeVisible()
      expect(await searchHeaderProblems(page)).toEqual([])
    })
  }
})

test.describe("The header of Page d'accueil across text sizes (hand test of 2026-11-29: the search left the header)", () => {
  for (const percent of [100, 115, 130, 200]) {
    test(`at ${String(percent)} % holds the title and the menu ending it, and no search`, async ({ page }) => {
      await openWithFavourites(page, morningFavourites)
      await expectTheNearbyBoard(page)
      await page.goBack()
      await expect(startHeading(page)).toBeVisible()
      await applyTextSize(page, percent)
      const header = page.locator('header.start-header')
      const heading = await rectOf(startHeading(page))
      const menu = await rectOf(header.locator(focusMarkSelector(FocusMark.Menu)))
      const headerRect = await rectOf(header)

      expect(
        problemsInside(
          [
            { name: 'title', rect: heading },
            { name: 'menu', rect: menu },
          ],
          { name: 'header', rect: headerRect },
        ),
      ).toEqual([])
      expect(isLeftOf(heading, menu)).toBe(true)
      await expect(header.getByRole('button', { name: t('search.placeholder'), exact: true })).toHaveCount(0)
    })
  }
})

test.describe('Nothing drawn on the light band takes a forbidden token (T131 follow-up, computed styles)', () => {
  test.skip(({ colorScheme }) => colorScheme !== 'light', 'The forbidden tokens are the light ones')

  test('the nearby header of a live board, each control focused from the keyboard', async ({ page }) => {
    await openLiveBoard(page, Face.Shipped)

    await expect(nearbyHeader(page)).toHaveCSS('background-color', lightBand)
    expect(await forbiddenColoursOnTheBand(nearbyHeader(page))).toEqual([])
    for (let control = 0; control < nearbyHeaderControlCount; control += 1) {
      await page.keyboard.press('Tab')
      await expect(nearbyHeader(page).locator(':focus-visible')).toHaveCount(1)
      expect(await forbiddenColoursOnTheBand(nearbyHeader(page))).toEqual([])
    }
  })

  test('the nearby header of a stale board, with the old-data chip', async ({ page }) => {
    await openLiveBoard(page, Face.Shipped)
    await page.clock.fastForward('02:01')

    await expect(headerDataAge(page)).toHaveClass(/(^|\s)data-age-old(\s|$)/)
    await expect(nearbyHeader(page)).toHaveCSS('background-color', lightBand)
    expect(await forbiddenColoursOnTheBand(nearbyHeader(page))).toEqual([])
  })

  test('the nearby header with the menu open, its cross focused from the keyboard (002: replaces the filter badge check)', async ({
    page,
  }) => {
    await openLiveBoard(page, Face.Shipped)
    await openTheMenu(page)
    await page.keyboard.press('Shift+Tab')

    await expect(menuControl(page)).toBeFocused()
    await expect(nearbyHeader(page).locator(':focus-visible')).toHaveCount(1)
    await expect(nearbyHeader(page)).toHaveCSS('background-color', lightBand)
    expect(await forbiddenColoursOnTheBand(nearbyHeader(page))).toEqual([])
  })

  test('the brand header while locating, before any board', async ({ page }) => {
    await holdGeolocation(page)
    await openActivated(page)

    await expect(brandHeader(page).locator('.brand-name')).toHaveText(t('app.name'))
    await expect(brandHeader(page)).toHaveCSS('background-color', lightBand)
    expect(await forbiddenColoursOnTheBand(brandHeader(page))).toEqual([])
  })

  test.describe('without a position', () => {
    test.use({ permissions: [] })

    test('the stop header, its favourite and its search focused from the keyboard', async ({ page }) => {
      await openCornavinThroughTheSearch(page)
      const favourite = stopHeader(page).locator('button.favourite-toggle')

      await expect(stopHeader(page)).toHaveCSS('background-color', lightBand)
      expect(await forbiddenColoursOnTheBand(stopHeader(page))).toEqual([])
      await stopSearch(page).focus()
      await page.keyboard.press('Shift+Tab')
      await expect(favourite).toBeFocused()
      expect(await forbiddenColoursOnTheBand(stopHeader(page))).toEqual([])
      await page.keyboard.press('Shift+Tab')
      await expect(stopRefresh(page)).toBeFocused()
      expect(await forbiddenColoursOnTheBand(stopHeader(page))).toEqual([])
      expect(await stopRingOf(stopRefresh(page))).toEqual({
        ownOutline: 'none',
        ringOutline: 'solid',
        ringOnTheBlock: true,
      })
      await page.keyboard.press('Tab')
      await expect(favourite).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(stopSearch(page)).toBeFocused()
      expect(await forbiddenColoursOnTheBand(stopHeader(page))).toEqual([])
    })
  })
})

test.describe('The keyboard order of the headers (WCAG 2.4.3, 002 design rule 9: one DOM order, the menu last)', () => {
  for (const percent of [100, 115]) {
    test(`the nearby header goes house, data age, "par ligne", "par arrêt", search, menu at ${String(percent)} %`, async ({
      page,
    }) => {
      await openLiveBoard(page, Face.Shipped)
      await applyTextSize(page, percent)

      for (const control of [
        nearbyHeaderHouse(page),
        headerDataAge(page),
        nearbyHeader(page).getByRole('button', { name: t('board.view.byLine') }),
        nearbyHeader(page).getByRole('button', { name: t('board.view.byStop') }),
        nearbyHeaderSearch(page),
        menuControl(page),
      ]) {
        await page.keyboard.press('Tab')
        await expect(control).toBeFocused()
      }
    })
  }

  test.describe('without a position', () => {
    test.use({ permissions: [] })

    for (const percent of [100, 115]) {
      test(`the stop header goes back, the title block's refresh, the favourite, search, menu at ${String(percent)} %`, async ({
        page,
      }) => {
        await openCornavinThroughTheSearch(page)
        await applyTextSize(page, percent)
        const back = stopHeader(page).getByRole('button', { name: t('board.back') })
        await back.focus()

        for (const control of [
          stopRefresh(page),
          stopHeader(page).locator('button.favourite-toggle'),
          stopSearch(page),
          menuControl(page),
        ]) {
          await page.keyboard.press('Tab')
          await expect(control).toBeFocused()
        }
      })
    }
  })
})

async function showServerFailureOverTheBoard(page: Page): Promise<void> {
  await recordHeard(page)
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
  await failNearbyRequestsWithStatus(page, serverFailure)
  await refreshOnce(page, '01:01')
  await expect(failureBanner(page)).toHaveAccessibleName(serverErrorName)
}

enum RetryOutcome {
  FailureRemains = 'FailureRemains',
  BannerGoes = 'BannerGoes',
}

enum RetryGesture {
  BannerTap = 'BannerTap',
  Pull = 'Pull',
}

function gestureName(gesture: RetryGesture): string {
  switch (gesture) {
    case RetryGesture.BannerTap:
      return 'a tap on the failure banner'
    case RetryGesture.Pull:
      return 'a pull under the failure'
    default:
      return never(gesture)
  }
}

async function retryWith(page: Page, gesture: RetryGesture): Promise<void> {
  switch (gesture) {
    case RetryGesture.BannerTap:
      await failureBanner(page).tap()
      return
    case RetryGesture.Pull:
      await pullDown(page, departures(page))
      return
    default:
      return never(gesture)
  }
}

function outcomeName(outcome: RetryOutcome): string {
  switch (outcome) {
    case RetryOutcome.FailureRemains:
      return 'the failure remains: the button gets its text back and keeps the focus'
    case RetryOutcome.BannerGoes:
      return 'the banner goes: the focus moves to the list "Départs"'
    default:
      return never(outcome)
  }
}

async function answerOf(page: Page, outcome: RetryOutcome): Promise<RouteAnswer> {
  switch (outcome) {
    case RetryOutcome.FailureRemains:
      return failureAnswer(serverFailure)
    case RetryOutcome.BannerGoes:
      return boardAnswerOfAge(page, NearbyFixture.BelAir, 0)
    default:
      return never(outcome)
  }
}

async function expectTheOutcome(
  page: Page,
  outcome: RetryOutcome,
  bannerNode: BannerNode,
  heardBefore: number,
): Promise<void> {
  switch (outcome) {
    case RetryOutcome.FailureRemains:
      await expect(failureBanner(page)).toHaveText(serverErrorText)
      await expect(failureBanner(page)).not.toHaveAttribute('aria-disabled', 'true')
      await expect(failureBanner(page)).toHaveAccessibleName(serverErrorName)
      expect(await isStillTheNode(page, bannerNode)).toBe(true)
      await expect(failureBanner(page)).toBeFocused()
      await expect.poll(() => heardSince(page, heardBefore)).toEqual([announce(loadingBanner), serverErrorHeard])
      return
    case RetryOutcome.BannerGoes:
      await expect(page.locator('.status-banner')).toHaveCount(0)
      await expect(departures(page)).toBeFocused()
      await expect.poll(() => heardSince(page, heardBefore)).toEqual([announce(loadingBanner), updatedNow])
      return
    default:
      return never(outcome)
  }
}

const minimumTargetPixels = 48

async function heightOf(locator: Locator): Promise<number> {
  const rect = await rectOf(locator)

  return Math.round(rect.bottom - rect.top)
}

test.describe('The failure banner retry (decision 16, AS-4.7, Round 3: failure banner retry)', () => {
  for (const gesture of [RetryGesture.BannerTap, RetryGesture.Pull]) {
    for (const outcome of [RetryOutcome.FailureRemains, RetryOutcome.BannerGoes]) {
      test(`${gestureName(gesture)} keeps the same button busy, then ${outcomeName(outcome)}`, async ({ page }) => {
        await showServerFailureOverTheBoard(page)
        const held = await holdNearbyRequests(page)
        const banner = failureBanner(page)
        const bannerNode = await banner.elementHandle()
        await banner.focus()
        const heardBefore = (await heardTexts(page)).length

        const heightBefore = await heightOf(banner)
        const asked = page.waitForRequest('**/v1/nearby')
        await retryWith(page, gesture)
        await asked

        await expect(banner).toHaveText(loadingBanner)
        await expect(banner).toHaveAttribute('aria-disabled', 'true')
        expect(await heightOf(banner)).toBe(heightBefore)
        expect(heightBefore).toBeGreaterThanOrEqual(minimumTargetPixels)
        expect(await isStillTheNode(page, bannerNode)).toBe(true)
        await expect(banner).toBeFocused()
        await expect.poll(() => heardSince(page, heardBefore)).toEqual([announce(loadingBanner)])

        held.release(await answerOf(page, outcome))
        await expectTheOutcome(page, outcome, bannerNode, heardBefore)
        await expectNoViolations(page)
      })
    }
  }
})

async function showTheLongestBanner(page: Page): Promise<Locator> {
  await serveNearbyBoard(page, NearbyFixture.BelAir)
  await serveBoardOfAge(page, NearbyFixture.BelAir, 57 * minute)
  await openActivated(page)
  await expect(rows(page).first()).toBeVisible()
  await failNearbyRequestsWithStatus(page, stopIndexFailure)
  await refreshOnce(page, '01:01')

  const banner = page.getByRole('button', { name: t('board.banner.retry', { banner: longestBannerText }) })
  await expect(banner).toHaveText(longestBannerText)

  return banner
}

test.describe('The longest failure banner (decision 16, Round 3: failure banners)', () => {
  test('the stop list loading over a board of 58 min fits on one line at 100 %', async ({ page }) => {
    const banner = await showTheLongestBanner(page)
    await applyTextSize(page, 100)

    const fit = await bannerFitOf(banner, longestBannerText)
    expect(cutProblems(fit)).toEqual([])
    expect(fit.textHeight).toBeLessThan(1.5 * fit.lineHeight)
  })

  test('the stop list loading over a board of 58 min wraps, but is never cut, from 115 to 200 %', async ({ page }) => {
    const banner = await showTheLongestBanner(page)

    for (const percent of largeTextSizes) {
      await applyTextSize(page, percent)
      await expect(banner).toHaveText(longestBannerText)
      expect({ percent, problems: cutProblems(await bannerFitOf(banner, longestBannerText)) }).toEqual({
        percent,
        problems: [],
      })
    }
  })
})
