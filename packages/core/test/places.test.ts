import { describe, expect, it } from 'vitest'
import cornavinBelAirFixture from '../../../apps/web/e2e/fixtures/nearby.cornavin-bel-air.json' with { type: 'json' }
import { nearbyBoardSchema } from '../src/api-schema.ts'
import { FavouriteKind } from '../src/enums.ts'
import { distanceMeters } from '../src/geo.ts'
import { isInsideCoveredArea, mapCoveredArea } from '../src/map-area.ts'
import {
  type SavedPlace,
  defaultPlaceNameOf,
  defaultPlaceNameRadiusMeters,
  isUnsavedPlaceExpired,
  maximumDefaultPlaceNameLength,
  maximumPlaceNameLength,
  firstVisibleCharacters,
  placeCoordinateOf,
  renamedPlace,
  savedPlaceOf,
  savedPlaceSchema,
  unsavedPlaceBackgroundLimitMilliseconds,
  visibleLengthOf,
} from '../src/places.ts'

const placeId = '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11'
const home = { latitude: 46.20431, longitude: 6.14207 }
const nearBelAir = "Près de l'arrêt Bel-Air"
const family = '👨‍👩‍👧‍👦'
const metersPerLatitudeDegree = 111_194.92664455873

const maison: SavedPlace = { id: placeId, name: 'Maison', defaultName: nearBelAir, ...home }

function northOf(point: { latitude: number; longitude: number }, meters: number) {
  return { latitude: point.latitude + meters / metersPerLatitudeDegree, longitude: point.longitude }
}

describe('the constants of data-model.md', () => {
  it('names the limits', () => {
    expect(maximumPlaceNameLength).toBe(40)
    expect(maximumDefaultPlaceNameLength).toBe(60)
    expect(defaultPlaceNameRadiusMeters).toBe(1000)
    expect(unsavedPlaceBackgroundLimitMilliseconds).toBe(30 * 60 * 1000)
  })
})

describe('mapCoveredArea and isInsideCoveredArea (FR-007, research R6)', () => {
  it('covers Switzerland and the French area around Geneva', () => {
    expect(mapCoveredArea).toEqual({ south: 45.75, west: 5.75, north: 47.85, east: 10.55 })
    expect(isInsideCoveredArea(home)).toBe(true)
    expect(isInsideCoveredArea({ latitude: 46.1936, longitude: 6.2341 })).toBe(true)
    expect(isInsideCoveredArea({ latitude: 46.1109195, longitude: 5.82596089 })).toBe(true)
  })

  it('takes its own edges', () => {
    expect(isInsideCoveredArea({ latitude: 45.75, longitude: 5.75 })).toBe(true)
    expect(isInsideCoveredArea({ latitude: 47.85, longitude: 10.55 })).toBe(true)
  })

  it.each([
    ['south', { latitude: 45.74999, longitude: 6.14 }],
    ['north', { latitude: 47.85001, longitude: 6.14 }],
    ['west', { latitude: 46.2, longitude: 5.74999 }],
    ['east', { latitude: 46.2, longitude: 10.55001 }],
  ])('refuses a point just %s of the area', (_edge, point) => {
    expect(isInsideCoveredArea(point)).toBe(false)
  })
})

describe('visibleLengthOf (design evaluation rule 28)', () => {
  it('counts what the rider sees, so that no emoji is split', () => {
    expect(visibleLengthOf('Maison')).toBe(6)
    expect(visibleLengthOf(family)).toBe(1)
    expect(family.length).toBeGreaterThan(1)
    expect(visibleLengthOf('été')).toBe(3)
    expect(visibleLengthOf('')).toBe(0)
  })
})

describe('placeCoordinateOf (data-model SavedPlace: a point is kept to the metre)', () => {
  it('rounds a coordinate to five decimals, as the stored place does', () => {
    expect(placeCoordinateOf(46.204712345)).toBe(46.20471)
    expect(placeCoordinateOf(6.143049999)).toBe(6.14305)
    expect(placeCoordinateOf(46.2)).toBe(46.2)
  })
})

