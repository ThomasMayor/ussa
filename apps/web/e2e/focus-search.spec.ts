import { ApiErrorCode } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  failStopBoardRequestsWithStatus,
  NearbyFixture,
  openActivated,
  type ServerFailure,
  serveFreshEmptyStopBoards,
  serveNearbyBoard,
  serveStops,
  StopBoardFixture,
  test,
} from './api-fixtures.ts'
import {
  cardAction,
  departures,
  headerSearch,
  heard,
  heardSince,
  heardTexts,
  lastHeard,
  loadingTitle,
  mentionsStaleData,
  openStopBoardThroughTheSearch,
  pickStopThroughTheSearch,
  recordHeard,
  rows,
  searchField,
  searchOpen,
  searchResults,
  serveEmptyBoard,
  stateTitle,
  stopSearch,
  fixedDelayMilliseconds,
  waitForFrames,
} from './announcements.ts'
import { FocusMark, focusMarkSelector } from '../src/ui/dom-marks.ts'

test.describe('AS-4.8 the search and the stop board', () => {
  test('opening the search focuses the field; Retour and the back gesture come back to the header search', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    await headerSearch(page).tap()
    await expect(searchField(page)).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(searchOpen)

    await page.getByRole('button', { name: t('board.back') }).tap()
    await expect(headerSearch(page)).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(announce(t('announce.board')))

    await headerSearch(page).tap()
    await expect(searchField(page)).toBeFocused()
    await page.goBack()
    await expect(headerSearch(page)).toBeFocused()
    await expect
      .poll(async () => (await heardTexts(page)).filter((text) => text === announce(t('announce.board'))))
      .toHaveLength(2)
  })

  test('stale data reached in the search is said on Retour (nothing of the board is mounted in the search)', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await headerSearch(page).tap()
    await expect.poll(() => lastHeard(page)).toBe(searchOpen)

    await page.clock.fastForward('02:10')
    await searchField(page).fill('')
    expect(await lastHeard(page)).toBe(searchOpen)

    await page.getByRole('button', { name: t('board.back') }).tap()
    await expect(headerSearch(page)).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe('Départs autour de vous. Données anciennes. Tirer pour actualiser.')
  })

  test('Retour to an empty board focuses its card\'s "Rechercher un arrêt", the only search shown, and says its title, not the board (handoff §2, Round 3 header search)', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await serveEmptyBoard(page)
    await openActivated(page)
    await expect(stateTitle(page, 1, t('state.emptyBoard.title'))).toBeVisible()
    const search = cardAction(page, t('search.placeholder'))
    await expect(search).toBeVisible()
    await expect(headerSearch(page)).toHaveCount(0)

    await search.tap()
    await expect.poll(() => lastHeard(page)).toBe(searchOpen)
    await page.getByRole('button', { name: t('board.back') }).tap()

    await expect(search).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(announce(t('state.emptyBoard.title')))
  })
})

async function openPlainpalaisThroughTheSearch(page: Page): Promise<void> {
  await recordHeard(page)
  await openStopBoardThroughTheSearch(page, StopBoardFixture.Plainpalais, 'plainp')
}

const plainpalaisBoard = announce(t('announce.stopBoard', { stop: 'Plainpalais' }))

const stopBoardFailures: readonly { title: string; failure: ServerFailure }[] = [
  {
    title: t('state.providerDown.title'),
    failure: {
      status: 503,
      body: { error: { code: ApiErrorCode.ProviderUnavailable, message: 'The provider does not answer' } },
    },
  },
  {
    title: t('state.serverError.title'),
    failure: { status: 500, body: { error: { code: ApiErrorCode.ServerError, message: 'The server failed' } } },
  },
]

