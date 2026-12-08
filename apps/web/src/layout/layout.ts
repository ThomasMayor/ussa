export enum Layout {
  Stacked = 'Stacked',
  SideBySide = 'SideBySide',
}

export interface ScreenSize {
  width: number
  height: number
}

const sideBySideWidthEms = 43
const sideBySideHeightEms = 16

export function layoutOf({ width, height }: ScreenSize, emPixels: number): Layout {
  return width >= sideBySideWidthEms * emPixels && height >= sideBySideHeightEms * emPixels
    ? Layout.SideBySide
    : Layout.Stacked
}
