import type { Departure } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { rowKeyAttribute } from '../src/board/row-key.ts'
import { t } from '../src/i18n/t.ts'
import {
  answerWithBoardOfAge,
  headerSearch,
  refreshOnce,
  rows,
  searchField,
  searchResults,
  waitForFrames,
} from './announcements.ts'
import { activationField } from './activation.ts'
import { expect, NearbyFixture, nearbyBoardOf, test } from './api-fixtures.ts'
import { feedPositions } from './fed-positions.ts'
import { circleWidth, distanceFromTheCentre, expectFree, groundAt, lamp, offsetFromTheCentre } from './follow.ts'
import {
  departuresScroller,
  phoneInLandscape,
  phoneInPortrait,
  type ScreenSize,
  shownRows,
  tabletInLandscape,
} from './landscape.ts'
import { menuPanel, openTheMenu } from './header.ts'
import { holdTheTime } from './large-text-screens.ts'
import { openTheMeyrinLine, shownLineHeading, tapOutsideTheRowControls } from './line-screen.ts'
import {
  belAirId,
  boxOf,
  dragTheMap,
  letTheListSettle,
  mapCanvas,
  mapControl,
  mapTestTimeoutMilliseconds,
  openTheBoardWithTheMap,
  stopMarkers,
} from './map.ts'
import { nearbyBodies, riderPosition } from './place.ts'
import { maison, openWithPlaces, plainpalais, renameControl, renameField } from './saved-places.ts'
import { goHomeThroughTheHouse, morningFavourites, openWithFavourites, startEditing } from './start.ts'
import { setTextSize } from './text-size.ts'
import { alsoOnWebkit } from './webkit-tags.ts'

const rotations = 20
const delayMilliseconds = 25 * 60_000

async function markThePage(page: Page): Promise<() => Promise<boolean>> {
  await page.evaluate(() => {
    Reflect.set(window, 'e2eSamePage', true)
  })

  return () => page.evaluate(() => Reflect.get(window, 'e2eSamePage') === true)
}

async function turn(page: Page, size: ScreenSize): Promise<void> {
  await page.setViewportSize(size)
  await waitForFrames(page)
}

async function scrollTheDepartures(page: Page, pixels: number): Promise<number> {
  await departuresScroller(page).evaluate((scroller, top) => {
    scroller.scrollTop = top
  }, pixels)
  await waitForFrames(page)

  return scrollOf(page)
}

function scrollOf(page: Page): Promise<number> {
  return departuresScroller(page).evaluate((scroller) => scroller.scrollTop)
}

async function firstShownKey(page: Page): Promise<string> {
  return (await shownRows(page))[0]?.key ?? ''
}

function rowOf(page: Page, key: string): Locator {
  return page.locator(`[${rowKeyAttribute}="${key}"]`)
}

async function lineOf(page: Page, key: string): Promise<string> {
  return (await rowOf(page, key).locator('.line-badge').first().innerText()).trim()
}

async function delayTheLine(page: Page, lineCode: string): Promise<void> {
  const board = await nearbyBoardOf(NearbyFixture.CornavinBelAir)
  const delayed = (departure: Departure): Departure => {
    const estimatedAt = new Date(Date.parse(departure.estimatedAt ?? departure.timetabledAt) + delayMilliseconds)

    return departure.lineCode === lineCode ? { ...departure, estimatedAt: estimatedAt.toISOString() } : departure
  }

  const answer = answerWithBoardOfAge(page, { ...board, departures: board.departures.map(delayed) }, 0)
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/nearby', answer)
  await refreshOnce(page, '01:01')
}

