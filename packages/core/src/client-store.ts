import * as z from 'zod/mini'
import { accessTokenSchema, knownTransportModeSchema, type StoredBoard, storedBoardSchema } from './api-schema.ts'
import { BoardView, StartChoiceKind } from './enums.ts'
import {
  type FavouriteEntry,
  isReopenableFavourite,
  readFavourites,
  savedPlaceIn,
  storedFavouritesOf,
} from './favourites.ts'
import { type HiddenLine, readHiddenLines } from './hidden-lines.ts'
import { never } from './never.ts'
import { readStartChoice, type StartChoice } from './start-choice.ts'
import { type KnownTransportMode, knownTransportModes } from './transport-mode.ts'

export const clientStoreSchemaVersion = 1

export interface ClientStore {
  schemaVersion: typeof clientStoreSchemaVersion
  accessToken?: string
  shownModes: KnownTransportMode[]
  lastBoard?: StoredBoard
  favourites: FavouriteEntry[]
  hiddenLines: HiddenLine[]
  boardView: BoardView
  mapShown: boolean
  startChoice?: StartChoice
  keepDataAskedOnce?: boolean
}

export type StoredClientStore = Omit<ClientStore, 'favourites'> & {
  favourites: ReturnType<typeof storedFavouritesOf>
}

const storedFieldsSchema = z.looseObject({
  schemaVersion: z.literal(clientStoreSchemaVersion),
  accessToken: z.optional(z.unknown()),
  shownModes: z.optional(z.unknown()),
  lastBoard: z.optional(z.unknown()),
  favourites: z.optional(z.unknown()),
  hiddenLines: z.optional(z.unknown()),
  boardView: z.optional(z.unknown()),
  mapShown: z.optional(z.unknown()),
  startChoice: z.optional(z.unknown()),
  keepDataAskedOnce: z.optional(z.unknown()),
})

export const shownModesSchema = z.array(knownTransportModeSchema).check(
  z.minLength(1),
  z.refine((modes) => new Set(modes).size === modes.length, 'A shown mode is listed twice'),
)

export const boardViewSchema = z.enum(BoardView)

export function defaultClientStore(): ClientStore {
  return {
    schemaVersion: clientStoreSchemaVersion,
    shownModes: [...knownTransportModes],
    favourites: [],
    hiddenLines: [],
    boardView: BoardView.ByLine,
    mapShown: false,
  }
}

function withKeptBoardRule(startChoice: StartChoice, favourites: readonly FavouriteEntry[]): StartChoice {
  switch (startChoice.kind) {
    case StartChoiceKind.Nearby:
      return startChoice
    case StartChoiceKind.Favourite:
      return startChoice.board === undefined || isReopenableFavourite(favourites, startChoice.stopId)
        ? startChoice
        : { kind: StartChoiceKind.Favourite, stopId: startChoice.stopId }
    case StartChoiceKind.Place:
      return startChoice.board === undefined || savedPlaceIn(favourites, startChoice.placeId) !== undefined
        ? startChoice
        : { kind: StartChoiceKind.Place, placeId: startChoice.placeId }
    default:
      return never(startChoice)
  }
}

export function readClientStore(stored: unknown): ClientStore {
  const fields = storedFieldsSchema.safeParse(stored)

  if (!fields.success) {
    return defaultClientStore()
  }

  const accessToken = accessTokenSchema.safeParse(fields.data.accessToken)
  const shownModes = shownModesSchema.safeParse(fields.data.shownModes)
  const lastBoard = storedBoardSchema.safeParse(fields.data.lastBoard)
  const favourites = readFavourites(fields.data.favourites)
  const boardView = boardViewSchema.safeParse(fields.data.boardView)
  const mapShown = z.boolean().safeParse(fields.data.mapShown)
  const startChoice = readStartChoice(fields.data.startChoice)
  const keepDataAskedOnce = z.boolean().safeParse(fields.data.keepDataAskedOnce)

  return {
    schemaVersion: clientStoreSchemaVersion,
    ...(accessToken.success ? { accessToken: accessToken.data } : {}),
    shownModes: shownModes.success ? shownModes.data : [...knownTransportModes],
    ...(lastBoard.success ? { lastBoard: lastBoard.data } : {}),
    favourites,
    hiddenLines: readHiddenLines(fields.data.hiddenLines),
    boardView: boardView.success ? boardView.data : BoardView.ByLine,
    mapShown: mapShown.success && mapShown.data,
    ...(startChoice === undefined ? {} : { startChoice: withKeptBoardRule(startChoice, favourites) }),
    ...(keepDataAskedOnce.success ? { keepDataAskedOnce: keepDataAskedOnce.data } : {}),
  }
}

export function storedClientStoreOf(store: ClientStore): StoredClientStore {
  return { ...store, favourites: storedFavouritesOf(store.favourites) }
}

export function withMapShown(store: ClientStore, mapShown: boolean): ClientStore {
  return store.mapShown === mapShown ? store : { ...store, mapShown }
}
