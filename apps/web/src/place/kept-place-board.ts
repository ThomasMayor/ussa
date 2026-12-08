import { type ClientStore, StartChoiceKind, type StoredBoard } from '@nearby-departures/core'

export function keptPlaceBoardOf(store: ClientStore, placeId: string | undefined): StoredBoard | undefined {
  const choice = store.startChoice

  return choice?.kind === StartChoiceKind.Place && choice.placeId === placeId ? choice.board : undefined
}
