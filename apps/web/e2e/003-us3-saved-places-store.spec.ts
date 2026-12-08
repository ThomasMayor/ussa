import { t } from '../src/i18n/t.ts'
import { expect, test } from './api-fixtures.ts'
import { rows } from './announcements.ts'
import { apiRequestsOf, bodyProblemsOf, recordRequests } from './requests.ts'
import {
  bureau,
  expectTheBoardAround,
  keysOf,
  maison,
  openWithPlaces,
  placeOpen,
  plainpalais,
  pointOfMaison,
  quietStrip,
  renameControl,
  renameField,
  savePositionShortcut,
  storedPlaces,
} from './saved-places.ts'
import { favouriteNames, goHomeThroughTheHouse, relaunchOffline, startEditing, startHeading } from './start.ts'
import { minute } from './start-scenarios.ts'
import { controlStorageWrites } from './store.ts'

test.describe('003 US3 saved places on the device only (FR-014, AS-3.5, AS-3.6, SC-004)', () => {
  test('AS-3.5: the saved places are all there after the app is closed and reopened offline, with their names and in their order', async ({
    page,
  }) => {
    await openWithPlaces(page, [maison, plainpalais, bureau])
    await expect(rows(page).first()).toBeVisible()
    const before = await storedPlaces(page)

    const reopened = await relaunchOffline(page, 5 * minute)
    await goHomeThroughTheHouse(reopened)

    await expect(favouriteNames(reopened)).toHaveText([/Maison$/, 'Plainpalais', /Travail$/])
    expect(await storedPlaces(reopened)).toEqual(before)
    expect(before).toEqual([maison, bureau])
  })

  test('AS-3.6: no request carries the list of places or a name; opening a place sends its point as a position, and naming a new one sends a box', async ({
    page,
  }) => {
    const recorded = recordRequests(page)
    await openWithPlaces(page, [plainpalais, maison, bureau])
    await expect(rows(page).first()).toBeVisible()

    await savePositionShortcut(page).tap()
    await expect(quietStrip(page)).toBeVisible()
    await goHomeThroughTheHouse(page)
    await startEditing(page)
    await renameControl(page, 'Maison').tap()
    await renameField(page).fill('Chez moi')
    await renameField(page).press('Enter')
    await expect(renameControl(page, 'Chez moi')).toBeVisible()
    await placeOpen(page, maison).tap()
    await expectTheBoardAround(page, 'Chez moi')
    await expect(rows(page).first()).toBeVisible()

    const requests = apiRequestsOf(recorded)
    const sent = JSON.stringify(requests)
    expect(bodyProblemsOf(recorded)).toEqual([])
    expect(requests.length).toBeGreaterThan(2)

    for (const kept of ['Maison', 'Chez moi', 'Travail', maison.id, bureau.id, 'defaultName', 'favourites', 'Lieu']) {
      expect(sent, kept).not.toContain(kept)
    }

    const aroundThePlace = requests.filter(
      ({ url, body }) =>
        new URL(url).pathname === '/v1/nearby' && JSON.stringify(body).includes(String(maison.latitude)),
    )
    expect(aroundThePlace.length).toBeGreaterThan(0)
    expect(aroundThePlace.at(-1)?.body).toMatchObject(pointOfMaison)
    expect(keysOf(aroundThePlace.at(-1)?.body)).toEqual([
      'hiddenModes',
      'latitude',
      'longitude',
      'maxStops',
      'radiusMeters',
    ])

    const naming = requests.filter(({ url }) => new URL(url).pathname === '/v1/map-stops')
    expect(naming).toHaveLength(1)
    expect(keysOf(naming[0]?.body)).toEqual(['east', 'north', 'south', 'west'])
  })

  test('a refused save is said and never claimed: no place in the list, no strip of success (edge case)', async ({
    page,
  }) => {
    await controlStorageWrites(page)
    await openWithPlaces(page, [plainpalais])
    await expect(rows(page).first()).toBeVisible()
    await page.evaluate(() => {
      Reflect.set(window, 'e2eRefuseWrites', true)
    })

    await savePositionShortcut(page).tap()

    await expect(page.locator('.message-strip')).toContainText(t('refused.positionSave'))
    await expect(quietStrip(page)).toHaveCount(0)
    await goHomeThroughTheHouse(page)
    await expect(startHeading(page)).toBeVisible()
    await expect(favouriteNames(page)).toHaveText(['Plainpalais'])
  })
})
