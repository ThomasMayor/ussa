import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { maximumSearchResults, type Stop, stopSchema, TransportMode } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { searchStops } from '../src/stop-index/search.ts'
import { normaliseStopName } from '../src/stop-index/stop-index.ts'

const frenchStations = z
  .array(stopSchema)
  .parse(JSON.parse(readFileSync(join(import.meta.dirname, '..', 'data', 'french-railway-stations.json'), 'utf8')))

let nextId = 90_000

function stop(name: string, latitude = 46.2, longitude = 6.14): Stop {
  nextId += 1
  return { id: `ch:1:sloid:${String(nextId)}`, name, latitude, longitude, modes: [TransportMode.Bus] }
}

const plainpalais = stop('Genève, Plainpalais')
const plainpalaisDancet = stop('Genève, Plainpalais-Dancet')
const palettes = stop('Lancy, Palettes')
const belAir = stop('Genève, Bel-Air')
const eauxVives = stop('Genève, Eaux-Vives-Gare')
const geneveStation = stop('Genève')

function indexOf(stops: readonly Stop[]) {
  return { stops, normalisedNames: stops.map((each) => normaliseStopName(each.name)) }
}

const index = indexOf([plainpalaisDancet, palettes, belAir, plainpalais, eauxVives, geneveStation, ...frenchStations])

function names(query: string, searched = index): string[] {
  return searchStops(searched, query).map(({ name }) => name)
}

describe('searchStops (FR-027, AS-7.2, research R6)', () => {
  it('finds "Genève, Plainpalais" from "plainp"', () => {
    expect(names('plainp')[0]).toBe('Genève, Plainpalais')
  })

  it('ignores accents and case, in the query and in the names', () => {
    expect(names('GENÈVE, plainp')).toEqual(names('geneve plainp'))
    expect(names('évian')).toEqual(['Evian-les-Bains'])
    expect(names('eaux vives')).toEqual(['Genève, Eaux-Vives-Gare'])
  })

  it('folds punctuation, so "bel-air" and "bel air" find the same stop', () => {
    expect(names('bel-air')).toEqual(['Genève, Bel-Air'])
    expect(names('bel air')).toEqual(['Genève, Bel-Air'])
  })

  it('matches each word of the query at the start of a word of the name', () => {
    expect(names('gen plainp')).toEqual(['Genève, Plainpalais', 'Genève, Plainpalais-Dancet'])
  })

  it('ranks a match at the start of a word before a match inside a word', () => {
    expect(names('pal')).toEqual(['Lancy, Palettes', 'Genève, Plainpalais', 'Genève, Plainpalais-Dancet'])
  })

  it('ranks a match at the start of a word before a shorter name that holds the query inside a word', () => {
    const clair = stop('Clair')
    expect(names('air', indexOf([clair, belAir]))).toEqual(['Genève, Bel-Air', 'Clair'])
  })

  it('ranks names of the same length in French alphabetical order', () => {
    const second = stop('Onex, Gare')
    const first = stop('Écho, Gare')
    expect(names('gare', indexOf([second, first]))).toEqual(['Écho, Gare', 'Onex, Gare'])
  })

  it('ranks the shorter name first among matches of the same kind', () => {
    expect(names('plainpalais')).toEqual(['Genève, Plainpalais', 'Genève, Plainpalais-Dancet'])
    expect(names('geneve')[0]).toBe('Genève')
  })

  it('needs at least 2 characters once accents and punctuation are folded', () => {
    expect(names('p')).toEqual([])
    expect(names(' é ')).toEqual([])
    expect(names('--')).toEqual([])
    expect(names('pl')).toContain('Genève, Plainpalais')
  })

  it('returns at most 20 stops', () => {
    const many = indexOf(Array.from({ length: 30 }, (_, number) => stop(`Genève, Arrêt ${String(number)}`)))
    expect(searchStops(many, 'arret')).toHaveLength(maximumSearchResults)
  })

  it('keeps the 20 best, whatever the order of the index', () => {
    const longestFirst = Array.from({ length: 30 }, (_, number) => stop(`Genève, Arrêt ${'x'.repeat(30 - number)}`))
    const best = searchStops(indexOf(longestFirst), 'arret')
    expect(best).toEqual(longestFirst.slice(10).reverse())
  })

  it('finds the Léman Express stations in France (research R6)', () => {
    expect(names('annemasse')).toEqual(['Annemasse'])
    expect(searchStops(index, 'thonon')[0]?.id).toMatch(/^\d{7}$/)
  })

  it('finds nothing for a name that does not exist', () => {
    expect(names('zzqx')).toEqual([])
  })
})

describe('searchStops near a position (FR-027, spec session 2026-11-28: nearest first)', () => {
  const rider = { latitude: 46.2, longitude: 6.14 }
  const northBy = (metres: number) => 46.2 + metres / 111_195

  it('lists the matching stops nearest first, whatever their names', () => {
    const far = stop('Genève, Cornavin', northBy(900))
    const near = stop('Genève, gare Cornavin, place de Montbrillant', northBy(100))
    const middle = stop('Cornavin', northBy(400))
    const searched = indexOf([far, near, middle, stop('Genève, Bel-Air', northBy(10))])

    expect(searchStops(searched, 'cornavin', rider)).toEqual([near, middle, far])
  })

  it('lists the stops where a word starts with the query first, then those that hold it inside a word, each nearest first', () => {
    const insideNear = stop('Genève, Montbrillant', northBy(50))
    const insideFar = stop('Vernier, Montbrillant', northBy(800))
    const wordStartFar = stop('Brillant', northBy(500))
    const wordStartNear = stop('Brillant-Dessus', northBy(300))

    expect(searchStops(indexOf([insideFar, wordStartFar, insideNear, wordStartNear]), 'brillant', rider)).toEqual([
      wordStartNear,
      wordStartFar,
      insideNear,
      insideFar,
    ])
  })

  it('returns the 20 nearest of all the matches, not the 20 best names', () => {
    const shortNamesFar = Array.from({ length: 25 }, (_, number) => stop(`Arrêt ${String(number)}`, northBy(2000)))
    const longNameNear = stop(`Genève, Arrêt ${'x'.repeat(40)}`, northBy(30))
    const found = searchStops(indexOf([...shortNamesFar, longNameNear]), 'arret', rider)

    expect(found).toHaveLength(maximumSearchResults)
    expect(found[0]).toEqual(longNameNear)
  })

  it('breaks a tie of distance by the best name', () => {
    const longer = stop('Genève, Plainpalais-Dancet', northBy(200))
    const shorter = stop('Genève, Plainpalais', northBy(200))

    expect(searchStops(indexOf([longer, shorter]), 'plainp', rider)).toEqual([shorter, longer])
  })

  it('keeps the name order without a position', () => {
    const far = stop('Genève, Cornavin', northBy(900))
    const near = stop('Genève, gare Cornavin, place de Montbrillant', northBy(100))

    expect(searchStops(indexOf([near, far]), 'cornavin')).toEqual([far, near])
  })
})
