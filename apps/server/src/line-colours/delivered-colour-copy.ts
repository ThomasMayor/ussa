import { readFile } from 'node:fs/promises'
import { lineColourSchema } from '@nearby-departures/core'
import { z } from 'zod'
import { errorMessage } from '../error-message.ts'

export enum DeliveredColourCopyOutcome {
  Read = 'Read',
  Unusable = 'Unusable',
}

export type DeliveredColourCopyResult =
  | { outcome: DeliveredColourCopyOutcome.Read; fetchedOn: string; colours: ReadonlyMap<string, string> }
  | { outcome: DeliveredColourCopyOutcome.Unusable; problem: string }

export const deliveredColourCopySchema = z.strictObject({
  fetchedOn: z.iso.date(),
  colours: z
    .record(z.string().check(z.minLength(1)), lineColourSchema)
    .check(z.refine((colours) => Object.keys(colours).length > 0, 'The copy holds no line')),
})

export type DeliveredColourCopy = z.infer<typeof deliveredColourCopySchema>

function unusable(reason: string): DeliveredColourCopyResult {
  return { outcome: DeliveredColourCopyOutcome.Unusable, problem: `delivered TPG colour copy unusable: ${reason}` }
}

export async function readDeliveredColourCopy(path: string): Promise<DeliveredColourCopyResult> {
  let content: string
  try {
    content = await readFile(path, 'utf8')
  } catch (error) {
    return unusable(errorMessage(error))
  }

  let json: unknown
  try {
    json = JSON.parse(content)
  } catch {
    return unusable('not JSON')
  }

  const copy = deliveredColourCopySchema.safeParse(json)
  if (!copy.success) {
    return unusable(z.prettifyError(copy.error))
  }

  return {
    outcome: DeliveredColourCopyOutcome.Read,
    fetchedOn: copy.data.fetchedOn,
    colours: new Map(Object.entries(copy.data.colours)),
  }
}
