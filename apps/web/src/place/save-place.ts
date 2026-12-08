import {
  type ClientStore,
  type GeoPoint,
  type SavedPlace,
  savedPlaceIn,
  savedPlaceOf,
  withSavedPlace,
} from '@nearby-departures/core'
import { announce, spokenPlaceName } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { MessageTone } from '../ui/message-strip.tsx'
import type { ScreenMessage } from '../ui/screen-message.tsx'
import { askPlaceNames, type PlaceNamesApi } from './place-names.ts'

export interface PlaceSaving {
  api: PlaceNamesApi | undefined
  update: (change: (store: ClientStore) => ClientStore) => Promise<boolean>
  newPlaceId?: () => string
}

export interface PlaceToSave {
  point: GeoPoint
  nameOnceSaved: string | undefined
  withItsBoard?: (store: ClientStore, place: SavedPlace) => ClientStore
}

async function defaultNameOf({ api }: PlaceSaving, { point, nameOnceSaved }: PlaceToSave): Promise<string> {
  if (nameOnceSaved !== undefined) {
    return nameOnceSaved
  }

  const asked = api === undefined ? undefined : await askPlaceNames(api, point)

  return asked?.onceSaved ?? t('place.genericName')
}

export async function savePlace(saving: PlaceSaving, toSave: PlaceToSave): Promise<SavedPlace | undefined> {
  const { update, newPlaceId = () => crypto.randomUUID() } = saving
  const place = savedPlaceOf(newPlaceId(), toSave.point, await defaultNameOf(saving, toSave))

  if (place === undefined) {
    return undefined
  }

  const written = { inTheList: false }
  const kept = await update((store) => {
    const favourites = withSavedPlace(store.favourites, place)
    written.inTheList = savedPlaceIn(favourites, place.id) !== undefined

    if (favourites === store.favourites) {
      return store
    }

    const withThePlace = { ...store, favourites }

    return toSave.withItsBoard === undefined ? withThePlace : toSave.withItsBoard(withThePlace, place)
  })

  return kept && written.inTheList ? place : undefined
}

const placeSavedSubject = 'placeSaved'

export interface PlaceNotice {
  message: ScreenMessage
  spoken: string
}

function refusalOf(what: string): string {
  return t('refused.message', { what })
}

export function placeSavedNotice(): PlaceNotice {
  const text = t('place.saved')

  return {
    message: { text, subject: placeSavedSubject, tone: MessageTone.Quiet, underPlaceBand: true },
    spoken: announce(text),
  }
}

export function placeSaveRefusedNotice(name: string): PlaceNotice {
  return {
    message: {
      text: refusalOf(t('refused.placeSave', { name })),
      subject: placeSavedSubject,
      underPlaceBand: true,
    },
    spoken: announce(refusalOf(t('refused.placeSave', { name: spokenPlaceName(name) }))),
  }
}

export function positionSavedNotice(place: SavedPlace): PlaceNotice {
  return {
    message: { text: t('position.saved', { name: place.name }), subject: placeSavedSubject, tone: MessageTone.Quiet },
    spoken: announce(t('position.saved', { name: spokenPlaceName(place.name) })),
  }
}

export function positionSaveRefusedNotice(): PlaceNotice {
  const text = refusalOf(t('refused.positionSave'))

  return { message: { text, subject: placeSavedSubject }, spoken: announce(text) }
}
