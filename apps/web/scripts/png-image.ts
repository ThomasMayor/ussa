import { inflateSync } from 'node:zlib'

const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const channelsOfColourType: ReadonlyMap<number, number> = new Map([
  [2, 3],
  [6, 4],
])

export interface Pixel {
  red: number
  green: number
  blue: number
  alpha: number
}

export interface PngImage {
  width: number
  height: number
  pixelAt: (x: number, y: number) => Pixel
}

interface PngHeader {
  width: number
  height: number
  channels: number
}

function headerOf(data: Buffer): PngHeader {
  if (!data.subarray(0, 8).equals(signature) || data.toString('latin1', 12, 16) !== 'IHDR') {
    throw new Error('Not a PNG file')
  }

  const bitDepth = data.readUInt8(24)
  const channels = channelsOfColourType.get(data.readUInt8(25))
  const interlaced = data.readUInt8(28) !== 0
  if (bitDepth !== 8 || channels === undefined || interlaced) {
    throw new Error('Only 8-bit, non-interlaced RGB or RGBA PNG files are read')
  }

  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), channels }
}

export function pngSizeOf(data: Buffer): { width: number; height: number } {
  const { width, height } = headerOf(data)

  return { width, height }
}

function compressedPixelsOf(data: Buffer): Buffer {
  const chunks: Buffer[] = []
  let offset = 8
  while (offset < data.length) {
    const length = data.readUInt32BE(offset)
    const type = data.toString('latin1', offset + 4, offset + 8)
    if (type === 'IDAT') {
      chunks.push(data.subarray(offset + 8, offset + 8 + length))
    }

    offset += 12 + length
  }

  return Buffer.concat(chunks)
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft
  const toLeft = Math.abs(estimate - left)
  const toUp = Math.abs(estimate - up)
  const toUpLeft = Math.abs(estimate - upLeft)

  if (toLeft <= toUp && toLeft <= toUpLeft) {
    return left
  }

  return toUp <= toUpLeft ? up : upLeft
}

function unfilteredRows(filtered: Buffer, header: PngHeader): Uint8Array {
  const rowBytes = header.width * header.channels
  const pixels = new Uint8Array(rowBytes * header.height)

  for (let row = 0; row < header.height; row += 1) {
    const filter = filtered[row * (rowBytes + 1)] ?? 0
    const source = row * (rowBytes + 1) + 1
    const target = row * rowBytes
    for (let index = 0; index < rowBytes; index += 1) {
      const raw = filtered[source + index] ?? 0
      const left = index >= header.channels ? (pixels[target + index - header.channels] ?? 0) : 0
      const up = row > 0 ? (pixels[target - rowBytes + index] ?? 0) : 0
      const upLeft =
        row > 0 && index >= header.channels ? (pixels[target - rowBytes + index - header.channels] ?? 0) : 0
      const predictors = [0, left, up, Math.floor((left + up) / 2), paeth(left, up, upLeft)]
      pixels[target + index] = (raw + (predictors[filter] ?? 0)) & 0xff
    }
  }

  return pixels
}

export function pngImageOf(data: Buffer): PngImage {
  const header = headerOf(data)
  const pixels = unfilteredRows(inflateSync(compressedPixelsOf(data)), header)

  return {
    width: header.width,
    height: header.height,
    pixelAt: (x, y) => {
      const start = (y * header.width + x) * header.channels
      return {
        red: pixels[start] ?? 0,
        green: pixels[start + 1] ?? 0,
        blue: pixels[start + 2] ?? 0,
        alpha: header.channels === 4 ? (pixels[start + 3] ?? 0) : 255,
      }
    },
  }
}
