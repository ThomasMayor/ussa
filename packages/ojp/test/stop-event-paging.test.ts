import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { never } from '@nearby-departures/core'
import { XMLParser } from 'fast-xml-parser'
import { describe, expect, it } from 'vitest'
import { parseStopEvents, StopEventsOutcome } from '../src/parse-stop-events.ts'
import {
  buildStopEventRequest,
  firstPageAt,
  firstPageResults,
  nextPageResults,
  secondPageAfter,
  stopEventResultsInAll,
} from '../src/stop-event-request.ts'

const minute = 60_000
const recordedAt = Date.parse('2026-11-19T07:31:56.857+01:00')
const belAir = { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air' }
const belAirXml = readFileSync(
  join(import.meta.dirname, 'fixtures', 'stop-events__bel-air-250__2026-11-19T073156.response.xml'),
  'utf8',
)

function requestParts(xml: string): { from: string; results: string } {
  const parsed: unknown = new XMLParser({ removeNSPrefix: true, parseTagValue: false }).parse(xml)
  const text = JSON.stringify(parsed)
  const from = /"DepArrTime":"([^"]+)"/.exec(text)?.[1] ?? ''
  const results = /"NumberOfResults":"([^"]+)"/.exec(text)?.[1] ?? ''
  return { from, results }
}

describe('the pages of a stop event request (research R7, amended 2026-11-28)', () => {
  it('asks the first page for 80 departures from 5 minutes ago', () => {
    expect([firstPageResults, nextPageResults]).toEqual([80, 170])
    expect(firstPageAt(recordedAt)).toEqual({ departuresFrom: recordedAt - 5 * minute, numberOfResults: 80 })
    expect(
      requestParts(buildStopEventRequest({ stop: belAir, now: recordedAt, page: firstPageAt(recordedAt) })),
    ).toEqual({
      from: '2026-11-19T06:26:56Z',
      results: '80',
    })
  })

  it('asks a given page from its own start time, with its own number of results', () => {
    const page = { departuresFrom: recordedAt + 23 * minute, numberOfResults: 170 }
    expect(requestParts(buildStopEventRequest({ stop: belAir, now: recordedAt, page }))).toEqual({
      from: '2026-11-19T06:54:56Z',
      results: '170',
    })
  })
})

describe('what a parsed page reports for paging', () => {
  it('counts every result and gives the latest timetabled time, also of results it leaves out', () => {
    const parsed = parseStopEvents(belAirXml)
    const timetabledTimes = [...belAirXml.matchAll(/<ServiceDeparture>\s*<TimetabledTime>([^<]+)</g)].map((match) =>
      Date.parse(match[1] ?? ''),
    )

    switch (parsed.outcome) {
      case StopEventsOutcome.Departures:
        expect(parsed.coverage).toEqual({ resultCount: 250, latestTimetabledAt: Math.max(...timetabledTimes) })
        return
      case StopEventsOutcome.Failed:
        throw new Error('Expected departures')
      default:
        never(parsed)
    }
  })

  it('counts the results it leaves out, and takes the latest time, not the last one', () => {
    const baselXml = readFileSync(
      join(import.meta.dirname, 'fixtures', 'stop-events-geo__basel-sbb-geo__2026-11-19T145830.response.xml'),
      'utf8',
    )
    const parsed = parseStopEvents(baselXml)
    const timetabledTimes = [...baselXml.matchAll(/<ServiceDeparture>\s*<TimetabledTime>([^<]+)</g)].map((match) =>
      Date.parse(match[1] ?? ''),
    )
    expect(timetabledTimes.at(-1)).toBeLessThan(Math.max(...timetabledTimes))

    switch (parsed.outcome) {
      case StopEventsOutcome.Departures:
        expect([parsed.coverage.resultCount, parsed.departures.length]).toEqual([250, 249])
        expect(parsed.coverage.latestTimetabledAt).toBe(Math.max(...timetabledTimes))
        return
      case StopEventsOutcome.Failed:
        throw new Error('Expected departures')
      default:
        never(parsed)
    }
  })

  it('ignores an unreadable timetabled time of a result it leaves out', () => {
    const baselXml = readFileSync(
      join(import.meta.dirname, 'fixtures', 'stop-events-geo__basel-sbb-geo__2026-11-19T145830.response.xml'),
      'utf8',
    )
    const leftOut = baselXml.lastIndexOf('<siri:StopPointRef>flx:BAS</siri:StopPointRef>')
    const timeStart = baselXml.indexOf('<TimetabledTime>', leftOut) + '<TimetabledTime>'.length
    const timeEnd = baselXml.indexOf('</TimetabledTime>', timeStart)
    const unreadable = `${baselXml.slice(0, timeStart)}not a time${baselXml.slice(timeEnd)}`
    const parsed = parseStopEvents(unreadable)

    expect(baselXml.slice(timeStart, timeEnd)).toBe('2026-11-19T14:05:00Z')
    switch (parsed.outcome) {
      case StopEventsOutcome.Departures:
        expect(parsed.departures).toHaveLength(249)
        expect(parsed.coverage.latestTimetabledAt).toEqual(expect.any(Number))
        expect(Number.isFinite(parsed.coverage.latestTimetabledAt)).toBe(true)
        return
      case StopEventsOutcome.Failed:
        throw new Error('Expected departures')
      default:
        never(parsed)
    }
  })

  it('reports no latest time for an empty stop', () => {
    const empty = readFileSync(
      join(import.meta.dirname, 'fixtures', 'stop-events__ter-sauverny__2026-11-28T110124.response.xml'),
      'utf8',
    )
    const parsed = parseStopEvents(empty)
    expect(parsed).toMatchObject({ outcome: StopEventsOutcome.Departures, coverage: { resultCount: 0 } })
    expect(parsed).not.toHaveProperty('coverage.latestTimetabledAt')
  })
})

