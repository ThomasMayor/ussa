import { LineTextColour } from './enums.ts'

const blackLuminance = 0
const whiteLuminance = 1
const contrastFlare = 0.05

function linearChannel(colour: string, offset: number): number {
  const value = Number.parseInt(colour.slice(offset, offset + 2), 16) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function relativeLuminance(colour: string): number {
  return 0.2126 * linearChannel(colour, 1) + 0.7152 * linearChannel(colour, 3) + 0.0722 * linearChannel(colour, 5)
}

export function lineTextColourOf(lineColour: string): LineTextColour {
  const luminance = relativeLuminance(lineColour)
  const contrastWithBlack = (luminance + contrastFlare) / (blackLuminance + contrastFlare)
  const contrastWithWhite = (whiteLuminance + contrastFlare) / (luminance + contrastFlare)
  return contrastWithBlack > contrastWithWhite ? LineTextColour.Black : LineTextColour.White
}
