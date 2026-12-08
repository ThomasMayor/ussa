import {
  type ClientStore,
  defaultClientStore,
  FavouriteKind,
  type FavouriteStop,
  type FavouriteStopEntry,
  type SavedPlaceEntry,
  type StartChoice,
} from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { z } from 'zod'
import { t } from '../src/i18n/t.ts'
import { accessToken, expect, NearbyFixture, type NearbyRequest, serveNearbyBoard } from './api-fixtures.ts'
import { type MapRequests, serveMap } from './map-fixtures.ts'
import { plainpalaisFavourite } from './favourites.ts'
import { favouriteOpens } from './start.ts'
import { readStoredClientStore, savedPlaceEntry, seedClientStore } from './store.ts'

export const maison = savedPlaceEntry()

export const bureau = savedPlaceEntry({
  id: '0b6f2f6e-52a7-4f0b-8d0c-3c1d5a9e7f22',
  name: 'Travail',
  defaultName: "Près de l'arrêt gare Cornavin",
  latitude: 46.21021,
  longitude: 6.14244,
})

export const pointOfMaison = { latitude: maison.latitude, longitude: maison.longitude }

export function stopEntryOf({ id, name, modes, removedFromStopList }: FavouriteStop): FavouriteStopEntry {
  return { kind: FavouriteKind.Stop, id, name, modes, removedFromStopList }
}

export const plainpalais = stopEntryOf(plainpalaisFavourite)

const bodySchema = z.record(z.string(), z.unknown())

export function keysOf(body: unknown): string[] {
  return Object.keys(bodySchema.parse(body)).sort()
}

export function storeWith(favourites: ClientStore['favourites'], startChoice?: StartChoice): ClientStore {
  return {
    ...defaultClientStore(),
    accessToken,
    favourites,
    ...(startChoice === undefined ? {} : { startChoice }),
  }
}

export interface OpenedWithPlaces {
  nearbyRequests: NearbyRequest[]
  mapRequests: MapRequests
}

export async function serveThePlaces(page: Page): Promise<OpenedWithPlaces> {
  const nearbyRequests = await serveNearbyBoard(page, NearbyFixture.CornavinBelAir)
  const mapRequests = await serveMap(page)

  return { nearbyRequests, mapRequests }
}

export async function openWithPlaces(
  page: Page,
  favourites: ClientStore['favourites'],
  startChoice?: StartChoice,
): Promise<OpenedWithPlaces> {
  await seedClientStore(page, storeWith(favourites, startChoice))
  const served = await serveThePlaces(page)
  await page.goto('/')

  return served
}

export function quoted(name: string): string {
  return t('place.quoted', { name })
}

export function placeOpen(page: Page, place: Pick<SavedPlaceEntry, 'id'>): Locator {
  return favouriteOpens(page).and(page.locator(`[data-favourite-id="${place.id}"]`))
}

export function placeRowButton(page: Page, name: string): Locator {
  return page.getByRole('button', { name: new RegExp(`^Lieu\\s?:\\s*${name}$`) })
}

export function renameControl(page: Page, name: string): Locator {
  return page.getByRole('button', { name: t('favourites.rename', { name: quoted(name) }), exact: true })
}

export function renameField(page: Page): Locator {
  return page.getByRole('textbox', { name: t('favourites.rename.field'), exact: true })
}

export function savePositionShortcut(page: Page): Locator {
  return page.getByRole('button', { name: t('position.save'), exact: true })
}

export function accuracyTitle(page: Page, meters: number): Locator {
  return page.getByRole('heading', { level: 2, name: t('position.accuracy.title', { n: meters }), exact: true })
}

export function quietStrip(page: Page): Locator {
  return page.locator('.message-strip.message-strip-quiet')
}

export function bandSave(page: Page): Locator {
  return page.getByRole('button', { name: t('place.save'), exact: true })
}

export async function storedPlaces(page: Page): Promise<SavedPlaceEntry[]> {
  const { favourites } = await readStoredClientStore(page)

  return favourites.flatMap((entry) => (entry.kind === FavouriteKind.Place ? [entry] : []))
}

export async function expectTheBoardAround(page: Page, name: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(`^Lieu\\s?:\\s*${name}$`) })).toBeVisible()
}

export const longPlaceName = 'Chez les grands-parents, Chêne-Bougeries'

export function thirtyEntriesOfBothKinds(stops: ClientStore['favourites']): ClientStore['favourites'] {
  return stops.slice(0, 15).flatMap((stop, index) => [
    stop,
    savedPlaceEntry({
      id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      name: index === 0 ? longPlaceName : `Lieu numéro ${String(index + 1)} de la longue liste`,
      latitude: Number((46.2 + index / 1000).toFixed(3)),
    }),
  ])
}
