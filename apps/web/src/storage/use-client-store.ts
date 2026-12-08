import {
  type BoardView,
  type ClientStore,
  type FavouriteEntry,
  type HiddenLine,
  type KnownTransportMode,
  withMapShown,
} from '@nearby-departures/core'
import { useEffect, useMemo, useState } from 'preact/hooks'
import type { ShownModesChange } from '../modes/shown-modes-change.ts'
import type { ClientStorage } from './client-store.ts'

export interface ClientStoreSnapshot {
  favourites: FavouriteEntry[]
  shownModes: KnownTransportMode[]
  hiddenLines: HiddenLine[]
  boardView: BoardView
  mapShown: boolean
  shownModesNotKept: boolean
  boardViewNotKept: boolean
  mapShownNotKept: boolean
}

export interface ClientStoreHandle {
  snapshot: ClientStoreSnapshot
  update: (change: (store: ClientStore) => ClientStore) => Promise<boolean>
  chooseShownModes: (change: ShownModesChange) => Promise<boolean>
  chooseBoardView: (view: BoardView) => Promise<boolean>
  chooseMapShown: (shown: boolean) => Promise<boolean>
}

export function useClientStore(storage: Pick<ClientStorage, 'read' | 'update' | 'subscribe'>): ClientStoreHandle {
  const [store, setStore] = useState(() => storage.read())
  const [sessionShownModes, setSessionShownModes] = useState<KnownTransportMode[] | undefined>(undefined)
  const [sessionBoardView, setSessionBoardView] = useState<BoardView | undefined>(undefined)
  const [sessionMapShown, setSessionMapShown] = useState<boolean | undefined>(undefined)

  useEffect(() => {
    setStore(storage.read())

    return storage.subscribe(() => {
      setStore(storage.read())
    })
  }, [storage])

  const snapshot = useMemo(
    () => ({
      favourites: store.favourites,
      shownModes: sessionShownModes ?? store.shownModes,
      hiddenLines: store.hiddenLines,
      boardView: sessionBoardView ?? store.boardView,
      mapShown: sessionMapShown ?? store.mapShown,
      shownModesNotKept: sessionShownModes !== undefined,
      boardViewNotKept: sessionBoardView !== undefined,
      mapShownNotKept: sessionMapShown !== undefined,
    }),
    [store, sessionShownModes, sessionBoardView, sessionMapShown],
  )

  return {
    snapshot,
    async update(change) {
      return (await storage.update(change)).kept
    },
    async chooseShownModes(change) {
      const { kept } = await storage.update((current) => ({
        ...current,
        shownModes: change(sessionShownModes ?? current.shownModes),
      }))
      setSessionShownModes(kept ? undefined : change(snapshot.shownModes))

      return kept
    },
    async chooseBoardView(view) {
      const { kept } = await storage.update((current) => ({ ...current, boardView: view }))
      setSessionBoardView(kept ? undefined : view)

      return kept
    },
    async chooseMapShown(shown) {
      const { kept } = await storage.update((current) => withMapShown(current, shown))
      setSessionMapShown(kept ? undefined : shown)

      return kept
    },
  }
}
