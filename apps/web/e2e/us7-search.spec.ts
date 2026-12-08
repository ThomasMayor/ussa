import { ApiErrorCode, minimumSearchQueryLength } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { announce } from '../src/i18n/announce.ts'
import { numberText } from '../src/i18n/number.ts'
import { t } from '../src/i18n/t.ts'
import {
  controlStopSearches,
  expect,
  failStopBoardRequestsWithStatus,
  failureAnswer,
  isStopSearch,
  NearbyFixture,
  networkFailureAnswer,
  openActivated,
  type RouteAnswer,
  serveNearbyBoard,
  serveStops,
  StopBoardFixture,
  stopSearchOf,
  test,
} from './api-fixtures.ts'
import {
  heardSince,
  heardTexts,
  lastHeard,
  recordHeard,
  searchOpen,
  searchResults,
  waitForFrames,
} from './announcements.ts'
import { goneStopHistoryEntry, pushHistoryEntry } from './history.ts'

function searchButton(page: Page): Locator {
  return page.getByRole('button', { name: t('search.placeholder'), exact: true })
}

function searchField(page: Page): Locator {
  return page.getByRole('searchbox', { name: t('search.placeholder') })
}

function result(page: Page, name: string): Locator {
  return searchResults(page).filter({
    has: page.locator('.search-result-name', { hasText: new RegExp(`^${name}$`) }),
  })
}

function resultNames(page: Page): Locator {
  return searchResults(page).locator('.search-result-name')
}

function backButton(page: Page): Locator {
  return page.getByRole('button', { name: t('board.back'), exact: true })
}

function rows(page: Page): Locator {
  return page.getByRole('list', { name: t('board.departures') }).getByRole('listitem')
}

test.describe('US7 without a position, location denied', () => {
  test.use({ permissions: [] })

  test('AS-7.1 says the position is refused and offers the stop search', async ({ page }) => {
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: true })
    await openActivated(page)

    await expect(page.getByRole('heading', { name: t('state.locationDenied.title') })).toBeVisible()
    await searchButton(page).tap()
    await expect(searchField(page)).toBeFocused()
    await expect(searchField(page)).toHaveJSProperty('spellcheck', false)
  })

  test('AS-7.2 lists the stops matching 2 characters or more, accents and case ignored', async ({ page }) => {
    await serveStops(page, [StopBoardFixture.Plainpalais, StopBoardFixture.VernierVillage], { installClock: true })
    await openActivated(page)
    await searchButton(page).tap()

    await searchField(page).fill('P')
    await expect(searchResults(page)).toHaveCount(0)
    await searchField(page).fill('PLAÎNP')
    await expect(result(page, 'Plainpalais')).toBeVisible()
    await expect(result(page, 'Plainpalais')).toContainText('Genève')
    await expect(page.getByRole('status')).toHaveText(announce(t('search.oneResult')))
    await searchField(page).fill('zzqx')
    await expect(page.getByRole('heading', { level: 1, name: t('search.noResult.title') })).toBeVisible()
    await expect(page.getByRole('status')).toHaveText(announce(t('search.noResult.title')))
  })

  test('AS-7.3 opens the board of the chosen stop, without walking distance or reachability, and goes back', async ({
    page,
  }) => {
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: true })
    await openActivated(page)
    await searchButton(page).tap()
    await searchField(page).fill('plainp')
    await result(page, 'Plainpalais').tap()

    await expect(page.getByRole('heading', { level: 1, name: 'Plainpalais' })).toBeVisible()
    await expect(page.locator('.stop-status')).toContainText('Genève')
    await expect(rows(page).first()).toBeVisible()
    await expect(page.locator('.way-out-meta').first()).not.toContainText(' m')
    await expect(page.locator('.walk-gate')).toHaveCount(0)
    await expect(page.locator('.departure-token-too-late')).toHaveCount(0)
    await expect(page.getByRole('group', { name: t('board.view') })).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: new RegExp(`^Genève · .+${t('board.refresh', { status: '' })}$`) }),
    ).toBeVisible()

    await backButton(page).tap()
    await expect(searchField(page)).toHaveValue('plainp')
    await page.goBack()
    await expect(page.getByRole('heading', { name: t('state.locationDenied.title') })).toBeVisible()
  })

  test('AS-7.2 asks with the query alone when no position is known, and keeps the order of the answer', async ({
    page,
  }) => {
    const searches = await serveStops(page, [StopBoardFixture.Plainpalais, StopBoardFixture.CornavinTpg], {
      installClock: true,
    })
    await openActivated(page)
    await expect(page.getByRole('heading', { name: t('state.locationDenied.title') })).toBeVisible()
    await searchButton(page).tap()

    const asked = page.waitForRequest(isStopSearch)
    await searchField(page).fill('geneve')
    const request = await asked

    await expect(resultNames(page)).toHaveText(['Plainpalais', 'gare Cornavin'])
    expect(request.postDataJSON()).toEqual({ q: 'geneve' })
    expect(searches).toEqual([{ q: 'geneve' }])
  })
})