describe('firstVisibleCharacters (design evaluation rule 28: the limit never splits what is seen as one)', () => {
  it('keeps a text within the count as it is', () => {
    expect(firstVisibleCharacters('Maison', 40)).toBe('Maison')
    expect(firstVisibleCharacters('', 40)).toBe('')
  })

  it('cuts after the count of visible characters, whole emoji and accents included', () => {
    const family = '👨\u200D👩\u200D👧'

    expect(firstVisibleCharacters('abcdef', 3)).toBe('abc')
    expect(firstVisibleCharacters(`a${family}b`, 2)).toBe(`a${family}`)
    expect(firstVisibleCharacters('Cafe\u0301s', 4)).toBe('Cafe\u0301')
    expect(firstVisibleCharacters('é'.repeat(41), 40)).toBe('é'.repeat(40))
  })
})

describe('savedPlaceSchema (data-model SavedPlace, contract client-store)', () => {
  it('reads a saved place and drops what it does not know', () => {
    expect(savedPlaceSchema.safeParse({ ...maison, accuracyMeters: 12, kind: FavouriteKind.Place }).data).toEqual(
      maison,
    )
  })

  it.each([
    ['an id that is not a UUID', { id: 'maison' }],
    ['an empty id', { id: '' }],
    ['an empty name', { name: '' }],
    ['a name of spaces', { name: '   ' }],
    ['a name that was not trimmed', { name: ' Maison' }],
    ['a name of 41 visible characters', { name: 'a'.repeat(41) }],
    ['a name that is not a text', { name: 12 }],
    ['an empty default name', { defaultName: '' }],
    ['a default name that was not trimmed', { defaultName: `${nearBelAir} ` }],
    ['a default name of 61 characters', { defaultName: 'a'.repeat(61) }],
    ['a latitude that is not a number', { latitude: '46.2' }],
    ['a missing longitude', { longitude: undefined }],
    ['a point south of the covered area', { latitude: 45.7 }],
    ['a point north of the covered area', { latitude: 47.9 }],
    ['a point west of the covered area', { longitude: 5.7 }],
    ['a point east of the covered area', { longitude: 10.6 }],
  ])('refuses %s', (_what, fields) => {
    expect(savedPlaceSchema.safeParse({ ...maison, ...fields }).success).toBe(false)
  })

  it('takes a name of 40 visible characters, an emoji counting as one', () => {
    expect(savedPlaceSchema.safeParse({ ...maison, name: 'a'.repeat(40) }).success).toBe(true)
    expect(savedPlaceSchema.safeParse({ ...maison, name: `${'a'.repeat(39)}${family}` }).success).toBe(true)
    expect(savedPlaceSchema.safeParse({ ...maison, name: `${'a'.repeat(40)}${family}` }).success).toBe(false)
  })

  it('rounds the point to 5 decimals wherever a place is read', () => {
    expect(savedPlaceSchema.safeParse({ ...maison, latitude: 46.204312345, longitude: 6.142067891 }).data).toEqual({
      ...maison,
      latitude: 46.20431,
      longitude: 6.14207,
    })
  })

  it('takes a default name of up to 60 characters, also as the name it gave (it may pass 40)', () => {
    const longDefault = `Près de l'arrêt ${'a'.repeat(44)}`

    expect(visibleLengthOf(longDefault)).toBe(60)
    expect(savedPlaceSchema.safeParse({ ...maison, defaultName: longDefault }).success).toBe(true)
    expect(savedPlaceSchema.safeParse({ ...maison, name: longDefault, defaultName: longDefault }).success).toBe(true)
    expect(savedPlaceSchema.safeParse({ ...maison, name: longDefault }).success).toBe(false)
  })
})

