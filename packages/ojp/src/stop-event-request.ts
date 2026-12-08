import { departedWindowMilliseconds, departureWindowAheadMilliseconds, type Stop } from '@nearby-departures/core'

export interface StopEventPage {
  departuresFrom: number
  numberOfResults: number
}

export interface PageCoverage {
  resultCount: number
  latestTimetabledAt?: number
}

export interface StopEventRequestInput {
  stop: Pick<Stop, 'id' | 'name'>
  now: number
  page: StopEventPage
}

export interface SecondPageInput {
  first: StopEventPage
  coverage: PageCoverage
  requestedAt: number
  answeredAt: number
}

export const stopEventResultsInAll = 250
export const firstPageResults = 80
export const nextPageResults = stopEventResultsInAll - firstPageResults
export const pageOverlapMilliseconds = 60_000
export const slowFirstPageMilliseconds = 2000
const requestorRef = 'nearby-departures_prod'
const messageIdentifier = 'nearby-departures'
const language = 'fr'

function escapeXml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function zuluWithSeconds(epochMilliseconds: number): string {
  return new Date(epochMilliseconds).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

export function firstPageAt(now: number): StopEventPage {
  return { departuresFrom: now - departedWindowMilliseconds, numberOfResults: firstPageResults }
}

export function secondPageAfter({
  first,
  coverage,
  requestedAt,
  answeredAt,
}: SecondPageInput): StopEventPage | undefined {
  const latest = coverage.latestTimetabledAt
  if (coverage.resultCount < first.numberOfResults || latest === undefined) {
    return undefined
  }

  if (answeredAt - requestedAt > slowFirstPageMilliseconds) {
    return undefined
  }

  return latest <= requestedAt + departureWindowAheadMilliseconds + pageOverlapMilliseconds
    ? { departuresFrom: latest - pageOverlapMilliseconds, numberOfResults: nextPageResults }
    : undefined
}

export function buildStopEventRequest({ stop, now, page }: StopEventRequestInput): string {
  const requestedAt = new Date(now).toISOString()
  const departuresFrom = zuluWithSeconds(page.departuresFrom)
  return `<?xml version="1.0" encoding="UTF-8"?>
<OJP xmlns="http://www.vdv.de/ojp" xmlns:siri="http://www.siri.org.uk/siri" version="2.0">
  <OJPRequest>
    <siri:ServiceRequest>
      <siri:ServiceRequestContext><siri:Language>${language}</siri:Language></siri:ServiceRequestContext>
      <siri:RequestTimestamp>${requestedAt}</siri:RequestTimestamp>
      <siri:RequestorRef>${requestorRef}</siri:RequestorRef>
      <OJPStopEventRequest>
        <siri:RequestTimestamp>${requestedAt}</siri:RequestTimestamp>
        <siri:MessageIdentifier>${messageIdentifier}</siri:MessageIdentifier>
        <Location>
          <PlaceRef>
            <StopPlaceRef>${escapeXml(stop.id)}</StopPlaceRef>
            <Name><Text>${escapeXml(stop.name)}</Text></Name>
          </PlaceRef>
          <DepArrTime>${departuresFrom}</DepArrTime>
        </Location>
        <Params>
          <NumberOfResults>${String(page.numberOfResults)}</NumberOfResults>
          <StopEventType>departure</StopEventType>
          <IncludePreviousCalls>false</IncludePreviousCalls>
          <IncludeOnwardCalls>false</IncludeOnwardCalls>
          <IncludeOperatingDays>false</IncludeOperatingDays>
          <UseRealtimeData>explanatory</UseRealtimeData>
          <IncludePlacesContext>true</IncludePlacesContext>
          <IncludeSituationsContext>true</IncludeSituationsContext>
        </Params>
      </OJPStopEventRequest>
    </siri:ServiceRequest>
  </OJPRequest>
</OJP>
`
}
