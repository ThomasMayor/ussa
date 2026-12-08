const frenchNumber = new Intl.NumberFormat('fr')

export function numberText(value: number): string {
  return frenchNumber.format(value)
}
