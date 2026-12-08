import { ActivationTextOutcome, never, readActivationText } from '@nearby-departures/core'
import { CameraRefusal } from '../scan-outcome.ts'
import { cameraRefusalOf } from './camera.ts'

export const decodingIntervalMilliseconds = 250

export enum ScanState {
  Closed = 'Closed',
  Opening = 'Opening',
  Scanning = 'Scanning',
  Refused = 'Refused',
}

export type ScanProgress =
  | { state: ScanState.Opening }
  | { state: ScanState.Scanning; codeRefused: boolean }
  | { state: ScanState.Refused; refusal: CameraRefusal }
  | { state: ScanState.Closed; token: string }

export interface ScanSession {
  openCamera: () => Promise<MediaStream>
  show: (stream: MediaStream | null) => void
  readCode: () => string | undefined
  onProgress: (progress: ScanProgress) => void
}

function stopEveryTrack(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop()
  }
}

function acceptedTokenOf(text: string): string | undefined {
  const read = readActivationText(text, window.location.origin)

  switch (read.outcome) {
    case ActivationTextOutcome.Link:
    case ActivationTextOutcome.Token:
      return read.token
    case ActivationTextOutcome.OtherSite:
    case ActivationTextOutcome.NotHttps:
    case ActivationTextOutcome.SeveralLinks:
    case ActivationTextOutcome.NoToken:
    case ActivationTextOutcome.NotAToken:
      return undefined
    default:
      return never(read)
  }
}

export function startScan({ openCamera, show, readCode, onProgress }: ScanSession): () => void {
  let ended = false
  let shown: MediaStream | undefined
  let nextAttempt: ReturnType<typeof setTimeout> | undefined

  function end(): void {
    ended = true
    clearTimeout(nextAttempt)

    if (shown !== undefined) {
      stopEveryTrack(shown)
      shown = undefined
      show(null)
    }
  }

  function endWith(progress: ScanProgress): void {
    if (ended) {
      return
    }

    end()
    onProgress(progress)
  }

  function attempt(): void {
    const text = readCode()
    const token = text === undefined ? undefined : acceptedTokenOf(text)

    if (token !== undefined) {
      endWith({ state: ScanState.Closed, token })
      return
    }

    if (text !== undefined) {
      onProgress({ state: ScanState.Scanning, codeRefused: true })
    }

    attemptLater()
  }

  function attemptLater(): void {
    nextAttempt = setTimeout(() => {
      try {
        attempt()
      } catch {
        endWith({ state: ScanState.Refused, refusal: CameraRefusal.Unavailable })
      }
    }, decodingIntervalMilliseconds)
  }

  function onGranted(stream: MediaStream): void {
    if (ended) {
      stopEveryTrack(stream)
      return
    }

    for (const track of stream.getTracks()) {
      track.addEventListener('ended', () => {
        endWith({ state: ScanState.Refused, refusal: CameraRefusal.Unavailable })
      })
    }

    shown = stream
    show(stream)
    onProgress({ state: ScanState.Scanning, codeRefused: false })
    attemptLater()
  }

  onProgress({ state: ScanState.Opening })
  openCamera().then(onGranted, (error: unknown) => {
    endWith({ state: ScanState.Refused, refusal: cameraRefusalOf(error) })
  })

  return end
}
