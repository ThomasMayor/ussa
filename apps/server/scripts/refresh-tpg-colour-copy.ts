import { never } from '@nearby-departures/core'
import { tpgLinesUrl } from '../src/line-colours/tpg-lines-download.ts'
import {
  deliveredColourCopyPath,
  downloadedTpgColourCopy,
  savedTpgColourCopy,
  TpgColourCopyOutcome,
} from './tpg-colour-copy.ts'

const saving = await savedTpgColourCopy(await downloadedTpgColourCopy(fetch, Date.now()), deliveredColourCopyPath)
switch (saving.outcome) {
  case TpgColourCopyOutcome.Refused:
    console.error(
      `${saving.message}\nIf tpg.ch refuses this computer too, save ${tpgLinesUrl} in Firefox ("Web Page, HTML only") and run:\npnpm --filter @nearby-departures/server build-tpg-colour-copy <that file> <its date, YYYY-MM-DD>`,
    )
    process.exit(1)
    break
  case TpgColourCopyOutcome.Built:
    console.log(saving.message)
    break
  default:
    never(saving.outcome)
}
