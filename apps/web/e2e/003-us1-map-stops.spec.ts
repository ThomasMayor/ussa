import { isServedOnlyByHiddenModes, type KnownTransportMode, TransportMode } from '@nearby-departures/core'
import { findMapStops } from '../../server/src/stop-index/map-stops.ts'
import { t } from '../src/i18n/t.ts'
import { expect, test } from './api-fixtures.ts'
import { rows } from './announcements.ts'
import { menuControl } from './header.ts'
import {
  belAirId,
  boxOf,
  centreOf,
  dragTheMap,
  drawnStopIds,
  expectTheMapDrawn,
  mapCanvas,
  mapPanel,
  markers,
  openTheBoardWithTheMap,
  mapTestTimeoutMilliseconds,
  riderDot,
  stopMarkers,
  tapAt,
  zoomOutBelowStreetLevel,
} from './map.ts'
import { MapStopsFixture, mapStopsOf } from './map-fixtures.ts'

async function everyMapStop() {
  const stops = [...(await mapStopsOf(MapStopsFixture.BelAir)), ...(await mapStopsOf(MapStopsFixture.Cornavin))]

  return stops.filter((stop, at) => stops.findIndex(({ id }) => id === stop.id) === at)
}

async function stopsOfTheBoxes(boxes: Parameters<typeof findMapStops>[1][]) {
  const stops = await everyMapStop()
  const platformsByStopId = new Map(stops.map(({ id, platforms }) => [id, platforms]))
  const box = boxes.at(-1)

  return box === undefined ? [] : findMapStops({ stops, platformsByStopId }, box)
}

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('003 US1 the stops on the map (FR-005, AS-1.3, AS-1.4, design evaluation rules 10 to 13)', () => {
  test('AS-1.3: every stop of the area is drawn, a platform as its letter, tight platforms as one icon, with the box alone asked', async ({
    page,
  }) => {
    const { requests } = await openTheBoardWithTheMap(page, { shown: true })
    await expect(stopMarkers(page, belAirId).first()).toBeVisible()
    const expected = (await stopsOfTheBoxes(requests.stopBoxes)).map(({ id }) => id).sort()

    expect(requests.stopBoxes).toHaveLength(1)
    expect(expected.length).toBeGreaterThan(5)
    expect(await drawnStopIds(page)).toEqual(expected)
    expect((await stopMarkers(page, belAirId).allTextContents()).sort()).toEqual([
      'A',
      'B',
      'C',
      'D',
      'E',
      'F',
      'G',
      'Z',
    ])
    expect(await markers(page, 'stacked-stop').count()).toBeGreaterThan(0)
    await expect(markers(page, 'stacked-stop').first().locator('svg')).toBeVisible()
  })

  test('a stop is drawn in navy blue with a cream letter and a cream ring, in both themes (owner, hand test of 2026-12-02)', async ({
    page,
  }, testInfo) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const look = await stopMarkers(page, belAirId)
      .first()
      .evaluate((square) => {
        const style = getComputedStyle(square)

        return { background: style.backgroundColor, letter: style.color, ring: style.boxShadow }
      })
    const dark = testInfo.project.name === 'dark'
    const cream = dark ? 'rgb(246, 241, 231)' : 'rgb(251, 246, 236)'

    expect(look.background).toBe(dark ? 'rgb(29, 63, 143)' : 'rgb(16, 48, 107)')
    expect(look.letter).toBe(cream)
    expect(look.ring).toContain(cream)
  })

  test('AS-1.3: moving the map draws the stops of the new area, and a view already seen asks for nothing', async ({
    page,
  }) => {
    const { requests } = await openTheBoardWithTheMap(page, { shown: true })
    await expect(stopMarkers(page, belAirId).first()).toBeVisible()
    const first = requests.stopBoxes[0]

    await dragTheMap(page, 0, 280)
    await dragTheMap(page, 0, 280)
    await dragTheMap(page, 0, 280)

    await expect.poll(() => requests.stopBoxes.length).toBeGreaterThan(1)
    expect(requests.stopBoxes.at(-1)).not.toEqual(first)
    await expect(async () => {
      expect(await drawnStopIds(page)).toEqual((await stopsOfTheBoxes(requests.stopBoxes)).map(({ id }) => id).sort())
    }).toPass()
    await page.waitForTimeout(700)
    const asked = requests.stopBoxes.length

    await page.locator('.map-return').tap()
    await expect(stopMarkers(page, belAirId).first()).toBeVisible()
    await page.waitForTimeout(700)
    expect(requests.stopBoxes).toHaveLength(asked)
  })

  test('the map follows the hidden modes: a stop served only by them is not drawn (FR-005, 001 FR-014b)', async ({
    page,
  }) => {
    const hidden: KnownTransportMode[] = [TransportMode.Bus]
    const { requests } = await openTheBoardWithTheMap(page, {
      shown: true,
      store: {
        shownModes: [TransportMode.Tram, TransportMode.Train, TransportMode.Boat, TransportMode.CableTransport],
      },
    })
    await expect(stopMarkers(page, belAirId).first()).toBeVisible()
    const inTheBox = await stopsOfTheBoxes(requests.stopBoxes)
    const shown = inTheBox.filter((stop) => !isServedOnlyByHiddenModes(stop, hidden)).map(({ id }) => id)

    expect(shown.length).toBeLessThan(inTheBox.length)
    expect(shown.length).toBeGreaterThan(0)
    expect(await drawnStopIds(page)).toEqual(shown.sort())
  })

  test('below street level no stop is drawn and the map says to zoom in', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await expect(stopMarkers(page, belAirId).first()).toBeVisible()

    await zoomOutBelowStreetLevel(page, page.getByText(t('map.zoomHint')))

    await expect(markers(page, 'platform')).toHaveCount(0)
    await expect(riderDot(page)).toBeVisible()
  })

  test('AS-1.4: a tap on a platform opens its stop board, and back shows the map where it was (rule 13)', async ({
    page,
  }) => {
    await page.route('**/v1/stops/*/departures*', (route) =>
      route.fulfill({ status: 503, json: { error: { code: 'ProviderUnavailable', message: 'Unavailable' } } }),
    )
    await openTheBoardWithTheMap(page, { shown: true })
    await expect(stopMarkers(page, belAirId).first()).toBeVisible()
    await dragTheMap(page, 60, 40)
    await expect
      .poll(async () => centreOf(await boxOf(riderDot(page))).x - centreOf(await boxOf(mapCanvas(page))).x)
      .toBeGreaterThan(40)
    const dot = centreOf(await boxOf(riderDot(page)))

    await tapAt(page, stopMarkers(page, belAirId).filter({ hasText: 'A' }))

    await expect(page.getByRole('heading', { level: 1, name: 'Bel-Air' })).toBeVisible()
    await expect(mapPanel(page)).toHaveCount(0)

    await page.goBack()

    await expect(rows(page).first()).toBeVisible()
    await expectTheMapDrawn(page)
    const back = centreOf(await boxOf(riderDot(page)))
    expect(Math.hypot(back.x - dot.x, back.y - dot.y)).toBeLessThan(3)
  })

  test('a double tap on a stop zooms the map and opens nothing (rule 13)', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const letter = stopMarkers(page, belAirId).filter({ hasText: 'A' })
    await expect(letter).toBeVisible()
    const lettersBefore = await markers(page, 'platform').count()
    const { x, y } = centreOf(await boxOf(letter))
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))

    await page.touchscreen.tap(x, y)
    await page.clock.runFor(120)
    await page.touchscreen.tap(x, y)
    await page.clock.runFor(2000)
    await page.clock.resume()

    await expect.poll(() => markers(page, 'platform').count()).toBeGreaterThan(lettersBefore)
    await expect(mapPanel(page)).toBeVisible()
    await expect(rows(page).first()).toBeVisible()
  })

  test('a second tap that comes late, once the stop board is open, is not delivered to that board (rule 13)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const letter = stopMarkers(page, belAirId).filter({ hasText: 'A' })
    await expect(letter).toBeVisible()
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))

    await tapAt(page, letter)
    await page.clock.runFor(310)
    await expect(page.getByRole('heading', { level: 1, name: 'Bel-Air' })).toBeVisible()

    await tapAt(page, menuControl(page))
    await page.clock.runFor(150)
    await expect(menuControl(page)).toHaveAttribute('aria-expanded', 'false')

    await page.clock.runFor(100)
    await tapAt(page, menuControl(page))
    await expect(menuControl(page)).toHaveAttribute('aria-expanded', 'true')
  })

  test('a drag that starts on a stop moves the map and opens nothing (rule 13)', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const letter = stopMarkers(page, belAirId).filter({ hasText: 'A' })
    await expect(letter).toBeVisible()
    const start = centreOf(await boxOf(letter))
    const cdp = await page.context().newCDPSession(page)

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    for (let step = 1; step <= 8; step += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: start.x + step * 10, y: start.y }],
      })
    }

    await new Promise((resolve) => setTimeout(resolve, 150))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

    await expect.poll(async () => centreOf(await boxOf(letter)).x).toBeGreaterThan(start.x + 60)
    await page.clock.fastForward(1000)
    await expect(mapPanel(page)).toBeVisible()
    await expect(rows(page).first()).toBeVisible()
  })

  test('a stop shows its pressed state at once, before its board opens', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const letter = stopMarkers(page, belAirId).filter({ hasText: 'B' })
    await expect(letter).toBeVisible()
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))

    await tapAt(page, letter)

    await expect(letter).toContainClass('map-marker-pressed')
    await expect(mapPanel(page)).toBeVisible()
    await page.clock.runFor(350)
    await expect(page.getByRole('heading', { level: 1, name: 'Bel-Air' })).toBeVisible()
  })
})