async function expectTheRotationsToKeepTheRow(page: Page): Promise<void> {
  await holdTheTime(page)
  const isSamePage = await markThePage(page)
  const bodies = nearbyBodies(page)
  const scrolled = await scrollTheDepartures(page, 487)
  const first = await firstShownKey(page)
  expect(scrolled).toBe(487)
  expect(first).not.toBe('')

  for (let rotation = 1; rotation <= rotations; rotation += 1) {
    const toLandscape = rotation % 2 === 1
    await turn(page, toLandscape ? phoneInLandscape : phoneInPortrait)
    expect((await shownRows(page)).map(({ key }) => key)).toContain(first)

    if (!toLandscape) {
      expect(Math.abs((await scrollOf(page)) - scrolled)).toBeLessThanOrEqual(1)
      expect(await firstShownKey(page)).toBe(first)
    }
  }

  expect(await isSamePage()).toBe(true)
  expect(bodies).toEqual([])
}

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('006 US6 twenty rotations lose nothing (FR-039, AS-6.3, AS-6.4, SC-009)', () => {
  test(
    'the board keeps its first visible departure, and its scroll back in portrait, with no reload and no request',
    { tag: alsoOnWebkit },
    async ({ page }) => {
      await page.setViewportSize(phoneInPortrait)
      await openTheBoardWithTheMap(page, { shown: false })
      await expectTheRotationsToKeepTheRow(page)
    },
  )

  test('so does the board with its map beside it, then above it', async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await openTheBoardWithTheMap(page, { shown: true })
    await expectTheRotationsToKeepTheRow(page)
  })

  test('so does the board of a line', { tag: alsoOnWebkit }, async ({ page }) => {
    await page.setViewportSize({ ...phoneInPortrait, height: 400 })
    await openTheMeyrinLine(page)
    const scrolled = await scrollTheDepartures(page, 1200)
    expect(scrolled).toBe(1200)
    const first = await firstShownKey(page)

    for (let rotation = 0; rotation < 3; rotation += 1) {
      await turn(page, phoneInLandscape)
      expect((await shownRows(page)).map(({ key }) => key)).toContain(first)
      await turn(page, { ...phoneInPortrait, height: 400 })
      expect(Math.abs((await scrollOf(page)) - scrolled)).toBeLessThanOrEqual(1)
    }
  })

  test('back from a line opened in portrait and left in landscape, the board shows the same departure first', async ({
    page,
  }) => {
    await page.setViewportSize(phoneInPortrait)
    await openTheBoardWithTheMap(page, { shown: false })
    await holdTheTime(page)
    await scrollTheDepartures(page, 487)
    const { key: first } = (await shownRows(page))[0] ?? { key: '' }
    await tapOutsideTheRowControls(rows(page).nth(9))
    await expect(shownLineHeading(page)).toBeVisible()

    await turn(page, phoneInLandscape)
    await page.goBack()
    await expect(rows(page).first()).toBeAttached()
    await waitForFrames(page)
    expect((await shownRows(page)).slice(0, 2).map(({ key }) => key)).toContain(first)
  })

  test('a departure that moves in the list never takes the list with it', async ({ page }) => {
    const lower = { ...phoneInPortrait, height: 860 }
    await page.setViewportSize(phoneInPortrait)
    await openTheBoardWithTheMap(page, { shown: false })
    await scrollTheDepartures(page, 487)
    const first = await firstShownKey(page)
    await turn(page, lower)
    await delayTheLine(page, await lineOf(page, first))
    await expect.poll(() => firstShownKey(page)).not.toBe(first)
    const scrolled = await scrollOf(page)

    await turn(page, phoneInPortrait)
    expect(await scrollOf(page)).toBe(scrolled)
    await turn(page, lower)
    expect(await scrollOf(page)).toBe(scrolled)
  })

  test('back from a line in landscape with the map shown, the list is where it was, even when a departure moved', async ({
    page,
  }) => {
    await page.setViewportSize(phoneInLandscape)
    await openTheBoardWithTheMap(page, { shown: true })
    const scrolled = await scrollTheDepartures(page, 487)
    const [first, ...others] = (await shownRows(page)).map(({ key }) => key)
    const line = await lineOf(page, first ?? '')
    const lines = await Promise.all(others.map(async (key) => ({ key, line: await lineOf(page, key) })))
    const opened = lines.find((other) => other.line !== line)?.key ?? ''
    await tapOutsideTheRowControls(rowOf(page, opened))
    await expect(shownLineHeading(page)).toBeVisible()
    await delayTheLine(page, line)

    await page.goBack()
    await expect(rows(page).first()).toBeAttached()
    await waitForFrames(page)
    expect(await firstShownKey(page)).not.toBe(first)
    expect(await scrollOf(page)).toBe(scrolled)
  })

  test('a scroll made in landscape is the one that counts afterwards', async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await openTheBoardWithTheMap(page, { shown: false })
    await scrollTheDepartures(page, 300)
    await turn(page, phoneInLandscape)
    await scrollTheDepartures(page, 500)
    const first = await firstShownKey(page)

    await turn(page, phoneInPortrait)
    expect((await shownRows(page)).map(({ key }) => key)).toContain(first)
  })

  test('open panels stay open', async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await openTheBoardWithTheMap(page, { shown: false })
    await rows(page).first().locator('.line-badge-button').tap()
    await expect(page.locator('.line-actions')).toHaveCount(1)

    await turn(page, phoneInLandscape)
    await expect(page.locator('.line-actions')).toHaveCount(1)
  })

  test('the menu stays open, and gives way to the same board', async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await openTheBoardWithTheMap(page, { shown: true })
    await openTheMenu(page)
    await turn(page, phoneInLandscape)
    await expect(menuPanel(page)).toBeVisible()
    await turn(page, phoneInPortrait)
    await expect(menuPanel(page)).toBeVisible()

    await page.goBack()
    await expect(menuPanel(page)).toBeHidden()
    await expect(rows(page).first()).toBeVisible()
  })

  test('the text typed to activate the app stays', { tag: alsoOnWebkit }, async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await page.goto('/')
    await activationField(page).fill('not yet a whole link')

    for (const size of [phoneInLandscape, phoneInPortrait]) {
      await turn(page, size)
      await expect(activationField(page)).toHaveValue('not yet a whole link')
    }
  })

  test('the new name typed for a place stays, with the focus', async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await openWithPlaces(page, [plainpalais, maison])
    await goHomeThroughTheHouse(page)
    await startEditing(page)
    await renameControl(page, 'Maison').tap()
    await renameField(page).fill('Chez m')

    for (const size of [phoneInLandscape, phoneInPortrait]) {
      await turn(page, size)
      await expect(renameField(page)).toHaveValue('Chez m')
      await expect(renameField(page)).toBeFocused()
    }
  })

  test('the map keeps its centre, its zoom and its follow state, on and off', async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await feedPositions(page, { ...riderPosition, accuracy: 150 })
    const { requests } = await openTheBoardWithTheMap(page, { shown: true })
    await expect(stopMarkers(page, belAirId).first()).toBeVisible()
    const bodies = nearbyBodies(page)
    const zoom = await circleWidth(page)

    for (let rotation = 1; rotation <= rotations; rotation += 1) {
      await turn(page, rotation % 2 === 1 ? phoneInLandscape : phoneInPortrait)
      await expect.poll(() => distanceFromTheCentre(page)).toBeLessThan(2)
      expect(await circleWidth(page)).toBeCloseTo(zoom, 0)
      await expect(lamp(page)).toBeVisible()
    }

    await letTheListSettle(page)
    await dragTheMap(page, 70, 40)
    await page.clock.fastForward(1000)
    await expectFree(page)
    const offset = await offsetFromTheCentre(page)

    for (let rotation = 1; rotation <= rotations; rotation += 1) {
      await turn(page, rotation % 2 === 1 ? tabletInLandscape : phoneInPortrait)
      await expect
        .poll(async () => {
          const { x, y } = await offsetFromTheCentre(page)

          return Math.hypot(x - offset.x, y - offset.y)
        })
        .toBeLessThan(3)
      expect(await circleWidth(page)).toBeCloseTo(zoom, 0)
      await expectFree(page)
    }

    expect(bodies).toEqual([])
    expect(new Set(requests.tiles).size).toBe(requests.tiles.length)
  })

  test('a map without room is hidden, not removed: it asks for nothing meanwhile and comes back as it was', async ({
    page,
  }) => {
    await page.setViewportSize(phoneInPortrait)
    const { requests } = await openTheBoardWithTheMap(page, { shown: true })
    await expect(stopMarkers(page, belAirId).first()).toBeVisible()
    await dragTheMap(page, 60, 40)
    await page.clock.fastForward(1000)
    await mapCanvas(page).evaluate((canvas) => {
      Reflect.set(canvas, 'e2eSameMap', true)
    })
    const shown = { ground: await groundAt(page), map: await boxOf(mapCanvas(page)) }
    const asked = { tiles: requests.tiles.length, boxes: requests.stopBoxes.length }

    await setTextSize(page, 200)
    await turn(page, phoneInLandscape)
    await expect(mapCanvas(page)).toBeHidden()
    await page.clock.fastForward(70_000)
    await waitForFrames(page)
    expect({ tiles: requests.tiles.length, boxes: requests.stopBoxes.length }).toEqual(asked)

    await setTextSize(page, 100)
    await turn(page, phoneInPortrait)
    await expect(mapCanvas(page)).toBeVisible()
    expect(await mapCanvas(page).evaluate((canvas) => Reflect.get(canvas, 'e2eSameMap') === true)).toBe(true)
    await expect.poll(() => boxOf(mapCanvas(page))).toEqual(shown.map)
    const ground = await groundAt(page)
    expect(Math.hypot(ground.x - shown.ground.x, ground.y - shown.ground.y)).toBeLessThan(2)
    await expectFree(page)
    expect(requests.tiles).toHaveLength(asked.tiles)
  })

  test('a map without room asks for none of its missing pieces until it has room again', async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await openTheBoardWithTheMap(page, { shown: false })
    const missing: string[] = []
    await page.route('**/v1/map/tiles/14/8471/5815', async (route) => {
      missing.push(route.request().url())
      await route.fulfill({ status: 503, json: { error: { code: 'MapUnavailable', message: 'Unavailable' } } })
    })
    await mapControl(page).tap()
    await expect.poll(() => missing.length).toBeGreaterThan(0)
    await page.clock.fastForward(4000)
    await expect(page.getByText(t('map.incomplete'))).toBeVisible()

    await setTextSize(page, 200)
    await turn(page, phoneInLandscape)
    await expect(mapCanvas(page)).toBeHidden()
    const asked = missing.length
    await page.clock.fastForward(90_000)
    await page.clock.fastForward(90_000)
    await waitForFrames(page)
    expect(missing).toHaveLength(asked)

    await setTextSize(page, 100)
    await turn(page, phoneInPortrait)
    await expect(mapCanvas(page)).toBeVisible()
    await page.clock.fastForward(90_000)
    await expect.poll(() => missing.length).toBeGreaterThan(asked)
  })

  test('the search keeps the text typed, its results and its screen', { tag: alsoOnWebkit }, async ({ page }) => {
    await page.setViewportSize(phoneInPortrait)
    await openWithFavourites(page, morningFavourites)
    await headerSearch(page).tap()
    await searchField(page).fill('vernier')
    await expect(searchResults(page).first()).toBeVisible()
    const isSamePage = await markThePage(page)
    const bodies = nearbyBodies(page)
    const results = await searchResults(page).allInnerTexts()

    for (let rotation = 1; rotation <= rotations; rotation += 1) {
      await turn(page, rotation % 2 === 1 ? phoneInLandscape : phoneInPortrait)
      await expect(searchField(page)).toHaveValue('vernier')
      await expect(searchField(page)).toHaveAccessibleName(t('search.placeholder'))
      expect(await searchResults(page).allInnerTexts()).toEqual(results)
    }

    expect(await isSamePage()).toBe(true)
    expect(bodies).toEqual([])
  })
})
