import { once } from 'node:events'
import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import type { AccessesTerminal } from './accesses-command.ts'

export function createAccessesTerminal(
  input: Readable & { isTTY?: boolean },
  output: Writable & { isTTY?: boolean },
): AccessesTerminal {
  return {
    isInteractive: input.isTTY === true && output.isTTY === true,
    print(text) {
      output.write(`${text}\n`)
    },
    async waitForEnter() {
      const lines = createInterface({ input, output })
      const closed = once(lines, 'close')
      const close = () => {
        lines.close()
      }

      lines.once('line', close)

      await closed
    },
  }
}
