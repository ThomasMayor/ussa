import { TransportMode } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { modeLabel, modesLabel, modesOfLabel } from '../../src/board/mode-label.ts'

describe('modesLabel (handoff §4 Lists: a conjunction through Intl.ListFormat)', () => {
  it('names one mode, two modes with "et", and more with commas before the "et"', () => {
    expect(modesLabel([TransportMode.Train])).toBe('trains')
    expect(modesLabel([TransportMode.Train, TransportMode.Boat])).toBe('trains et bateaux')
    expect(modesLabel([TransportMode.Train, TransportMode.Boat, TransportMode.CableTransport])).toBe(
      'trains, bateaux et transports à câble',
    )
  })

  it('names every mode in the plural, in the order given', () => {
    expect(
      modesLabel([
        TransportMode.CableTransport,
        TransportMode.Bus,
        TransportMode.Tram,
        TransportMode.Boat,
        TransportMode.Train,
      ]),
    ).toBe('transports à câble, bus, trams, bateaux et trains')
  })
})

describe('modesOfLabel (handoff §4 Lists: a disjunction for the decision-21 titles)', () => {
  it('names one mode, then two or more with "ou"', () => {
    expect(modesOfLabel([TransportMode.Tram])).toBe('de tram')
    expect(modesOfLabel([TransportMode.Bus, TransportMode.Tram])).toBe('de bus ou de tram')
    expect(modesOfLabel([TransportMode.Bus, TransportMode.Tram, TransportMode.Train])).toBe(
      'de bus, de tram ou de train',
    )
  })

  it('has a "de" form for every mode', () => {
    expect(modesOfLabel([TransportMode.Boat, TransportMode.CableTransport])).toBe('de bateau ou de transport à câble')
  })
})

describe('modeLabel', () => {
  it('names a single mode with a capital, as on the filter toggles', () => {
    expect(modeLabel(TransportMode.CableTransport)).toBe('Câble')
  })
})
