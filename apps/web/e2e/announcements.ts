import { join } from 'node:path'
import type { KnownTransportMode, NearbyBoard } from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { z } from 'zod'
import { announce } from '../src/i18n/announce.ts'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  hiddenModesOfRequest,
  NearbyFixture,
  nearbyBoardAsTheServerAnswers,
  nearbyBoardOf,
  openActivated,
  type RouteAnswer,
  serveStops,
  StopBoardFixture,
} from './api-fixtures.ts'

const heardSchema = z.array(z.object({ text: z.string(), focus: z.string() }))
export const fixedDelayMilliseconds = 400

export function fixturePath(fixture: NearbyFixture): string {
  return join(import.meta.dirname, 'fixtures', `${fixture}.json`)
}

export async function recordHeard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const heard: { text: string; focus: string }[] = []
    let last = ''
    Reflect.set(window, 'heardLog', heard)

    function described(element: Element | null): string {
      if (element === null || element === document.body) {
        return 'body'
      }

      const name = element.getAttribute('aria-label') ?? element.textContent
      return `${element.tagName.toLowerCase()}:${name.trim()}`
    }

    new MutationObserver(() => {
      const text = document.querySelector('[role="status"]')?.textContent ?? ''
      if (text !== last) {
        last = text
        if (text.trim() !== '') {
          heard.push({ text: text.trim(), focus: described(document.activeElement) })
        }
      }
    }).observe(document, { subtree: true, childList: true, characterData: true })
  })
}

export async function heard(page: Page): Promise<z.infer<typeof heardSchema>> {
  return heardSchema.parse(await page.evaluate((): unknown => Reflect.get(window, 'heardLog')))
}

export async function heardTexts(page: Page): Promise<string[]> {
  return (await heard(page)).map(({ text }) => text)
}

export async function heardSince(page: Page, count: number): Promise<string[]> {
  return (await heardTexts(page)).slice(count)
}

export async function lastHeard(page: Page): Promise<string | undefined> {
  return (await heardTexts(page)).at(-1)
}

export async function delayGeolocation(page: Page): Promise<void> {
  await page.addInitScript((delay) => {
    const geolocation = navigator.geolocation
    const current = geolocation.getCurrentPosition.bind(geolocation)
    const watch = geolocation.watchPosition.bind(geolocation)
    function later(success: PositionCallback): PositionCallback {
      return (position) => {
        setTimeout(() => {
          success(position)
        }, delay)
      }
    }

    geolocation.getCurrentPosition = (success, error, options) => {
      current(later(success), error, options)
    }

    geolocation.watchPosition = (success, error, options) => watch(later(success), error, options)
  }, fixedDelayMilliseconds)
}

function nearbyFixtureAnswer(board: NearbyBoard): RouteAnswer {
  return (route) => route.fulfill({ json: nearbyBoardAsTheServerAnswers(route, board) })
}

export async function delayNearbyBoard(page: Page, fixture: NearbyFixture): Promise<void> {
  const answer = nearbyFixtureAnswer(await nearbyBoardOf(fixture))
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/nearby', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, fixedDelayMilliseconds))
    await answer(route)
  })
}

export async function emptyBoardAnswer(): Promise<RouteAnswer> {
  const board = await nearbyBoardOf(NearbyFixture.BelAir)

  return nearbyFixtureAnswer({ ...board, departures: [] })
}

export async function serveEmptyBoard(page: Page): Promise<void> {
  const answer = await emptyBoardAnswer()
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/nearby', answer)
}

export function answerWithBoardOfAge(page: Page, board: NearbyBoard, ageMilliseconds: number): RouteAnswer {
  return async (route) => {
    const generatedAt = new Date((await page.evaluate(() => Date.now())) - ageMilliseconds).toISOString()
    await route.fulfill({ json: { ...nearbyBoardAsTheServerAnswers(route, board), generatedAt } })
  }
}

export async function boardAnswerOfAge(
  page: Page,
  fixture: NearbyFixture,
  ageMilliseconds: number,
): Promise<RouteAnswer> {
  return answerWithBoardOfAge(page, await nearbyBoardOf(fixture), ageMilliseconds)
}

export async function serveBoardOfAge(page: Page, fixture: NearbyFixture, ageMilliseconds: number): Promise<void> {
  const answer = await boardAnswerOfAge(page, fixture, ageMilliseconds)
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/nearby', answer)
}

export async function serveFreshBoard(page: Page, fixture: NearbyFixture): Promise<void> {
  await serveBoardOfAge(page, fixture, 0)
}

export interface HeldRequests {
  release: (answer: RouteAnswer) => void
}

export async function holdNearbyRequests(page: Page): Promise<HeldRequests> {
  const { promise, resolve } = Promise.withResolvers<RouteAnswer>()
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/nearby', async (route) => {
    const answer = await promise
    await answer(route)
  })

  return { release: resolve }
}

export interface HeldShowAllModes extends HeldRequests {
  askedHiddenModes: KnownTransportMode[]
}

export async function tapShowAllModesWhileTheAnswerIsHeld(page: Page): Promise<HeldShowAllModes> {
  await expect(showAllModes(page)).toBeVisible()
  await waitForFrames(page)
  const held = await holdNearbyRequests(page)
  const asked = page.waitForRequest('**/v1/nearby')
  await showAllModes(page).tap()
  const request = await asked

  await waitForFrames(page)
  await expect(showAllModes(page)).toBeFocused()

  return { release: held.release, askedHiddenModes: hiddenModesOfRequest(request) }
}

