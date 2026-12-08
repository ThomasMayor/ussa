import { TransportMode } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { parseStopEvents, StopEventsFailure, StopEventsOutcome } from '../src/parse-stop-events.ts'
import {
  recorded,
  derived,
  departuresOf,
  failureOf,
  rawResults,
  isFlixBus,
  withProblem,
} from './stop-events-test-kit.ts'

describe('parseStopEvents modes (research R7, owner decision of 2026-11-19)', () => {
  const tramResponse = derived('delay')

  it.each([
    ['bus', TransportMode.Bus],
    ['trolleyBus', TransportMode.Bus],
    ['coach', TransportMode.Bus],
    ['tram', TransportMode.Tram],
    ['rail', TransportMode.Train],
    ['intercityRail', TransportMode.Train],
    ['urbanRail', TransportMode.Train],
    ['metro', TransportMode.Train],
    ['water', TransportMode.Boat],
    ['cableway', TransportMode.CableTransport],
    ['telecabin', TransportMode.CableTransport],
    ['funicular', TransportMode.CableTransport],
    ['lift', TransportMode.CableTransport],
  ])('maps the provider mode %s to %s', (ptMode, mode) => {
    const xml = tramResponse.replaceAll('<PtMode>tram</PtMode>', `<PtMode>${ptMode}</PtMode>`)
    for (const departure of departuresOf(parseStopEvents(xml))) {
      expect(departure.mode).toBe(mode)
    }
  })

  it.each(['air', 'taxi', 'selfDrive', 'unknown', 'all', 'Tram', ''])(
    'fails on the unmapped provider mode %j instead of guessing',
    (ptMode) => {
      const xml = tramResponse.replace('<PtMode>tram</PtMode>', `<PtMode>${ptMode}</PtMode>`)
      expect(failureOf(parseStopEvents(xml))).toBe(StopEventsFailure.UnexpectedContent)
    },
  )
})

describe('parseStopEvents provider problems (research R7, owner decision of 2026-11-19)', () => {
  it.each(['STOPEVENT_NOEVENTFOUND', 'STOPEVENT_LOCATIONUNSERVED', 'STOPEVENT_LOCATIONUNKNOWN'])(
    'gives a stop without departures for %s',
    (problem) => {
      expect(departuresOf(parseStopEvents(withProblem(problem)))).toEqual([])
    },
  )

  it.each(['STOPEVENT_NOREALTIME', 'STOPEVENT_LASTSERVICEOFTHISLINE'])(
    'reads the departures present despite the informative %s',
    (problem) => {
      const xml = derived('no-realtime').replace(
        '</CalcTime>',
        `</CalcTime><ErrorCondition><StopEventProblemType>${problem}</StopEventProblemType></ErrorCondition>`,
      )
      expect(departuresOf(parseStopEvents(xml))).toHaveLength(3)
    },
  )

  it('fails with a provider error on a fatal problem, and names it', () => {
    const result = parseStopEvents(derived('provider-error'))
    expect(failureOf(result)).toBe(StopEventsFailure.ProviderError)
    expect(result).toHaveProperty('detail', 'STOPEVENT_DATEOUTOFRANGE')
  })

  it.each(['STOPEVENT_OTHER', 'STOPEVENT_SOMETHINGNEW'])('fails with a provider error on %s', (problem) => {
    expect(failureOf(parseStopEvents(withProblem(problem)))).toBe(StopEventsFailure.ProviderError)
  })

  it('fails with a provider error on a generic problem', () => {
    const xml = derived('empty-stop')
      .replace(
        '<StopEventProblemType>STOPEVENT_NOEVENTFOUND</StopEventProblemType>',
        '<OJPGenericProblemType>OJPGENERIC_REQUESTNOTSUPPORTED</OJPGenericProblemType>',
      )
      .replace('<siri:Status>false</siri:Status>', '')
    expect(parseStopEvents(xml)).toEqual({
      outcome: StopEventsOutcome.Failed,
      failure: StopEventsFailure.ProviderError,
      detail: 'OJPGENERIC_REQUESTNOTSUPPORTED',
    })
  })

  const ojpCondition =
    '<ErrorCondition><StopEventProblemType>STOPEVENT_NOEVENTFOUND</StopEventProblemType></ErrorCondition>'
  const siriCondition = /<siri:ErrorCondition>.*<\/siri:ErrorCondition>/

  function withConditions(...problems: string[]): string {
    const conditions = problems
      .map((problem) => `<ErrorCondition><StopEventProblemType>${problem}</StopEventProblemType></ErrorCondition>`)
      .join('')
    return derived('empty-stop').replace(siriCondition, '').replace(ojpCondition, conditions)
  }

  it.each([
    ['STOPEVENT_LOCATIONUNKNOWN', 'STOPEVENT_DATEOUTOFRANGE'],
    ['STOPEVENT_DATEOUTOFRANGE', 'STOPEVENT_LOCATIONUNKNOWN'],
    ['STOPEVENT_NOEVENTFOUND', 'STOPEVENT_OTHER'],
    ['STOPEVENT_OTHER', 'STOPEVENT_NOEVENTFOUND'],
    ['STOPEVENT_NOREALTIME', 'STOPEVENT_SOMETHINGNEW'],
  ])('lets a fatal problem win whatever the order: %s then %s', (first, second) => {
    expect(failureOf(parseStopEvents(withConditions(first, second)))).toBe(StopEventsFailure.ProviderError)
  })

  it('reads the departures present even with an empty-stop problem, never dropping them', () => {
    const xml = derived('no-realtime').replace('</CalcTime>', `</CalcTime>${ojpCondition}`)
    expect(departuresOf(parseStopEvents(xml))).toHaveLength(3)
  })

  it('reads the SIRI error text when the OJP problem type is absent', () => {
    const siriOnly = derived('empty-stop').replace(ojpCondition, '')
    expect(departuresOf(parseStopEvents(siriOnly))).toEqual([])
    const siriFatal = siriOnly.replace('STOPEVENT_NOEVENTFOUND', 'Internal server error')
    expect(failureOf(parseStopEvents(siriFatal))).toBe(StopEventsFailure.ProviderError)
  })

  it('fails with a provider error on an error condition without a recognisable code, whatever the status', () => {
    const xml = derived('delay').replace(
      '</CalcTime>',
      '</CalcTime><ErrorCondition><Details>x</Details></ErrorCondition>',
    )
    expect(failureOf(parseStopEvents(xml))).toBe(StopEventsFailure.ProviderError)
  })

  it('fails with a provider error when the delivery status is false without a problem type', () => {
    const xml = derived('empty-stop').replace(siriCondition, '').replace(ojpCondition, '')
    expect(failureOf(parseStopEvents(xml))).toBe(StopEventsFailure.ProviderError)
  })

  it('fails with a provider error when the status is false next to results and no problem type', () => {
    const xml = derived('delay').replace(
      '</siri:RequestMessageRef>',
      '</siri:RequestMessageRef><siri:Status>false</siri:Status>',
    )
    expect(failureOf(parseStopEvents(xml))).toBe(StopEventsFailure.ProviderError)
  })
})

