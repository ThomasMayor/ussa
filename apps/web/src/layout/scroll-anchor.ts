export interface RowBox {
  key: string
  top: number
  height: number
}

export interface ScrollAnchor {
  key: string
  index: number
  offset: number
  height: number
}

const smallestVisiblePixels = 1

export function anchorOf(rows: readonly RowBox[]): ScrollAnchor | undefined {
  const index = rows.findIndex(({ top, height }) => top + height >= smallestVisiblePixels)
  const first = rows[index]

  return first === undefined ? undefined : { key: first.key, index, offset: first.top, height: first.height }
}

export function scrollShiftOf(anchor: ScrollAnchor, rows: readonly RowBox[]): number | undefined {
  const row = rows.find(({ key }) => key === anchor.key)

  if (row === undefined) {
    return undefined
  }

  const offset = anchor.offset < 0 && anchor.height > 0 ? (anchor.offset * row.height) / anchor.height : anchor.offset

  return row.top - offset
}
