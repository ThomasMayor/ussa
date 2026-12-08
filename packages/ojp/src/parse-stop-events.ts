import {
  type Departure,
  departureSchema,
  type KnownTransportMode,
  normaliseLineCode,
  stopIdSchema,
  TransportMode,
  never,
} from '@nearby-departures/core'
import { XMLParser } from 'fast-xml-parser'
import { SyntaxValidator } from 'fast-xml-validator'
import { z } from 'zod'
import type { PageCoverage } from './stop-event-request.ts'

export const tpgOperatorId = 'ojp:881'

export enum StopEventsOutcome {
  Departures = 'Departures',
  Failed = 'Failed',
}

export enum StopEventsFailure {
  MalformedXml = 'MalformedXml',
  UnexpectedContent = 'UnexpectedContent',
  ProviderError = 'ProviderError',
}

export interface StopEventsDepartures {
  outcome: StopEventsOutcome.Departures
  departures: Departure[]
  coverage: PageCoverage
}

export interface StopEventsFailed {
  outcome: StopEventsOutcome.Failed
  failure: StopEventsFailure
  detail: string
}

export type StopEventsResult = StopEventsDepartures | StopEventsFailed

enum OjpPtMode {
  Bus = 'bus',
  TrolleyBus = 'trolleyBus',
  Coach = 'coach',
  Tram = 'tram',
  Rail = 'rail',
  IntercityRail = 'intercityRail',
  UrbanRail = 'urbanRail',
  Metro = 'metro',
  Water = 'water',
  Cableway = 'cableway',
  Telecabin = 'telecabin',
  Funicular = 'funicular',
  Lift = 'lift',
}

enum StopEventProblem {
  NoEventFound = 'STOPEVENT_NOEVENTFOUND',
  LocationUnserved = 'STOPEVENT_LOCATIONUNSERVED',
  LocationUnknown = 'STOPEVENT_LOCATIONUNKNOWN',
  DateOutOfRange = 'STOPEVENT_DATEOUTOFRANGE',
  LastServiceOfThisLine = 'STOPEVENT_LASTSERVICEOFTHISLINE',
  NoRealtime = 'STOPEVENT_NOREALTIME',
  Other = 'STOPEVENT_OTHER',
}

enum ProblemSeverity {
  Informative = 'Informative',
  Fatal = 'Fatal',
}

const alwaysArrayElements = new Set(['StopEventResult', 'SituationFullRef', 'ErrorCondition', 'Text'])

const xmlValidator = new SyntaxValidator()
const xmlParser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: true,
  parseTagValue: false,
  isArray: (tagName) => alwaysArrayElements.has(tagName),
})

const textSchema = z.object({ Text: z.array(z.string()).min(1) }).transform((text) => text.Text[0] ?? '')
const xmlBooleanSchema = z.enum(['true', 'false', '1', '0']).transform((value) => value === 'true' || value === '1')
const situationRefsSchema = z.object({
  SituationFullRef: z.array(z.object({ ParticipantRef: z.string(), SituationNumber: z.string() })),
})

const stopEventResultSchema = z.object({
  StopEvent: z.object({
    ThisCall: z.object({
      CallAtStop: z.object({
        StopPointRef: z.string(),
        PlannedQuay: textSchema.optional(),
        EstimatedQuay: textSchema.optional(),
        ServiceDeparture: z.object({ TimetabledTime: z.string(), EstimatedTime: z.string().optional() }),
        NotServicedStop: xmlBooleanSchema.optional(),
        SituationFullRefs: situationRefsSchema.optional(),
      }),
    }),
    Service: z.object({
      OperatingDayRef: z.string(),
      JourneyRef: z.string(),
      LineRef: z.string(),
      DirectionRef: z.string(),
      Mode: z.object({ PtMode: z.enum(OjpPtMode) }),
      PublishedServiceName: textSchema,
      DestinationText: textSchema,
      DestinationStopPointRef: z.string().optional(),
      OperatorRef: z.string().optional().catch(undefined),
      Cancelled: xmlBooleanSchema.optional(),
      Unplanned: xmlBooleanSchema.optional(),
      SituationFullRefs: situationRefsSchema.optional(),
    }),
    SituationFullRefs: situationRefsSchema.optional(),
  }),
})