describe('parseStopEvents unusable responses', () => {
  it('reports malformed XML as a typed failure', () => {
    expect(failureOf(parseStopEvents(derived('malformed')))).toBe(StopEventsFailure.MalformedXml)
  })

  it('reports a response cut right after a complete result as malformed, never as a shorter board', () => {
    const xml = derived('delay')
    const cutAfterFirstResult = xml.slice(0, xml.indexOf('</StopEventResult>') + '</StopEventResult>'.length)
    expect(failureOf(parseStopEvents(cutAfterFirstResult))).toBe(StopEventsFailure.MalformedXml)
  })

  it.each(['', 'Service Unavailable', '<html><body>502</body>'])('reports %j as malformed XML', (body) => {
    expect(failureOf(parseStopEvents(body))).toBe(StopEventsFailure.MalformedXml)
  })

  it('reports a missing required element as unexpected content, without dropping the departure silently', () => {
    expect(failureOf(parseStopEvents(derived('missing-required-element')))).toBe(StopEventsFailure.UnexpectedContent)
  })

  it('reports well-formed XML that is not a stop event delivery as unexpected content', () => {
    expect(failureOf(parseStopEvents('<?xml version="1.0"?><html><body>Bad gateway</body></html>'))).toBe(
      StopEventsFailure.UnexpectedContent,
    )
  })

  it('leaves out a departure at a stop outside the official stop list, by rule (owner decision of 2026-11-19)', () => {
    const xml = derived('delay')
    const firstResult = rawResults(xml)[0] ?? ''
    const foreign = xml.replace(
      firstResult,
      firstResult.replace(/<siri:StopPointRef>[^<]*</, '<siri:StopPointRef>flx:BAS<'),
    )
    const departures = departuresOf(parseStopEvents(foreign))
    expect(departures).toHaveLength(rawResults(xml).length - 1)
    expect(departures).toEqual(departuresOf(parseStopEvents(xml)).slice(1))
  })

  it('leaves out the FlixBus departures recorded at Basel and Zürich, and reads the others', () => {
    for (const prefix of ['stop-events-geo__basel-sbb-geo__', 'stop-events-geo__zurich-central-geo__']) {
      const xml = recorded(prefix)
      const flixBus = rawResults(xml).filter(isFlixBus)
      expect(flixBus.length).toBeGreaterThan(0)
      expect(departuresOf(parseStopEvents(xml))).toHaveLength(rawResults(xml).length - flixBus.length)
    }
  })
})
