import { FavouriteKind } from '@nearby-departures/core'
import { t } from '../src/i18n/t.ts'
import { expect, test } from './api-fixtures.ts'
import { heardTexts, recordHeard, rows } from './announcements.ts'
import { mapTestTimeoutMilliseconds, openTheBoardWithTheMap } from './map.ts'
import { chooseAPlace, nearbyBodies, placeBand, placeName, pointOf } from './place.ts'
import {
  bandSave,
  expectTheBoardAround,
  maison,
  openWithPlaces,
  placeOpen,
  placeRowButton,
  plainpalais,
  pointOfMaison,
  quietStrip,
  quoted,
  renameControl,
  renameField,
  stopEntryOf,
  storedPlaces,
} from './saved-places.ts'
import {
  favouriteNames,
  favouriteOpens,
  goHomeThroughTheHouse,
  moveUpControl,
  openFavouritesFromTheMenu,
  removeControl,
  startEditing,
  undoControl,
  undoRow,
  vernierFavourite,
} from './start.ts'
import { readStoredClientStore } from './store.ts'

const vernier = stopEntryOf(vernierFavourite)

test.describe('003 US3 saved places in the favourites list (FR-011 to FR-013, AS-3.1 to AS-3.4, AS-3.7, SC-003)', () => {
  test.describe('saving the place in use', () => {
    test.describe.configure({ timeout: mapTestTimeoutMilliseconds })

    test('AS-3.1, SC-003: one tap saves the place in use at the end of the list, named after its nearest stop, and a screen reader hears it', async ({
      page,
    }) => {
      await recordHeard(page)
      await openTheBoardWithTheMap(page, { shown: true })
      await chooseAPlace(page)
      await expect(rows(page).first()).toBeVisible()
      await expect(placeName(page)).toContainText("Près de l'arrêt")
      const name = (await placeName(page).innerText()).replace(/^Lieu\s?:\s*/, '')

      await bandSave(page).tap()

      await expect(quietStrip(page)).toHaveText(t('place.saved'))
      await expect(bandSave(page)).toHaveCount(0)
      await expect(placeName(page)).toBeFocused()
      await expect(placeBand(page)).toBeVisible()
      await expect.poll(() => heardTexts(page)).toContain('Lieu ajouté aux favoris.')
      const [saved] = await storedPlaces(page)
      expect(saved).toMatchObject({ kind: FavouriteKind.Place, name, defaultName: name })
      expect(Object.keys(saved ?? {}).sort()).toEqual(['defaultName', 'id', 'kind', 'latitude', 'longitude', 'name'])

      await openFavouritesFromTheMenu(page)

      await expect(favouriteNames(page).last()).toHaveText(new RegExp(`^Lieu\\s?:\\s*${name}$`))
      await expect(favouriteOpens(page).last().locator('svg')).toBeVisible()
      await expect(placeRowButton(page, name)).toBeVisible()
    })

    test('AS-3.1, FR-013a: the saved place stays the place in use, its board counts at once as the reopen board, and a reload opens it again', async ({
      page,
    }) => {
      const bodies = nearbyBodies(page)
      await openTheBoardWithTheMap(page, { shown: true })
      await chooseAPlace(page)
      await expect(rows(page).first()).toBeVisible()
      const asked = bodies.length
      const place = pointOf(bodies.at(-1))

      await bandSave(page).tap()
      await expect(quietStrip(page)).toBeVisible()

      const [saved] = await storedPlaces(page)
      const { startChoice } = await readStoredClientStore(page)
      expect(saved).toMatchObject(place)
      expect(startChoice).toMatchObject({ kind: 'Place', placeId: saved?.id })
      expect(JSON.stringify(startChoice)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
      expect(bodies).toHaveLength(asked)

      await page.reload()

      await expect(placeBand(page)).toBeVisible()
      await expect(bandSave(page)).toHaveCount(0)
      await expect.poll(() => pointOf(bodies.at(-1))).toEqual(place)
    })
  })

  test('AS-3.2: a place is renamed in its row, the list shows the new name, and an empty name gives the default one back', async ({
    page,
  }) => {
    await recordHeard(page)
    await openWithPlaces(page, [plainpalais, maison])
    await goHomeThroughTheHouse(page)
    await startEditing(page)

    await renameControl(page, 'Maison').tap()
    await expect(renameField(page)).toBeFocused()
    await expect(renameField(page)).toHaveValue('Maison')
    await renameField(page).fill('Chez moi')
    await renameField(page).press('Enter')

    await expect(placeRowButton(page, 'Chez moi')).toBeVisible()
    await expect(renameControl(page, 'Chez moi')).toBeFocused()
    await expect.poll(() => heardTexts(page)).toContain('Lieu renommé\u00A0: Chez moi.')
    expect(await storedPlaces(page)).toEqual([{ ...maison, name: 'Chez moi' }])

    await renameControl(page, 'Chez moi').tap()
    await renameField(page).fill('')
    await page.getByRole('button', { name: t('favourites.rename.save'), exact: true }).tap()

    await expect(placeRowButton(page, "Près de l'arrêt Bel-Air")).toBeVisible()
    expect(await storedPlaces(page)).toEqual([{ ...maison, name: maison.defaultName }])
  })

  test('AS-3.2: the rename field stops at 40 characters, counts them, and « Annuler » changes nothing', async ({
    page,
  }) => {
    await openWithPlaces(page, [maison])
    await goHomeThroughTheHouse(page)
    await startEditing(page)
    await renameControl(page, 'Maison').tap()

    await renameField(page).fill('a'.repeat(45))

    await expect(renameField(page)).toHaveValue('a'.repeat(40))
    await expect(page.locator('.rename-place-count')).toHaveText('40 / 40')

    await page.getByRole('button', { name: t('favourites.rename.cancel'), exact: true }).tap()
    await expect(renameControl(page, 'Maison')).toBeFocused()
    expect(await storedPlaces(page)).toEqual([maison])
  })

  test("AS-3.3, SC-003: one tap on a saved place of Page d'accueil opens the nearby board around it, named by its name", async ({
    page,
  }) => {
    await recordHeard(page)
    const { nearbyRequests } = await openWithPlaces(page, [plainpalais, maison])
    await goHomeThroughTheHouse(page)

    await placeOpen(page, maison).tap()

    await expectTheBoardAround(page, 'Maison')
    await expect(placeName(page)).toBeFocused()
    await expect(rows(page).first()).toBeVisible()
    await expect(page.locator('.walk-gate')).toHaveCount(0)
    await expect(bandSave(page)).toHaveCount(0)
    expect(nearbyRequests.at(-1)).toMatchObject(pointOfMaison)
    await expect
      .poll(() => heardTexts(page))
      .toContainEqual(expect.stringMatching(/^Départs autour de «\u00A0Maison\u00A0», pas autour de vous\./))
  })

  test('AS-3.3: a saved place opens from Favoris too', async ({ page }) => {
    const { nearbyRequests } = await openWithPlaces(page, [maison])
    await openFavouritesFromTheMenu(page)

    await placeOpen(page, maison).tap()

    await expectTheBoardAround(page, 'Maison')
    await expect.poll(() => nearbyRequests.at(-1)).toMatchObject(pointOfMaison)
  })

  test('AS-3.4: a place moves among the stops and is removed with undo, as a stop is, in the one order of the list', async ({
    page,
  }) => {
    await openWithPlaces(page, [plainpalais, maison, vernier])
    await goHomeThroughTheHouse(page)
    await startEditing(page)

    await moveUpControl(page, quoted('Maison')).tap()
    await expect(favouriteOpens(page).first()).toHaveAttribute('data-favourite-id', maison.id)
    expect((await readStoredClientStore(page)).favourites.map(({ id }) => id)).toEqual([
      maison.id,
      plainpalais.id,
      vernier.id,
    ])

    await removeControl(page, quoted('Maison')).tap()
    await expect(undoRow(page)).toContainText(t('favourites.undo.text', { stop: quoted('Maison') }))
    await expect(favouriteOpens(page)).toHaveCount(2)
    expect(await storedPlaces(page)).toEqual([])

    await undoControl(page, quoted('Maison')).tap()
    await expect(placeOpen(page, maison)).toBeFocused()
    expect((await readStoredClientStore(page)).favourites[0]).toEqual(maison)
  })

  test('AS-3.7: with a screen reader and the keyboard, a place says it is a place and can be opened, renamed, moved and removed', async ({
    page,
  }) => {
    await openWithPlaces(page, [plainpalais, maison])
    await goHomeThroughTheHouse(page)

    await expect(placeRowButton(page, 'Maison')).toBeVisible()
    await startEditing(page)
    const row = page.locator('ul.favourites-list li', { has: page.locator(`[data-favourite-id="${maison.id}"]`) })
    await expect(row.getByRole('button')).toHaveText([/Maison/, '', '', ''])
    expect(await row.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.ariaLabel))).toEqual([
      null,
      'Renommer «\u00A0Maison\u00A0»',
      'Monter «\u00A0Maison\u00A0»',
      'Retirer «\u00A0Maison\u00A0» des favoris',
    ])

    await renameControl(page, 'Maison').focus()
    await page.keyboard.press('Enter')
    await expect(renameField(page)).toBeFocused()
    await page.keyboard.type('Bureau')
    await page.keyboard.press('Enter')
    await expect(renameControl(page, 'Bureau')).toBeFocused()

    await moveUpControl(page, quoted('Bureau')).focus()
    await page.keyboard.press('Enter')
    await expect(favouriteOpens(page).first()).toHaveAttribute('data-favourite-id', maison.id)

    await removeControl(page, quoted('Bureau')).focus()
    await page.keyboard.press('Enter')
    await expect(undoControl(page, quoted('Bureau'))).toBeFocused()
    await page.keyboard.press('Enter')

    await placeOpen(page, maison).focus()
    await page.keyboard.press('Enter')
    await expectTheBoardAround(page, 'Bureau')
  })
})
