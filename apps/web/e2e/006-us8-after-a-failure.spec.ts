import { SearchRadius } from '@nearby-departures/core'
import { numberText } from '../src/i18n/number.ts'
import { t } from '../src/i18n/t.ts'
import { cardAction, cardTitle, rows, waitForFrames } from './announcements.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { expectFree, groundAt } from './follow.ts'
import {
  aboutScreenPart,
  boardScreenPart,
  breakTheApp,
  errorTitle,
  lineScreenPart,
  makeFail,
  mendTheApp,
  openTheFailingAbout,
} from './internal-error.ts'
import { tapOutsideTheRowControls } from './line-screen.ts'
import {
  dragTheMap,
  expectTheMapDrawn,
  letTheListSettle,
  mapTestTimeoutMilliseconds,
  openTheBoardWithTheMap,
} from './map.ts'
import {
  chooseAPlace,
  countGeolocationCalls,
  geolocationCalls,
  nearbyBodies,
  placeBand,
  placeName,
  pointOf,
} from './place.ts'
import { maison, openWithPlaces, placeOpen, plainpalais } from './saved-places.ts'
import { goHomeThroughTheHouse } from './start.ts'

const retry = t('state.action.retry')

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('006 US8 what a failed screen leaves as it was (Review J, I5; 003 FR-010a, 006 FR-033)', () => {
  test('an unsaved place stays in use after À propos failed, and no position is looked for', async ({ page }) => {
    await countGeolocationCalls(page)
    await makeFail(page, aboutScreenPart)
    const bodies = nearbyBodies(page)
    await openTheBoardWithTheMap(page, { shown: true })
    await chooseAPlace(page)
    await expect.poll(() => bodies.length).toBeGreaterThan(1)
    const name = await placeName(page).innerText()
    const point = pointOf(bodies.at(-1))
    const calls = await geolocationCalls(page)

    await openTheFailingAbout(page)
    await page.goBack()
    await expect(placeBand(page)).toBeVisible()
    await expect(placeName(page)).toHaveText(name)
    await expect(rows(page).first()).toBeVisible()
    expect(pointOf(bodies.at(-1))).toEqual(point)
    const after = await geolocationCalls(page)
    expect({ current: after.current, watch: after.watch }).toEqual({ current: calls.current, watch: calls.watch })
  })

  test('« Réessayer » on the board of an unsaved place draws the same place', async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.set(window, 'e2eMended', true)
    })
    await makeFail(page, boardScreenPart)
    await openTheBoardWithTheMap(page, { shown: true })
    await chooseAPlace(page)
    const name = await placeName(page).innerText()
    await breakTheApp(page)
    await page.clock.fastForward(61_000)
    await expect(errorTitle(page)).toBeVisible()

    await mendTheApp(page)
    await page.getByRole('button', { name: retry }).tap()
    await expect(placeName(page)).toHaveText(name)
  })

  test('a line opened around a saved place is drawn again around that place', async ({ page }) => {
    await makeFail(page, lineScreenPart)
    await openWithPlaces(page, [plainpalais, maison])
    await goHomeThroughTheHouse(page)
    await placeOpen(page, maison).tap()
    await expect(rows(page).first()).toBeVisible()
    await tapOutsideTheRowControls(rows(page).first())
    await expect(errorTitle(page)).toBeVisible()

    await mendTheApp(page)
    await page.getByRole('button', { name: retry }).tap()
    await expect(page.locator('.line-place-strip')).toHaveText(t('line.aroundPlace', { name: maison.name }))
    await expect(page.locator('.line-row').first()).toBeVisible()
  })

  test('the map comes back where the rider left it', async ({ page }) => {
    await makeFail(page, aboutScreenPart)
    await openTheBoardWithTheMap(page, { shown: true })
    await letTheListSettle(page)
    await dragTheMap(page, 60, 40)
    await page.clock.fastForward(1000)
    await expectFree(page)
    const ground = await groundAt(page)

    await openTheFailingAbout(page)
    await page.goBack()
    await expectTheMapDrawn(page)
    await waitForFrames(page)
    await expectFree(page)
    const after = await groundAt(page)
    expect(Math.hypot(after.x - ground.x, after.y - ground.y)).toBeLessThan(2)
  })

  test('a widened search stays widened', async ({ page }) => {
    await makeFail(page, aboutScreenPart)
    await serveNearbyBoard(page, NearbyFixture.NoStopNearby)
    await openActivated(page)
    await cardAction(page, t('state.action.widen', { radius: numberText(SearchRadius.Wider) })).tap()
    const widened = t('state.noStopNearby.title', { radius: numberText(SearchRadius.Wider) })
    await expect(cardTitle(page)).toHaveText(widened)

    await openTheFailingAbout(page)
    await page.goBack()
    await expect(cardTitle(page)).toHaveText(widened)
  })
})
