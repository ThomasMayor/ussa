import { never } from '@nearby-departures/core'
import { fetchKeepingHttps } from '../remote-files/https-redirects.ts'
import { notCounting, TotalKind, type TotalsCounter } from '../totals/totals.ts'
import { isTileStale, type TileCache, type TileId, tileSetName } from './tile-cache.ts'
import {
  createUpstreamGate,
  GateAdmission,
  type GateTicket,
  UpstreamFailure,
  type UpstreamGate,
} from './upstream-gate.ts'

export const upstreamTilesOrigin = 'https://vector.openstreetmap.org'

export enum TileAnswerKind {
  Tile = 'Tile',
  Unavailable = 'Unavailable',
}

export type TileAnswer = { kind: TileAnswerKind.Tile; body: Buffer } | { kind: TileAnswerKind.Unavailable }

export interface TileRelay {
  tile(tile: TileId): Promise<TileAnswer>
  settled(): Promise<void>
}

export interface TileRelayOptions {
  cache: TileCache
  fetch: typeof fetch
  contact: string | undefined
  origin?: string
  gate?: UpstreamGate
  now?: () => number
  riderWaitMilliseconds?: number
  downloadLimitMilliseconds?: number
  maximumParallelDownloads?: number
  maximumTileBytes?: number
  onProblem?: (problem: string) => void
  totals?: TotalsCounter
}

enum PieceDownload {
  FirstView = 'FirstView',
  Refresh = 'Refresh',
}

enum DownloadOutcome {
  Tile = 'Tile',
  Failed = 'Failed',
}

type Download =
  | { outcome: DownloadOutcome.Tile; body: Uint8Array }
  | { outcome: DownloadOutcome.Failed; failure: UpstreamFailure; retryAfterSeconds?: number }

const unavailable: TileAnswer = { kind: TileAnswerKind.Unavailable }
const layerTag = 0x1a
const varintContinuation = 0x80
const varintPayload = 0x7f
const longestVarintBytes = 5
const clientErrorStatuses = { from: 400, to: 499 }
const defaultRiderWaitMilliseconds = 5000
const defaultDownloadLimitMilliseconds = 15_000
const defaultMaximumParallelDownloads = 16
const defaultMaximumTileBytes = 8 * 1024 * 1024

function lengthAt(body: Uint8Array, start: number): { length: number; next: number } | undefined {
  let length = 0

  for (let read = 0; read < longestVarintBytes; read += 1) {
    const byte = body[start + read]

    if (byte === undefined) {
      return undefined
    }

    length += (byte & varintPayload) * 2 ** (7 * read)

    if ((byte & varintContinuation) === 0) {
      return { length, next: start + read + 1 }
    }
  }

  return undefined
}

export function isWellFramedVectorTile(body: Uint8Array): boolean {
  let at = 0

  while (at < body.length) {
    if (body[at] !== layerTag) {
      return false
    }

    const layer = lengthAt(body, at + 1)

    if (layer === undefined) {
      return false
    }

    at = layer.next + layer.length
  }

  return body.length > 0 && at === body.length
}

function keyOf({ zoom, x, y }: TileId): string {
  return `${String(zoom)}/${String(x)}/${String(y)}`
}

function totalKindOf(purpose: PieceDownload): TotalKind {
  switch (purpose) {
    case PieceDownload.FirstView:
      return TotalKind.MapPiecesFirstFetched
    case PieceDownload.Refresh:
      return TotalKind.MapPiecesRefreshed
    default:
      return never(purpose)
  }
}

function problemOf(failure: UpstreamFailure): string {
  switch (failure) {
    case UpstreamFailure.Unreachable:
      return 'OpenStreetMap could not be reached'
    case UpstreamFailure.Refused:
      return 'OpenStreetMap refused the request'
    default:
      return never(failure)
  }
}

function failedWith(response: Response): Download {
  const refused = response.status >= clientErrorStatuses.from && response.status <= clientErrorStatuses.to
  const retryAfter = response.headers.get('retry-after')
  const retryAfterSeconds = retryAfter !== null && /^\d+$/.test(retryAfter) ? Number(retryAfter) : undefined

  return {
    outcome: DownloadOutcome.Failed,
    failure: refused ? UpstreamFailure.Refused : UpstreamFailure.Unreachable,
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  }
}

async function bodyWithin(
  body: ReadableStream<Uint8Array> | null,
  maximumBytes: number,
): Promise<Uint8Array | undefined> {
  if (body === null) {
    return new Uint8Array()
  }

  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  let read = await reader.read()

  while (!read.done) {
    bytes += read.value.byteLength

    if (bytes > maximumBytes) {
      await reader.cancel()
      return undefined
    }

    chunks.push(read.value)
    read = await reader.read()
  }

  return Buffer.concat(chunks)
}

