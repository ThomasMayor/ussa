import { t } from '../src/i18n/t.ts'
import {
  expect,
  failureAnswer,
  isStopSearch,
  nearbyBoardAsTheServerAnswers,
  nearbyBoardOf,
  NearbyFixture,
  serveStops,
  StopBoardFixture,
  stopSearchOf,
  test,
} from './api-fixtures.ts'
import { headerSearch, heardTexts, recordHeard, rows, searchField, stateTitle } from './announcements.ts'
import { shownLineHeading, tapOutsideTheRowControls } from './line-screen.ts'
import {
  expectTheMapDrawn,
  letTheListSettle,
  mapControl,
  mapPanel,
  mapTestTimeoutMilliseconds,
  markers,
  openTheBoardWithTheMap,
} from './map.ts'
import {
  answerAroundAPlace,
  backToMyPosition,
  chooseAPlace,
  chooseTheAimedPoint,
  isAroundTheRider,
  nearbyBodies,
  openTheLocationDeniedCard,
  pill,
  placeBand,
  pointOf,
  showThePage,
} from './place.ts'
import { goHomeThroughTheHouse, nearbyChoice } from './start.ts'

const chooseOnMap = t('state.action.chooseOnMap')

test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

test.describe('003 US2 a place and the states of the board (AS-2.5, AS-2.7, rules 1, 21, 22 and 23, edge cases)', () => {
  test('AS-2.5: from "location denied", the card shows the map on Geneva without a dot, and a place can be chosen there', async ({
    page,
  }) => {
    const bodies = nearbyBodies(page)
    await openTheLocationDeniedCard(page)
    const action = page.locator('.state-action', { hasText: chooseOnMap })
    await expect(action).toHaveAttribute('aria-hidden', 'true')
    await expect(action).toHaveAttribute('tabindex', '-1')
    await expect(page.getByRole('button', { name: chooseOnMap })).toHaveCount(0)
    expect(bodies).toEqual([])

    await action.tap()
    await expectTheMapDrawn(page)
    await page.clock.fastForward(1000)

    await expect(markers(page, 'rider')).toHaveCount(0)
    await expect(page.locator('.map-return')).toHaveCount(0)
    await expect(pill(page)).toBeVisible()
    await expect(page.locator('.state-action', { hasText: chooseOnMap })).toHaveCount(0)

    await chooseTheAimedPoint(page)

    await expect(rows(page).first()).toBeVisible()
    await expect(markers(page, 'place')).toHaveCount(1)
    expect(Math.abs(pointOf(bodies.at(-1)).latitude - 46.2044)).toBeLessThan(0.01)
    await expect(page.getByRole('heading', { name: t('state.locationDenied.title') })).toHaveCount(0)
  })

  test('AS-2.7: an unsaved place lasts 30 minutes away from the screen, and is dropped after more', async ({
    page,
  }) => {
    await recordHeard(page)
    const bodies = nearbyBodies(page)
    await openTheBoardWithTheMap(page, { shown: true })
    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()

    await showThePage(page, false)
    await page.clock.fastForward('29:00')
    await showThePage(page, true)
    await expect(placeBand(page)).toBeVisible()
    expect(isAroundTheRider(bodies.at(-1))).toBe(false)

    await showThePage(page, false)
    await page.clock.fastForward('31:00')
    await showThePage(page, true)

    await expect(placeBand(page)).toHaveCount(0)
    await expect(page.getByText(t('place.dropped'))).toBeVisible()
    await expect.poll(() => isAroundTheRider(bodies.at(-1))).toBe(true)
    await expect(rows(page).first()).toBeVisible()
    expect(await heardTexts(page)).toContain('Lieu choisi abandonné. Départs autour de vous.')
  })

  test('the stop search is sorted from the place in use, not from the rider (edge case)', async ({ page }) => {
    const bodies = nearbyBodies(page)
    await openTheBoardWithTheMap(page, { shown: true })
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: false })
    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()
    const place = pointOf(bodies.at(-1))
    const searched = page.waitForRequest(isStopSearch)

    await headerSearch(page).tap()
    await searchField(page).fill('plain')

    expect(stopSearchOf(await searched)?.position).toEqual(place)
  })

  test('a place with no stop around says so under its band, never « autour de vous », and widens around itself (rule 22)', async ({
    page,
  }) => {
    const bodies = nearbyBodies(page)
    await openTheBoardWithTheMap(page, { shown: true })
    const empty = await nearbyBoardOf(NearbyFixture.NoStopNearby)
    await answerAroundAPlace(page, (route) => route.fulfill({ json: nearbyBoardAsTheServerAnswers(route, empty) }))

    await chooseAPlace(page)

    await expect(stateTitle(page, 2, 'Aucun arrêt à moins de 300 m')).toBeVisible()
    await expect(placeBand(page)).toBeVisible()
    await expect(page.locator('main')).not.toContainText('autour de vous')
    await expect(mapControl(page)).toBeVisible()
    await letTheListSettle(page)

    await page.getByRole('button', { name: /Élargir à 600/ }).tap()
    await expect.poll(() => bodies.at(-1)?.radiusMeters).toBe(600)
    expect(isAroundTheRider(bodies.at(-1))).toBe(false)
  })

  test('a place with no departure in the hour says « autour de ce lieu » (rule 22)', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const board = await nearbyBoardOf(NearbyFixture.CornavinBelAir)
    await answerAroundAPlace(page, (route) =>
      route.fulfill({ json: nearbyBoardAsTheServerAnswers(route, { ...board, departures: [] }) }),
    )

    await chooseAPlace(page)

    await expect(stateTitle(page, 2, "Aucun départ dans l'heure autour de ce lieu")).toBeVisible()
    await expect(page.locator('main')).not.toContainText('autour de vous')
  })

  test('while the board of a new place loads, and when it fails, no row of the rider is shown under its name (rule 1)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    const { promise: held, resolve: release } = Promise.withResolvers<undefined>()
    await answerAroundAPlace(page, async (route) => {
      await held
      await failureAnswer({ status: 500, body: { error: { code: 'Internal', message: 'Failed' } } })(route)
    })

    await chooseAPlace(page)

    await expect(page.getByRole('heading', { name: t('state.loading.title') })).toBeVisible()
    await expect(rows(page)).toHaveCount(0)
    await expect(placeBand(page)).toBeVisible()

    release(undefined)
    await expect(page.getByRole('heading', { name: t('state.serverError.title') })).toBeVisible()
    await expect(rows(page)).toHaveCount(0)
    await expect(placeBand(page)).toBeVisible()
  })

  test('the line screen opened from a board around a place says so, and judges no departure (rule 21)', async ({
    page,
  }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()
    const name = (await placeBand(page).getByRole('heading').innerText()).replace(/^Lieu\s?:\s*/, '')

    await tapOutsideTheRowControls(rows(page).first())

    await expect(shownLineHeading(page)).toBeVisible()
    await expect(page.locator('.line-place-strip')).toHaveText(t('line.aroundPlace', { name }))
    await expect(page.locator('.walk-gate')).toHaveCount(0)

    await page.goBack()
    await expect(placeBand(page)).toBeVisible()
    await expect(mapPanel(page)).toBeVisible()
  })

  test('a place dropped while its line screen is shown is told there, then on the board until the next tap (AS-2.7)', async ({
    page,
  }) => {
    await recordHeard(page)
    const bodies = nearbyBodies(page)
    await openTheBoardWithTheMap(page, { shown: true })
    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()
    await tapOutsideTheRowControls(rows(page).first())
    await expect(shownLineHeading(page)).toBeVisible()

    await showThePage(page, false)
    await page.clock.fastForward('31:00')
    await showThePage(page, true)

    await expect(page.locator('.line-place-strip')).toHaveText(t('place.dropped'))
    await expect.poll(() => heardTexts(page)).toContain('Lieu choisi abandonné. Départs autour de vous.')
    await expect.poll(() => isAroundTheRider(bodies.at(-1))).toBe(true)

    await page.goBack()
    await expect(rows(page).first()).toBeVisible()
    await expect(placeBand(page)).toHaveCount(0)
    await expect(page.getByText(t('place.dropped'))).toBeVisible()

    await page.getByText(t('place.dropped')).tap()
    await expect(page.getByText(t('place.dropped'))).toHaveCount(0)
  })

  test("« Arrêts autour de moi » on Page d'accueil drops the place (FR-010a)", async ({ page }) => {
    const bodies = nearbyBodies(page)
    await openTheBoardWithTheMap(page, { shown: true })
    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()

    await goHomeThroughTheHouse(page)
    await nearbyChoice(page).tap()

    await expect(rows(page).first()).toBeVisible()
    await expect(placeBand(page)).toHaveCount(0)
    await expect.poll(() => isAroundTheRider(bodies.at(-1))).toBe(true)
  })

  test('the place stays in use across another screen, until the rider leaves it (FR-010a)', async ({ page }) => {
    await openTheBoardWithTheMap(page, { shown: true })
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: false })
    await chooseAPlace(page)
    await expect(rows(page).first()).toBeVisible()

    await headerSearch(page).tap()
    await expect(searchField(page)).toBeVisible()
    await page.goBack()
    await expect(placeBand(page)).toBeVisible()
    await expect(rows(page).first()).toBeVisible()

    await backToMyPosition(page).tap()
    await expect(placeBand(page)).toHaveCount(0)
  })
})
