const frenchConjunction = new Intl.ListFormat('fr', { type: 'conjunction' })
const frenchDisjunction = new Intl.ListFormat('fr', { type: 'disjunction' })

export function conjunctionText(items: readonly string[]): string {
  return frenchConjunction.format(items)
}

export function disjunctionText(items: readonly string[]): string {
  return frenchDisjunction.format(items)
}
