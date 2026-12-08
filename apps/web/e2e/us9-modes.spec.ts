import { TransportMode } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { modesLabel, modesOfLabel } from '../src/board/mode-label.ts'
import { announce } from '../src/i18n/announce.ts'
import { numberText } from '../src/i18n/number.ts'
import { t } from '../src/i18n/t.ts'
import {
  expect,
  failNearbyRequestsWithStatus,
  hiddenModesOfRequest,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  test,
} from './api-fixtures.ts'
import {
  boardAnswerOfAge,
  departures,
  firstCardAction,
  heard,
  modeToggle,
  recordHeard,
  rows,
  rowsOfMode,
  serveEmptyBoard,
  showAllModes,
  tapShowAllModesWhileTheAnswerIsHeld,
  waitForFrames,
} from './announcements.ts'
import { backFromSettings, backFromSettingsOnceAnswered, nearbyHeader, openSettings } from './header.ts'
import { expectNearbyRequestsToStayAt } from './requests.ts'

const storeKey = 'nearby-departures'
const allModesShown = announce(t('announce.allModes'))

async function expectShowAllModesFirstAndPrimary(page: Page): Promise<void> {
  await expect(firstCardAction(page)).toHaveText(t('state.action.showAllModes'))
  await expect(firstCardAction(page)).toHaveClass(/\bstate-action-primary\b/)
}

async function expectEveryModeShown(page: Page): Promise<void> {
  await expect(page.locator('.board-notice')).toBeEmpty()
  await openSettings(page)
  for (const mode of [t('mode.bus'), t('mode.tram'), t('mode.train'), t('mode.boat'), t('mode.cableTransport')]) {
    await expect(modeToggle(page, mode)).toHaveAttribute('aria-pressed', 'true')
  }
}

async function reopenWithEveryModeAsked(page: Page): Promise<void> {
  const asked = page.waitForRequest('**/v1/nearby')
  await page.goto('/')
  expect(hiddenModesOfRequest(await asked)).toEqual([])
}

