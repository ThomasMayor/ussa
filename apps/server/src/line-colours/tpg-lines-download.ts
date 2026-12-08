import { boundedDownload } from '../remote-files/bounded-download.ts'

export const tpgLinesUrl = 'https://www.tpg.ch/fr/lignes'

const defaultTimeoutMilliseconds = 30_000
const defaultMaximumBytes = 2 * 1024 * 1024

export interface TpgLinesDownloadOptions {
  signal?: AbortSignal
  timeoutMilliseconds?: number
  maximumBytes?: number
}

export async function downloadTpgLines(
  fetchFunction: typeof fetch,
  {
    signal,
    timeoutMilliseconds = defaultTimeoutMilliseconds,
    maximumBytes = defaultMaximumBytes,
  }: TpgLinesDownloadOptions = {},
): Promise<string> {
  const { text } = await boundedDownload(fetchFunction, tpgLinesUrl, 'TPG lines page', {
    signal,
    timeoutMilliseconds,
    maximumBytes,
  })
  return text
}
