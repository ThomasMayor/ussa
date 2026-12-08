import {
  type ClientStore,
  type FavouriteEntry,
  type FavouriteStopEntry,
  favouriteStopsOf,
  isFavourite,
  never,
  type StopCopy,
  withFavourite,
  withoutFavourite,
} from '@nearby-departures/core'
import { createContext } from 'preact'
import { useContext, useMemo } from 'preact/hooks'
import { useAnnouncer } from '../app/announcer.tsx'
import { stopDisplayName } from '../board/stop-name.ts'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { StarIcon } from '../ui/icons.tsx'
import { useScreenMessages } from '../ui/screen-message.tsx'

export enum FavouriteChange {
  Added = 'Added',
  Removed = 'Removed',
  Refused = 'Refused',
}

export interface FavouriteStore {
  favourites: readonly FavouriteEntry[]
  update: (change: (store: ClientStore) => ClientStore) => Promise<boolean>
}

const FavouritesContext = createContext<FavouriteStore>({ favourites: [], update: () => Promise.resolve(false) })

export const FavouritesProvider = FavouritesContext.Provider

export function useFavourites(): readonly FavouriteStopEntry[] {
  const { favourites } = useContext(FavouritesContext)

  return useMemo(() => favouriteStopsOf(favourites), [favourites])
}

export function useFavouriteStore(): FavouriteStore {
  return useContext(FavouritesContext)
}

export function favouriteChangeOf(wasFavourite: boolean, kept: boolean): FavouriteChange {
  if (!kept) {
    return FavouriteChange.Refused
  }

  return wasFavourite ? FavouriteChange.Removed : FavouriteChange.Added
}

export function favouriteRefusalOf(wasFavourite: boolean, stopName: string): string {
  const stop = stopDisplayName(stopName)
  const what = wasFavourite ? t('refused.favouriteRemove', { stop }) : t('refused.favouriteAdd', { stop })

  return t('refused.message', { what })
}

export function favouriteAnnouncementOf(change: FavouriteChange, wasFavourite: boolean, stopName: string): string {
  const stop = stopDisplayName(stopName)

  switch (change) {
    case FavouriteChange.Added:
      return announce(t('announce.favouriteAdded', { stop }))
    case FavouriteChange.Removed:
      return announce(t('announce.favouriteRemoved', { stop }))
    case FavouriteChange.Refused:
      return announce(favouriteRefusalOf(wasFavourite, stopName))
    default:
      return never(change)
  }
}

function toggledFavourites(favourites: FavouriteEntry[], stop: StopCopy, wasFavourite: boolean): FavouriteEntry[] {
  return wasFavourite ? withoutFavourite(favourites, stop.id).favourites : withFavourite(favourites, stop)
}

interface FavouriteToggleProps {
  stop: StopCopy
  className?: string
  onMarked?: ((store: ClientStore) => ClientStore) | undefined
  onUnmarked?: (() => void) | undefined
}

export function FavouriteToggle({ stop, className, onMarked, onUnmarked }: FavouriteToggleProps) {
  const { favourites, update } = useContext(FavouritesContext)
  const { message, show } = useScreenMessages()
  const { send } = useAnnouncer()
  const pressed = isFavourite(favourites, stop.id)
  const subject = `favourite ${stop.id}`
  const refused = message?.subject === subject

  return (
    <button
      type="button"
      className={className === undefined ? 'favourite-toggle' : `favourite-toggle ${className}`}
      aria-label={t('favourites.toggle', { stop: stopDisplayName(stop.name) })}
      aria-pressed={pressed}
      onClick={() => {
        void update((store) => {
          const toggled = { ...store, favourites: toggledFavourites(store.favourites, stop, pressed) }

          return pressed || onMarked === undefined ? toggled : onMarked(toggled)
        }).then((kept) => {
          const change = favouriteChangeOf(pressed, kept)
          if (change === FavouriteChange.Refused) {
            show({ text: favouriteRefusalOf(pressed, stop.name), subject })
          }

          if (change === FavouriteChange.Removed) {
            onUnmarked?.()
          }

          send(favouriteAnnouncementOf(change, pressed, stop.name))
        })
      }}
    >
      <StarIcon size={24} filled={pressed} />
      {refused ? (
        <span className="favourite-toggle-refused" aria-hidden="true">
          {t('favourites.refusedMark')}
        </span>
      ) : null}
    </button>
  )
}
