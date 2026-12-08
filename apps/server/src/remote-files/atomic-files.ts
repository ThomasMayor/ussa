import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { errorMessage } from '../error-message.ts'

export enum FilesWriteOutcome {
  Written = 'Written',
  Failed = 'Failed',
}

export type FilesWriteResult =
  { outcome: FilesWriteOutcome.Written } | { outcome: FilesWriteOutcome.Failed; reason: string }

const temporarySuffix = '.tmp'

export async function writeFilesAtomically(
  directory: string,
  files: readonly (readonly [name: string, content: string | Uint8Array])[],
): Promise<FilesWriteResult> {
  try {
    await mkdir(directory, { recursive: true })
    for (const [name, content] of files) {
      await writeFile(join(directory, name + temporarySuffix), content, { flush: true })
    }

    for (const [name] of files) {
      await rename(join(directory, name + temporarySuffix), join(directory, name))
    }

    return { outcome: FilesWriteOutcome.Written }
  } catch (error) {
    for (const [name] of files) {
      await rm(join(directory, name + temporarySuffix), { force: true }).catch(() => undefined)
    }

    return { outcome: FilesWriteOutcome.Failed, reason: errorMessage(error) }
  }
}