test.describe('US7 board of a chosen stop, states', () => {
  test.use({ permissions: [] })

  test('AS-7.3 keeps the board of the stop with its freshness and says the timetable source is down when it fails', async ({
    page,
  }) => {
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: true })
    await openActivated(page)
    await searchButton(page).tap()
    await searchField(page).fill('plainp')
    await result(page, 'Plainpalais').tap()
    await expect(rows(page).first()).toBeVisible()
    const shownRows = await rows(page).count()

    await failStopBoardRequestsWithStatus(page, {
      status: 503,
      body: { error: { code: 'ProviderUnavailable', message: 'The provider does not answer' } },
    })
    await page.clock.fastForward('01:00')

    await expect(page.locator('.status-banner')).toHaveText(t('board.banner.providerDownRecent'))
    await expect(page.locator('.stop-status')).toHaveText(
      t('board.stopSub', { locality: 'Genève', status: t('board.upToDate') }),
    )
    await expect(page.getByRole('heading', { level: 1, name: 'Plainpalais' })).toBeVisible()
    await expect(rows(page)).toHaveCount(shownRows)
  })
})

test.describe('US7 board of a stop no longer in the stop list', () => {
  test.use({ permissions: [] })

  test('says so when an old history entry opens a stop that left the index, and goes back (review cycle 12)', async ({
    page,
  }) => {
    await serveStops(page, [StopBoardFixture.Plainpalais], { installClock: true })
    await openActivated(page)
    await expect(page.getByRole('heading', { name: t('state.locationDenied.title') })).toBeVisible()
    await pushHistoryEntry(page, goneStopHistoryEntry)
    await page.reload()

    await expect(page.getByRole('heading', { level: 1, name: 'Disparu' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: t('state.stopNotFound.title') })).toBeVisible()
    await expect(page.locator('.state-text')).toHaveText(t('state.stopNotFound.text'))
    await expect(page.getByRole('status')).toHaveText(announce(t('state.stopNotFound.title')))
    await backButton(page).tap()
    await expect(page.getByRole('heading', { name: t('state.locationDenied.title') })).toBeVisible()
  })
})

test.describe('US7 without a position, no fix', () => {
  test('AS-7.1 says the position cannot be found, offers the search, and tries again on request', async ({
    page,
    context,
  }) => {
    await context.setGeolocation(null)
    await page.addInitScript(() => {
      const geolocation = navigator.geolocation
      const watch = geolocation.watchPosition.bind(geolocation)
      Object.defineProperty(window, 'positionWatches', { value: { count: 0 }, configurable: true })
      geolocation.watchPosition = (success, error, options) => {
        Reflect.set(
          Reflect.get(window, 'positionWatches'),
          'count',
          Number(Reflect.get(Reflect.get(window, 'positionWatches'), 'count')) + 1,
        )
        return watch(success, error, options)
      }
    })
    const watches = () => page.evaluate(() => Number(Reflect.get(Reflect.get(window, 'positionWatches'), 'count')))
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)

    await expect(page.getByRole('heading', { name: t('state.noFix.title') })).toBeVisible()
    await expect(searchButton(page)).toBeVisible()
    const before = await watches()
    await page.getByRole('button', { name: t('state.action.retry'), exact: true }).tap()
    await expect.poll(watches).toBeGreaterThan(before)

    await context.setGeolocation({ latitude: 46.2047, longitude: 6.143, accuracy: 10 })
    await expect(rows(page).first()).toBeVisible()
  })
})

const belAir = { latitude: 46.2047, longitude: 6.143 }

