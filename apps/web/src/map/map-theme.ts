import { MapTheme, oneWayArrowOf } from './map-style.ts'

export const darkScheme = '(prefers-color-scheme: dark)'

const largestArrowRatio = 3

export function themeNow(): MapTheme {
  return window.matchMedia(darkScheme).matches ? MapTheme.Dark : MapTheme.Light
}

export function arrowImageOf(theme: MapTheme): { image: ImageData; pixelRatio: number } | undefined {
  const { colour, sizePixels, strokePixels } = oneWayArrowOf(theme)
  const pixelRatio = Math.min(largestArrowRatio, Math.ceil(window.devicePixelRatio))
  const side = sizePixels + 2 * strokePixels
  const canvas = document.createElement('canvas')
  canvas.width = side * pixelRatio
  canvas.height = side * pixelRatio
  const context = canvas.getContext('2d')

  if (context === null) {
    return undefined
  }

  const half = sizePixels / 2
  context.scale(pixelRatio, pixelRatio)
  context.translate(side / 2, side / 2)
  context.strokeStyle = colour
  context.lineWidth = strokePixels
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  context.moveTo(-half, 0)
  context.lineTo(half, 0)
  context.moveTo(half * 0.1, -half * 0.75)
  context.lineTo(half, 0)
  context.lineTo(half * 0.1, half * 0.75)
  context.stroke()

  return { image: context.getImageData(0, 0, canvas.width, canvas.height), pixelRatio }
}
