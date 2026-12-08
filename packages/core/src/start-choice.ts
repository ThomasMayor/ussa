import * as z from 'zod/mini'
import { type StopBoard, stopBoardSchema, stopIdSchema, type StoredBoard, storedBoardSchema } from './api-schema.ts'
import { StartChoiceKind } from './enums.ts'
import { type FavouriteEntry, isReopenableFavourite, savedPlaceIn } from './favourites.ts'
import { never } from './never.ts'

export type StartChoice =
  | { kind: StartChoiceKind.Nearby }
  | { kind: StartChoiceKind.Favourite; stopId: string; board?: StopBoard }
  | { kind: StartChoiceKind.Place; placeId: string; board?: StoredBoard }

export interface StartChoiceState {
  favourites: FavouriteEntry[]
  startChoice?: StartChoice
}

export enum AnsweredBoardKind {
  Nearby = 'Nearby',
  Stop = 'Stop',
  Place = 'Place',
}

export type AnsweredBoard =
  | { kind: AnsweredBoardKind.Nearby }
  | { kind: AnsweredBoardKind.Stop; board: StopBoard }
  | { kind: AnsweredBoardKind.Place; placeId: string; board: StoredBoard }

const storedStartChoiceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal(StartChoiceKind.Nearby) }),
  z.object({ kind: z.literal(StartChoiceKind.Favourite), stopId: stopIdSchema, board: z.optional(z.unknown()) }),
  z.object({ kind: z.literal(StartChoiceKind.Place), placeId: z.uuid(), board: z.optional(z.unknown()) }),
])

const nearbyChoice: StartChoice = { kind: StartChoiceKind.Nearby }

export function readStartChoice(stored: unknown): StartChoice | undefined {
  const parsed = storedStartChoiceSchema.safeParse(stored)

  if (!parsed.success) {
    return undefined
  }

  const choice = parsed.data

  switch (choice.kind) {
    case StartChoiceKind.Nearby:
      return nearbyChoice
    case StartChoiceKind.Favourite: {
      const board = stopBoardSchema.safeParse(choice.board)
      const ownBoard = board.success && board.data.stops[0].id === choice.stopId

      return { kind: StartChoiceKind.Favourite, stopId: choice.stopId, ...(ownBoard ? { board: board.data } : {}) }
    }
    case StartChoiceKind.Place: {
      const board = storedBoardSchema.safeParse(choice.board)

      return { kind: StartChoiceKind.Place, placeId: choice.placeId, ...(board.success ? { board: board.data } : {}) }
    }
    default:
      return never(choice)
  }
}

export function reopenChoiceOf(state: StartChoiceState): StartChoice {
  const choice = state.startChoice

  switch (choice?.kind) {
    case undefined:
    case StartChoiceKind.Nearby:
      return nearbyChoice
    case StartChoiceKind.Favourite:
      return isReopenableFavourite(state.favourites, choice.stopId) ? choice : nearbyChoice
    case StartChoiceKind.Place:
      return savedPlaceIn(state.favourites, choice.placeId) === undefined ? nearbyChoice : choice
    default:
      return never(choice)
  }
}

export function withAnsweredStartBoard<State extends StartChoiceState>(state: State, answer: AnsweredBoard): State {
  switch (answer.kind) {
    case AnsweredBoardKind.Nearby:
      return state.startChoice?.kind === StartChoiceKind.Nearby ? state : { ...state, startChoice: nearbyChoice }
    case AnsweredBoardKind.Stop: {
      const [stop] = answer.board.stops

      if (!isReopenableFavourite(state.favourites, stop.id)) {
        return state
      }

      return { ...state, startChoice: { kind: StartChoiceKind.Favourite, stopId: stop.id, board: answer.board } }
    }
    case AnsweredBoardKind.Place: {
      const board = storedBoardSchema.safeParse(answer.board)

      if (!board.success || savedPlaceIn(state.favourites, answer.placeId) === undefined) {
        return state
      }

      return { ...state, startChoice: { kind: StartChoiceKind.Place, placeId: answer.placeId, board: board.data } }
    }
    default:
      return never(answer)
  }
}