export async function holdGeolocation(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const geolocation = navigator.geolocation
    geolocation.getCurrentPosition = () => undefined
    geolocation.watchPosition = () => 1
    geolocation.clearWatch = () => undefined
  })
}

export async function holdGeolocationUntilReleased(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const geolocation = navigator.geolocation
    const waiting: PositionCallback[] = []
    const coords = {
      latitude: 46.2047,
      longitude: 6.143,
      accuracy: 10,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    }
    window.addEventListener('e2e-release-fix', () => {
      for (const success of waiting.splice(0)) {
        success({ coords, timestamp: Date.now(), toJSON: () => ({}) })
      }
    })

    geolocation.getCurrentPosition = (success) => {
      waiting.push(success)
    }

    geolocation.watchPosition = (success) => {
      waiting.push(success)

      return 1
    }

    geolocation.clearWatch = () => undefined
  })
}

export async function releaseGeolocation(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('e2e-release-fix'))
  })
}

export async function controlGeolocation(page: Page): Promise<void> {
  await page.addInitScript((delay) => {
    const geolocation = navigator.geolocation
    Reflect.set(window, 'e2eFix', false)

    function answer(success: PositionCallback, error: PositionErrorCallback | null | undefined): void {
      setTimeout(() => {
        if (Reflect.get(window, 'e2eFix') !== true) {
          error?.({ code: 2, message: 'unavailable', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
          return
        }

        const coords = {
          latitude: 46.2047,
          longitude: 6.143,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        }
        success({ coords, timestamp: Date.now(), toJSON: () => ({}) })
      }, delay)
    }

    geolocation.getCurrentPosition = (success, error) => {
      answer(success, error)
    }

    geolocation.watchPosition = (success, error) => {
      answer(success, error)
      return 1
    }

    geolocation.clearWatch = () => undefined
  }, fixedDelayMilliseconds)
}

export async function giveAFix(page: Page): Promise<void> {
  await page.evaluate(() => Reflect.set(window, 'e2eFix', true))
}

export async function serveBoardAgain(page: Page, fixture: NearbyFixture): Promise<void> {
  const answer = nearbyFixtureAnswer(await nearbyBoardOf(fixture))
  await page.unroute('**/v1/nearby')
  await page.route('**/v1/nearby', answer)
}

export function departures(page: Page): Locator {
  return page.getByRole('list', { name: t('board.departures') })
}

export function stopGroups(page: Page): Locator {
  return page.getByRole('group', { name: t('board.departures') })
}

export function rows(page: Page): Locator {
  return departures(page).getByRole('listitem')
}

export function rowsOfMode(page: Page, label: string): Locator {
  return rows(page).filter({
    has: page.locator('.line-badge .visually-hidden', { hasText: new RegExp(`^${label}\\s?$`) }),
  })
}

export function headerSearch(page: Page): Locator {
  return page.locator('.board-header').getByRole('button', { name: t('search.placeholder'), exact: true })
}

export function stopSearch(page: Page): Locator {
  return page.locator('header.stop-header').getByRole('button', { name: t('search.placeholder'), exact: true })
}

export function cardAction(page: Page, name: string): Locator {
  return page.locator('.state-actions').getByRole('button', { name, exact: true })
}

export function firstCardAction(page: Page): Locator {
  return page.locator('.state-actions button.state-action').first()
}

export function showAllModes(page: Page): Locator {
  return cardAction(page, t('state.action.showAllModes'))
}

export function searchField(page: Page): Locator {
  return page.getByRole('searchbox', { name: t('search.placeholder') })
}

export function searchResultList(page: Page): Locator {
  return page.getByRole('list', { name: t('search.results') })
}

export function searchResults(page: Page): Locator {
  return searchResultList(page).locator('li.search-result-item > button[data-stop-id]')
}

export function stateTitle(page: Page, level: number, name: string): Locator {
  return page.getByRole('heading', { level, name, exact: true })
}

export function cardTitle(page: Page): Locator {
  return page.locator('.state-title')
}

export function modeToggle(page: Page, name: string): Locator {
  return page.getByRole('group', { name: t('modes.filter') }).getByRole('button', { name, exact: true })
}

export const updatedNow = announce(t('announce.updatedNow'))
export const searchOpen = announce(t('announce.searchOpen'))
export const loadingTitle = t('state.loading.title')

export function mentionsStaleData(text: string): boolean {
  return text.toLocaleLowerCase('fr').includes(t('board.staleShort').toLocaleLowerCase('fr'))
}

export async function waitForFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(resolve)
        })
      }),
  )
}

export async function refreshOnce(page: Page, time: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const requested = page.waitForRequest('**/v1/nearby', { timeout: 3000 }).then(
      () => true,
      () => false,
    )
    await page.clock.fastForward(time)

    if (await requested) {
      await waitForFrames(page)
      return
    }
  }

  throw new Error('The board asked for no refresh')
}

export async function pickStopThroughTheSearch(
  page: Page,
  board: StopBoardFixture,
  query: string,
  answerTheStop?: () => Promise<void>,
): Promise<void> {
  await serveStops(page, [board], { installClock: true })

  if (answerTheStop !== undefined) {
    await answerTheStop()
  }

  await openActivated(page)
  await cardAction(page, t('search.placeholder')).tap()
  await searchField(page).fill(query)
  await searchResults(page).first().tap()
}

export async function openStopBoardThroughTheSearch(page: Page, board: StopBoardFixture, query: string): Promise<void> {
  await pickStopThroughTheSearch(page, board, query)
  await expect(rows(page).first()).toBeVisible()
}
