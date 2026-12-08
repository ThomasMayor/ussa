import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { XMLParser } from 'fast-xml-parser'
import { SyntaxValidator } from 'fast-xml-validator'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { buildStopEventRequest, firstPageAt } from '../src/stop-event-request.ts'

const recordedProductionRequest = readFileSync(
  join(import.meta.dirname, 'fixtures', 'stop-events__bel-air-250__2026-11-19T073156.request.xml'),
  'utf8',
)
const belAir = { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air' }
const recordedAt = Date.parse('2026-11-19T06:31:56.857Z')

const paramsInXsdOrder = [
  'ModeFilter',
  'LineFilter',
  'OperatorFilter',
  'IncludeAllRestrictedLines',
  'NumberOfResults',
  'TimeWindow',
  'StopEventType',
  'IncludePreviousCalls',
  'IncludeOnwardCalls',
  'IncludeOperatingDays',
  'UseRealtimeData',
  'IncludePlacesContext',
  'IncludeSituationsContext',
  'IncludeStopHierarchy',
]

function openingTags(xml: string): string[] {
  return [...xml.matchAll(/<([A-Za-z][\w:.-]*)[\s>/]/g)].map((match) => match[1] ?? '')
}

function paramsTags(xml: string): string[] {
  const params = /<Params>([\s\S]*)<\/Params>/.exec(xml)?.[1] ?? ''
  return openingTags(params)
}

const textSchema = z.object({ Text: z.string() })
const requestSchema = z.object({
  OJP: z.object({
    OJPRequest: z.object({
      ServiceRequest: z.object({
        ServiceRequestContext: z.object({ Language: z.string() }),
        RequestTimestamp: z.string(),
        RequestorRef: z.string(),
        OJPStopEventRequest: z.object({
          RequestTimestamp: z.string(),
          MessageIdentifier: z.string(),
          Location: z.object({
            PlaceRef: z.object({ StopPlaceRef: z.string(), Name: textSchema }),
            DepArrTime: z.string(),
          }),
          Params: z.record(z.string(), z.string()),
        }),
      }),
    }),
  }),
})

function parsedRequest(xml: string) {
  const parser = new XMLParser({ removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false })
  new SyntaxValidator().validate(xml)
  return requestSchema.parse(parser.parse(xml)).OJP.OJPRequest.ServiceRequest
}

describe('buildStopEventRequest', () => {
  const request = buildStopEventRequest({ stop: belAir, now: recordedAt, page: firstPageAt(recordedAt) })

  it('is well-formed XML', () => {
    expect(new SyntaxValidator().validate(request)).toBe(true)
  })

  it('has the element structure of the production-shaped request OJP accepted on 2026-11-19', () => {
    expect(openingTags(request)).toEqual(openingTags(recordedProductionRequest))
  })

  it('orders the parameters as the XSD sequence', () => {
    const tags = paramsTags(request)
    const xsdPositions = tags.map((tag) => paramsInXsdOrder.indexOf(tag))
    expect(xsdPositions).not.toContain(-1)
    expect(xsdPositions).toEqual([...xsdPositions].sort((first, second) => first - second))
  })

  it('asks for the departed window: DepArrTime is now − 5 min, in Zulu time with seconds', () => {
    const { DepArrTime } = parsedRequest(request).OJPStopEventRequest.Location
    expect(DepArrTime).toBe('2026-11-19T06:26:56Z')
  })

  it('keeps cancelled trips with UseRealtimeData explanatory (research R7)', () => {
    expect(parsedRequest(request).OJPStopEventRequest.Params.UseRealtimeData).toBe('explanatory')
  })

  it('asks the first page for 80 departures (research R7, amended 2026-11-28)', () => {
    expect(parsedRequest(request).OJPStopEventRequest.Params.NumberOfResults).toBe('80')
  })

  it('asks for departures only, without previous or onward calls, with the places and situations context', () => {
    expect(parsedRequest(request).OJPStopEventRequest.Params).toEqual({
      NumberOfResults: '80',
      StopEventType: 'departure',
      IncludePreviousCalls: 'false',
      IncludeOnwardCalls: 'false',
      IncludeOperatingDays: 'false',
      UseRealtimeData: 'explanatory',
      IncludePlacesContext: 'true',
      IncludeSituationsContext: 'true',
    })
  })

  it('names the stop by its id and its name, in French', () => {
    const serviceRequest = parsedRequest(request)
    expect(serviceRequest.ServiceRequestContext.Language).toBe('fr')
    expect(serviceRequest.OJPStopEventRequest.Location.PlaceRef).toEqual({
      StopPlaceRef: 'ch:1:sloid:87387',
      Name: { Text: 'Genève, Bel-Air' },
    })
  })

  it('stamps the request with the current time and the production requestor', () => {
    const serviceRequest = parsedRequest(request)
    expect(serviceRequest.RequestTimestamp).toBe('2026-11-19T06:31:56.857Z')
    expect(serviceRequest.OJPStopEventRequest.RequestTimestamp).toBe('2026-11-19T06:31:56.857Z')
    expect(serviceRequest.RequestorRef).toBe('nearby-departures_prod')
  })

  it('accepts a French railway station id', () => {
    const annemasse = buildStopEventRequest({
      stop: { id: '8774549', name: 'Annemasse' },
      now: recordedAt,
      page: firstPageAt(recordedAt),
    })
    expect(parsedRequest(annemasse).OJPStopEventRequest.Location.PlaceRef.StopPlaceRef).toBe('8774549')
  })

  it('escapes the XML special characters of a stop name', () => {
    const name = 'Genève, "Stand" & <Bovy>'
    const escaped = buildStopEventRequest({
      stop: { id: 'ch:1:sloid:87387', name },
      now: recordedAt,
      page: firstPageAt(recordedAt),
    })
    expect(new SyntaxValidator().validate(escaped)).toBe(true)
    expect(escaped).toContain('Genève, &quot;Stand&quot; &amp; &lt;Bovy&gt;')
  })

  it('crosses midnight and a daylight saving change on the epoch, in UTC', () => {
    const justAfterSwitch = Date.parse('2026-03-29T01:02:03.004Z')
    const { DepArrTime } = parsedRequest(
      buildStopEventRequest({ stop: belAir, now: justAfterSwitch, page: firstPageAt(justAfterSwitch) }),
    ).OJPStopEventRequest.Location
    expect(DepArrTime).toBe('2026-03-29T00:57:03Z')
  })
})