test.describe('AS-4.8 without a position', () => {
  test.use({ permissions: [] })

  test('stop board, its own search, then Retour or the back gesture: the same stop board, its search button focused, its name said (decision 37)', async ({
    page,
  }) => {
    await openPlainpalaisThroughTheSearch(page)
    const name = page.getByRole('heading', { level: 1, name: 'Plainpalais' })
    await expect(stopSearch(page).and(page.locator(focusMarkSelector(FocusMark.StopSearch)))).toHaveCount(1)

    await stopSearch(page).tap()
    await expect(searchField(page)).toBeFocused()
    await expect(searchField(page)).toHaveValue('')
    const beforeRetour = (await heardTexts(page)).length
    await page.getByRole('button', { name: t('board.back') }).tap()

    await expect(name).toBeVisible()
    await expect(rows(page).first()).toBeVisible()
    await expect(stopSearch(page)).toBeFocused()
    await expect.poll(() => heardSince(page, beforeRetour)).toContain(plainpalaisBoard)

    await stopSearch(page).tap()
    await expect(searchField(page)).toBeFocused()
    const beforeGesture = (await heardTexts(page)).length
    await page.goBack()

    await expect(name).toBeVisible()
    await expect(stopSearch(page)).toBeFocused()
    await expect.poll(() => heardSince(page, beforeGesture)).toContain(plainpalaisBoard)
  })

  test('a removed stop\'s card offers "Rechercher un arrêt", the only search shown; Retour and the back gesture focus it again and say the title, never the stale clause (handoff §2, Round 3 header search)', async ({
    page,
  }) => {
    await recordHeard(page)
    await pickStopThroughTheSearch(page, StopBoardFixture.Plainpalais, 'plainp', () =>
      failStopBoardRequestsWithStatus(page, {
        status: 404,
        body: { error: { code: 'InvalidRequest', message: 'Unknown stop' } },
      }),
    )
    const removed = stateTitle(page, 2, t('state.stopNotFound.title'))
    await expect(removed).toBeVisible()
    const search = cardAction(page, t('search.placeholder'))
    await expect(search).toBeVisible()
    await expect(search).toHaveClass(/(^|\s)state-action-primary(\s|$)/)
    await expect(search.and(page.locator(focusMarkSelector(FocusMark.StateSearch)))).toHaveCount(1)
    await expect(stopSearch(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: t('search.placeholder'), exact: true })).toHaveCount(1)

    await search.tap()
    await expect(searchField(page)).toBeFocused()
    await page.clock.fastForward('02:10')
    const beforeRetour = (await heardTexts(page)).length
    await page.getByRole('button', { name: t('board.back') }).tap()

    await expect(removed).toBeVisible()
    await expect(search).toBeFocused()
    await expect.poll(() => heardSince(page, beforeRetour)).toContain(announce(t('state.stopNotFound.title')))
    await waitForFrames(page)
    expect((await heardSince(page, beforeRetour)).filter(mentionsStaleData)).toEqual([])

    await search.tap()
    await expect(searchField(page)).toBeFocused()
    const beforeGesture = (await heardTexts(page)).length
    await page.goBack()

    await expect(removed).toBeVisible()
    await expect(search).toBeFocused()
    await expect.poll(() => heardSince(page, beforeGesture)).toContain(announce(t('state.stopNotFound.title')))
    await waitForFrames(page)
    expect((await heardSince(page, beforeGesture)).filter(mentionsStaleData)).toEqual([])
  })

  test('Retour from the stop search to an empty stop board focuses the stop search and says the title, never the stale clause', async ({
    page,
  }) => {
    await recordHeard(page)
    await pickStopThroughTheSearch(page, StopBoardFixture.Plainpalais, 'plainp', () =>
      serveFreshEmptyStopBoards(page, StopBoardFixture.Plainpalais),
    )
    await expect(stateTitle(page, 2, t('state.emptyStopBoard.title'))).toBeVisible()
    await stopSearch(page).tap()
    await expect(searchField(page)).toBeFocused()
    await page.clock.fastForward('02:10')
    const before = (await heardTexts(page)).length

    await page.getByRole('button', { name: t('board.back') }).tap()

    await expect(stateTitle(page, 2, t('state.emptyStopBoard.title'))).toBeVisible()
    await expect(stopSearch(page)).toBeFocused()
    await expect.poll(() => heardSince(page, before)).toContain(announce(t('state.emptyStopBoard.title')))
    await waitForFrames(page)
    expect((await heardSince(page, before)).filter(mentionsStaleData)).toEqual([])
  })

  for (const failure of stopBoardFailures) {
    test(`Retour from the stop search to a stop board showing "${failure.title}" focuses the stop search and says the title, never the stale clause (Round 3)`, async ({
      page,
    }) => {
      await recordHeard(page)
      await pickStopThroughTheSearch(page, StopBoardFixture.Plainpalais, 'plainp', () =>
        failStopBoardRequestsWithStatus(page, failure.failure),
      )
      await expect(stateTitle(page, 2, failure.title)).toBeVisible()
      await stopSearch(page).tap()
      await expect(searchField(page)).toBeFocused()
      await page.clock.fastForward('02:10')
      const before = (await heardTexts(page)).length

      await page.getByRole('button', { name: t('board.back') }).tap()

      await expect(stateTitle(page, 2, failure.title)).toBeVisible()
      await expect(stopSearch(page)).toBeFocused()
      await expect.poll(() => heardSince(page, before)).toContain(announce(failure.title))
      await waitForFrames(page)
      expect((await heardSince(page, before)).filter(mentionsStaleData)).toEqual([])
    })
  }

  test('Retour from the search to a state card focuses the action that opened it, and says the title', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: true })
    await openActivated(page)
    const search = cardAction(page, t('search.placeholder'))
    await search.tap()
    await expect(searchField(page)).toBeFocused()

    await page.getByRole('button', { name: t('board.back') }).tap()

    await expect(search).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(announce(t('state.locationDenied.title')))
  })

  test('picking a stop focuses its name, says it loads, then that its departures are shown; Retour focuses the pick', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: true })
    await page.route('**/v1/stops/*/departures*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, fixedDelayMilliseconds))
      await route.fallback()
    })
    await openActivated(page)
    await cardAction(page, t('search.placeholder')).tap()
    await searchField(page).fill('plainp')
    const pick = searchResults(page).first()
    await pick.tap()

    const name = page.getByRole('heading', { level: 1, name: 'Plainpalais' })
    await expect(name).toBeFocused()
    await expect(rows(page).first()).toBeVisible()
    await expect
      .poll(() => heard(page))
      .toEqual(
        expect.arrayContaining([
          { text: loadingTitle, focus: 'h1:Plainpalais' },
          { text: announce(t('announce.departuresShown')), focus: 'h1:Plainpalais' },
        ]),
      )

    await page.getByRole('button', { name: t('board.back') }).tap()
    await expect(searchResults(page).first()).toBeFocused()
    await expect.poll(() => lastHeard(page)).toBe(searchOpen)

    await searchResults(page).first().tap()
    await expect(name).toBeFocused()
    await page.goBack()
    await expect(searchResults(page).first()).toBeFocused()
  })

  test('a stop removed as a transition moves the focus from the list to the state title, heard by focus only', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: true })
    await openActivated(page)
    await cardAction(page, t('search.placeholder')).tap()
    await searchField(page).fill('plainp')
    await searchResults(page).first().tap()
    await expect(rows(page).first()).toBeVisible()
    await departures(page).focus()

    await failStopBoardRequestsWithStatus(page, {
      status: 404,
      body: { error: { code: 'InvalidRequest', message: 'Unknown stop' } },
    })
    await page.clock.fastForward('01:01')

    await expect(stateTitle(page, 2, t('state.stopNotFound.title'))).toBeFocused()
    await waitForFrames(page)
    expect(await heardTexts(page)).not.toContain(announce(t('state.stopNotFound.title')))
  })
})
