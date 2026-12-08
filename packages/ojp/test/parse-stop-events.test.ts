import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { departureSchema, TransportMode } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { parseStopEvents, tpgOperatorId } from '../src/parse-stop-events.ts'
import {
  fixturesDirectory,
  recordedStopEventResponses,
  recorded,
  derived,
  departuresOf,
  rawResults,
  rawValue,
  isFlixBus,
  departureWithResultId,
} from './stop-events-test-kit.ts'

describe('parseStopEvents over every recorded response', () => {
  it('has recorded responses to read', () => {
    expect(recordedStopEventResponses.length).toBeGreaterThanOrEqual(25)
  })

  describe.each(recordedStopEventResponses)('%s', (name) => {
    const xml = readFileSync(join(fixturesDirectory, name), 'utf8')
    const raw = rawResults(xml).filter((rawResult) => !isFlixBus(rawResult))
    const departures = departuresOf(parseStopEvents(xml))

    it('gives one valid departure per result at an official stop, in the provider order', () => {
      expect(departures).toHaveLength(raw.length)
      for (const departure of departures) {
        expect(departureSchema.safeParse(departure).success).toBe(true)
      }

      expect(departures.map((departure) => departure.timetabledAt)).toEqual(
        raw.map((rawResult) => rawValue(rawResult, 'TimetabledTime')),
      )
    })

    it('keeps every cancellation: a cancelled trip or a call not serviced (SC-004)', () => {
      expect(departures.map((departure) => departure.cancelled)).toEqual(
        raw.map(
          (rawResult) =>
            rawValue(rawResult, 'Cancelled') === 'true' || rawValue(rawResult, 'NotServicedStop') === 'true',
        ),
      )
    })

    it('is real-time exactly when the provider sends an estimate (SC-004)', () => {
      expect(departures.map((departure) => departure.estimatedAt)).toEqual(
        raw.map((rawResult) => rawValue(rawResult, 'EstimatedTime')),
      )
    })

    it('gives every departure a stop id that is the start of the provider ref (a stop, never a quay)', () => {
      departures.forEach((departure, index) => {
        expect(departure.stopId).toMatch(/^(ch:1:sloid:\d+|\d{7})$/)
        expect(rawValue(raw[index] ?? '', 'siri:StopPointRef')?.startsWith(departure.stopId)).toBe(true)
      })
    })

    it('shows every Léman Express line under its public name', () => {
      for (const departure of departures) {
        expect(departure.lineCode).not.toMatch(/^RL\d+$/)
      }
    })
  })
})

const slowFixtureSweepMilliseconds = 20_000

