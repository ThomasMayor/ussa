import { chmod, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundedDownload, serverUserAgent } from '../src/remote-files/bounded-download.ts'
import { FilesWriteOutcome, writeFilesAtomically } from '../src/remote-files/atomic-files.ts'

type FetchFunction = typeof fetch

const options = { timeoutMilliseconds: 5_000, maximumBytes: 1_000 }

function endlessBody(onPull: () => void, onCancel: () => void = () => undefined): ReadableStream<Uint8Array> {
  return new ReadableStream({
    pull(controller) {
      onPull()
      controller.enqueue(new Uint8Array(400))
    },
    cancel() {
      onCancel()
    },
  })
}

describe('boundedDownload (research R16 and R6: a remote file never fills the memory)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns the text and the headers, with the server user agent', async () => {
    const fetchFunction = vi.fn<FetchFunction>(() =>
      Promise.resolve(new Response('﻿content', { headers: { 'last-modified': 'Wed, 18 Nov 2026 22:05:11 GMT' } })),
    )
    const download = await boundedDownload(fetchFunction, 'https://example.test/file', 'Test file', options)
    expect(download.text).toBe('content')
    expect(download.headers.get('last-modified')).toBe('Wed, 18 Nov 2026 22:05:11 GMT')
    const [url, init] = fetchFunction.mock.calls[0] ?? []
    expect(url).toBe('https://example.test/file')
    expect(new Headers(init?.headers).get('user-agent')).toBe(serverUserAgent)
    expect(serverUserAgent).toBe('nearby-departures')
  })

  it('stops reading a body without a declared size as soon as it passes the limit, and cancels it', async () => {
    let pulls = 0
    let cancelled = false
    const fetchFunction: FetchFunction = () =>
      Promise.resolve(
        new Response(
          endlessBody(
            () => {
              pulls += 1
            },
            () => {
              cancelled = true
            },
          ),
        ),
      )
    await expect(boundedDownload(fetchFunction, 'https://example.test/file', 'Test file', options)).rejects.toThrow(
      'Test file larger than 1000 bytes',
    )
    expect(pulls).toBeLessThanOrEqual(5)
    expect(cancelled).toBe(true)
  })

  it('counts the bytes it reads, not the compressed size it was told', async () => {
    const compressed = gzipSync('x'.repeat(50_000))
    const fetchFunction: FetchFunction = () =>
      Promise.resolve(
        new Response(new Blob([new Uint8Array(compressed)]).stream().pipeThrough(new DecompressionStream('gzip')), {
          headers: { 'content-length': String(compressed.byteLength) },
        }),
      )
    expect(compressed.byteLength).toBeLessThan(options.maximumBytes)
    await expect(boundedDownload(fetchFunction, 'https://example.test/file', 'Test file', options)).rejects.toThrow(
      'larger than',
    )
  })

  it('refuses a declared size above the limit before reading the body', async () => {
    const fetchFunction: FetchFunction = () =>
      Promise.resolve(new Response('small', { headers: { 'content-length': '2000' } }))
    await expect(boundedDownload(fetchFunction, 'https://example.test/file', 'Test file', options)).rejects.toThrow(
      'larger than',
    )
  })

  it('fails on an HTTP error, naming the file', async () => {
    const fetchFunction: FetchFunction = () => Promise.resolve(new Response('', { status: 502 }))
    await expect(boundedDownload(fetchFunction, 'https://example.test/file', 'Test file', options)).rejects.toThrow(
      'Test file download failed with HTTP 502',
    )
  })

  it('gives up after its timeout while the body is still arriving', async () => {
    vi.useFakeTimers()
    const fetchFunction: FetchFunction = (_url, init) =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start(controller) {
              init?.signal?.addEventListener('abort', () => {
                controller.error(new DOMException('aborted', 'AbortError'))
              })
            },
          }),
        ),
      )
    const download = boundedDownload(fetchFunction, 'https://example.test/file', 'Test file', options)
    const settled = expect(download).rejects.toThrow('aborted')
    await vi.advanceTimersByTimeAsync(options.timeoutMilliseconds)
    await settled
  })
})

function redirecting(steps: readonly (string | Response)[]) {
  let call = 0
  return vi.fn<FetchFunction>(() => {
    const step = steps[call] ?? new Response('content')
    call += 1
    return Promise.resolve(
      typeof step === 'string' ? new Response(null, { status: 302, headers: { location: step } }) : step,
    )
  })
}

