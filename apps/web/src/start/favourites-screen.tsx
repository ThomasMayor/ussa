import { type FavouriteEntry, favouriteStopsOf, type RemovedFavourite } from '@nearby-departures/core'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { screenArrivalElement } from '../app/return-target.ts'
import type { ArrivalKind, ReturnTarget } from '../app/use-screen-history.ts'
import { useFavouriteStore } from '../favourites/favourite-toggle.tsx'
import { FavouritesList } from '../favourites/favourites-list.tsx'
import { conjunctionText } from '../i18n/list.ts'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'
import { ScreenHeader } from '../ui/screen-header.tsx'
import { ScreenMessageStrip } from '../ui/screen-message.tsx'
import { FavouritesEmptyCard } from './favourites-empty.tsx'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'

export interface FavouritesScreenProps {
  arrival: ArrivalKind
  returnTo: ReturnTarget | undefined
  onBack: () => void
  onOpen: (entry: FavouriteEntry) => void
  onSearch: (returnTo: ReturnTarget) => void
}

function stopsCountOf(count: number): string {
  return count <= 1
    ? t('favourites.count.one', { n: numberText(count) })
    : t('favourites.count.many', { n: numberText(count) })
}

function placesCountOf(count: number): string {
  return count === 1
    ? t('favourites.count.places.one', { n: numberText(count) })
    : t('favourites.count.places.many', { n: numberText(count) })
}

export function countTitleOf(stops: number, places: number): string {
  if (places === 0) {
    return stopsCountOf(stops)
  }

  return stops === 0 ? placesCountOf(places) : conjunctionText([stopsCountOf(stops), placesCountOf(places)])
}

export function FavouritesScreen({ arrival, returnTo, onBack, onOpen, onSearch }: FavouritesScreenProps) {
  const { favourites } = useFavouriteStore()
  const stops = favouriteStopsOf(favourites).length
  const main = useRef<HTMLElement>(null)
  const arrivedWith = useRef({ arrival, returnTo })
  const [undo, setUndo] = useState<RemovedFavourite | undefined>(undefined)

  useLayoutEffect(() => {
    if (main.current !== null) {
      screenArrivalElement(main.current, arrivedWith.current.arrival, arrivedWith.current.returnTo)?.focus()
    }
  }, [])

  return (
    <main className="favourites-screen" ref={main} {...componentMarkOf(ComponentMark.Screen)}>
      <ScreenHeader title={t('favourites.title')} onBack={onBack} />
      <ScreenMessageStrip />
      <div className="screen-body">
        <FavouritesList
          title={countTitleOf(stops, favourites.length - stops)}
          empty={<FavouritesEmptyCard onSearch={onSearch} />}
          undo={undo}
          onUndoChange={setUndo}
          onOpen={onOpen}
        />
      </div>
    </main>
  )
}
