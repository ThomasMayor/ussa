import { StartChoiceKind } from '@nearby-departures/core'
import { t } from '../src/i18n/t.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'
import { cardTitle, heardTexts, holdGeolocation, recordHeard, rows } from './announcements.ts'
import { menuEntry, menuPanel, openTheMenu } from './header.ts'
import { mapTestTimeoutMilliseconds, openTheBoardWithTheMap } from './map.ts'
import { serveMap } from './map-fixtures.ts'
import { backToMyPosition, chooseAPlace, openTheLocationDeniedCard, placeBand } from './place.ts'
import { accuracyTitle, openWithPlaces, quietStrip, savePositionShortcut, storedPlaces } from './saved-places.ts'
import { storedReopenChoice } from './start.ts'

const rider = { latitude: 46.2047, longitude: 6.143 }
const saveName = t('position.accuracy.save')
const cancelName = t('position.accuracy.cancel')

test.describe('003 US3 « Enregistrer ma position actuelle » (FR-011a, AS-3.9, AS-3.10, SC-003, rules 25 to 27)', () => {
  test('AS-3.9, SC-003: one tap at the end of the list saves the position as a place named after its nearest stop; the board stays around the rider', async ({
    page,
  }) => {
    await recordHeard(page)
    const { nearbyRequests } = await openWithPlaces(page, [])
    await expect(rows(page).first()).toBeVisible()
    const asked = nearbyRequests.length

    await savePositionShortcut(page).tap()

    await expect(quietStrip(page)).toContainText("position enregistrée dans vos favoris · Près de l'arrêt")
    const [saved] = await storedPlaces(page)
    expect(saved).toMatchObject(rider)
    expect(saved?.name).toMatch(/^Près de l'arrêt /)
    expect(Object.keys(saved ?? {}).sort()).toEqual(['defaultName', 'id', 'kind', 'latitude', 'longitude', 'name'])
    await expect(placeBand(page)).toHaveCount(0)
    await expect(rows(page).first()).toBeVisible()
    expect(nearbyRequests).toHaveLength(asked)
    expect(await storedReopenChoice(page)).toBe(StartChoiceKind.Nearby)
    await expect
      .poll(() => heardTexts(page))
      .toContainEqual(expect.stringMatching(/^Position enregistrée dans vos favoris\. Près de l'arrêt .+\.$/))
  })

  test('AS-3.9: the menu entry « Enregistrer ma position » does the same in two taps from anywhere on the board, a sixth entry', async ({
    page,
  }) => {
    await openWithPlaces(page, [])
    await expect(rows(page).first()).toBeVisible()

    await openTheMenu(page)
    await expect(menuPanel(page).getByRole('button')).toHaveCount(6)
    await menuEntry(page, t('menu.savePosition')).tap()

    await expect(menuPanel(page)).toHaveCount(0)
    await expect(quietStrip(page)).toBeVisible()
    await expect(savePositionShortcut(page)).toBeFocused()
    expect(await storedPlaces(page)).toHaveLength(1)
  })

  test('AS-3.9: with a screen reader and the keyboard, the shortcut is a button of the list that saves on Enter', async ({
    page,
  }) => {
    await openWithPlaces(page, [])
    await expect(rows(page).first()).toBeVisible()

    await savePositionShortcut(page).focus()
    await page.keyboard.press('Enter')

    await expect(quietStrip(page)).toBeVisible()
    expect(await storedPlaces(page)).toHaveLength(1)
  })

  test('AS-3.10: a poor position is told before saving, with « Enregistrer » and « Annuler », wherever the shortcut is used', async ({
    page,
    context,
  }) => {
    await context.setGeolocation({ ...rider, accuracy: 180 })
    await openWithPlaces(page, [])
    await expect(rows(page).first()).toBeVisible()

    await savePositionShortcut(page).tap()
    await expect(accuracyTitle(page, 180)).toBeFocused()
    await expect(page.getByText(t('position.accuracy.text'))).toBeVisible()
    await expect(savePositionShortcut(page)).toHaveCount(0)
    expect(await storedPlaces(page)).toEqual([])

    await page.getByRole('button', { name: cancelName, exact: true }).tap()
    await expect(savePositionShortcut(page)).toBeFocused()
    expect(await storedPlaces(page)).toEqual([])

    await openTheMenu(page)
    await menuEntry(page, t('menu.savePosition')).tap()
    await expect(accuracyTitle(page, 180)).toBeFocused()
    await page.getByRole('button', { name: saveName, exact: true }).tap()

    await expect(quietStrip(page)).toBeVisible()
    await expect(savePositionShortcut(page)).toBeFocused()
    expect(await storedPlaces(page)).toHaveLength(1)
  })

  test('the shortcut stands on a state card that holds a position, and asks there too for a poor one (rule 25)', async ({
    page,
    context,
  }) => {
    await context.setGeolocation({ ...rider, accuracy: 180 })
    await serveNearbyBoard(page, NearbyFixture.NoStopNearby)
    await serveMap(page)
    await openActivated(page)
    await expect(cardTitle(page)).toBeVisible()

    await expect(page.locator('.state-message').getByRole('button', { name: t('position.save') })).toBeVisible()
    await savePositionShortcut(page).tap()
    await expect(page.locator('.state-message').locator(accuracyTitle(page, 180))).toBeFocused()

    await page.getByRole('button', { name: saveName, exact: true }).tap()
    await expect(quietStrip(page)).toBeVisible()
    expect(await storedPlaces(page)).toHaveLength(1)
  })

  test('AS-3.10: the shortcut and its menu entry are not offered while the position is looked for, nor when it is refused', async ({
    page,
  }) => {
    await holdGeolocation(page)
    await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
    await openActivated(page)
    await expect(cardTitle(page)).toHaveText(t('state.locating.title'))

    await expect(savePositionShortcut(page)).toHaveCount(0)
    await openTheMenu(page)
    await expect(menuPanel(page).getByRole('button')).toHaveCount(5)
    await expect(menuEntry(page, t('menu.savePosition'))).toHaveCount(0)
  })

  test('AS-3.10: neither is offered on the location-denied card', async ({ page }) => {
    await openTheLocationDeniedCard(page)

    await expect(savePositionShortcut(page)).toHaveCount(0)
    await openTheMenu(page)
    await expect(menuPanel(page).getByRole('button')).toHaveCount(5)
  })

  test.describe('with a place in use', () => {
    test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

    test('AS-3.10: neither is offered while a place is in use, and both come back with « Ma position »', async ({
      page,
    }) => {
      await openTheBoardWithTheMap(page, { shown: true })
      await expect(savePositionShortcut(page)).toHaveCount(1)

      await chooseAPlace(page)
      await expect(rows(page).first()).toBeVisible()

      await expect(savePositionShortcut(page)).toHaveCount(0)
      await openTheMenu(page)
      await expect(menuPanel(page).getByRole('button')).toHaveCount(5)
      await page.keyboard.press('Escape')

      await backToMyPosition(page).tap()
      await expect(rows(page).first()).toBeVisible()

      await expect(savePositionShortcut(page)).toHaveCount(1)
      await openTheMenu(page)
      await expect(menuPanel(page).getByRole('button')).toHaveCount(6)
    })
  })
})
