import { t } from '../src/i18n/t.ts'
import { clientStoreKey } from '../src/platform/device-store.ts'
import { expect, test } from './api-fixtures.ts'
import { heardTexts, recordHeard, rows } from './announcements.ts'
import {
  boxOf,
  centreOf,
  expectTheEndAboveTheControl,
  mapCanvas,
  mapControl,
  mapPanel,
  mapTestTimeoutMilliseconds,
  markers,
  openTheBoardWithTheMap,
  overlap,
  riderDot,
  showTheMap,
} from './map.ts'
import {
  aimAway,
  backToMyPosition,
  chooseAPlace,
  chooseTheAimedPoint,
  countGeolocationCalls,
  geolocationCalls,
  isAroundTheRider,
  nearbyBodies,
  pill,
  placeBand,
  placeName,
  pointOf,
  reticle,
  riderPosition,
} from './place.ts'
import { readStoredClientStore, storedText } from './store.ts'
import { applyTextSize } from './text-size.ts'

const designFrame = { width: 412, height: 915 }

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('003 US2 the departures around a chosen place (FR-010, FR-010a, FR-010b, AS-2.1 to AS-2.4, AS-2.6)', () => {
  test('AS-2.1: a point chosen on the map gives the board around it: its point alone is sent, no departure is too late, a pin stands there', async ({
    page,
  }) => {
    const bodies = nearbyBodies(page)
    const { requests } = await openTheBoardWithTheMap(page, { shown: true })
    await expect(page.locator('.walk-gate').first()).toBeVisible()
    const asked = bodies.length

    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()

    const body = bodies.at(-1)
    expect(bodies.length).toBeGreaterThan(asked)
    expect(isAroundTheRider(body)).toBe(false)
    expect(Object.keys(body ?? {}).sort()).toEqual(['hiddenModes', 'latitude', 'longitude', 'maxStops', 'radiusMeters'])
    expect(JSON.stringify(body)).not.toMatch(/Près|Lieu|name/i)
    expect(Math.abs(pointOf(body).latitude - riderPosition.latitude)).toBeLessThan(0.01)
    await expect(page.locator('.walk-gate')).toHaveCount(0)
    await expect(rows(page).first()).toContainText(/\d+\s*m/)
    await expect(markers(page, 'place')).toHaveCount(1)
    await expect(markers(page, 'rider')).toHaveCount(0)
    expect(requests.stopBoxes.length).toBeGreaterThanOrEqual(2)
  })

  test('AS-2.1: the pin stands where the reticle was, and the pill leaves', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await aimAway(page)
    const aimed = centreOf(await boxOf(reticle(page)))
    const canvasBefore = await boxOf(mapCanvas(page))

    await chooseTheAimedPoint(page)

    await expect(pill(page)).toHaveCount(0)
    await expect(reticle(page)).toHaveCount(0)
    const canvas = await boxOf(mapCanvas(page))
    const head = await boxOf(markers(page, 'place'))
    const foot = { x: head.x + head.width / 2, y: head.y + head.height }
    expect(Math.abs(foot.x - canvas.x - (aimed.x - canvasBefore.x))).toBeLessThan(4)
    expect(Math.abs(foot.y - canvas.y - (aimed.y - canvasBefore.y))).toBeLessThan(6)
  })

  test('AS-2.2: the band names the place and says the departures are not around the rider, and a screen reader hears it', async ({
    page,
  }) => {
    await recordHeard(page)
    await openTheBoardWithTheMap(page, { shown: true })

    await chooseAPlace(page)

    await expect(placeName(page)).toContainText(/^Lieu\u00A0: (Lieu choisi|Près de l'arrêt .+)$/)
    await expect(placeName(page)).toContainText("Près de l'arrêt")
    await expect(page.getByRole('heading', { level: 1, name: /^Lieu\s?: Près de l'arrêt / })).toBeVisible()
    await expect(placeBand(page)).toContainText('autour de ce lieu, pas de vous')
    await expect(placeName(page)).toBeFocused()
    const band = await boxOf(placeBand(page))
    const header = await boxOf(page.locator('.board-header'))
    expect(band.y).toBeCloseTo(header.y + header.height, 0)
    await expect
      .poll(async () =>
        (await heardTexts(page)).some((text) => /^Départs autour de «.+», pas autour de vous\./.test(text)),
      )
      .toBe(true)
  })

  test('AS-2.3: « Ma position » drops the place and builds the board around the rider again', async ({ page }) => {
    await recordHeard(page)
    const bodies = nearbyBodies(page)
    await openTheBoardWithTheMap(page, { shown: true })
    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()

    await backToMyPosition(page).tap()

    await expect(placeBand(page)).toHaveCount(0)
    await expect.poll(() => isAroundTheRider(bodies.at(-1))).toBe(true)
    await expect(rows(page).first()).toBeVisible()
    await expect(riderDot(page)).toBeVisible()
    await expect(markers(page, 'place')).toHaveCount(0)
    await expect(page.locator('.walk-gate').first()).toBeVisible()
    expect(await heardTexts(page)).toContain('Départs autour de vous.')
    await expect
      .poll(async () => {
        const canvas = centreOf(await boxOf(mapCanvas(page)))
        const dot = centreOf(await boxOf(riderDot(page)))

        return Math.hypot(dot.x - canvas.x, dot.y - canvas.y)
      })
      .toBeLessThan(3)
  })

  test('AS-2.4: nothing of an unsaved place is stored, and a reload opens around the rider', async ({ page }) => {
    const bodies = nearbyBodies(page)
    await openTheBoardWithTheMap(page, { shown: true })
    const before = await readStoredClientStore(page)

    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()
    const chosen = pointOf(bodies.at(-1))
    await page.clock.fastForward(2000)

    const after = await readStoredClientStore(page)
    const stored = (await storedText(page)) ?? ''
    expect(after).toEqual(before)
    expect(stored).not.toContain(String(chosen.latitude))
    expect(stored).not.toContain(String(chosen.longitude))
    expect(stored).not.toMatch(/Près de l'arrêt|Lieu choisi/)
    expect(
      await page.evaluate(() =>
        Array.from({ length: window.localStorage.length }, (_, at) => window.localStorage.key(at) ?? ''),
      ),
    ).toEqual([clientStoreKey])
    expect(await page.evaluate(() => window.sessionStorage.length)).toBe(0)

    const asked = bodies.length
    await page.reload()
    await expect(rows(page).first()).toBeVisible()
    await expect(placeBand(page)).toHaveCount(0)
    expect(bodies.length).toBeGreaterThan(asked)
    expect(isAroundTheRider(bodies.at(-1))).toBe(true)
  })

  test('AS-2.6: with a place in use the app does not look for the position, and looks again once back', async ({
    page,
  }) => {
    await countGeolocationCalls(page)
    await openTheBoardWithTheMap(page, { shown: true })
    const whileLocated = await geolocationCalls(page)
    expect(whileLocated.watch).toBeGreaterThan(0)

    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()
    await page.clock.fastForward('02:10')
    const withThePlace = await geolocationCalls(page)

    expect(withThePlace.cleared).toBe(whileLocated.cleared + 1)
    expect(withThePlace.current).toBe(whileLocated.current)
    expect(withThePlace.watch).toBe(whileLocated.watch)

    await backToMyPosition(page).tap()
    await expect(rows(page).first()).toBeVisible()
    await expect.poll(async () => (await geolocationCalls(page)).watch).toBe(whileLocated.watch + 1)
  })

  test('SC-003: from the board with the map hidden, the departures around a point come in three actions', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: false })

    await showTheMap(page)
    await aimAway(page)
    await chooseTheAimedPoint(page)

    await expect(rows(page).first()).toBeVisible()
    await expect(placeBand(page)).toBeVisible()
  })

  test('the stored reopen board stays the nearby board, and the kept nearby board stays the one of the rider (FR-010b)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const before = await readStoredClientStore(page)

    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()
    await page.clock.fastForward('01:05')

    const after = await readStoredClientStore(page)
    expect(after.startChoice).toEqual(before.startChoice)
    expect(after.lastBoard?.generatedAt).toBe(before.lastBoard?.generatedAt)
  })

  for (const percent of [100, 130, 200]) {
    test(`the pill never covers the reticle, "back to me" or the attribution at ${String(percent)} % (rule 15)`, async ({
      page,
    }) => {
      await page.setViewportSize(designFrame)
      await openTheBoardWithTheMap(page, { shown: true })
      await aimAway(page, 70, 30)
      await applyTextSize(page, percent)
      await page.clock.fastForward(1000)
      await expect(pill(page)).toBeVisible()
      const shownPill = await boxOf(pill(page))
      const panel = await boxOf(mapPanel(page))

      expect(overlap(shownPill, await boxOf(reticle(page)))).toBe(false)
      expect(overlap(shownPill, await boxOf(page.locator('.map-return')))).toBe(false)
      expect(overlap(shownPill, await boxOf(mapPanel(page).locator('.map-attribution')))).toBe(false)
      expect(overlap(await boxOf(reticle(page)), await boxOf(page.locator('.map-return')))).toBe(false)
      expect(Number(shownPill.height.toFixed(2))).toBeGreaterThanOrEqual(48)
      expect(shownPill.x).toBeGreaterThanOrEqual(panel.x)
      expect(shownPill.x + shownPill.width).toBeLessThanOrEqual(panel.x + panel.width)
      expect(shownPill.y).toBeGreaterThanOrEqual(panel.y)
      await expect(pill(page)).toHaveText(t('map.here'))
      expect(
        await pill(page)
          .locator('.map-pill-text')
          .evaluate((text) => text.scrollWidth <= text.clientWidth + 1),
      ).toBe(true)
    })
  }

  for (const percent of [130, 200]) {
    test(`no point is offered while the map rests on the rider at ${String(percent)} % (rule 15)`, async ({ page }) => {
      await page.setViewportSize(designFrame)
      await openTheBoardWithTheMap(page, { shown: false })
      await applyTextSize(page, percent)

      await showTheMap(page)
      await page.clock.fastForward(1000)

      await expect(riderDot(page)).toBeVisible()
      await expect(pill(page)).toHaveCount(0)
      await expect(reticle(page)).toHaveCount(0)
    })
  }

  test('the pill waits for the map to be 48 px away from the dot, and leaves while the map moves back (rule 15)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await page.clock.fastForward(1000)
    await expect(pill(page)).toHaveCount(0)

    await aimAway(page)
    await page.locator('.map-return').tap()

    await expect(pill(page)).toHaveCount(0)
    await expect(reticle(page)).toHaveCount(0)
  })

  test('the reticle takes the colour of its button, and both arrive with a 180 ms fade (owner, hand test of 2026-12-02)', async ({
    page,
  }, testInfo) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await aimAway(page)
    const arrivalOf = (selector: string) =>
      page.locator(selector).evaluate((element) => {
        const style = getComputedStyle(element)

        return { name: style.animationName, duration: style.animationDuration }
      })

    expect(await arrivalOf('.map-aim-mark .map-candidate')).toEqual({ name: 'map-aim-in', duration: '0.18s' })
    expect(await arrivalOf('.map-pill')).toEqual({ name: 'map-pill-in', duration: '0.18s' })
    const button = await pill(page).evaluate((element) => getComputedStyle(element).backgroundColor)

    expect(
      await page
        .locator('.map-aim-mark .map-candidate-ring')
        .first()
        .evaluate((ring) => getComputedStyle(ring).stroke),
    ).toBe(button)
    expect(button).toBe(testInfo.project.name === 'dark' ? 'rgb(189, 248, 248)' : 'rgb(0, 88, 106)')

    await page.locator('.map-return').tap()

    await expect(reticle(page)).toHaveCount(0)
    await expect(page.locator('.map-aim-mark [data-map-marker="candidate"]')).toHaveCount(0)
    await expect(page.locator('.map-pill')).toHaveClass('map-pill map-pill-away')
  })

  test('with reduced motion the reticle and its button appear at once, and leave at once with nothing kept', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openTheBoardWithTheMap(page, { shown: true })
    await aimAway(page)

    for (const selector of ['.map-aim-mark .map-candidate', '.map-pill']) {
      expect(
        await page.locator(selector).evaluate((element) => getComputedStyle(element).animationName),
        selector,
      ).toBe('none')
    }

    await page.locator('.map-return').tap()

    await expect(reticle(page)).toHaveCount(0)
    await expect(page.locator('.map-aim-mark [data-map-marker="candidate"]')).toHaveCount(0)
    await expect(page.locator('.map-pill')).toHaveClass('map-pill map-pill-away')
    await expect(page.locator('.map-pill')).toBeHidden()
  })

  test('the map control keeps its place and the list still ends above it, once scrolled down, around a place (rule 8, docs/debt.md D73)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const control = await boxOf(mapControl(page))

    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()

    expect(await boxOf(mapControl(page))).toEqual(control)
    await expectTheEndAboveTheControl(page, page.getByTestId('board-scroller'))
  })
})
