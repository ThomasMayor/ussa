import { describe, expect, it } from 'vitest'
import { stopDisplayName, stopLocality } from '../../src/board/stop-name.ts'

describe('stopDisplayName (design: the locality prefix can be dropped in display)', () => {
  it.each([
    ['Genève, Bel-Air', 'Bel-Air'],
    ['Genève, gare Cornavin', 'gare Cornavin'],
    ['Annemasse, Place Deffaugt', 'Place Deffaugt'],
    ['Lausanne, Ouchy, port', 'Ouchy, port'],
    ['Genève', 'Genève'],
    ['Genève-Champel', 'Genève-Champel'],
  ])('shows %s as %s', (name, shown) => {
    expect(stopDisplayName(name)).toBe(shown)
  })
})

describe('stopLocality (design SearchScreen: name, then locality)', () => {
  it.each([
    ['Genève, Bel-Air', 'Genève'],
    ['Lausanne, Ouchy, port', 'Lausanne'],
    ['Genève', undefined],
  ])('gives %s the locality %s', (name, locality) => {
    expect(stopLocality(name)).toBe(locality)
  })
})
