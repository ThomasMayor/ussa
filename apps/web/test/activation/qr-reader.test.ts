import encodeQR from 'qr'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQrReader } from '../../src/activation/scan/qr-reader.ts'
import { newToken } from '../support/access.ts'

const link = `https://app.example.ch/#token=${newToken}`
const modulePixels = 6

interface Pixels {
  width: number
  height: number
  data: Uint8ClampedArray
}

function pixelsOf(dark: readonly (readonly boolean[])[]): Pixels {
  const side = dark.length * modulePixels
  const data = new Uint8ClampedArray(side * side * 4).fill(255)

  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      if (dark[Math.floor(y / modulePixels)]?.[Math.floor(x / modulePixels)] === true) {
        data.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3)
      }
    }
  }

  return { width: side, height: side, data }
}

function videoOf(width: number, height: number): HTMLVideoElement {
  const video = document.createElement('video')
  Object.defineProperties(video, { videoWidth: { value: width }, videoHeight: { value: height } })

  return video
}

function canvasGives(pixels: Pixels | undefined) {
  const drawImage = vi.fn<(video: HTMLVideoElement, x: number, y: number) => void>()
  const getContext = vi.fn<() => object | null>(() =>
    pixels === undefined ? null : { drawImage, getImageData: () => pixels },
  )
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: getContext })

  return drawImage
}

const canvasContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')

afterEach(() => {
  if (canvasContext !== undefined) {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', canvasContext)
  }
})

describe('the reader of the image (006 research R7)', () => {
  it('reads the text of an activation link from the pixels of the video', () => {
    const pixels = pixelsOf(encodeQR(link, 'raw', { border: 4 }))
    const drawImage = canvasGives(pixels)
    const video = videoOf(pixels.width, pixels.height)

    expect(createQrReader()(video)).toBe(link)
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(video, 0, 0)
  })

  it('gives nothing for an image without a code', () => {
    const pixels = pixelsOf(Array.from({ length: 40 }, () => Array.from({ length: 40 }, () => false)))
    canvasGives(pixels)

    expect(createQrReader()(videoOf(pixels.width, pixels.height))).toBeUndefined()
  })

  it('waits for the first image', () => {
    const drawImage = canvasGives(pixelsOf([[true]]))

    expect(createQrReader()(videoOf(0, 0))).toBeUndefined()
    expect(drawImage).not.toHaveBeenCalled()
  })

  it('fails where the browser gives no canvas, so that the camera is released', () => {
    canvasGives(undefined)

    expect(() => createQrReader()(videoOf(640, 480))).toThrow()
  })
})
