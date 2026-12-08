import { type FavouriteEntry, FavouriteKind, never } from '@nearby-departures/core'
import { stopDisplayName } from '../board/stop-name.ts'
import { spokenPlaceName } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'

export function shownEntryName(entry: FavouriteEntry): string {
  switch (entry.kind) {
    case FavouriteKind.Stop:
      return stopDisplayName(entry.name)
    case FavouriteKind.Place:
      return t('place.quoted', { name: entry.name })
    default:
      return never(entry)
  }
}

export function spokenEntryName(entry: FavouriteEntry): string {
  switch (entry.kind) {
    case FavouriteKind.Stop:
      return stopDisplayName(entry.name)
    case FavouriteKind.Place:
      return t('place.quoted', { name: spokenPlaceName(entry.name) })
    default:
      return never(entry)
  }
}
