import { decodeQR } from 'qr/decode.js'

export type ReadCode = (video: HTMLVideoElement) => string | undefined

function codeIn(image: ImageData): string | undefined {
  try {
    return decodeQR(image)
  } catch {
    return undefined
  }
}

export function createQrReader(): ReadCode {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })

  return (video) => {
    if (context === null) {
      throw new Error('The browser gives no canvas to read the image')
    }

    const { videoWidth: width, videoHeight: height } = video
    if (width === 0 || height === 0) {
      return undefined
    }

    canvas.width = width
    canvas.height = height
    context.drawImage(video, 0, 0)

    return codeIn(context.getImageData(0, 0, width, height))
  }
}