type StopEventResult = z.infer<typeof stopEventResultSchema>
type SituationRefs = z.infer<typeof situationRefsSchema>

const stopEventDeliverySchema = z.object({
  OJP: z.object({
    OJPResponse: z.object({
      ServiceDelivery: z.object({
        OJPStopEventDelivery: z.object({
          Status: xmlBooleanSchema.optional(),
          ErrorCondition: z.array(z.record(z.string(), z.unknown())).optional(),
          StopEventResult: z.array(z.unknown()).optional(),
        }),
      }),
    }),
  }),
})

const parentStopOfQuay = /^(ch:1:sloid:\d+)(?:[:_].*)?$/

function parentStopId(stopPointRef: string): string {
  return parentStopOfQuay.exec(stopPointRef)?.[1] ?? stopPointRef
}

function transportMode(ptMode: OjpPtMode): KnownTransportMode {
  switch (ptMode) {
    case OjpPtMode.Bus:
    case OjpPtMode.TrolleyBus:
    case OjpPtMode.Coach:
      return TransportMode.Bus
    case OjpPtMode.Tram:
      return TransportMode.Tram
    case OjpPtMode.Rail:
    case OjpPtMode.IntercityRail:
    case OjpPtMode.UrbanRail:
    case OjpPtMode.Metro:
      return TransportMode.Train
    case OjpPtMode.Water:
      return TransportMode.Boat
    case OjpPtMode.Cableway:
    case OjpPtMode.Telecabin:
    case OjpPtMode.Funicular:
    case OjpPtMode.Lift:
      return TransportMode.CableTransport
    default:
      return never(ptMode)
  }
}

const stopEventProblemSchema = z.enum(StopEventProblem)

function problemSeverity(problem: StopEventProblem): ProblemSeverity {
  switch (problem) {
    case StopEventProblem.NoEventFound:
    case StopEventProblem.LocationUnserved:
    case StopEventProblem.LocationUnknown:
    case StopEventProblem.NoRealtime:
    case StopEventProblem.LastServiceOfThisLine:
      return ProblemSeverity.Informative
    case StopEventProblem.DateOutOfRange:
    case StopEventProblem.Other:
      return ProblemSeverity.Fatal
    default:
      return never(problem)
  }
}

const errorTextSchema = z.object({ ErrorText: z.string() })

interface ReportedProblem {
  code: string
  severity: ProblemSeverity
}

function stopEventProblem(code: string): ReportedProblem {
  const problem = stopEventProblemSchema.safeParse(code)
  return { code, severity: problem.success ? problemSeverity(problem.data) : ProblemSeverity.Fatal }
}

function problemsOf(condition: Record<string, unknown>): ReportedProblem[] {
  const stopEventProblemType = z.string().safeParse(condition.StopEventProblemType)
  const genericProblemType = z.string().safeParse(condition.OJPGenericProblemType)
  const structured = [
    ...(stopEventProblemType.success ? [stopEventProblem(stopEventProblemType.data)] : []),
    ...(genericProblemType.success ? [{ code: genericProblemType.data, severity: ProblemSeverity.Fatal }] : []),
  ]
  if (structured.length > 0) {
    return structured
  }

  const errorTexts = [condition, ...Object.values(condition)].flatMap((candidate) => {
    const errorText = errorTextSchema.safeParse(candidate)
    return errorText.success ? [stopEventProblem(errorText.data.ErrorText)] : []
  })
  return errorTexts.length > 0
    ? errorTexts
    : [{ code: 'Unrecognised error condition', severity: ProblemSeverity.Fatal }]
}

function isAtOfficialStop(result: StopEventResult): boolean {
  return stopIdSchema.safeParse(parentStopId(result.StopEvent.ThisCall.CallAtStop.StopPointRef)).success
}

function situationIds(...situationRefs: (SituationRefs | undefined)[]): string[] {
  const ids = situationRefs.flatMap((refs) =>
    (refs?.SituationFullRef ?? []).map((ref) => `${ref.ParticipantRef}|${ref.SituationNumber}`),
  )
  return [...new Set(ids)]
}

const destinationTextPrefix = 'destination:'

const swissStopRef = /^ch:1:sloid:\d+/

function destinationIdOf(destinationRef: string | undefined, destinationText: string): string {
  return destinationRef !== undefined && swissStopRef.test(destinationRef)
    ? parentStopId(destinationRef)
    : `${destinationTextPrefix}${destinationText}`
}

