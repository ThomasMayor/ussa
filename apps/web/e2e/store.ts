import {
  type ClientStore,
  FavouriteKind,
  type FavouriteStop,
  favouriteStopsOf,
  readClientStore,
  type SavedPlaceEntry,
  storedClientStoreOf,
} from '@nearby-departures/core'
import type { Page } from '@playwright/test'
import { clientStoreKey } from '../src/platform/device-store.ts'
import { blockServerCalls, endRoutes, expect } from './api-fixtures.ts'

export async function seedStoredText(page: Page, text: string): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (window.localStorage.getItem(key) === null) {
        window.localStorage.setItem(key, value)
      }
    },
    [clientStoreKey, text] as const,
  )
}

export async function seedClientStore(page: Page, store: ClientStore): Promise<void> {
  const text = JSON.stringify(storedClientStoreOf(store))

  expect(readClientStore(JSON.parse(text))).toEqual(store)
  await seedStoredText(page, text)
}

export function stopEntriesOf(favourites: readonly FavouriteStop[]): ClientStore['favourites'] {
  return favourites.map(({ id, name, modes, removedFromStopList }) => ({
    kind: FavouriteKind.Stop,
    id,
    name,
    modes,
    removedFromStopList,
  }))
}

export function savedPlaceEntry(place: Partial<Omit<SavedPlaceEntry, 'kind'>> = {}): SavedPlaceEntry {
  return {
    kind: FavouriteKind.Place,
    id: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11',
    name: 'Maison',
    defaultName: "Près de l'arrêt Bel-Air",
    latitude: 46.20431,
    longitude: 6.14207,
    ...place,
  }
}

export async function refuseEveryStorageWrite(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    }
  })
}

export async function controlStorageWrites(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const setLocalItem = window.localStorage.setItem.bind(window.localStorage)
    const setSessionItem = window.sessionStorage.setItem.bind(window.sessionStorage)
    Reflect.set(window, 'e2eRefuseWrites', false)
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      if (Reflect.get(window, 'e2eRefuseWrites') === true) {
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      }

      if (this === window.sessionStorage) {
        setSessionItem(key, value)
        return
      }

      setLocalItem(key, value)
    }
  })
}

export async function setStorageWritesRefused(page: Page, refused: boolean): Promise<void> {
  await page.evaluate((refuse) => Reflect.set(window, 'e2eRefuseWrites', refuse), refused)
}

export async function readStoredClientStore(page: Page): Promise<ClientStore> {
  const text = await page.evaluate((key) => window.localStorage.getItem(key), clientStoreKey)

  return readClientStore(text === null ? undefined : JSON.parse(text))
}

export async function storedFavouriteStops(page: Page): Promise<FavouriteStop[]> {
  const { favourites } = await readStoredClientStore(page)

  return favouriteStopsOf(favourites).map(({ id, name, modes, removedFromStopList }) => ({
    id,
    name,
    modes,
    removedFromStopList,
  }))
}

export async function storedText(page: Page): Promise<string | null> {
  return page.evaluate((key) => window.localStorage.getItem(key), clientStoreKey)
}

export async function relaunch(page: Page, prepare: (fresh: Page) => Promise<void>): Promise<Page> {
  const context = page.context()
  await endRoutes(page)
  await page.close()
  const fresh = await context.newPage()
  await blockServerCalls(fresh)
  await prepare(fresh)
  await fresh.goto('/')

  return fresh
}

export async function storeFavouritesFromThePage(page: Page, favourites: readonly FavouriteStop[]): Promise<void> {
  const kept = await readStoredClientStore(page)
  const text = JSON.stringify(storedClientStoreOf({ ...kept, favourites: stopEntriesOf(favourites) }))

  await page.evaluate(
    ([key, value]) => {
      window.localStorage.setItem(key, value)
    },
    [clientStoreKey, text] as const,
  )
}