describe('savedPlaceOf (FR-011)', () => {
  it('names the place by its default name and rounds its point to 5 decimals', () => {
    expect(savedPlaceOf(placeId, { latitude: 46.204312345, longitude: 6.142067891 }, nearBelAir)).toEqual({
      id: placeId,
      name: nearBelAir,
      defaultName: nearBelAir,
      latitude: 46.20431,
      longitude: 6.14207,
    })
  })

  it('keeps nothing else of the point it is given', () => {
    const fix = { ...home, accuracyMeters: 12, heading: 90 }

    expect(Object.keys(savedPlaceOf(placeId, fix, nearBelAir) ?? {})).toEqual([
      'id',
      'name',
      'defaultName',
      'latitude',
      'longitude',
    ])
  })

  it('refuses a point outside the covered area, an id that is not a UUID and a default name out of its limits', () => {
    expect(savedPlaceOf(placeId, { latitude: 48.8566, longitude: 2.3522 }, nearBelAir)).toBeUndefined()
    expect(savedPlaceOf('maison', home, nearBelAir)).toBeUndefined()
    expect(savedPlaceOf(placeId, home, '')).toBeUndefined()
    expect(savedPlaceOf(placeId, home, 'a'.repeat(61))).toBeUndefined()
    expect(savedPlaceOf(placeId, home, ` ${nearBelAir} `)).toBeUndefined()
    expect(savedPlaceOf(placeId, home, 'a'.repeat(60))?.name).toHaveLength(60)
  })
})

describe('renamedPlace (FR-012, AS-3.2, design evaluation rule 28)', () => {
  it('takes the typed name, trimmed, and changes nothing else', () => {
    expect(renamedPlace(maison, '  Bureau ')).toEqual({ ...maison, name: 'Bureau' })
  })

  it('gives back the default name for an empty name or a name of spaces', () => {
    expect(renamedPlace(maison, '')).toEqual({ ...maison, name: nearBelAir })
    expect(renamedPlace(maison, '   ')).toEqual({ ...maison, name: nearBelAir })
  })

  it('gives back the default name for a name with nothing to see (review C)', () => {
    for (const unseen of [
      '\u200B',
      '\u200B\u200D\uFEFF',
      ' \u2060 \u00AD ',
      '\u200E\u200F',
      '\u3164',
      '\uFE0F\u034F',
      '\uFFF9\uFFFB',
    ]) {
      expect(renamedPlace(maison, unseen)).toEqual({ ...maison, name: nearBelAir })
    }
  })

  it('keeps the joiners inside a name that can be seen', () => {
    const family = '👨\u200D👩\u200D👧'

    expect(renamedPlace(maison, family)?.name).toBe(family)
    expect(renamedPlace(maison, 'Chez\u200Bmoi')?.name).toBe('Chez\u200Bmoi')
  })

  it('takes 40 visible characters and refuses 41', () => {
    expect(renamedPlace(maison, 'a'.repeat(40))?.name).toHaveLength(40)
    expect(renamedPlace(maison, 'a'.repeat(41))).toBeUndefined()
    expect(renamedPlace(maison, ` ${'a'.repeat(40)} `)?.name).toHaveLength(40)
  })

  it('counts an emoji as one character and never cuts it', () => {
    const fortyWithEmoji = `${'a'.repeat(39)}${family}`

    expect(renamedPlace(maison, fortyWithEmoji)?.name).toBe(fortyWithEmoji)
    expect(renamedPlace(maison, `a${fortyWithEmoji}`)).toBeUndefined()
  })

  it('keeps the accents as typed', () => {
    const decomposed = 'Café de la Fustère'

    expect(renamedPlace(maison, decomposed)?.name).toBe(decomposed)
    expect(renamedPlace(maison, 'Café')?.name).toBe('Café')
    expect(renamedPlace(maison, 'é'.repeat(40))?.name).toBe('é'.repeat(40))
  })

  it('gives back a default name longer than 40 characters', () => {
    const longDefault = `Près de l'arrêt ${'a'.repeat(44)}`
    const place = { ...maison, defaultName: longDefault }

    expect(renamedPlace(place, '')).toEqual({ ...place, name: longDefault })
  })

  it('takes the default name typed again, even longer than 40 characters', () => {
    const longDefault = `Près de l'arrêt ${'a'.repeat(44)}`
    const place = { ...maison, defaultName: longDefault }

    expect(renamedPlace(place, ` ${longDefault} `)).toEqual({ ...place, name: longDefault })
    expect(renamedPlace(place, `${longDefault}a`)).toBeUndefined()
  })

  it('keeps the kind of a list entry', () => {
    const entry: SavedPlace & { kind: FavouriteKind.Place } = { kind: FavouriteKind.Place, ...maison }

    expect(renamedPlace(entry, 'Bureau')).toEqual({ ...entry, name: 'Bureau' })
  })
})