function departureOf(result: StopEventResult): Departure {
  const call = result.StopEvent.ThisCall.CallAtStop
  const service = result.StopEvent.Service
  const platform = [call.EstimatedQuay, call.PlannedQuay].find((quay) => quay !== undefined && quay !== '')
  const estimatedAt = call.ServiceDeparture.EstimatedTime
  return {
    stopId: parentStopId(call.StopPointRef),
    ...(platform === undefined ? {} : { platform }),
    lineId: service.LineRef,
    directionId: service.DirectionRef,
    lineCode: normaliseLineCode(service.PublishedServiceName),
    mode: transportMode(service.Mode.PtMode),
    destination: service.DestinationText,
    destinationId: destinationIdOf(service.DestinationStopPointRef, service.DestinationText),
    timetabledAt: call.ServiceDeparture.TimetabledTime,
    ...(estimatedAt === undefined ? {} : { estimatedAt }),
    cancelled: service.Cancelled === true || call.NotServicedStop === true,
    extraTrip: service.Unplanned === true,
    tripId: `${service.OperatingDayRef}|${service.JourneyRef}`,
    situationIds: situationIds(result.StopEvent.SituationFullRefs, service.SituationFullRefs, call.SituationFullRefs),
    ...(service.OperatorRef === undefined || service.OperatorRef === '' ? {} : { operatorId: service.OperatorRef }),
  }
}

function failed(failure: StopEventsFailure, detail: string): StopEventsFailed {
  return { outcome: StopEventsOutcome.Failed, failure, detail }
}

function parsedXml(xml: string): unknown {
  xmlValidator.validate(xml)
  return xmlParser.parse(xml)
}

export function parseStopEvents(xml: string): StopEventsResult {
  let document: unknown
  try {
    document = parsedXml(xml)
  } catch (error) {
    return failed(StopEventsFailure.MalformedXml, error instanceof Error ? error.message : 'Unparseable XML')
  }

  const delivery = stopEventDeliverySchema.safeParse(document)
  if (!delivery.success) {
    return failed(StopEventsFailure.UnexpectedContent, z.prettifyError(delivery.error))
  }

  const {
    Status: status,
    ErrorCondition: errorConditions = [],
    StopEventResult: rawResults = [],
  } = delivery.data.OJP.OJPResponse.ServiceDelivery.OJPStopEventDelivery

  const problems = errorConditions.flatMap(problemsOf)
  const fatalCodes = new Set(
    problems.filter((problem) => problem.severity === ProblemSeverity.Fatal).map((problem) => problem.code),
  )
  if (fatalCodes.size > 0) {
    return failed(StopEventsFailure.ProviderError, [...fatalCodes].join(', '))
  }

  if (status === false && problems.length === 0) {
    return failed(StopEventsFailure.ProviderError, 'Delivery status false without a problem type')
  }

  const departures: Departure[] = []
  let latestTimetabledAt: number | undefined
  for (const [index, rawResult] of rawResults.entries()) {
    const result = stopEventResultSchema.safeParse(rawResult)
    if (!result.success) {
      return failed(
        StopEventsFailure.UnexpectedContent,
        `StopEventResult ${String(index)}: ${z.prettifyError(result.error)}`,
      )
    }

    const timetabledAt = Date.parse(result.data.StopEvent.ThisCall.CallAtStop.ServiceDeparture.TimetabledTime)
    if (Number.isFinite(timetabledAt)) {
      latestTimetabledAt = latestTimetabledAt === undefined ? timetabledAt : Math.max(latestTimetabledAt, timetabledAt)
    }

    if (!isAtOfficialStop(result.data)) {
      continue
    }

    const departure = departureSchema.safeParse(departureOf(result.data))
    if (!departure.success) {
      return failed(
        StopEventsFailure.UnexpectedContent,
        `StopEventResult ${String(index)}: ${z.prettifyError(departure.error)}`,
      )
    }

    departures.push(departure.data)
  }

  return {
    outcome: StopEventsOutcome.Departures,
    departures,
    coverage: {
      resultCount: rawResults.length,
      ...(latestTimetabledAt === undefined ? {} : { latestTimetabledAt }),
    },
  }
}
