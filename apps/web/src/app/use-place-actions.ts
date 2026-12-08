import {
  AnsweredBoardKind,
  type ClientStore,
  type FavouriteEntry,
  FavouriteKind,
  type GeoPoint,
  never,
  type StoredBoard,
  withAnsweredStartBoard,
} from '@nearby-departures/core'
import { useLayoutEffect, useRef } from 'preact/hooks'
import type { PlaceNamesApi } from '../place/place-names.ts'
import { type PlaceInUseState, PlaceInUseKind } from '../place/place-in-use.ts'
import {
  type PlaceNotice,
  placeSavedNotice,
  placeSaveRefusedNotice,
  positionSavedNotice,
  positionSaveRefusedNotice,
  savePlace,
} from '../place/save-place.ts'
import { boardWithoutPlace, boardWithPlace, placeBoardOf } from './launch.ts'
import { stopScreenOf } from './screen-rules.ts'
import { ReturnTargetKind, type ScreenHistory, ScreenKind, type StartScreenWay } from './use-screen-history.ts'

export interface PlaceActionsOptions {
  history: Pick<ScreenHistory, 'screen' | 'overlay' | 'open' | 'replace'>
  place: PlaceInUseState
  api: PlaceNamesApi | undefined
  update: (change: (store: ClientStore) => ClientStore) => Promise<boolean>
  answerOnScreen: () => StoredBoard | undefined
}

export interface PlaceActions {
  backToPosition: () => void
  choosePoint: (point: GeoPoint) => void
  openEntry: (entry: FavouriteEntry, startWay: StartScreenWay) => void
  savePlaceInUse: (() => Promise<PlaceNotice | undefined>) | undefined
  savePosition: (point: GeoPoint) => Promise<PlaceNotice | undefined>
}

export function usePlaceActions({ history, place, api, update, answerOnScreen }: PlaceActionsOptions): PlaceActions {
  const latestRef = useRef({ history, place })
  const savingRef = useRef(false)

  useLayoutEffect(() => {
    latestRef.current = { history, place }
  }, [history, place])

  const leaveTheSavedPlace = () => {
    const { screen, replace } = history

    if (screen.kind === ScreenKind.Board && screen.placeId !== undefined) {
      replace(boardWithoutPlace(screen))
    }
  }

  const oneAtATime = async (save: () => Promise<PlaceNotice>): Promise<PlaceNotice | undefined> => {
    if (savingRef.current) {
      return undefined
    }

    savingRef.current = true

    try {
      return await save()
    } finally {
      savingRef.current = false
    }
  }

  const inUse = place.place
  const point = place.point
  const name = place.name

  return {
    backToPosition: () => {
      place.backToPosition()
      leaveTheSavedPlace()
    },
    choosePoint: (chosen) => {
      if (place.choose(chosen)) {
        leaveTheSavedPlace()
      }
    },
    openEntry: (entry, startWay) => {
      switch (entry.kind) {
        case FavouriteKind.Stop:
          history.open(stopScreenOf(entry, startWay), { kind: ReturnTargetKind.Favourite, stopId: entry.id })
          return
        case FavouriteKind.Place:
          history.open(placeBoardOf(entry.id, startWay), { kind: ReturnTargetKind.Place, placeId: entry.id })
          return
        default:
          never(entry)
      }
    },
    savePlaceInUse:
      inUse?.kind !== PlaceInUseKind.Unsaved || point === undefined || name === undefined
        ? undefined
        : () =>
            oneAtATime(async () => {
              const board = answerOnScreen()
              const saved = await savePlace(
                { api, update },
                {
                  point,
                  nameOnceSaved: inUse.names?.onceSaved,
                  ...(board === undefined
                    ? {}
                    : {
                        withItsBoard: (store, { id }) =>
                          withAnsweredStartBoard(store, { kind: AnsweredBoardKind.Place, placeId: id, board }),
                      }),
                },
              )

              if (saved === undefined) {
                return placeSaveRefusedNotice(name)
              }

              const now = latestRef.current

              if (now.place.unsavedAt(point) !== undefined) {
                now.place.takeSaved(saved.id)

                if (now.history.screen.kind === ScreenKind.Board && now.history.overlay === undefined) {
                  now.history.replace(boardWithPlace(now.history.screen, saved.id))
                }
              }

              return placeSavedNotice()
            }),
    savePosition: (fix) =>
      oneAtATime(async () => {
        const saved = await savePlace(
          { api, update },
          { point: { latitude: fix.latitude, longitude: fix.longitude }, nameOnceSaved: undefined },
        )

        return saved === undefined ? positionSaveRefusedNotice() : positionSavedNotice(saved)
      }),
  }
}
