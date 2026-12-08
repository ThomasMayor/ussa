import { vi } from 'vitest'

export class FakeTrack extends EventTarget {
  readyState: MediaStreamTrackState = 'live'

  stop(): void {
    this.readyState = 'ended'
  }

  breakDown(): void {
    this.readyState = 'ended'
    this.dispatchEvent(new Event('ended'))
  }
}

export interface FakeStream {
  tracks: readonly FakeTrack[]
  getTracks(): readonly FakeTrack[]
}

export function fakeStream(): FakeStream {
  const tracks = [new FakeTrack(), new FakeTrack()]

  return { tracks, getTracks: () => tracks }
}

export interface FakeCamera {
  getUserMedia: ReturnType<typeof vi.fn<(constraints: MediaStreamConstraints) => Promise<FakeStream>>>
  grant: () => FakeStream
  refuse: (name: string) => void
}

export function fakeCamera(): FakeCamera {
  const waiting: { resolve: (stream: FakeStream) => void; reject: (error: unknown) => void }[] = []
  const getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<FakeStream>>(
    () =>
      new Promise((resolve, reject) => {
        waiting.push({ resolve, reject })
      }),
  )
  const next = () => {
    const request = waiting.shift()
    if (request === undefined) {
      throw new Error('No camera was asked for')
    }

    return request
  }

  return {
    getUserMedia,
    grant: () => {
      const stream = fakeStream()
      next().resolve(stream)

      return stream
    },
    refuse: (name) => {
      next().reject(new DOMException('Refused by the test', name))
    },
  }
}

export function setMediaDevices(mediaDevices: Pick<FakeCamera, 'getUserMedia'> | undefined): void {
  Object.defineProperty(window.navigator, 'mediaDevices', { configurable: true, value: mediaDevices })
}

export function setPageVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
  document.dispatchEvent(new Event('visibilitychange'))
}
