import {
  distanceMeters,
  type GeoPoint,
  maximumSearchResults,
  minimumSearchQueryLength,
  type Stop,
} from '@nearby-departures/core'
import { normaliseStopName, type StopIndex } from './stop-index.ts'

enum MatchKind {
  WordStart = 0,
  Inside = 1,
}

interface Match {
  stop: Stop
  kind: MatchKind
  nameLength: number
  distanceMeters: number
}

type MatchOrder = (first: Match, second: Match) => number

function startsAWord(name: string, queryWord: string): boolean {
  return name.startsWith(queryWord) || name.includes(` ${queryWord}`)
}

function matchKindOf(name: string, query: string, queryWords: readonly string[]): MatchKind | undefined {
  if (queryWords.every((queryWord) => startsAWord(name, queryWord))) {
    return MatchKind.WordStart
  }

  return name.includes(query) ? MatchKind.Inside : undefined
}

function byName(first: Match, second: Match): number {
  return (
    first.kind - second.kind ||
    first.nameLength - second.nameLength ||
    first.stop.name.localeCompare(second.stop.name, 'fr') ||
    first.stop.id.localeCompare(second.stop.id)
  )
}

function byKindThenDistance(first: Match, second: Match): number {
  return first.kind - second.kind || first.distanceMeters - second.distanceMeters || byName(first, second)
}

function keepBest(best: Match[], candidate: Match, order: MatchOrder): void {
  const worst = best[best.length - 1]
  if (best.length === maximumSearchResults && worst !== undefined && order(candidate, worst) >= 0) {
    return
  }

  const position = best.findIndex((kept) => order(candidate, kept) < 0)
  best.splice(position === -1 ? best.length : position, 0, candidate)
  if (best.length > maximumSearchResults) {
    best.pop()
  }
}

export function searchStops(
  index: Pick<StopIndex, 'stops' | 'normalisedNames'>,
  query: string,
  near?: GeoPoint,
): Stop[] {
  const normalisedQuery = normaliseStopName(query)
  if (normalisedQuery.length < minimumSearchQueryLength) {
    return []
  }

  const queryWords = normalisedQuery.split(' ')
  const order = near === undefined ? byName : byKindThenDistance
  const best: Match[] = []
  index.stops.forEach((stop, position) => {
    const name = index.normalisedNames[position] ?? ''
    const kind = matchKindOf(name, normalisedQuery, queryWords)
    if (kind !== undefined) {
      const distance = near === undefined ? 0 : distanceMeters(near, stop)
      keepBest(best, { stop, kind, nameLength: name.length, distanceMeters: distance }, order)
    }
  })
  return best.map(({ stop }) => stop)
}
