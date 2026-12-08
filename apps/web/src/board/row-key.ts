export const rowKeyAttribute = 'data-row-key'
export const rowKeySelector = `[${rowKeyAttribute}]`

export function rowKeyOf(stopId: string, key: string): { [rowKeyAttribute]: string } {
  return { [rowKeyAttribute]: `${stopId} ${key}` }
}
