export type Rgb = readonly [number, number, number]

export enum ColourVision {
  Protan = 'protan',
  Deutan = 'deutan',
  Tritan = 'tritan',
}

type Matrix = readonly [Rgb, Rgb, Rgb]

const machadoSeverityOne: Record<ColourVision, Matrix> = {
  [ColourVision.Protan]: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  [ColourVision.Deutan]: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  [ColourVision.Tritan]: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
}

export function rgbOf(hex: string): Rgb {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (match === null) {
    throw new Error(`Not a #RRGGBB colour: ${hex}`)
  }

  return [Number.parseInt(match[1] ?? '', 16), Number.parseInt(match[2] ?? '', 16), Number.parseInt(match[3] ?? '', 16)]
}

function linear(channel: number): number {
  const value = channel / 255

  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function encoded(value: number): number {
  const clamped = Math.min(1, Math.max(0, value))

  return 255 * (clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055)
}

function luminance([red, green, blue]: Rgb): number {
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
}

export function contrastRatio(first: Rgb, second: Rgb): number {
  const lighter = Math.max(luminance(first), luminance(second))
  const darker = Math.min(luminance(first), luminance(second))

  return (lighter + 0.05) / (darker + 0.05)
}

export function composite(top: Rgb, alpha: number, bottom: Rgb): Rgb {
  return [
    top[0] * alpha + bottom[0] * (1 - alpha),
    top[1] * alpha + bottom[1] * (1 - alpha),
    top[2] * alpha + bottom[2] * (1 - alpha),
  ]
}

export function simulated(colour: Rgb, vision: ColourVision): Rgb {
  const linearColour = colour.map(linear)
  const [first, second, third] = machadoSeverityOne[vision]
  const row = ([a, b, c]: Rgb) =>
    encoded(a * (linearColour[0] ?? 0) + b * (linearColour[1] ?? 0) + c * (linearColour[2] ?? 0))

  return [row(first), row(second), row(third)]
}

function lab(colour: Rgb): Rgb {
  const [red, green, blue] = colour.map(linear)
  const r = red ?? 0
  const g = green ?? 0
  const b = blue ?? 0
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116)

  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))]
}

const degrees = 180 / Math.PI
const radians = Math.PI / 180

function hueAngle(b: number, a: number): number {
  return a === 0 && b === 0 ? 0 : (Math.atan2(b, a) * degrees + 360) % 360
}

export function ciede2000(first: Rgb, second: Rgb): number {
  const [lightness1, a1, b1] = lab(first)
  const [lightness2, a2, b2] = lab(second)
  const meanChroma = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2
  const g = 0.5 * (1 - Math.sqrt(meanChroma ** 7 / (meanChroma ** 7 + 25 ** 7)))
  const a1Prime = (1 + g) * a1
  const a2Prime = (1 + g) * a2
  const chroma1 = Math.hypot(a1Prime, b1)
  const chroma2 = Math.hypot(a2Prime, b2)
  const hue1 = hueAngle(b1, a1Prime)
  const hue2 = hueAngle(b2, a2Prime)
  const bothChromatic = chroma1 * chroma2 !== 0
  const rawHueDifference = hue2 - hue1
  const hueDifference = !bothChromatic
    ? 0
    : rawHueDifference > 180
      ? rawHueDifference - 360
      : rawHueDifference < -180
        ? rawHueDifference + 360
        : rawHueDifference
  const deltaHue = 2 * Math.sqrt(chroma1 * chroma2) * Math.sin((hueDifference / 2) * radians)
  const meanLightness = (lightness1 + lightness2) / 2
  const meanChromaPrime = (chroma1 + chroma2) / 2
  const hueSum = hue1 + hue2
  const meanHue = !bothChromatic
    ? hueSum
    : Math.abs(hue1 - hue2) > 180
      ? (hueSum < 360 ? hueSum + 360 : hueSum - 360) / 2
      : hueSum / 2
  const t =
    1 -
    0.17 * Math.cos((meanHue - 30) * radians) +
    0.24 * Math.cos(2 * meanHue * radians) +
    0.32 * Math.cos((3 * meanHue + 6) * radians) -
    0.2 * Math.cos((4 * meanHue - 63) * radians)
  const rotation = 30 * Math.exp(-(((meanHue - 275) / 25) ** 2))
  const chromaWeight = 2 * Math.sqrt(meanChromaPrime ** 7 / (meanChromaPrime ** 7 + 25 ** 7))
  const lightnessScale = 1 + (0.015 * (meanLightness - 50) ** 2) / Math.sqrt(20 + (meanLightness - 50) ** 2)
  const chromaScale = 1 + 0.045 * meanChromaPrime
  const hueScale = 1 + 0.015 * meanChromaPrime * t
  const rotationTerm = -Math.sin(2 * rotation * radians) * chromaWeight
  const lightnessTerm = (lightness2 - lightness1) / lightnessScale
  const chromaTerm = (chroma2 - chroma1) / chromaScale
  const hueTerm = deltaHue / hueScale

  return Math.sqrt(lightnessTerm ** 2 + chromaTerm ** 2 + hueTerm ** 2 + rotationTerm * chromaTerm * hueTerm)
}
