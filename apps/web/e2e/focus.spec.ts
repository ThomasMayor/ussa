import { TransportMode } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { numberText } from '../src/i18n/number.ts'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  failNearbyRequestsWithNetworkError,
  failNearbyRequestsWithStatus,
  failureAnswer,
  NearbyFixture,
  networkFailureAnswer,
  openActivated,
  serveNearbyBoard,
  serveNearbyBoards,
  test,
} from './api-fixtures.ts'
import {
  boardAnswerOfAge,
  cardAction,
  controlGeolocation,
  delayGeolocation,
  delayNearbyBoard,
  departures,
  emptyBoardAnswer,
  giveAFix,
  headerSearch,
  heard,
  heardSince,
  heardTexts,
  holdNearbyRequests,
  lastHeard,
  loadingTitle,
  modeToggle,
  recordHeard,
  rows,
  serveBoardAgain,
  serveEmptyBoard,
  serveFreshBoard,
  showAllModes,
  stateTitle,
  tapShowAllModesWhileTheAnswerIsHeld,
  updatedNow,
  refreshOnce,
  waitForFrames,
} from './announcements.ts'
import { backFromSettings, backFromSettingsOnceAnswered, hideModes, menuControl, openSettings } from './header.ts'

test.describe('AS-4.8 first open and the board (handoff §2)', () => {
  test('says locating, then loading, then the fresh board, without moving the focus', async ({ page }) => {
    await recordHeard(page)
    await delayGeolocation(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await delayNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    await expect(rows(page).first()).toBeVisible()
    await expect.poll(() => heardTexts(page)).toEqual([announce(t('state.locating.title')), loadingTitle, updatedNow])
    expect(new Set((await heard(page)).map(({ focus }) => focus))).toEqual(new Set(['body']))
  })

  test('says a new reason of the board once: the server failing, then fresh data again', async ({ page }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    await failNearbyRequestsWithNetworkError(page)
    await page.clock.fastForward('01:01')
    await expect.poll(() => lastHeard(page)).toBe(announce(t('board.banner.serverUnreachableRecent')))
    await refreshOnce(page, '01:00')
    await expect(page.locator('.status-banner')).toHaveText(
      t('board.banner.serverUnreachable', { age: t('age.minutes', { n: 2 }) }),
    )
    expect((await heardTexts(page)).filter((text) => text.startsWith('Serveur injoignable'))).toHaveLength(1)

    await serveFreshBoard(page, NearbyFixture.BelAir)
    await page.clock.fastForward('01:00')
    await expect(page.locator('.status-banner')).toHaveCount(0)
    await expect.poll(() => lastHeard(page)).toBe(updatedNow)
  })

  test('says once that the board turned stale', async ({ page }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    await page.clock.fastForward('02:01')
    await expect(page.locator('.status-banner')).toHaveText(t('board.banner.stale'))
    await expect.poll(() => lastHeard(page)).toBe(announce(t('board.banner.stale')))
    await refreshOnce(page, '01:00')

    expect((await heardTexts(page)).filter((text) => text === announce(t('board.banner.stale')))).toHaveLength(1)
  })

  test('the quota automatic retry stays silent while the time it gives stays the same', async ({ page }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    const inTwentyMinutes = (await page.evaluate(() => Date.now())) + 20 * 60_000
    const quotaEndsAt = Math.floor(inTwentyMinutes / 60_000) * 60_000 + 30_000
    let retries = 0

    await page.unroute('**/v1/nearby')
    await page.route('**/v1/nearby', async (route) => {
      retries += 1
      const requestedAt = await page.evaluate(() => Date.now())
      const retryAfterSeconds = Math.round((quotaEndsAt - requestedAt) / 1000)
      await route.fulfill({
        status: 429,
        json: { error: { code: 'QuotaReached', message: 'Quota reached', retryAfterSeconds } },
      })
    })
    for (let step = 0; step < 6 && retries < 3; step += 1) {
      await page.clock.runFor('01:01')
    }

    await expect(page.locator('.status-banner')).toBeVisible()

    await expect.poll(() => lastHeard(page)).toMatch(/^Quota atteint\. Disponible à nouveau vers/)
    expect(retries).toBeGreaterThanOrEqual(3)
    expect((await heardTexts(page)).filter((text) => text.startsWith('Quota atteint'))).toHaveLength(1)
  })
})

test.describe('AS-4.8 automatic swaps between the board and a state card (Round 3)', () => {
  test.beforeEach(async ({ page }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
  })

  test('from the list: the focus goes to the state title, which nothing repeats, and back to the list', async ({
    page,
  }) => {
    await departures(page).focus()
    await serveEmptyBoard(page)
    await page.clock.fastForward('01:01')

    const title = stateTitle(page, 1, t('state.emptyBoard.title'))
    await expect(title).toBeFocused()
    await waitForFrames(page)
    expect(await heardTexts(page)).not.toContain(announce(t('state.emptyBoard.title')))

    await serveFreshBoard(page, NearbyFixture.BelAir)
    await page.clock.fastForward('01:00')
    await expect(departures(page)).toBeFocused()
    await expect.poll(() => heard(page)).toContainEqual({ text: updatedNow, focus: `ul:${t('board.departures')}` })
  })

  test('from a view-switch segment, which the card removes: the focus goes to the state title', async ({ page }) => {
    await page.getByRole('button', { name: t('board.view.byStop') }).focus()
    await serveEmptyBoard(page)
    await page.clock.fastForward('01:01')

    await expect(stateTitle(page, 1, t('state.emptyBoard.title'))).toBeFocused()
    await expect(page.getByRole('group', { name: t('board.view') })).toHaveCount(0)
  })

  test('from the header search, which a card offering "Rechercher un arrêt" removes: the focus goes to the state title, which nothing repeats', async ({
    page,
  }) => {
    await headerSearch(page).focus()
    await serveBoardAgain(page, NearbyFixture.NoStopNearby)
    await page.clock.fastForward('01:01')

    const noStop = t('state.noStopNearby.title', { radius: '300' })
    await expect(stateTitle(page, 1, noStop)).toBeFocused()
    await expect(cardAction(page, t('search.placeholder'))).toBeVisible()
    await expect(headerSearch(page)).toHaveCount(0)
    await waitForFrames(page)
    expect(await heardTexts(page)).not.toContain(announce(noStop))
  })

  test('from a header control the card keeps (the menu control): the focus stays, and the title is heard', async ({
    page,
  }) => {
    const menu = menuControl(page)
    await menu.focus()
    await serveEmptyBoard(page)
    await page.clock.fastForward('01:01')

    await expect(stateTitle(page, 1, t('state.emptyBoard.title'))).toBeVisible()
    await expect(menu).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(announce(t('state.emptyBoard.title')))
  })
})

test.describe('AS-4.8 Réessayer and the widening', () => {
  test('Réessayer the position: the title takes the focus, a failure is heard, a success focuses the list', async ({
    page,
  }) => {
    await recordHeard(page)
    await controlGeolocation(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    const noFix = stateTitle(page, 1, t('state.noFix.title'))
    await expect(noFix).toBeVisible()

    const heardBefore = (await heardTexts(page)).length
    await cardAction(page, t('state.action.retry')).tap()
    await expect(noFix).toBeFocused()
    await expect
      .poll(() => heard(page))
      .toContainEqual({
        text: announce(t('state.noFix.title')),
        focus: `h1:${t('state.noFix.title')}`,
      })
    expect((await heardTexts(page)).slice(heardBefore)).not.toContain(announce(t('state.locating.title')))

    await giveAFix(page)
    await cardAction(page, t('state.action.retry')).tap()
    await expect(departures(page)).toBeFocused()
    await expect
      .poll(() => heard(page))
      .toEqual(
        expect.arrayContaining([
          { text: loadingTitle, focus: `h1:${loadingTitle}` },
          { text: updatedNow, focus: `ul:${t('board.departures')}` },
        ]),
      )
  })

  test('widening: the title says it loads, the next title is heard, and the board found takes the focus', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoards(page, NearbyFixture.NoStopNearby, [
      { fixture: NearbyFixture.CornavinBelAir, radiusMeters: 1000 },
    ])
    await openActivated(page)

    await expect.poll(() => lastHeard(page)).toBe(announce(t('state.noStopNearby.title', { radius: '300' })))
    const heardBefore = (await heardTexts(page)).length
    await cardAction(page, t('state.action.widen', { radius: '600' })).tap()
    const wider = stateTitle(page, 1, t('state.noStopNearby.title', { radius: '600' }))
    await expect(wider).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(announce(t('state.noStopNearby.title', { radius: '600' })))
    expect((await heardTexts(page)).slice(heardBefore)).toEqual([
      announce(t('state.noStopNearby.title', { radius: '600' })),
    ])

    await cardAction(page, t('state.action.widen', { radius: numberText(1000) })).tap()
    await expect(departures(page)).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(updatedNow)
  })
})

test.describe('AS-4.8 the mode toggles in Paramètres', () => {
  test('a toggle keeps the focus and says what it hid or showed, the last mode says it stays, and the board emptied by the choice is heard once on the return', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)

    await modeToggle(page, t('mode.train')).tap()
    await expect(modeToggle(page, t('mode.train'))).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe('Trains masqués.')
    await modeToggle(page, t('mode.train')).tap()
    await expect.poll(() => lastHeard(page)).toBe(announce(t('announce.allModes')))

    for (const mode of [t('mode.bus'), t('mode.tram'), t('mode.train'), t('mode.boat')]) {
      await modeToggle(page, mode).tap()
    }

    await expect(modeToggle(page, t('mode.boat'))).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe('Bus, trams, trains et bateaux masqués.')

    await modeToggle(page, t('mode.cableTransport')).tap({ force: true })
    await modeToggle(page, t('mode.cableTransport')).tap({ force: true })
    await expect
      .poll(async () => (await heardTexts(page)).filter((text) => text === announce(t('announce.oneModeStays'))))
      .toHaveLength(2)

    const emptied = 'Bus, trams, trains et bateaux masqués. Aucun arrêt de transport à câble à moins de 300 m.'
    await backFromSettings(page)
    await expect.poll(() => lastHeard(page)).toBe(emptied)
    await refreshOnce(page, '01:01')
    expect((await heardTexts(page)).filter((text) => text === emptied)).toHaveLength(1)
  })
})

