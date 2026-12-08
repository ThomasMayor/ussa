import * as z from 'zod/mini'
import { FocusMark, focusMarkOf, focusMarkSelector } from '../ui/dom-marks.ts'

const rowStopAttribute = 'data-row-stop-id'
const rowPairsAttribute = 'data-row-pairs'
const pairsSchema = z.array(z.string())

export function rowOpenerAttributes(pairs: readonly string[], stopId: string): Record<string, string> {
  return {
    ...focusMarkOf(FocusMark.Row),
    [rowStopAttribute]: stopId,
    [rowPairsAttribute]: JSON.stringify(pairs),
  }
}

function pairsOf(opener: HTMLElement): string[] {
  try {
    const parsed = pairsSchema.safeParse(JSON.parse(opener.getAttribute(rowPairsAttribute) ?? '[]'))

    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

export function rowOpenerOf(container: HTMLElement, pairs: readonly string[], stopId: string): HTMLElement | null {
  const holding = [...container.querySelectorAll<HTMLElement>(focusMarkSelector(FocusMark.Row))].filter((opener) =>
    pairsOf(opener).some((pair) => pairs.includes(pair)),
  )

  return holding.find((opener) => opener.getAttribute(rowStopAttribute) === stopId) ?? holding[0] ?? null
}
