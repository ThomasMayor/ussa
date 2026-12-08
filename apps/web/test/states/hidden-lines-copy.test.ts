import { type HiddenLine, TransportMode } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import {
  allLinesHiddenMessage,
  hiddenLinesNotice,
  lineHiddenAnnouncement,
  lineHideRefusal,
  linesShownAnnouncement,
  linesShowRefusal,
} from '../../src/states/hidden-lines-copy.ts'
import { StateTone } from '../../src/states/state-copy.ts'

function tram(lineCode: string): HiddenLine {
  return { lineIds: [`ojp:tpg:${lineCode}`], lineCode, mode: TransportMode.Tram }
}

const one = [tram('14')]
const two = [tram('14'), tram('18')]
const three = [tram('14'), tram('18'), tram('12')]
const four = [tram('14'), tram('18'), tram('12'), tram('15')]

describe('the hidden lines copy (T099, research R13, design evaluation copy)', () => {
  it('names one or two hidden lines in the notice, then gives their count', () => {
    expect(hiddenLinesNotice([])).toBeUndefined()
    expect(hiddenLinesNotice(one)).toBe('ligne 14 masquée')
    expect(hiddenLinesNotice(two)).toBe('lignes 14 et 18 masquées')
    expect(hiddenLinesNotice(three)).toBe('3 lignes masquées')
    expect(hiddenLinesNotice(four)).toBe('4 lignes masquées')
  })

  it('titles the sand card the same whatever the count, and names one or two lines in its text', () => {
    expect(allLinesHiddenMessage(one)).toMatchObject({
      title: 'Tous les départs sont de lignes masquées',
      text: 'La ligne 14 est masquée.',
      tone: StateTone.Sand,
    })
    expect(allLinesHiddenMessage(two).text).toBe('Les lignes 14 et 18 sont masquées.')
    expect(allLinesHiddenMessage(three).text).toBe('3 lignes sont masquées.')
  })

  it('says how to show a hidden line again, and which lines came back', () => {
    expect(lineHiddenAnnouncement(tram('14'))).toBe('Ligne 14 masquée. Pour la réafficher\u00A0: menu, Paramètres.')
    expect(linesShownAnnouncement(one)).toBe('Ligne 14 réaffichée.')
    expect(linesShownAnnouncement(three)).toBe('3 lignes réaffichées.')
  })

  it('says which change the phone refused', () => {
    expect(lineHideRefusal(tram('14'))).toBe(
      "la ligne 14 n'a pas pu être masquée · le téléphone ne peut pas enregistrer ce changement",
    )
    expect(linesShowRefusal(one)).toBe(
      "la ligne 14 n'a pas pu être réaffichée · le téléphone ne peut pas enregistrer ce changement",
    )
    expect(linesShowRefusal(two)).toBe(
      "les lignes 14 et 18 n'ont pas pu être réaffichées · le téléphone ne peut pas enregistrer ce changement",
    )
    expect(linesShowRefusal(three)).toBe(
      "3 lignes n'ont pas pu être réaffichées · le téléphone ne peut pas enregistrer ce changement",
    )
  })
})