type TitleNode = Awaited<ReturnType<Locator['elementHandle']>>

async function holdsTheFocus(page: Page, node: TitleNode): Promise<boolean> {
  return page.evaluate((element) => element === document.activeElement, node)
}

function countNearbyRequests(page: Page): () => number {
  let count = 0
  page.on('request', (request) => {
    if (request.url().endsWith('/v1/nearby')) {
      count += 1
    }
  })

  return () => count
}

const serverError = { status: 500, body: { error: { code: 'ServerError', message: 'Server error' } } }

test.describe('AS-4.8 Réessayer on a failure card without a board (handoff §2: Réessayer network or server)', () => {
  for (const { card, title, failNearbyRequests, failure } of [
    {
      card: 'the network card',
      title: t('state.serverUnreachable.title'),
      failNearbyRequests: failNearbyRequestsWithNetworkError,
      failure: networkFailureAnswer,
    },
    {
      card: 'the server card',
      title: t('state.serverError.title'),
      failNearbyRequests: (page: Page) => failNearbyRequestsWithStatus(page, serverError),
      failure: failureAnswer(serverError),
    },
  ]) {
    test(`Réessayer on ${card}: the loading title takes the focus, heard by focus; a failure that remains keeps the focus on that title and is heard; departures focus the list`, async ({
      page,
    }) => {
      await recordHeard(page)
      await serveNearbyBoard(page, NearbyFixture.BelAir)
      await failNearbyRequests(page)
      await openActivated(page)
      await expect(stateTitle(page, 1, title)).toBeVisible()
      await expect.poll(() => lastHeard(page)).toBe(announce(title))
      const retry = cardAction(page, t('state.action.retry'))
      await expect(retry).toBeVisible()

      const failingAgain = await holdNearbyRequests(page)
      const nearbyRequests = countNearbyRequests(page)
      const heardBeforeFailure = (await heard(page)).length
      const askedAgain = page.waitForRequest('**/v1/nearby')
      await retry.tap()
      await askedAgain

      const loading = stateTitle(page, 1, loadingTitle)
      await expect(loading).toBeFocused()
      await expect(page.locator('.state-actions')).toHaveCount(0)
      const titleNode = await loading.elementHandle()
      await waitForFrames(page)
      expect((await heard(page)).slice(heardBeforeFailure)).toEqual([])

      failingAgain.release(failure)
      await expect(stateTitle(page, 1, title)).toBeFocused()
      expect(await holdsTheFocus(page, titleNode)).toBe(true)
      await expect(retry).toBeVisible()
      await expect
        .poll(async () => (await heard(page)).slice(heardBeforeFailure))
        .toEqual([{ text: announce(title), focus: `h1:${title}` }])
      expect(nearbyRequests()).toBe(1)

      const succeeding = await holdNearbyRequests(page)
      const heardBeforeSuccess = (await heardTexts(page)).length
      await retry.tap()
      await expect(loading).toBeFocused()

      succeeding.release(await boardAnswerOfAge(page, NearbyFixture.BelAir, 0))
      await expect(departures(page)).toBeFocused()
      await expect.poll(() => heardSince(page, heardBeforeSuccess)).toEqual([updatedNow])
      expect(nearbyRequests()).toBe(2)
    })
  }
})

