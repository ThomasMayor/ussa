import { knownTransportModes, TransportMode } from '@nearby-departures/core'
import { announce } from '../src/i18n/announce.ts'
import { numberText } from '../src/i18n/number.ts'
import { t } from '../src/i18n/t.ts'
import { stopBoardAnnouncementOf } from '../src/states/state-copy.ts'
import {
  accessToken,
  expect,
  NearbyFixture,
  openActivated,
  serveNearbyBoard,
  serveStops,
  StopBoardFixture,
  test,
} from './api-fixtures.ts'
import {
  cardAction,
  heard,
  lastHeard,
  modeToggle,
  openStopBoardThroughTheSearch,
  recordHeard,
  rows,
  rowsOfMode,
  searchField,
  searchResults,
  showAllModes,
  stateTitle,
  waitForFrames,
} from './announcements.ts'
import {
  backFromSettings,
  changeAModeInThreeTaps,
  hideModes,
  menuControl,
  menuEntry,
  menuPanel,
  nearbyHeader,
  openSettings,
  openTheMenu,
  settingsHeading,
  stopHeader,
} from './header.ts'
import { expectNearbyRequestsToStayAt } from './requests.ts'
import { readStoredClientStore, refuseEveryStorageWrite, seedStoredText, storedText } from './store.ts'

const heardOnTheMenu = `button:${t('menu.open')}`
const trainsHidden = t('board.modesHidden', { modes: t('mode.many.train') })

