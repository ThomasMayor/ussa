import type { ClientStore } from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { stopDisplayName } from '../src/board/stop-name.ts'
import { expect, test } from './api-fixtures.ts'
import { rows } from './announcements.ts'
import { favouriteToggle, plainpalaisFavourite } from './favourites.ts'
import { stopHeader } from './header.ts'
import { bodyProblemsOf, recordRequests } from './requests.ts'
import {
  expectTheNearbyBoard,
  expectTheStopBoardOf,
  favouriteNames,
  favouriteOpen,
  goHomeThroughTheHouse,
  moveDownControl,
  relaunchOnline,
  removeControl,
  serveTheMorning,
  startEditing,
  storeOf,
  undoControl,
  vernierFavourite,
} from './start.ts'
import { readStoredClientStore, savedPlaceEntry, seedClientStore, stopEntriesOf, storedText } from './store.ts'

const maison = savedPlaceEntry({ latitude: 46.18412, longitude: 6.13921 })
const bureau = savedPlaceEntry({
  id: '0b6f2f6e-52a7-4f0b-8d0c-3c1d5a9e7f22',
  name: 'Lieu enregistré',
  defaultName: 'Lieu enregistré',
  latitude: 46.23187,
  longitude: 6.10954,
})
const [plainpalaisEntry, vernierEntry] = stopEntriesOf([plainpalaisFavourite, vernierFavourite])
const plainpalais = stopDisplayName(plainpalaisFavourite.name)
const village = stopDisplayName(vernierFavourite.name)

function storeWithPlaces(): ClientStore {
  return {
    ...storeOf([]),
    favourites: [maison, ...stopEntriesOf([plainpalaisFavourite, vernierFavourite]), bureau],
    mapShown: true,
  }
}

async function openWithPlaces(page: Page): Promise<void> {
  await seedClientStore(page, storeWithPlaces())
  await serveTheMorning(page)
  await page.goto('/')
  await expectTheNearbyBoard(page)
}

const maisonRow = /Maison$/
const bureauRow = /Lieu enregistré$/

async function storedFavourites(page: Page): Promise<ClientStore['favourites']> {
  return (await readStoredClientStore(page)).favourites
}

test.describe('003 client store: saved places and the map state (contracts/client-store.md, FR-002, FR-013, FR-014)', () => {
  test('a store holding saved places and a shown map opens as before, and keeps them through the first answer and a relaunch', async ({
    page,
  }) => {
    await openWithPlaces(page)

    await expect.poll(async () => (await readStoredClientStore(page)).startChoice).toBeDefined()
    expect(await readStoredClientStore(page)).toMatchObject({
      favourites: storeWithPlaces().favourites,
      mapShown: true,
    })
    await goHomeThroughTheHouse(page)
    await expect(favouriteNames(page)).toHaveText([maisonRow, plainpalais, village, bureauRow])

    const reopened = await relaunchOnline(page)

    await expect(rows(reopened).first()).toBeVisible()
    expect(await readStoredClientStore(reopened)).toMatchObject({
      schemaVersion: 1,
      favourites: storeWithPlaces().favourites,
      mapShown: true,
    })
  })

  test('the stops stay written as feature 002 wrote them, without a kind, and each place with its kind', async ({
    page,
  }) => {
    await openWithPlaces(page)
    await expect.poll(async () => (await readStoredClientStore(page)).startChoice).toBeDefined()

    const text = (await storedText(page)) ?? ''
    const written: unknown = JSON.parse(text)

    expect(text).not.toContain('"kind":"Stop"')
    expect(written).toMatchObject({
      schemaVersion: 1,
      favourites: [maison, plainpalaisFavourite, vernierFavourite, bureau],
      mapShown: true,
    })
  })

  test('moving, removing, restoring, unmarking and marking favourite stops keeps every place, as it was', async ({
    page,
  }) => {
    await openWithPlaces(page)
    await goHomeThroughTheHouse(page)
    await startEditing(page)

    await moveDownControl(page, plainpalais).tap()

    await expect(favouriteNames(page)).toHaveText([maisonRow, village, plainpalais, bureauRow])
    await expect.poll(() => storedFavourites(page)).toEqual([maison, vernierEntry, plainpalaisEntry, bureau])

    await removeControl(page, village).tap()

    await expect(favouriteNames(page)).toHaveText([maisonRow, plainpalais, bureauRow])
    await expect.poll(() => storedFavourites(page)).toEqual([maison, plainpalaisEntry, bureau])

    await undoControl(page, village).tap()

    await expect(favouriteNames(page)).toHaveText([maisonRow, village, plainpalais, bureauRow])
    await expect.poll(() => storedFavourites(page)).toEqual([maison, vernierEntry, plainpalaisEntry, bureau])

    await favouriteOpen(page, plainpalaisFavourite).tap()
    await expectTheStopBoardOf(page, plainpalaisFavourite)
    const star = favouriteToggle(stopHeader(page), plainpalais)

    await star.tap()

    await expect(star).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => storedFavourites(page)).toEqual([maison, vernierEntry, bureau])

    await star.tap()

    await expect(star).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => storedFavourites(page)).toEqual([maison, vernierEntry, bureau, plainpalaisEntry])
    expect((await readStoredClientStore(page)).mapShown).toBe(true)
  })

  test('no request carries a saved place: not its id, its name or its point (AS-3.6 groundwork)', async ({ page }) => {
    const recorded = recordRequests(page)
    await openWithPlaces(page)
    await goHomeThroughTheHouse(page)
    await favouriteOpen(page, plainpalaisFavourite).tap()
    await expectTheStopBoardOf(page, plainpalaisFavourite)
    await favouriteToggle(stopHeader(page), plainpalais).tap()
    await expect.poll(() => storedFavourites(page)).toEqual([maison, vernierEntry, bureau])

    const sent = recorded.map(({ url, body }) => `${url} ${JSON.stringify(body)}`).join('\n')

    expect(bodyProblemsOf(recorded)).toEqual([])

    for (const place of [maison, bureau]) {
      expect(sent).not.toContain(place.id)
      expect(sent).not.toContain(place.name)
      expect(sent).not.toContain(String(place.latitude))
      expect(sent).not.toContain(String(place.longitude))
    }
  })
})
