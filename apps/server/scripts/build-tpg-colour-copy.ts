import { readFile } from 'node:fs/promises'
import { never } from '@nearby-departures/core'
import {
  deliveredColourCopyPath,
  savedTpgColourCopy,
  TpgColourCopyOutcome,
  tpgColourCopyOf,
} from './tpg-colour-copy.ts'

const [pagePath, fetchedOn] = process.argv.slice(2)
if (pagePath === undefined || fetchedOn === undefined) {
  console.error(
    'Usage: pnpm --filter @nearby-departures/server build-tpg-colour-copy <path of a downloaded tpg-lines.html> <its date, YYYY-MM-DD>',
  )
  process.exit(1)
}

const saving = await savedTpgColourCopy(
  tpgColourCopyOf(await readFile(pagePath, 'utf8'), fetchedOn),
  deliveredColourCopyPath,
)
switch (saving.outcome) {
  case TpgColourCopyOutcome.Refused:
    console.error(saving.message)
    process.exit(1)
    break
  case TpgColourCopyOutcome.Built:
    console.log(saving.message)
    break
  default:
    never(saving.outcome)
}
