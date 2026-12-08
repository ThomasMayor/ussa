import { useCallback, useState } from 'preact/hooks'
import type { KeptList } from '../board/board-list.tsx'
import { createKeptRadius, type KeptRadius } from '../board/kept-radius.ts'
import { createKeptMapView, type KeptMapView, riderOriginKey } from '../map/map-chrome.ts'
import type { PlaceDropNotice } from '../place/place-drop-notice.tsx'
import { placeKeyOf, type PlaceInUseState, usePlaceInUse } from '../place/place-in-use.ts'
import type { ClientStorage } from '../storage/client-store.ts'
import { type ClientStoreHandle, useClientStore } from '../storage/use-client-store.ts'
import type { MapApi } from './screen-rules.ts'
import { type Screen, ScreenKind } from './use-screen-history.ts'

export interface ScreensSession {
  store: ClientStoreHandle
  place: PlaceInUseState
  placeDropNotice: PlaceDropNotice
  keptMap: KeptMapView
  keptRadius: KeptRadius
  keptLists: Map<string, KeptList>
  heardReasons: Map<string, string>
}

interface ScreensSessionOptions {
  screen: Screen
  storage: ClientStorage
  mapApi: MapApi | undefined
}

export function useScreensSession({ screen, storage, mapApi }: ScreensSessionOptions): ScreensSession {
  const [heardReasons] = useState(() => new Map<string, string>())
  const [keptLists] = useState(() => new Map<string, KeptList>())
  const [keptRadius] = useState(createKeptRadius)
  const store = useClientStore(storage)
  const place = usePlaceInUse({
    api: mapApi,
    entries: store.snapshot.favourites,
    shownSavedPlaceId: screen.kind === ScreenKind.Board ? screen.placeId : undefined,
  })
  const [placeDropsSeen, setPlaceDropsSeen] = useState(0)
  const placeDrops = place.drops
  const seeThePlaceDrop = useCallback(() => {
    setPlaceDropsSeen(placeDrops)
  }, [placeDrops])
  const mapOriginKey = place.point === undefined || place.name === undefined ? riderOriginKey : placeKeyOf(place.point)
  const [keptMap, setKeptMap] = useState(() => createKeptMapView(mapOriginKey))

  if (keptMap.originKey !== mapOriginKey) {
    setKeptMap(createKeptMapView(mapOriginKey))
  }

  return {
    store,
    place,
    placeDropNotice: { shown: placeDrops !== placeDropsSeen, onSeen: seeThePlaceDrop },
    keptMap,
    keptRadius,
    keptLists,
    heardReasons,
  }
}