describe('secondPageAfter: the rest of the hour, only when the first page does not cover it', () => {
  const first = firstPageAt(recordedAt)
  const answered = { first, requestedAt: recordedAt, answeredAt: recordedAt + 500 }

  it('asks 170 more from a minute before the latest time of a full first page that ends within the hour', () => {
    const latest = recordedAt + 23 * minute
    expect(secondPageAfter({ ...answered, coverage: { resultCount: 80, latestTimetabledAt: latest } })).toEqual({
      departuresFrom: latest - minute,
      numberOfResults: 170,
    })
  })

  it('never asks more than 250 results in all', () => {
    expect(stopEventResultsInAll).toBe(250)
    expect(firstPageResults + nextPageResults).toBe(stopEventResultsInAll)
  })

  it('asks nothing more when the first page was not full: there is nothing more to get', () => {
    expect(
      secondPageAfter({ ...answered, coverage: { resultCount: 79, latestTimetabledAt: recordedAt + 10 * minute } }),
    ).toBeUndefined()
  })

  it('asks while the first page ends within the hour and a minute, the age a cached board can reach', () => {
    expect(
      secondPageAfter({ ...answered, coverage: { resultCount: 80, latestTimetabledAt: recordedAt + 61 * minute } }),
    ).toEqual({ departuresFrom: recordedAt + 60 * minute, numberOfResults: 170 })
    expect(
      secondPageAfter({
        ...answered,
        coverage: { resultCount: 80, latestTimetabledAt: recordedAt + 61 * minute + 1 },
      }),
    ).toBeUndefined()
  })

  it('asks nothing more when the first page took more than 2 s, so the board stays within the device deadline', () => {
    const coverage = { resultCount: 80, latestTimetabledAt: recordedAt + 20 * minute }
    expect(secondPageAfter({ first, coverage, requestedAt: recordedAt, answeredAt: recordedAt + 2000 })).toEqual({
      departuresFrom: recordedAt + 19 * minute,
      numberOfResults: 170,
    })
    expect(secondPageAfter({ first, coverage, requestedAt: recordedAt, answeredAt: recordedAt + 2001 })).toBeUndefined()
  })

  it('asks nothing more for a page without any result', () => {
    expect(secondPageAfter({ ...answered, coverage: { resultCount: 0 } })).toBeUndefined()
  })
})