test.describe('US9 choose the modes shown', () => {
  test('AS-9.1 hides the departures of a mode turned off in Paramètres, asked once on the return with the final modes, and says that a mode is hidden', async ({
    page,
  }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()
    await expect.poll(() => requests.length).toBe(1)

    await openSettings(page)
    await expect(modeToggle(page, t('mode.train'))).toHaveAttribute('aria-pressed', 'true')
    await modeToggle(page, t('mode.train')).tap()
    await modeToggle(page, t('mode.tram')).tap()
    await modeToggle(page, t('mode.tram')).tap()
    await expect(modeToggle(page, t('mode.train'))).toHaveAttribute('aria-pressed', 'false')
    await expect(modeToggle(page, t('mode.tram'))).toHaveAttribute('aria-pressed', 'true')
    await page.clock.fastForward('01:01')
    await expectNearbyRequestsToStayAt(page, requests, 1)

    await backFromSettings(page)

    await expect(rowsOfMode(page, t('mode.train'))).toHaveCount(0)
    await expect(rowsOfMode(page, t('mode.bus')).first()).toBeVisible()
    await expect(page.locator('.board-notice')).toHaveText(t('board.modesHidden', { modes: t('mode.many.train') }))
    await expect.poll(() => requests.length).toBe(2)
    await expectNearbyRequestsToStayAt(page, requests, 2)
    expect(requests.at(-1)?.hiddenModes).toEqual(['Train'])
    await expect(nearbyHeader(page).getByRole('button', { name: new RegExp(t('modes.filter')) })).toHaveCount(0)
  })

  test('AS-9.3 leaves out the nearby stop served only by the hidden modes', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await page
      .getByRole('group', { name: t('board.view') })
      .getByRole('button', { name: t('board.view.byStop') })
      .tap()
    await expect(page.locator('.stop-group-name')).toHaveText(['gare Cornavin', 'Genève'])

    await openSettings(page)
    await modeToggle(page, t('mode.train')).tap()
    await backFromSettings(page)

    await expect(page.locator('.stop-group-name')).toHaveText(['gare Cornavin'])
  })

  test('AS-9.3 keeps a stop in France, whose atlas modes are incomplete, with its buses when trams are hidden (owner decision, Phase 10)', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.AnnemasseDeffaugt)
    await openActivated(page)
    await expect(rowsOfMode(page, t('mode.tram')).first()).toBeVisible()

    await openSettings(page)
    await modeToggle(page, t('mode.tram')).tap()
    await backFromSettings(page)

    await expect(rowsOfMode(page, t('mode.tram'))).toHaveCount(0)
    await expect(rowsOfMode(page, t('mode.bus')).first()).toBeVisible()
  })

  test('keeps the modes reachable in Paramètres when the hidden modes empty the board kept through a failure (review cycle 13)', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await failNearbyRequestsWithStatus(page, {
      status: 503,
      body: { error: { code: 'ProviderUnavailable', message: 'The provider does not answer' } },
    })
    await page.clock.fastForward('01:00')
    await expect(page.locator('.status-banner')).toBeVisible()

    await openSettings(page)
    for (const mode of [t('mode.bus'), t('mode.tram'), t('mode.train')]) {
      await modeToggle(page, mode).tap()
    }

    await backFromSettings(page)

    await expect(rows(page)).toHaveCount(0)
    await expect(page.locator('.board-notice')).toContainText(t('mode.many.train'))

    await openSettings(page)
    await modeToggle(page, t('mode.bus')).tap()
    await backFromSettings(page)
    await expect(rowsOfMode(page, t('mode.bus')).first()).toBeVisible()
  })

  test('AS-9.2 keeps a mode off after the app is closed and opened again', async ({ page }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()
    await openSettings(page)
    await modeToggle(page, t('mode.train')).tap()
    await backFromSettings(page)
    await expect(rowsOfMode(page, t('mode.train'))).toHaveCount(0)

    await page.goto('/')

    await expect(rowsOfMode(page, t('mode.bus')).first()).toBeVisible()
    await expect(rowsOfMode(page, t('mode.train'))).toHaveCount(0)
    await expect(page.locator('.board-notice')).toHaveText(t('board.modesHidden', { modes: t('mode.many.train') }))
    await expect.poll(() => requests.at(-1)?.hiddenModes).toEqual(['Train'])
    await openSettings(page)
    await expect(modeToggle(page, t('mode.train'))).toHaveAttribute('aria-pressed', 'false')
  })

  test('AS-9.4 keeps the last mode on, and Paramètres stays reachable when nothing is left to show', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)
    for (const mode of [t('mode.bus'), t('mode.tram'), t('mode.train'), t('mode.boat')]) {
      await modeToggle(page, mode).tap()
    }

    const lastOn = modeToggle(page, t('mode.cableTransport'))
    await expect(lastOn).toHaveAttribute('aria-pressed', 'true')
    await expect(lastOn).toHaveAttribute('aria-disabled', 'true')
    await lastOn.tap({ force: true })
    await expect(lastOn).toHaveAttribute('aria-pressed', 'true')
    await backFromSettings(page)

    await expect(
      page.getByRole('heading', {
        name: t('state.noStopNearby.titleShown', { modes: t('mode.of.cableTransport'), radius: 300 }),
      }),
    ).toBeVisible()

    await openSettings(page)
    await expect(lastOn).toHaveAttribute('aria-disabled', 'true')
    await modeToggle(page, t('mode.bus')).tap()
    await expect(lastOn).not.toHaveAttribute('aria-disabled', 'true')
    await backFromSettings(page)
    await expect(rowsOfMode(page, t('mode.bus')).first()).toBeVisible()
  })

  test('AS-9.6 hiding Train empties the board, the title names it and the notice does not repeat it (decision 33); "Afficher tous les modes" shows them all, kept on reopen', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinStations)
    await openActivated(page)
    await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()

    await openSettings(page)
    await modeToggle(page, t('mode.train')).tap()
    await backFromSettingsOnceAnswered(page)

    await expect(rows(page)).toHaveCount(0)
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: t('state.noStopNearby.titleHidden', { modes: t('mode.many.train'), radius: numberText(300) }),
        exact: true,
      }),
    ).toBeVisible()
    await expect(page.locator('.board-notice')).toHaveCount(1)
    await expect(page.locator('.board-notice')).toBeEmpty()

    await expect(showAllModes(page)).toBeVisible()
    await expectShowAllModesFirstAndPrimary(page)
    const heardBefore = (await heard(page)).length
    const held = await tapShowAllModesWhileTheAnswerIsHeld(page)
    expect(held.askedHiddenModes).toEqual([])
    expect((await heard(page)).slice(heardBefore)).toEqual([])

    held.release(await boardAnswerOfAge(page, NearbyFixture.CornavinStations, 0))
    await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()
    await expect(departures(page)).toBeFocused()
    await waitForFrames(page)
    expect((await heard(page)).slice(heardBefore)).toEqual([
      { text: allModesShown, focus: `ul:${t('board.departures')}` },
    ])
    await reopenWithEveryModeAsked(page)

    await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()
    await expectEveryModeShown(page)
  })

  test('AS-9.6 hiding Train on a board left empty names it in the title, and the notice does not repeat it (decision 33)', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await serveEmptyBoard(page)
    await openActivated(page)
    await expect(page.getByRole('heading', { level: 1, name: t('state.emptyBoard.title'), exact: true })).toBeVisible()

    await openSettings(page)
    await modeToggle(page, t('mode.train')).tap()
    await backFromSettings(page)

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: t('state.emptyBoard.titleHidden', { modes: t('mode.many.train') }),
        exact: true,
      }),
    ).toBeVisible()
    await expect(page.locator('.board-notice')).toHaveCount(1)
    await expect(page.locator('.board-notice')).toBeEmpty()
  })

  test('AS-9.6 no stop nearby with 1 or 2 modes shown names them in the title, the notice keeps the hidden ones; "Afficher tous les modes" shows them all, kept on reopen', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.NoStopNearby)
    await openActivated(page)
    const radius = numberText(300)
    await expect(
      page.getByRole('heading', { level: 1, name: t('state.noStopNearby.title', { radius }), exact: true }),
    ).toBeVisible()

    await openSettings(page)
    for (const mode of [t('mode.bus'), t('mode.tram'), t('mode.train')]) {
      await modeToggle(page, mode).tap()
    }

    await backFromSettingsOnceAnswered(page)

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: t('state.noStopNearby.titleShown', {
          modes: modesOfLabel([TransportMode.Boat, TransportMode.CableTransport]),
          radius,
        }),
        exact: true,
      }),
    ).toBeVisible()
    await expect(page.locator('.board-notice')).toHaveText(
      t('board.modesHidden', { modes: modesLabel([TransportMode.Bus, TransportMode.Tram, TransportMode.Train]) }),
    )

    await expect(showAllModes(page)).toBeVisible()
    await expectShowAllModesFirstAndPrimary(page)
    const heardBefore = (await heard(page)).length
    const held = await tapShowAllModesWhileTheAnswerIsHeld(page)
    expect(held.askedHiddenModes).toEqual([])
    expect((await heard(page)).slice(heardBefore)).toEqual([])

    held.release(await boardAnswerOfAge(page, NearbyFixture.NoStopNearby, 0))
    const everyModeTitle = page.getByRole('heading', {
      level: 1,
      name: t('state.noStopNearby.title', { radius }),
      exact: true,
    })
    await expect(everyModeTitle).toBeFocused()
    await expect(showAllModes(page)).toHaveCount(0)
    await waitForFrames(page)
    expect((await heard(page)).slice(heardBefore)).toEqual([
      { text: allModesShown, focus: `h1:${t('state.noStopNearby.title', { radius })}` },
    ])
    await reopenWithEveryModeAsked(page)

    await expect(everyModeTitle).toBeVisible()
    await expectEveryModeShown(page)
  })

  for (const [name, stored] of [
    ['missing', undefined],
    ['corrupt', '{"schemaVersion":1,"shownModes":"boats'],
    ['from an unknown version', '{"schemaVersion":99,"shownModes":["Bus"]}'],
    ['with an empty choice', '{"schemaVersion":1,"shownModes":[]}'],
  ] as const) {
    test(`AS-9.5 shows all modes when the stored choice is ${name}`, async ({ page }) => {
      if (stored !== undefined) {
        await page.addInitScript(
          ([key, value]) => {
            if (window.sessionStorage.getItem('seeded') === null) {
              window.localStorage.setItem(key, value)
              window.sessionStorage.setItem('seeded', 'yes')
            }
          },
          [storeKey, stored] as const,
        )
      }

      await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
      await openActivated(page)

      await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()
      await expect(rowsOfMode(page, t('mode.tram')).first()).toBeVisible()
      await expect(page.locator('.board-notice')).toBeEmpty()
      await openSettings(page)
      for (const mode of [t('mode.bus'), t('mode.tram'), t('mode.train'), t('mode.boat'), t('mode.cableTransport')]) {
        await expect(modeToggle(page, mode)).toHaveAttribute('aria-pressed', 'true')
      }
    })
  }
})