describe('boundedDownload keeps to HTTPS (004 data-model "Configuration", security checklist CHK024)', () => {
  it('follows a redirect to another https:// address, as the atlas permalink needs, and reads the final answer', async () => {
    const fetchFunction = redirecting(['https://files.example.test/2026-12-04/file.csv'])

    const download = await boundedDownload(fetchFunction, 'https://example.test/permalink', 'Test file', options)

    expect(download.text).toBe('content')
    expect(fetchFunction.mock.calls.map(([url]) => url)).toEqual([
      'https://example.test/permalink',
      'https://files.example.test/2026-12-04/file.csv',
    ])
    for (const [, init] of fetchFunction.mock.calls) {
      expect(init?.redirect).toBe('manual')
      expect(new Headers(init?.headers).get('user-agent')).toBe(serverUserAgent)
    }
  })

  it('resolves a relative redirect against the address it came from', async () => {
    const fetchFunction = redirecting(['/2026-12-04/file.csv'])

    await boundedDownload(fetchFunction, 'https://example.test/permalink', 'Test file', options)

    expect(fetchFunction.mock.calls[1]?.[0]).toBe('https://example.test/2026-12-04/file.csv')
  })

  it.each([301, 302, 303, 307, 308])('follows a %i redirect', async (status) => {
    const fetchFunction = redirecting([
      new Response(null, { status, headers: { location: 'https://files.example.test/file.csv' } }),
    ])

    expect((await boundedDownload(fetchFunction, 'https://example.test/file', 'Test file', options)).text).toBe(
      'content',
    )
  })

  it.each(['http://files.example.test/file.csv', 'ftp://files.example.test/file.csv'])(
    'fails, without asking anything of it, on a redirect to %s',
    async (location) => {
      const fetchFunction = redirecting([location])

      await expect(boundedDownload(fetchFunction, 'https://example.test/file', 'Test file', options)).rejects.toThrow(
        'Test file was redirected away from HTTPS',
      )
      expect(fetchFunction).toHaveBeenCalledTimes(1)
    },
  )

  it('fails after too many redirects', async () => {
    const fetchFunction = vi.fn<FetchFunction>(() =>
      Promise.resolve(new Response(null, { status: 302, headers: { location: 'https://example.test/again' } })),
    )

    await expect(boundedDownload(fetchFunction, 'https://example.test/file', 'Test file', options)).rejects.toThrow(
      'Test file was redirected too many times',
    )
    expect(fetchFunction.mock.calls.length).toBeLessThanOrEqual(6)
  })
})

describe('writeFilesAtomically (the cached copies are never half written)', () => {
  let directory: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'nearby-departures-remote-files-'))
  })

  afterEach(async () => {
    await chmod(directory, 0o700)
    await rm(directory, { recursive: true, force: true })
  })

  it('writes every file under its name and leaves no temporary file', async () => {
    const outcome = await writeFilesAtomically(directory, [
      ['first.txt', 'one'],
      ['second.json', '{}\n'],
    ])
    expect(outcome).toEqual({ outcome: FilesWriteOutcome.Written })
    expect(await readFile(join(directory, 'first.txt'), 'utf8')).toBe('one')
    expect((await readdir(directory)).sort()).toEqual(['first.txt', 'second.json'])
  })

  it('writes bytes as they are', async () => {
    const bytes = gzipSync('a map tile')
    const outcome = await writeFilesAtomically(directory, [['tile.mvt.gz', bytes]])

    expect(outcome).toEqual({ outcome: FilesWriteOutcome.Written })
    expect((await readFile(join(directory, 'tile.mvt.gz'))).equals(bytes)).toBe(true)
    expect(await readdir(directory)).toEqual(['tile.mvt.gz'])
  })

  it('replaces a file under its name, so a reader sees the old file or the new one', async () => {
    await writeFilesAtomically(directory, [['tile.mvt.gz', 'old']])
    await writeFilesAtomically(directory, [['tile.mvt.gz', 'new']])

    expect(await readFile(join(directory, 'tile.mvt.gz'), 'utf8')).toBe('new')
    expect(await readdir(directory)).toEqual(['tile.mvt.gz'])
  })

  it('reports why it could not write a read-only folder', async () => {
    await chmod(directory, 0o500)
    const result = await writeFilesAtomically(directory, [['first.txt', 'one']])
    expect(result.outcome).toBe(FilesWriteOutcome.Failed)
    await chmod(directory, 0o700)
    expect(await readdir(directory)).toEqual([])
  })

  it('removes the temporary files it wrote before a later file failed', async () => {
    const result = await writeFilesAtomically(directory, [
      ['first.txt', 'one'],
      ['missing-folder/second.txt', 'two'],
    ])
    expect(result.outcome).toBe(FilesWriteOutcome.Failed)
    expect(await readdir(directory)).toEqual([])
  })
})
