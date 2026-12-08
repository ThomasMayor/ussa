import type { FavouriteEntry, RemovedFavourite } from '@nearby-departures/core'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { screenArrivalElement } from '../app/return-target.ts'
import type { ArrivalKind, ReturnTarget } from '../app/use-screen-history.ts'
import { FavouritesList } from '../favourites/favourites-list.tsx'
import { t } from '../i18n/t.ts'
import { MenuControl } from '../menu/app-menu.tsx'
import { StateIcon } from '../states/state-copy.ts'
import { StateIconImage } from '../ui/icons.tsx'
import { ScreenMessageStrip } from '../ui/screen-message.tsx'
import { FavouritesEmptyCard } from './favourites-empty.tsx'
import { StartChoices } from './start-choices.tsx'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkOf } from '../ui/dom-marks.ts'

export interface StartScreenProps {
  arrival: ArrivalKind
  returnTo: ReturnTarget | undefined
  onNearby: () => void
  onOpen: (entry: FavouriteEntry) => void
  onSearch: (returnTo: ReturnTarget) => void
}

export function StartScreen({ arrival, returnTo, onNearby, onOpen, onSearch }: StartScreenProps) {
  const main = useRef<HTMLElement>(null)
  const arrivedWith = useRef({ arrival, returnTo })
  const [undo, setUndo] = useState<RemovedFavourite | undefined>(undefined)

  useLayoutEffect(() => {
    if (main.current !== null) {
      screenArrivalElement(main.current, arrivedWith.current.arrival, arrivedWith.current.returnTo)?.focus()
    }
  }, [])

  return (
    <main className="start-screen" ref={main} {...componentMarkOf(ComponentMark.Screen)}>
      <header className="board-header screen-header start-header" {...componentMarkOf(ComponentMark.ScreenHeader)}>
        <StateIconImage icon={StateIcon.Live} size={20} className="brand-icon" />
        <h1 className="screen-title" tabIndex={-1} {...focusMarkOf(FocusMark.Heading)}>
          {t('start.title')}
        </h1>
        <MenuControl />
      </header>
      <ScreenMessageStrip />
      <div className="screen-body">
        <StartChoices onNearby={onNearby} onSearch={onSearch} />
        <FavouritesList
          title={t('favourites.title')}
          empty={<FavouritesEmptyCard />}
          undo={undo}
          onUndoChange={setUndo}
          onOpen={onOpen}
        />
      </div>
    </main>
  )
}