test.describe('US7 search from the board', () => {
  test('FR-027 opens the search from the header, then a stop board, and the phone back gesture returns', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await serveStops(page, [StopBoardFixture.CornavinTpg], { installClock: false })
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    await searchButton(page).tap()
    await searchField(page).fill('cornavin')
    await result(page, 'gare Cornavin').tap()
    await expect(page.getByRole('heading', { level: 1, name: 'gare Cornavin' })).toBeVisible()

    await page.goBack()
    await expect(searchField(page)).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('group', { name: t('board.view') })).toBeVisible()
    await expect(rows(page).first()).toContainText('Bel-Air')
  })

  test('AS-7.2 sends the last position of the board in the body, never in the URL, and lists the nearest matching stop first', async ({
    page,
    context,
  }) => {
    await context.setGeolocation({ ...belAir, accuracy: 10 })
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    const searches = await serveStops(page, [StopBoardFixture.Plainpalais, StopBoardFixture.CornavinTpg], {
      installClock: false,
    })
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await searchButton(page).tap()

    const asked = page.waitForRequest(isStopSearch)
    await searchField(page).fill('geneve')
    const request = await asked

    await expect(resultNames(page)).toHaveText(['gare Cornavin', 'Plainpalais'])
    expect(request.method()).toBe('POST')
    expect(new URL(request.url()).search).toBe('')
    expect(request.url()).not.toContain(String(belAir.latitude))
    expect(request.url()).not.toContain(String(belAir.longitude))
    expect(request.postDataJSON()).toEqual({ q: 'geneve', position: belAir })
    expect(searches).toEqual([{ q: 'geneve', position: belAir }])
  })
})

const typingDelayMilliseconds = 150
const countPauseMilliseconds = 600
const searchFailed = t('search.failed.title')
const searchRetried = announce(t('announce.searchRetry'))
const oneStopFound = announce(t('search.oneResult'))
const serverErrorReason = announce(t('state.serverError.title'), t('state.serverError.text'))
const serverErrorAnswer = failureAnswer({
  status: 500,
  body: { error: { code: ApiErrorCode.ServerError, message: 'The server failed' } },
})

function searchCard(page: Page): Locator {
  return page.locator('.search-screen section.state-message')
}

function retryButton(page: Page): Locator {
  return page.locator('.search-screen').getByRole('button', { name: t('state.action.retry'), exact: true })
}

async function openTheSearchHearing(page: Page, boards: readonly StopBoardFixture[]): Promise<number> {
  await recordHeard(page)
  await serveStops(page, boards, { installClock: true })
  await openActivated(page)
  await searchButton(page).tap()
  await expect(searchField(page)).toBeFocused()
  await expect.poll(() => lastHeard(page)).toBe(searchOpen)

  return (await heardTexts(page)).length
}

interface SearchFailureCase {
  reason: string
  deviceOffline: boolean
  answer: RouteAnswer
  text: string
}

const searchFailureCases: readonly SearchFailureCase[] = [
  {
    reason: 'the network is missing',
    deviceOffline: true,
    answer: networkFailureAnswer,
    text: t('state.offline.text'),
  },
  {
    reason: 'our server does not answer while the phone is online',
    deviceOffline: false,
    answer: networkFailureAnswer,
    text: t('state.serverUnreachable.text'),
  },
  {
    reason: 'the stop list is still loading',
    deviceOffline: false,
    answer: failureAnswer({
      status: 503,
      body: { error: { code: ApiErrorCode.StopIndexUnavailable, message: 'The stop index is not loaded yet' } },
    }),
    text: announce(t('state.stopIndexLoading.title'), t('state.stopIndexLoading.text')),
  },
  {
    reason: 'our server has a problem',
    deviceOffline: false,
    answer: serverErrorAnswer,
    text: serverErrorReason,
  },
]