test.describe('002 US5 Paramètres and the modes shown (AS-5.2, FR-018, FR-007, SC-007)', () => {
  test('opening Paramètres focuses its heading; on Paramètres the menu marks its entry current (a pill in the button colours since the hand test of 2026-11-29), and picking it closes the menu onto the heading', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    await openTheMenu(page)
    await expect(menuEntry(page, t('settings.title'))).not.toHaveAttribute('aria-current', 'page')
    await menuEntry(page, t('settings.title')).tap()
    await expect(settingsHeading(page)).toBeFocused()
    await expect(menuPanel(page)).toHaveCount(0)

    await openTheMenu(page)
    await expect(menuEntry(page, t('settings.title'))).toHaveAttribute('aria-current', 'page')
    expect(
      await menuEntry(page, t('settings.title')).evaluate((entry) => {
        const style = getComputedStyle(entry)
        const probe = document.createElement('span')
        probe.style.backgroundColor = 'var(--btn)'
        probe.style.color = 'var(--onbtn)'
        entry.append(probe)
        const pill = getComputedStyle(probe)
        const expected = [pill.backgroundColor, pill.color]
        probe.remove()

        return [style.fontWeight, style.boxShadow, style.backgroundColor === expected[0], style.color === expected[1]]
      }),
    ).toEqual(['800', 'none', true, true])
    await menuEntry(page, t('settings.title')).tap()
    await expect(menuPanel(page)).toHaveCount(0)
    await expect(settingsHeading(page)).toBeFocused()

    await backFromSettings(page)
    await expect(rows(page).first()).toBeVisible()
  })

  test('AS-5.2 the nearby header carries no mode filter; modes changed in Paramètres ask nothing while it is shown, then once with the final modes on the return, and the board follows, kept on the device', async ({
    page,
  }) => {
    const requests = await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()
    await expect(nearbyHeader(page).getByRole('button', { name: new RegExp(t('modes.filter')) })).toHaveCount(0)
    await expect(nearbyHeader(page).locator(':scope > :last-child')).toHaveAccessibleName(t('menu.open'))
    await expectNearbyRequestsToStayAt(page, requests, 1)

    await openSettings(page)
    await hideModes(page, [TransportMode.Train, TransportMode.Boat])
    await modeToggle(page, t('mode.boat')).tap()
    await expect(modeToggle(page, t('mode.boat'))).toHaveAttribute('aria-pressed', 'true')
    await page.clock.fastForward('01:01')
    await expectNearbyRequestsToStayAt(page, requests, 1)

    await backFromSettings(page)

    await expect.poll(() => requests.length).toBe(2)
    await expectNearbyRequestsToStayAt(page, requests, 2)
    expect(requests.at(-1)?.hiddenModes).toEqual([TransportMode.Train])
    await expect(rowsOfMode(page, t('mode.train'))).toHaveCount(0)
    await expect(rowsOfMode(page, t('mode.bus')).first()).toBeVisible()
    await expect(page.locator('.board-notice')).toHaveText(trainsHidden)
    await expect
      .poll(async () => (await readStoredClientStore(page)).shownModes)
      .toEqual(knownTransportModes.filter((mode) => mode !== TransportMode.Train))
  })

  test('back from Paramètres focuses the menu control of the nearby board and says « Départs autour de vous. »', async ({
    page,
  }) => {
    await recordHeard(page)
    const requests = await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    await openSettings(page)
    await hideModes(page, [TransportMode.Train])
    await waitForFrames(page)
    const heardBefore = (await heard(page)).length

    await backFromSettings(page)

    await expect.poll(() => requests.length).toBe(2)
    await expect(rowsOfMode(page, t('mode.train'))).toHaveCount(0)
    await waitForFrames(page)
    await expect
      .poll(async () => (await heard(page)).slice(heardBefore))
      .toEqual([{ text: announce(t('announce.board')), focus: heardOnTheMenu }])
  })

  test('AS-5.2 back from Paramètres, when the choice emptied the board, focuses the menu control and says the card that names the hidden modes', async ({
    page,
  }) => {
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinStations)
    await openActivated(page)
    await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()
    await openSettings(page)
    await hideModes(page, [TransportMode.Train])
    await waitForFrames(page)
    const heardBefore = (await heard(page)).length

    await backFromSettings(page)

    const title = t('state.noStopNearby.titleHidden', { modes: t('mode.many.train'), radius: numberText(300) })
    await expect(stateTitle(page, 1, title)).toBeVisible()
    await expect(menuControl(page)).toBeFocused()
    await waitForFrames(page)
    await expect
      .poll(async () => (await heard(page)).slice(heardBefore))
      .toEqual([{ text: announce(title), focus: heardOnTheMenu }])
  })

  test('a refused write of a mode toggled in Paramètres keeps it for the session, the board follows, and it says, heard and shown, that the choice will not be kept', async ({
    page,
  }) => {
    const seeded = JSON.stringify({ schemaVersion: 1, accessToken, shownModes: knownTransportModes })
    await seedStoredText(page, seeded)
    await refuseEveryStorageWrite(page)
    await recordHeard(page)
    const requests = await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await page.goto('/')
    await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()
    await openSettings(page)
    await expect(page.locator('.message-strip')).toHaveCount(0)

    await modeToggle(page, t('mode.train')).tap()

    await expect(modeToggle(page, t('mode.train'))).toHaveAttribute('aria-pressed', 'false')
    await expect(modeToggle(page, t('mode.train'))).toBeFocused()
    await expect(page.locator('.message-strip')).toHaveText(t('modes.notKept'))
    await expect.poll(() => lastHeard(page)).toBe(announce(trainsHidden, t('modes.notKept')))
    expect(await storedText(page)).toBe(seeded)

    await backFromSettings(page)
    await expect(rowsOfMode(page, t('mode.train'))).toHaveCount(0)
    await expect(rowsOfMode(page, t('mode.bus')).first()).toBeVisible()
    await expect.poll(() => requests.at(-1)?.hiddenModes).toEqual([TransportMode.Train])
    await openSettings(page)
    await expect(modeToggle(page, t('mode.train'))).toHaveAttribute('aria-pressed', 'false')
    expect(await storedText(page)).toBe(seeded)
  })

  test('a refused write of « Afficher tous les modes » shows every mode for the session and says, heard and in the board notice, that the choice will not be kept (FR-007, owner decision of 2026-11-29)', async ({
    page,
  }) => {
    const seeded = JSON.stringify({
      schemaVersion: 1,
      accessToken,
      shownModes: knownTransportModes.filter((mode) => mode !== TransportMode.Train),
    })
    await seedStoredText(page, seeded)
    await refuseEveryStorageWrite(page)
    await recordHeard(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinStations)
    await page.goto('/')
    await expect(showAllModes(page)).toBeVisible()

    await showAllModes(page).tap()

    await expect(rowsOfMode(page, t('mode.train')).first()).toBeVisible()
    await expect(page.locator('.board-notice')).toHaveText(t('modes.notKept'))
    await expect.poll(() => lastHeard(page)).toBe(announce(t('announce.allModes'), t('modes.notKept')))
    expect(await storedText(page)).toBe(seeded)
  })

  test('SC-007 the modes change in 3 taps from the nearby board (menu, Paramètres, the mode)', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.CornavinBoth)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    await changeAModeInThreeTaps(page)
  })

  test.describe('without a position', () => {
    test.use({ permissions: [] })

    test('Paramètres opened from a stop board leaves that board showing every mode, and back says the stop board', async ({
      page,
    }) => {
      await recordHeard(page)
      await openStopBoardThroughTheSearch(page, StopBoardFixture.CornavinTpg, 'cornavin')
      await expect(rowsOfMode(page, t('mode.tram')).first()).toBeVisible()
      await openSettings(page)
      await hideModes(page, [TransportMode.Tram, TransportMode.Bus])
      await waitForFrames(page)
      const heardBefore = (await heard(page)).length

      await backFromSettings(page)

      await expect(stopHeader(page)).toBeVisible()
      await expect(rowsOfMode(page, t('mode.tram')).first()).toBeVisible()
      await expect(rowsOfMode(page, t('mode.bus')).first()).toBeVisible()
      await waitForFrames(page)
      await expect
        .poll(async () => (await heard(page)).slice(heardBefore))
        .toEqual([{ text: stopBoardAnnouncementOf('Genève, gare Cornavin'), focus: heardOnTheMenu }])
    })

    test('Paramètres opened from the search, a mode hidden, then back and a result opened: its stop board shows every mode', async ({
      page,
    }) => {
      await recordHeard(page)
      await serveStops(page, [StopBoardFixture.CornavinTpg], { installClock: true })
      await openActivated(page)
      await cardAction(page, t('search.placeholder')).tap()
      await expect(searchField(page)).toBeFocused()
      await openSettings(page)
      await hideModes(page, [TransportMode.Tram])

      await backFromSettings(page)

      await expect(searchField(page)).toBeVisible()
      await expect(menuControl(page)).toBeFocused()
      await expect.poll(() => lastHeard(page)).toBe(announce(t('announce.searchOpen')))
      await searchField(page).fill('cornavin')
      await searchResults(page).first().tap()
      await expect(stopHeader(page)).toBeVisible()
      await expect(rowsOfMode(page, t('mode.tram')).first()).toBeVisible()
    })

    test('SC-007 the modes change in 3 taps from a stop board', async ({ page }) => {
      await openStopBoardThroughTheSearch(page, StopBoardFixture.CornavinTpg, 'cornavin')

      await changeAModeInThreeTaps(page)
    })

    test('SC-007 the modes change in 3 taps from the search', async ({ page }) => {
      await serveStops(page, [StopBoardFixture.CornavinTpg], { installClock: true })
      await openActivated(page)
      await cardAction(page, t('search.placeholder')).tap()
      await expect(searchField(page)).toBeFocused()

      await changeAModeInThreeTaps(page)
    })
  })
})
