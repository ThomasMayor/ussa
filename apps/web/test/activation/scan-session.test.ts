import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openRearCamera } from '../../src/activation/scan/camera.ts'
import {
  decodingIntervalMilliseconds,
  type ScanProgress,
  ScanState,
  startScan,
} from '../../src/activation/scan/scan-session.ts'
import { CameraRefusal } from '../../src/activation/scan-outcome.ts'
import { newToken } from '../support/access.ts'
import { type FakeCamera, fakeCamera, type FakeStream, setMediaDevices } from '../support/camera.ts'

let camera: FakeCamera

beforeEach(() => {
  vi.useFakeTimers()
  camera = fakeCamera()
  setMediaDevices(camera)
})

afterEach(() => {
  vi.useRealTimers()
  setMediaDevices(undefined)
})

describe('one scan session (006 data-model.md Scan)', () => {
  it('has released the camera by itself when it tells that a code was accepted', async () => {
    const told: unknown[] = []
    const granted: FakeStream[] = []
    const show = vi.fn<(stream: MediaStream | null) => void>()
    startScan({
      openCamera: openRearCamera,
      show,
      readCode: () => newToken,
      onProgress: (progress: ScanProgress) => {
        told.push([progress, granted[0]?.tracks.map(({ readyState }) => readyState)])
      },
    })
    granted.push(camera.grant())
    await vi.advanceTimersByTimeAsync(decodingIntervalMilliseconds)

    expect(told.slice(1)).toEqual([
      [{ state: ScanState.Scanning, codeRefused: false }, ['live', 'live']],
      [{ state: ScanState.Closed, token: newToken }, ['ended', 'ended']],
    ])
    expect(show).toHaveBeenLastCalledWith(null)
  })

  it('tries again 250 ms after the previous attempt ended, with none waiting while one reads', async () => {
    const waitingWhileReading: number[] = []
    startScan({
      openCamera: openRearCamera,
      show: () => undefined,
      readCode: () => {
        waitingWhileReading.push(vi.getTimerCount())

        return undefined
      },
      onProgress: () => undefined,
    })
    camera.grant()

    await vi.advanceTimersByTimeAsync(decodingIntervalMilliseconds - 1)
    expect(waitingWhileReading).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(waitingWhileReading).toEqual([0])
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(decodingIntervalMilliseconds * 2)
    expect(waitingWhileReading).toEqual([0, 0, 0])
  })

  it('tells nothing more once it was ended, a late refusal included', async () => {
    const onProgress = vi.fn<(progress: ScanProgress) => void>()
    const end = startScan({ openCamera: openRearCamera, show: () => undefined, readCode: () => undefined, onProgress })
    expect(onProgress).toHaveBeenCalledExactlyOnceWith({ state: ScanState.Opening })

    end()
    camera.refuse('NotAllowedError')
    await vi.advanceTimersByTimeAsync(decodingIntervalMilliseconds)

    expect(onProgress).toHaveBeenCalledTimes(1)
  })

  it('tells once that the camera is unavailable when all its tracks stop', async () => {
    const onProgress = vi.fn<(progress: ScanProgress) => void>()
    startScan({ openCamera: openRearCamera, show: () => undefined, readCode: () => undefined, onProgress })
    const stream = camera.grant()
    await vi.advanceTimersByTimeAsync(0)
    onProgress.mockClear()

    for (const track of stream.tracks) {
      track.breakDown()
    }

    expect(onProgress).toHaveBeenCalledExactlyOnceWith({
      state: ScanState.Refused,
      refusal: CameraRefusal.Unavailable,
    })
  })
})
