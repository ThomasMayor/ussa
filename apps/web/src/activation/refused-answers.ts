import { BoardScreenState } from '@nearby-departures/core'
import type { QueryClient } from '@tanstack/react-query'
import * as z from 'zod/mini'

const refusalSchema = z.object({ state: z.literal(BoardScreenState.NotActivated) })
const refusedAnswerSchema = z.union([refusalSchema, z.object({ failure: z.object({ failure: refusalSchema }) })])

export function askAgainWhatWasRefused(queryClient: QueryClient): void {
  void queryClient.resetQueries({ predicate: ({ state }) => refusedAnswerSchema.safeParse(state.data).success })
}