describe('parseStopEvents fields (data-model Departure)', () => {
  const cancelled = derived('cancelled')

  it('reads the line, direction, destination, times and trip of a departure', () => {
    expect(departureWithResultId(cancelled, 'e65b1cab')).toEqual({
      stopId: 'ch:1:sloid:1008',
      platform: '2',
      lineId: 'ojp:910L4:A',
      directionId: 'H',
      lineCode: 'L4',
      mode: TransportMode.Train,
      destination: 'Annemasse',
      destinationId: 'destination:Annemasse',
      timetabledAt: '2026-11-18T19:31:00Z',
      estimatedAt: '2026-11-18T19:31:00Z',
      cancelled: true,
      extraTrip: false,
      tripId: '2026-11-18|ch:1:sjyid:100001:23176-001',
      situationIds: ['ski-ems-out-sx_prod|ch:1:sstid:100001:5b3e4cfd-a3f6-4531-96be-4da5c042dd57-2'],
      operatorId: 'ojp:11',
    })
  })

  it('reads the operator of every departure of the Bel-Air board, TPG being ojp:881 (FR-011a)', () => {
    const xml = recorded('stop-events__bel-air-250__')
    const officialResults = rawResults(xml).filter((rawResult) => !isFlixBus(rawResult))
    const departures = departuresOf(parseStopEvents(xml))
    expect(departures.map(({ operatorId }) => operatorId)).toEqual(
      officialResults.map((rawResult) => rawValue(rawResult, 'siri:OperatorRef')),
    )
    const tram12 = departures.find(({ lineCode, mode }) => lineCode === '12' && mode === TransportMode.Tram)
    expect(tram12?.operatorId).toBe('ojp:881')
  })

  it('names TPG ojp:881, the operator the line colours are read for', () => {
    expect(tpgOperatorId).toBe('ojp:881')
  })

  it.each([
    ['does not name it', ''],
    ['names it empty', '<siri:OperatorRef></siri:OperatorRef>'],
    ['names it twice', '<siri:OperatorRef>ojp:11</siri:OperatorRef><siri:OperatorRef>ojp:881</siri:OperatorRef>'],
    ['gives it an inner element', '<siri:OperatorRef><Text>ojp:11</Text></siri:OperatorRef>'],
  ])('leaves the operator out, and keeps the departure, when the provider %s', (_case, replacement) => {
    const withoutOperator = cancelled.replaceAll('<siri:OperatorRef>ojp:11</siri:OperatorRef>', replacement)
    expect(departureWithResultId(withoutOperator, 'e65b1cab')).not.toHaveProperty('operatorId')
  })

  it('marks as cancelled a call that is not serviced on a running trip', () => {
    const notServiced = departureWithResultId(cancelled, 'c5bcd641')
    expect(notServiced.cancelled).toBe(true)
  })

  it('marks an unplanned trip as an extra trip, not cancelled', () => {
    const replacement = departureWithResultId(cancelled, 'c3f2a38f')
    expect(replacement.extraTrip).toBe(true)
    expect(replacement.cancelled).toBe(false)
  })

  it('prefers the estimated platform to the planned one', () => {
    const xml = recorded('stop-events__cornavin-cff__2026-11-18')
    const rawResult = rawResults(xml).find((result) => rawValue(result, 'Id')?.startsWith('c91914fa')) ?? ''
    const planned = /<PlannedQuay><Text[^>]*>([^<]*)</.exec(rawResult)?.[1]
    const estimated = /<EstimatedQuay><Text[^>]*>([^<]*)</.exec(rawResult)?.[1]
    expect(estimated).toBeDefined()
    expect(estimated).not.toBe(planned)
    expect(departureWithResultId(xml, 'c91914fa').platform).toBe(estimated)
  })

  it('leaves the platform absent when the provider gives none', () => {
    const xml = recorded('stop-events__annemasse-deffaugt-250__')
    const index = rawResults(xml).findIndex((rawResult) => !rawResult.includes('<PlannedQuay>'))
    expect(index).toBeGreaterThanOrEqual(0)
    expect(departuresOf(parseStopEvents(xml))[index]).not.toHaveProperty('platform')
  })

  it('reduces a quay ref to its parent stop and keeps a French BPUIC as it is', () => {
    expect(departureWithResultId(cancelled, 'e65b1cab').stopId).toBe('ch:1:sloid:1008')
    const annemasse = departuresOf(parseStopEvents(recorded('stop-events__annemasse-sncf__')))
    expect(new Set(annemasse.map((departure) => departure.stopId))).toEqual(new Set(['8774549']))
  })

  it(
    'gives a destination id that is the parent stop of a Swiss destination ref, and the text otherwise (owner decisions of 2026-11-20)',
    () => {
      for (const name of recordedStopEventResponses) {
        const xml = readFileSync(join(fixturesDirectory, name), 'utf8')
        const officialResults = rawResults(xml).filter((rawResult) => !isFlixBus(rawResult))
        const departures = departuresOf(parseStopEvents(xml))
        expect(departures).toHaveLength(officialResults.length)
        departures.forEach((departure, index) => {
          const destinationRef = rawValue(officialResults[index] ?? '', 'DestinationStopPointRef') ?? ''
          if (destinationRef.startsWith('ch:1:sloid:')) {
            expect(departure.destinationId).toMatch(/^ch:1:sloid:\d+$/)
            expect(destinationRef.startsWith(departure.destinationId)).toBe(true)
          } else {
            expect(departure.destinationId).toBe(`destination:${departure.destination}`)
          }
        })
      }
    },
    slowFixtureSweepMilliseconds,
  )

  it('tells apart the branches of a cross-border line, whose destination ref is the border station (TER at Basel SBB)', () => {
    const ter = departuresOf(parseStopEvents(recorded('stop-events__basel-sbb-250__'))).filter(
      ({ destination }) => destination === 'Mulhouse' || destination === 'Strasbourg',
    )
    expect(new Set(ter.map(({ destinationId }) => destinationId))).toEqual(
      new Set(['destination:Mulhouse', 'destination:Strasbourg']),
    )
  })

  it('gives one destination id to a foreign terminus whatever its platform suffix (IC to Stuttgart at Zürich HB)', () => {
    const stuttgart = departuresOf(parseStopEvents(recorded('stop-events__zurich-hb-250__'))).filter(
      ({ destination }) => destination === 'Stuttgart Hbf',
    )
    expect(stuttgart).toHaveLength(2)
    expect(new Set(stuttgart.map(({ destinationId }) => destinationId))).toEqual(new Set(['destination:Stuttgart Hbf']))
  })

  it('gives the Léman Express trains to Évian one destination id on both sides of the border', () => {
    const evian = [
      ...departuresOf(parseStopEvents(recorded('stop-events__annemasse-sncf__'))),
      ...departuresOf(parseStopEvents(recorded('stop-events__champel-cff__2026-11-18'))),
    ].filter(({ lineCode, destination }) => lineCode === 'L1' && destination === 'Evian-les-Bains')
    expect(new Set(evian.map(({ stopId }) => stopId)).size).toBe(2)
    expect(new Set(evian.map(({ destinationId }) => destinationId))).toEqual(new Set(['destination:Evian-les-Bains']))
  })

  it('gives one destination id to the names the provider uses for one terminus', () => {
    const belAir = departuresOf(parseStopEvents(recorded('stop-events__bel-air-250__')))
    const moillesulaz = belAir.filter(
      ({ destination }) => destination === 'Moillesulaz' || destination === 'Thônex, Moillesulaz',
    )
    expect(new Set(moillesulaz.map(({ destination }) => destination))).toEqual(
      new Set(['Moillesulaz', 'Thônex, Moillesulaz']),
    )
    expect(new Set(moillesulaz.map(({ destinationId }) => destinationId))).toEqual(new Set(['ch:1:sloid:93118']))
  })

  it('falls back to the destination text when the provider sends no destination ref', () => {
    const withoutRef = cancelled.replace(/<DestinationStopPointRef>[^<]*<\/DestinationStopPointRef>/g, '')
    expect(departureWithResultId(withoutRef, 'e65b1cab').destinationId).toBe('destination:Annemasse')
    const emptyRef = cancelled.replace(
      /<DestinationStopPointRef>[^<]*<\/DestinationStopPointRef>/g,
      '<DestinationStopPointRef></DestinationStopPointRef>',
    )
    expect(departureWithResultId(emptyRef, 'e65b1cab').destinationId).toBe('destination:Annemasse')
  })

  it('leaves the estimate absent for a timetabled departure', () => {
    for (const departure of departuresOf(parseStopEvents(derived('no-realtime')))) {
      expect(departure).not.toHaveProperty('estimatedAt')
      expect(departure.mode).toBe(TransportMode.Bus)
    }
  })

  it('keeps the delayed and imminent departures as provided', () => {
    expect(departuresOf(parseStopEvents(derived('delay')))[0]).toMatchObject({
      lineCode: '18',
      timetabledAt: '2026-11-18T18:40:00Z',
      estimatedAt: '2026-11-18T19:11:24Z',
    })
    expect(departuresOf(parseStopEvents(derived('under-one-minute'))).map((departure) => departure.lineCode)).toEqual([
      '10',
      '9',
    ])
  })

  it('gives the same line and direction at two stops the same line and direction ids', () => {
    const atCornavin = departuresOf(parseStopEvents(derived('same-line-cornavin')))
    const atBelAir = departuresOf(parseStopEvents(derived('same-line-bel-air')))
    for (const departure of [...atCornavin, ...atBelAir]) {
      expect([departure.lineId, departure.directionId, departure.lineCode]).toEqual(['ojp:91014:D', 'H', '14'])
    }

    expect(new Set(atCornavin.map((departure) => departure.stopId)).size).toBe(1)
    expect(atCornavin[0]?.stopId).not.toBe(atBelAir[0]?.stopId)
  })

  it.each([
    ['ch:1:sloid:87387:0:547827', 'ch:1:sloid:87387'],
    ['ch:1:sloid:7000:0:A', 'ch:1:sloid:7000'],
    ['ch:1:sloid:1008:2:2:9', 'ch:1:sloid:1008'],
    ['ch:1:sloid:7000_gen:ch:1:sloid:7000:6:12_pf:12A-C', 'ch:1:sloid:7000'],
    ['ch:1:sloid:87387', 'ch:1:sloid:87387'],
    ['8774549', '8774549'],
  ])('reduces the stop point ref %s to %s', (stopPointRef, stopId) => {
    const xml = derived('delay').replaceAll(/<siri:StopPointRef>[^<]*</g, `<siri:StopPointRef>${stopPointRef}<`)
    for (const departure of departuresOf(parseStopEvents(xml))) {
      expect(departure.stopId).toBe(stopId)
    }
  })

  it('attaches every departure of the Bern station board to Bern, including the combined platform refs', () => {
    const xml = recorded('stop-events__bern-250__')
    expect(rawResults(xml).filter((rawResult) => rawResult.includes('_gen:')).length).toBeGreaterThan(0)
    const stopIds = new Set(departuresOf(parseStopEvents(xml)).map((departure) => departure.stopId))
    expect(stopIds).toEqual(new Set(['ch:1:sloid:7000']))
  })

  it('reads a response with a single result', () => {
    const xml = derived('delay')
    const results = rawResults(xml)
    const single = xml.replace(results.slice(1).join(''), '')
    expect(rawResults(single)).toHaveLength(1)
    expect(departuresOf(parseStopEvents(single))).toHaveLength(1)
  })

  it.each([
    ['Cancelled', '1', { cancelled: true }],
    ['Cancelled', '0', { cancelled: false }],
    ['NotServicedStop', '1', { cancelled: true }],
    ['Unplanned', '1', { extraTrip: true }],
    ['Unplanned', '0', { extraTrip: false }],
  ])('reads the XML boolean %s %s', (element, value, expected) => {
    const xml =
      element === 'NotServicedStop'
        ? derived('delay').replace(
            '</ServiceDeparture>',
            `</ServiceDeparture><NotServicedStop>${value}</NotServicedStop>`,
          )
        : derived('delay').replace('</DestinationText>', `</DestinationText><${element}>${value}</${element}>`)
    expect(departuresOf(parseStopEvents(xml))[0]).toMatchObject(expected)
  })

  it('takes the first of several texts', () => {
    const xml = derived('delay').replace(
      /<DestinationText><Text xml:lang="fr">([^<]*)<\/Text>/,
      '<DestinationText><Text xml:lang="fr">$1</Text><Text xml:lang="de">Andere</Text>',
    )
    expect(departuresOf(parseStopEvents(xml))[0]?.destination).toBe('Palettes')
  })

  it('leaves the platform absent when the provider sends an empty quay text', () => {
    const xml = derived('delay').replace(
      /<PlannedQuay><Text xml:lang="fr">[^<]*<\/Text>/,
      '<PlannedQuay><Text xml:lang="fr"></Text>',
    )
    expect(departuresOf(parseStopEvents(xml))[0]).not.toHaveProperty('platform')
  })

  it('reads the situation references of the event, the service and the call, once each (research 03)', () => {
    const references = (...numbers: string[]) =>
      `<SituationFullRefs>${numbers
        .map(
          (number) =>
            `<SituationFullRef><siri:ParticipantRef>ski</siri:ParticipantRef><siri:SituationNumber>${number}</siri:SituationNumber></SituationFullRef>`,
        )
        .join('')}</SituationFullRefs>`
    const xml = derived('delay')
      .replace('</ServiceDeparture>', `</ServiceDeparture>${references('call-1', 'service-1')}`)
      .replace('</Service>', `${references('service-1')}</Service>${references('event-1')}`)
    expect(departuresOf(parseStopEvents(xml))[0]?.situationIds).toEqual(['ski|event-1', 'ski|service-1', 'ski|call-1'])
  })

  it('has no situation when the provider references none', () => {
    expect(departuresOf(parseStopEvents(derived('delay')))[0]?.situationIds).toEqual([])
  })
})