describe('defaultPlaceNameOf (FR-011, edge case "nearest stop far")', () => {
  const copy = { nearStop: (stopName: string) => `Près de l'arrêt ${stopName}`, generic: 'Lieu enregistré' }
  const at300 = { name: 'Bel-Air', ...northOf(home, 300) }
  const at999 = { name: 'Cornavin', ...northOf(home, 999) }
  const at1001 = { name: 'Plainpalais', ...northOf(home, 1001) }

  it('names the place by the nearest stop within 1,000 m, by straight line', () => {
    expect(defaultPlaceNameOf(home, [at999, at300, at1001], copy)).toBe("Près de l'arrêt Bel-Air")
    expect(defaultPlaceNameOf(home, [at999, at1001], copy)).toBe("Près de l'arrêt Cornavin")
  })

  it('ignores a stop at 1,001 m and gives the generic name when none is that close', () => {
    expect(distanceMeters(home, at999)).toBeLessThanOrEqual(1000)
    expect(distanceMeters(home, at1001)).toBeGreaterThan(1000)
    expect(defaultPlaceNameOf(home, [at1001], copy)).toBe('Lieu enregistré')
    expect(defaultPlaceNameOf(home, [], copy)).toBe('Lieu enregistré')
  })

  it('takes the first given of two stops at the same distance', () => {
    const twin = { ...at300, name: 'Bel-Air (quai B)' }

    expect(defaultPlaceNameOf(home, [at300, twin], copy)).toBe("Près de l'arrêt Bel-Air")
    expect(defaultPlaceNameOf(home, [twin, at300], copy)).toBe("Près de l'arrêt Bel-Air (quai B)")
  })

  it('takes a stop at the place itself', () => {
    expect(defaultPlaceNameOf(home, [at300, { name: 'Molard', ...home }], copy)).toBe("Près de l'arrêt Molard")
  })

  it('gives the generic name rather than a name longer than 60 characters', () => {
    const longStop = { ...at300, name: 'a'.repeat(45) }

    expect(defaultPlaceNameOf(home, [longStop, at999], copy)).toBe('Lieu enregistré')
    expect(defaultPlaceNameOf(home, [{ ...at300, name: 'a'.repeat(44) }], copy)).toHaveLength(60)
  })

  it('chooses the nearest of the stops of a recorded nearby answer (the name shown is the copy given by the caller)', () => {
    const { stops } = nearbyBoardSchema.parse(cornavinBelAirFixture)
    const [belAir, cornavin] = stops

    if (belAir === undefined || cornavin === undefined) {
      throw new Error('The recorded fixture lacks its two stops')
    }

    expect(defaultPlaceNameOf(northOf(belAir, 40), stops, copy)).toBe("Près de l'arrêt Genève, Bel-Air")
    expect(defaultPlaceNameOf(northOf(cornavin, -40), stops, copy)).toBe("Près de l'arrêt Genève, gare Cornavin")
    expect(defaultPlaceNameOf({ latitude: 46.25, longitude: 6.2 }, stops, copy)).toBe('Lieu enregistré')
  })
})

describe('isUnsavedPlaceExpired (AS-2.7, clarify answer 3)', () => {
  const hiddenSince = Date.parse('2026-11-30T08:00:00+01:00')

  it('keeps the place at 30 minutes exactly and drops it one millisecond later', () => {
    expect(isUnsavedPlaceExpired(hiddenSince, hiddenSince + 30 * 60_000)).toBe(false)
    expect(isUnsavedPlaceExpired(hiddenSince, hiddenSince + 30 * 60_000 + 1)).toBe(true)
  })

  it('keeps a place whose page was never hidden, or hidden a moment ago', () => {
    expect(isUnsavedPlaceExpired(undefined, hiddenSince + 24 * 60 * 60_000)).toBe(false)
    expect(isUnsavedPlaceExpired(hiddenSince, hiddenSince)).toBe(false)
    expect(isUnsavedPlaceExpired(hiddenSince, hiddenSince + 1000)).toBe(false)
  })

  it('keeps the place when the clock went back', () => {
    expect(isUnsavedPlaceExpired(hiddenSince, hiddenSince - 60 * 60_000)).toBe(false)
  })
})