test.describe('US7 the search screen (handoff §2, Round 3)', () => {
  test.use({ permissions: [] })

  test('AS-7.2 opens on the hint with the minimum length, kept under 2 letters, gone once stops are listed (handoff §2 open the search)', async ({
    page,
  }) => {
    await openTheSearchHearing(page, [StopBoardFixture.Plainpalais])
    const hint = page.locator('p.search-hint')
    const hintText = t('search.hint', { n: numberText(minimumSearchQueryLength) })

    await expect(hint).toHaveText(hintText)
    await searchField(page).fill('p')
    await expect(hint).toHaveText(hintText)
    await searchField(page).fill('plainp')
    await expect(result(page, 'Plainpalais')).toBeVisible()
    await expect(hint).toHaveCount(0)
  })

  test('AS-7.2 says the count once the typing pauses 600 ms, never per key, and nothing new while it stays the same (handoff §2 typing, Round 3)', async ({
    page,
  }) => {
    const opened = await openTheSearchHearing(page, [
      StopBoardFixture.Plainpalais,
      StopBoardFixture.CornavinTpg,
      StopBoardFixture.VernierVillage,
    ])

    await searchField(page).pressSequentially('geneve p', { delay: typingDelayMilliseconds })
    expect(await heardSince(page, opened)).toEqual([])
    await expect.poll(() => heardSince(page, opened)).toEqual([oneStopFound])
    await expect(result(page, 'Plainpalais')).toBeVisible()

    const lastAnswer = page.waitForResponse(
      (response) => isStopSearch(response.request()) && stopSearchOf(response.request())?.q === 'geneve pla',
    )
    await searchField(page).pressSequentially('la', { delay: typingDelayMilliseconds })
    await lastAnswer
    await page.clock.fastForward(countPauseMilliseconds * 2)
    await waitForFrames(page)
    expect(await heardSince(page, opened)).toEqual([oneStopFound])
  })

  for (const failureCase of searchFailureCases) {
    test(`AS-7.2 says "Recherche impossible." and why when ${failureCase.reason}, failing while typing, on a card with one Réessayer (Round 3 search failure)`, async ({
      page,
      context,
    }) => {
      const opened = await openTheSearchHearing(page, [StopBoardFixture.Plainpalais])
      const searches = await controlStopSearches(page)
      searches.failWith(failureCase.answer)

      if (failureCase.deviceOffline) {
        await context.setOffline(true)
      }

      await searchField(page).pressSequentially('plainp', { delay: typingDelayMilliseconds })

      await expect.poll(() => heardSince(page, opened)).toContain(announce(searchFailed, failureCase.text))
      await expect(searchCard(page).getByRole('heading', { level: 1 })).toHaveText(searchFailed)
      await expect(searchCard(page).locator('.state-text')).toHaveText(failureCase.text)
      await expect(searchCard(page).locator('.state-actions').getByRole('button')).toHaveText([t('state.action.retry')])
      await expect(searchCard(page).locator('.state-actions .state-action-primary')).toHaveText(t('state.action.retry'))
      await expect(searchField(page)).toBeFocused()
    })
  }

  test('AS-7.2 Réessayer asks once more, focuses the field, says "Recherche relancée." then the count (handoff §2 search Réessayer)', async ({
    page,
  }) => {
    await openTheSearchHearing(page, [StopBoardFixture.Plainpalais])
    const searches = await controlStopSearches(page)
    searches.failWith(serverErrorAnswer)
    await searchField(page).fill('plainp')
    await expect.poll(() => lastHeard(page)).toBe(announce(searchFailed, serverErrorReason))
    const askedBefore = searches.queries.length
    const heardBefore = (await heardTexts(page)).length
    searches.answerFromTheStopList()

    await retryButton(page).tap()

    await expect(searchField(page)).toBeFocused()
    await expect.poll(() => heardSince(page, heardBefore)).toEqual([searchRetried, oneStopFound])
    await expect(result(page, 'Plainpalais')).toBeVisible()
    await expect(searchCard(page)).toHaveCount(0)
    expect(searches.queries.slice(askedBefore)).toEqual(['plainp'])
  })

  test('a Réessayer that fails, then a second that fails too: each says "Recherche relancée." then the failure again, one request per tap (Round 3)', async ({
    page,
  }) => {
    await openTheSearchHearing(page, [StopBoardFixture.Plainpalais])
    const searches = await controlStopSearches(page)
    searches.failWith(serverErrorAnswer)
    await searchField(page).fill('plainp')
    const failed = announce(searchFailed, serverErrorReason)
    await expect.poll(() => lastHeard(page)).toBe(failed)
    const askedBefore = searches.queries.length
    const heardBefore = (await heardTexts(page)).length

    for (const tap of [1, 2]) {
      await retryButton(page).tap()
      await expect(searchField(page)).toBeFocused()
      await expect.poll(() => heardSince(page, heardBefore)).toHaveLength(2 * tap)
      await expect(retryButton(page)).toBeVisible()
      expect(searches.queries.slice(askedBefore)).toHaveLength(tap)
    }

    expect(await heardSince(page, heardBefore)).toEqual([searchRetried, failed, searchRetried, failed])
  })
})
