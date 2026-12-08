import { fetchKeepingHttps } from './https-redirects.ts'

export const serverUserAgent = 'nearby-departures'

export interface BoundedDownloadOptions {
  signal?: AbortSignal | undefined
  timeoutMilliseconds: number
  maximumBytes: number
}

export interface BoundedDownload {
  text: string
  headers: Headers
}

function tooLarge(label: string, maximumBytes: number): Error {
  return new Error(`${label} larger than ${String(maximumBytes)} bytes`)
}

async function boundedText(body: ReadableStream<Uint8Array>, label: string, maximumBytes: number): Promise<string> {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  let read = await reader.read()
  while (!read.done) {
    bytes += read.value.byteLength
    if (bytes > maximumBytes) {
      await reader.cancel()
      throw tooLarge(label, maximumBytes)
    }

    chunks.push(read.value)
    read = await reader.read()
  }

  return new TextDecoder().decode(Buffer.concat(chunks))
}

export async function boundedDownload(
  fetchFunction: typeof fetch,
  url: string,
  label: string,
  { signal, timeoutMilliseconds, maximumBytes }: BoundedDownloadOptions,
): Promise<BoundedDownload> {
  const controller = new AbortController()
  const timeout = setTimeout(() => {
    controller.abort()
  }, timeoutMilliseconds)
  const abortWithCaller = (): void => {
    controller.abort()
  }

  signal?.addEventListener('abort', abortWithCaller)
  try {
    const response = await fetchKeepingHttps(fetchFunction, url, label, {
      headers: { 'User-Agent': serverUserAgent },
      signal: controller.signal,
    })
    const declaredBytes = Number(response.headers.get('content-length') ?? 0)
    if (!response.ok || declaredBytes > maximumBytes) {
      await response.body?.cancel()
      throw response.ok
        ? tooLarge(label, maximumBytes)
        : new Error(`${label} download failed with HTTP ${String(response.status)}`)
    }

    const text = response.body === null ? '' : await boundedText(response.body, label, maximumBytes)
    return { text, headers: response.headers }
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', abortWithCaller)
  }
}
