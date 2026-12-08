import { boundedDownload } from '../remote-files/bounded-download.ts'

export const atlasPermalink =
  'https://data.opentransportdata.swiss/dataset/service-point-v2/resource_permalink/actual-date-swiss-service-point.csv'

const defaultTimeoutMilliseconds = 120_000
const defaultMaximumBytes = 100 * 1024 * 1024

export interface AtlasDownload {
  csv: string
  sourceLastModified?: number
}

export interface AtlasDownloadOptions {
  signal?: AbortSignal
  timeoutMilliseconds?: number
  maximumBytes?: number
}

export async function downloadAtlas(
  fetchFunction: typeof fetch,
  {
    signal,
    timeoutMilliseconds = defaultTimeoutMilliseconds,
    maximumBytes = defaultMaximumBytes,
  }: AtlasDownloadOptions = {},
): Promise<AtlasDownload> {
  const { text, headers } = await boundedDownload(fetchFunction, atlasPermalink, 'Atlas file', {
    signal,
    timeoutMilliseconds,
    maximumBytes,
  })
  const sourceLastModified = Date.parse(headers.get('last-modified') ?? '')
  return Number.isNaN(sourceLastModified) ? { csv: text } : { csv: text, sourceLastModified }
}