async function hideTrainsInSettings(page: Page): Promise<void> {
  await openSettings(page)
  await hideModes(page, [TransportMode.Train])
  await backFromSettings(page)
}

async function hideTrainsAndGetTheAnswer(page: Page): Promise<void> {
  await openSettings(page)
  await hideModes(page, [TransportMode.Train])
  await backFromSettingsOnceAnswered(page)
}

const allModesShown = announce(t('announce.allModes'))

test.describe('AS-4.8 "Afficher tous les modes" (handoff §2, AS-9.6)', () => {
  test('with the board filled again: the focus stays on the action until the answer covers every mode, then goes to the list "Départs", and every mode shown is heard once', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinStations)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await hideTrainsAndGetTheAnswer(page)
    const noStop = t('state.noStopNearby.titleHidden', { modes: t('mode.many.train'), radius: numberText(300) })
    await expect(stateTitle(page, 1, noStop)).toBeVisible()

    const heardBefore = (await heard(page)).length
    const held = await tapShowAllModesWhileTheAnswerIsHeld(page)
    expect(held.askedHiddenModes).toEqual([])
    expect(await heardSince(page, heardBefore)).toEqual([])

    held.release(await boardAnswerOfAge(page, NearbyFixture.CornavinStations, 0))
    await expect(departures(page)).toBeFocused()
    await expect(rows(page).first()).toBeVisible()
    await waitForFrames(page)
    expect((await heard(page)).slice(heardBefore)).toEqual([
      { text: allModesShown, focus: `ul:${t('board.departures')}` },
    ])
  })

  test('tapped before the return from Paramètres has asked anything (006 FR-031): the board held covers every mode, the focus goes to the list at once, and every mode shown is heard once', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinStations)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await hideTrainsInSettings(page)
    await expect(showAllModes(page)).toBeVisible()
    const noStop = t('state.noStopNearby.titleHidden', { modes: t('mode.many.train'), radius: numberText(300) })
    await expect.poll(() => lastHeard(page)).toBe(announce(noStop))

    const heardBefore = (await heard(page)).length
    await showAllModes(page).tap()
    await expect(departures(page)).toBeFocused()
    await expect(rows(page).first()).toBeVisible()
    await expect
      .poll(async () => (await heard(page)).slice(heardBefore))
      .toEqual([{ text: allModesShown, focus: `ul:${t('board.departures')}` }])
  })

  test('with the board still empty: the focus stays on the action until the answer covers every mode, then goes to the state title, and every mode shown is heard once', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await serveEmptyBoard(page)
    await openActivated(page)
    await expect(stateTitle(page, 1, t('state.emptyBoard.title'))).toBeVisible()
    await hideTrainsAndGetTheAnswer(page)
    await expect(stateTitle(page, 1, t('state.emptyBoard.titleHidden', { modes: t('mode.many.train') }))).toBeVisible()

    const heardBefore = (await heard(page)).length
    const held = await tapShowAllModesWhileTheAnswerIsHeld(page)
    expect(held.askedHiddenModes).toEqual([])
    expect(await heardSince(page, heardBefore)).toEqual([])

    held.release(await emptyBoardAnswer())
    const emptyTitle = stateTitle(page, 1, t('state.emptyBoard.title'))
    await expect(emptyTitle).toBeFocused()
    await expect(showAllModes(page)).toHaveCount(0)
    await waitForFrames(page)
    expect((await heard(page)).slice(heardBefore)).toEqual([
      { text: allModesShown, focus: `h1:${t('state.emptyBoard.title')}` },
    ])
  })
})
