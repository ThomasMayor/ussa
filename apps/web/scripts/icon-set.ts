export const IconPurpose = Object.freeze({ Any: 'any', Maskable: 'maskable', Monochrome: 'monochrome' } as const)

export type IconPurpose = (typeof IconPurpose)[keyof typeof IconPurpose]

export const IconLink = Object.freeze({ TouchIcon: 'apple-touch-icon', TabIcon: 'icon' } as const)

export type IconLink = (typeof IconLink)[keyof typeof IconLink]

export const IconSymbol = Object.freeze({ Icon: 'icon', Small: 'icon-small', Mono: 'icon-mono' } as const)

export type IconSymbol = (typeof IconSymbol)[keyof typeof IconSymbol]

export const IconUseKind = Object.freeze({ Manifest: 'Manifest', PageLink: 'PageLink' } as const)

export type IconUse =
  { kind: typeof IconUseKind.Manifest; purpose: IconPurpose } | { kind: typeof IconUseKind.PageLink; rel: IconLink }

export interface IconCrop {
  x: number
  y: number
  side: number
}

export interface IconFile {
  name: string
  size: number
  symbol: IconSymbol
  crop: IconCrop
  cornerRadiusOfSide: number | undefined
  use: IconUse
}

export const iconsDirectory = 'icons'

const wholeCrop: IconCrop = { x: 8, y: 8, side: 92 }
const maskableCrop: IconCrop = { x: 6, y: 6, side: 96 }
const smallCrop: IconCrop = { x: 16, y: 16, side: 76 }

export const iconFiles: readonly IconFile[] = [
  {
    name: 'icon-192.png',
    size: 192,
    symbol: IconSymbol.Icon,
    crop: wholeCrop,
    cornerRadiusOfSide: 0.22,
    use: { kind: IconUseKind.Manifest, purpose: IconPurpose.Any },
  },
  {
    name: 'icon-512.png',
    size: 512,
    symbol: IconSymbol.Icon,
    crop: wholeCrop,
    cornerRadiusOfSide: 0.22,
    use: { kind: IconUseKind.Manifest, purpose: IconPurpose.Any },
  },
  {
    name: 'icon-maskable-512.png',
    size: 512,
    symbol: IconSymbol.Icon,
    crop: maskableCrop,
    cornerRadiusOfSide: undefined,
    use: { kind: IconUseKind.Manifest, purpose: IconPurpose.Maskable },
  },
  {
    name: 'icon-mono-512.png',
    size: 512,
    symbol: IconSymbol.Mono,
    crop: maskableCrop,
    cornerRadiusOfSide: undefined,
    use: { kind: IconUseKind.Manifest, purpose: IconPurpose.Monochrome },
  },
  {
    name: 'apple-touch-icon.png',
    size: 180,
    symbol: IconSymbol.Icon,
    crop: wholeCrop,
    cornerRadiusOfSide: undefined,
    use: { kind: IconUseKind.PageLink, rel: IconLink.TouchIcon },
  },
  {
    name: 'icon-32.png',
    size: 32,
    symbol: IconSymbol.Small,
    crop: smallCrop,
    cornerRadiusOfSide: 0.18,
    use: { kind: IconUseKind.PageLink, rel: IconLink.TabIcon },
  },
]

export function iconPath(file: IconFile): string {
  return `/${iconsDirectory}/${file.name}`
}

export function iconSizes(file: IconFile): string {
  return `${String(file.size)}x${String(file.size)}`
}