export function createTileRelay({
  cache,
  fetch: fetchFunction,
  contact,
  origin = upstreamTilesOrigin,
  gate = createUpstreamGate(),
  now = Date.now,
  riderWaitMilliseconds = defaultRiderWaitMilliseconds,
  downloadLimitMilliseconds = defaultDownloadLimitMilliseconds,
  maximumParallelDownloads = defaultMaximumParallelDownloads,
  maximumTileBytes = defaultMaximumTileBytes,
  onProblem,
  totals = notCounting,
}: TileRelayOptions): TileRelay {
  const inFlight = new Map<string, Promise<TileAnswer>>()
  let probeEnded: Promise<void> | undefined

  async function downloaded(tile: TileId, userAgent: string, purpose: PieceDownload): Promise<Download> {
    totals.count(totalKindOf(purpose))
    const limit = new AbortController()
    const timer = setTimeout(() => {
      limit.abort()
    }, downloadLimitMilliseconds)

    try {
      const response = await fetchKeepingHttps(
        fetchFunction,
        `${origin}/${tileSetName}/${keyOf(tile)}.mvt`,
        'map tile',
        {
          headers: { 'User-Agent': userAgent },
          signal: limit.signal,
        },
      )

      if (!response.ok) {
        await response.body?.cancel()
        return failedWith(response)
      }

      const body = await bodyWithin(response.body, maximumTileBytes)

      return body !== undefined && isWellFramedVectorTile(body)
        ? { outcome: DownloadOutcome.Tile, body }
        : { outcome: DownloadOutcome.Failed, failure: UpstreamFailure.Unreachable }
    } catch {
      return { outcome: DownloadOutcome.Failed, failure: UpstreamFailure.Unreachable }
    } finally {
      clearTimeout(timer)
    }
  }

  function notStored(ticket: GateTicket): void {
    if (gate.failed(ticket, UpstreamFailure.Unreachable, now())) {
      onProblem?.('a map tile could not be stored')
    }
  }

  async function kept(tile: TileId, body: Uint8Array, ticket: GateTicket): Promise<TileAnswer> {
    try {
      const stored = await cache.store(tile, body)

      if (stored.kept) {
        gate.succeeded(ticket)
      } else {
        notStored(ticket)
      }

      return { kind: TileAnswerKind.Tile, body: stored.body }
    } catch {
      notStored(ticket)

      return unavailable
    }
  }

  async function answered(
    tile: TileId,
    userAgent: string,
    ticket: GateTicket,
    purpose: PieceDownload,
  ): Promise<TileAnswer> {
    const fetched = await downloaded(tile, userAgent, purpose)

    switch (fetched.outcome) {
      case DownloadOutcome.Tile:
        return kept(tile, fetched.body, ticket)
      case DownloadOutcome.Failed:
        if (gate.failed(ticket, fetched.failure, now(), fetched.retryAfterSeconds)) {
          onProblem?.(problemOf(fetched.failure))
        }

        return unavailable
      default:
        return never(fetched)
    }
  }

  async function probed(
    tile: TileId,
    userAgent: string,
    ticket: GateTicket,
    purpose: PieceDownload,
  ): Promise<TileAnswer> {
    let end: () => void = () => undefined
    probeEnded = new Promise((resolve) => {
      end = resolve
    })

    try {
      return await answered(tile, userAgent, ticket, purpose)
    } finally {
      gate.failed(ticket, UpstreamFailure.Unreachable, now())
      probeEnded = undefined
      end()
    }
  }

  async function admitted(tile: TileId, userAgent: string, purpose: PieceDownload): Promise<TileAnswer> {
    const ticket = gate.admit(now())

    switch (ticket.admission) {
      case GateAdmission.Pass:
        return answered(tile, userAgent, ticket, purpose)
      case GateAdmission.Probe:
        return probed(tile, userAgent, ticket, purpose)
      case GateAdmission.Wait: {
        if (probeEnded === undefined) {
          return unavailable
        }

        await probeEnded

        return admitted(tile, userAgent, purpose)
      }
      case GateAdmission.Closed:
        return unavailable
      default:
        return never(ticket.admission)
    }
  }

  function download(tile: TileId, purpose: PieceDownload): Promise<TileAnswer> | undefined {
    const key = keyOf(tile)
    const running = inFlight.get(key)

    if (running !== undefined) {
      return running
    }

    if (contact === undefined || inFlight.size >= maximumParallelDownloads || gate.isClosed(now())) {
      return undefined
    }

    const started = admitted(tile, `nearby-departures (+${contact})`, purpose)
      .catch(() => unavailable)
      .finally(() => {
        inFlight.delete(key)
      })
    inFlight.set(key, started)

    return started
  }

  function withinTheRiderWait(started: Promise<TileAnswer>): Promise<TileAnswer> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve(unavailable)
      }, riderWaitMilliseconds)

      void started.then((answer) => {
        clearTimeout(timer)
        resolve(answer)
      })
    })
  }

  return {
    async tile(tile) {
      const cached = await cache.read(tile).catch(() => undefined)

      if (cached !== undefined) {
        totals.count(TotalKind.MapPiecesFromDisk)

        if (isTileStale(cached.fetchedAt, now())) {
          void download(tile, PieceDownload.Refresh)
        }

        return { kind: TileAnswerKind.Tile, body: cached.body }
      }

      const started = download(tile, PieceDownload.FirstView)

      return started === undefined ? unavailable : withinTheRiderWait(started)
    },
    async settled() {
      while (inFlight.size > 0) {
        await Promise.all(inFlight.values())
      }
    },
  }
}
