import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { never } from '@nearby-departures/core'
import { z } from 'zod'
import { isClaudeCodeEnvironment, liveCallCap, liveCallCountMessage } from './live-call-budget.ts'
import { type RecordingDependencies, recentLiveCalls, recordLiveFixture } from './record-fixture-run.ts'

enum RequestKind {
  StopEventsAtStop = 'stop-events',
  StopEventsNearPosition = 'stop-events-geo',
  StopsInCircle = 'stops-circle',
}

enum RealtimeMode {
  Full = 'full',
  Explanatory = 'explanatory',
}

interface Position {
  latitude: number
  longitude: number
}

interface StopEventOptions {
  numberOfResults: number
  departuresSinceMinutes: number
  timeWindow?: string
}

type RecordingRequest =
  | { kind: RequestKind.StopEventsAtStop; label: string; stopPlaceRef: string; realtimeMode: RealtimeMode }
  | { kind: RequestKind.StopEventsNearPosition; label: string; position: Position; realtimeMode: RealtimeMode }
  | { kind: RequestKind.StopsInCircle; label: string; position: Position; radiusInMeters: number }

const OJP_ENDPOINT = 'https://api.opentransportdata.swiss/ojp20'
const REQUESTOR_REF = 'nearby-departures_test'
const USER_AGENT = 'nearby-departures-fixture-recorder'
const DEFAULT_NUMBER_OF_STOP_EVENTS = 80
const MILLISECONDS_PER_MINUTE = 60_000
const NUMBER_OF_STOPS = 30
const FIXTURES_DIRECTORY = join(import.meta.dirname, '..', 'test', 'fixtures')
const SENSITIVE_HEADER_PATTERN = /cookie|auth|token|key/i

const USAGE = `Usage (one call to OJP per run, key read from OJP_API_KEY or the repository .env; at most \
${String(liveCallCap)} calls recorded in any 24 h, counted from the *.request.xml files;
\`pnpm --filter @nearby-departures/ojp live-call-budget\` prints the count without calling):
  pnpm --filter @nearby-departures/ojp record-fixture stop-events <label> <stopPlaceRef> [full|explanatory]
  pnpm --filter @nearby-departures/ojp record-fixture stop-events-geo <label> <latitude> <longitude> [full|explanatory]
  pnpm --filter @nearby-departures/ojp record-fixture stops-circle <label> <latitude> <longitude> <radiusInMeters>
<label>: lowercase letters, digits and dashes, for example cornavin
Options for stop-events and stop-events-geo: --results=<n> (default 80), --since-minutes=<m> (default 0),
  --time-window=PT<m>M (adds Params/TimeWindow, absent by default)
Over the cap: --allow-over-cap, accepted only outside Claude Code (neither CLAUDECODE nor CLAUDE_CODE_ENTRYPOINT set), in the
owner's own terminal`

function fail(message: string): never {
  console.error(`${message}\n\n${USAGE}`)
  process.exit(1)
}

const requestKindSchema = z.enum(RequestKind)
const realtimeModeSchema = z.enum(RealtimeMode)

function parseRequestKind(value: string | undefined): RequestKind {
  const parsed = requestKindSchema.safeParse(value)
  return parsed.success ? parsed.data : fail(`Unknown request kind: ${value ?? '(missing)'}`)
}

function parseRealtimeMode(value: string | undefined): RealtimeMode {
  if (value === undefined) {
    return RealtimeMode.Explanatory
  }

  const parsed = realtimeModeSchema.safeParse(value)
  return parsed.success ? parsed.data : fail(`Unknown realtime mode: ${value}`)
}

function parseLabel(value: string | undefined): string {
  if (value === undefined || !/^[a-z0-9-]+$/.test(value)) {
    fail(`Invalid label: ${value ?? '(missing)'}`)
  }

  return value
}

function parseNumber(value: string | undefined, name: string): number {
  const parsed = Number(value)
  if (value === undefined || value.trim() === '' || !Number.isFinite(parsed)) {
    fail(`Invalid ${name}: ${value ?? '(missing)'}`)
  }

  return parsed
}

function parseStopEventOptions(flags: readonly string[]): StopEventOptions {
  const options: StopEventOptions = { numberOfResults: DEFAULT_NUMBER_OF_STOP_EVENTS, departuresSinceMinutes: 0 }
  for (const flag of flags) {
    const results = /^--results=(\d+)$/.exec(flag)
    const sinceMinutes = /^--since-minutes=(\d+)$/.exec(flag)
    const timeWindow = /^--time-window=(PT\d+M)$/.exec(flag)
    if (results?.[1] !== undefined) {
      options.numberOfResults = parseNumber(results[1], 'results')
    } else if (sinceMinutes?.[1] !== undefined) {
      options.departuresSinceMinutes = parseNumber(sinceMinutes[1], 'since-minutes')
    } else if (timeWindow?.[1] !== undefined) {
      options.timeWindow = timeWindow[1]
    } else {
      fail(`Unknown option: ${flag}`)
    }
  }

  return options
}

function parsePosition(latitude: string | undefined, longitude: string | undefined): Position {
  return { latitude: parseNumber(latitude, 'latitude'), longitude: parseNumber(longitude, 'longitude') }
}

function parseRecordingRequest(args: readonly string[]): RecordingRequest {
  const [kindArgument, labelArgument, ...rest] = args
  const kind = parseRequestKind(kindArgument)
  const label = parseLabel(labelArgument)
  switch (kind) {
    case RequestKind.StopEventsAtStop: {
      const [stopPlaceRef, realtimeMode] = rest
      if (stopPlaceRef === undefined || stopPlaceRef === '') {
        fail('Missing stopPlaceRef')
      }

      return { kind, label, stopPlaceRef, realtimeMode: parseRealtimeMode(realtimeMode) }
    }
    case RequestKind.StopEventsNearPosition: {
      const [latitude, longitude, realtimeMode] = rest
      return {
        kind,
        label,
        position: parsePosition(latitude, longitude),
        realtimeMode: parseRealtimeMode(realtimeMode),
      }
    }
    case RequestKind.StopsInCircle: {
      const [latitude, longitude, radius] = rest
      return {
        kind,
        label,
        position: parsePosition(latitude, longitude),
        radiusInMeters: parseNumber(radius, 'radius'),
      }
    }
    default:
      return never(kind)
  }
}

function useRealtimeDataValue(realtimeMode: RealtimeMode): string {
  switch (realtimeMode) {
    case RealtimeMode.Full:
      return 'full'
    case RealtimeMode.Explanatory:
      return 'explanatory'
    default:
      return never(realtimeMode)
  }
}

function fileKindPrefix(kind: RequestKind): string {
  switch (kind) {
    case RequestKind.StopEventsAtStop:
      return 'stop-events'
    case RequestKind.StopEventsNearPosition:
      return 'stop-events-geo'
    case RequestKind.StopsInCircle:
      return 'stops-circle'
    default:
      return never(kind)
  }
}

function escapeXml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function geoPositionXml(position: Position): string {
  return `<siri:Longitude>${String(position.longitude)}</siri:Longitude><siri:Latitude>${String(position.latitude)}</siri:Latitude>`
}

function timeWindowXml(options: StopEventOptions): string {
  return options.timeWindow === undefined ? '' : `\n          <TimeWindow>${options.timeWindow}</TimeWindow>`
}

function stopEventParamsXml(realtimeMode: RealtimeMode, options: StopEventOptions): string {
  return `<Params>
          <NumberOfResults>${String(options.numberOfResults)}</NumberOfResults>${timeWindowXml(options)}
          <StopEventType>departure</StopEventType>
          <IncludePreviousCalls>false</IncludePreviousCalls>
          <IncludeOnwardCalls>false</IncludeOnwardCalls>
          <IncludeOperatingDays>false</IncludeOperatingDays>
          <UseRealtimeData>${useRealtimeDataValue(realtimeMode)}</UseRealtimeData>
          <IncludePlacesContext>true</IncludePlacesContext>
          <IncludeSituationsContext>true</IncludeSituationsContext>
        </Params>`
}

function stopEventRequestXml(
  placeRefXml: string,
  realtimeMode: RealtimeMode,
  timestamp: string,
  options: StopEventOptions,
): string {
  const departuresFrom = new Date(
    Date.parse(timestamp) - options.departuresSinceMinutes * MILLISECONDS_PER_MINUTE,
  ).toISOString()
  return `<OJPStopEventRequest>
        <siri:RequestTimestamp>${timestamp}</siri:RequestTimestamp>
        <siri:MessageIdentifier>fixture-1</siri:MessageIdentifier>
        <Location>
          <PlaceRef>
            ${placeRefXml}
            <Name><Text>fixture</Text></Name>
          </PlaceRef>
          <DepArrTime>${departuresFrom}</DepArrTime>
        </Location>
        ${stopEventParamsXml(realtimeMode, options)}
      </OJPStopEventRequest>`
}

function requestBodyXml(request: RecordingRequest, timestamp: string, options: StopEventOptions): string {
  switch (request.kind) {
    case RequestKind.StopEventsAtStop:
      return stopEventRequestXml(
        `<StopPlaceRef>${escapeXml(request.stopPlaceRef)}</StopPlaceRef>`,
        request.realtimeMode,
        timestamp,
        options,
      )
    case RequestKind.StopEventsNearPosition:
      return stopEventRequestXml(
        `<GeoPosition>${geoPositionXml(request.position)}</GeoPosition>`,
        request.realtimeMode,
        timestamp,
        options,
      )
    case RequestKind.StopsInCircle:
      return `<OJPLocationInformationRequest>
        <siri:RequestTimestamp>${timestamp}</siri:RequestTimestamp>
        <siri:MessageIdentifier>fixture-1</siri:MessageIdentifier>
        <InitialInput>
          <GeoRestriction>
            <Circle>
              <Center>${geoPositionXml(request.position)}</Center>
              <Radius>${String(request.radiusInMeters)}</Radius>
            </Circle>
          </GeoRestriction>
        </InitialInput>
        <Restrictions>
          <Type>stop</Type>
          <NumberOfResults>${String(NUMBER_OF_STOPS)}</NumberOfResults>
          <IncludePtModes>true</IncludePtModes>
        </Restrictions>
      </OJPLocationInformationRequest>`
    default:
      return never(request)
  }
}

function requestXml(request: RecordingRequest, timestamp: string, options: StopEventOptions): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<OJP xmlns="http://www.vdv.de/ojp" xmlns:siri="http://www.siri.org.uk/siri" version="2.0">
  <OJPRequest>
    <siri:ServiceRequest>
      <siri:ServiceRequestContext><siri:Language>fr</siri:Language></siri:ServiceRequestContext>
      <siri:RequestTimestamp>${timestamp}</siri:RequestTimestamp>
      <siri:RequestorRef>${REQUESTOR_REF}</siri:RequestorRef>
      ${requestBodyXml(request, timestamp, options)}
    </siri:ServiceRequest>
  </OJPRequest>
</OJP>
`
}

function zurichFileStamp(date: Date): string {
  const formatted = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Zurich',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date)
  return formatted.replace(' ', 'T').replaceAll(':', '')
}

function recordableHeaders(headers: Headers): Record<string, string> {
  return Object.fromEntries([...headers.entries()].filter(([name]) => !SENSITIVE_HEADER_PATTERN.test(name)))
}

const budgetFlag = '--budget'
const allowOverCapFlag = '--allow-over-cap'
const commandLine = process.argv.slice(2)
const optionFlags = commandLine.filter(
  (argument) => argument.startsWith('--') && argument !== budgetFlag && argument !== allowOverCapFlag,
)

const dependencies: RecordingDependencies = {
  now: () => new Date(),
  listFixtureFiles: async () => {
    await mkdir(FIXTURES_DIRECTORY, { recursive: true })

    return readdir(FIXTURES_DIRECTORY)
  },
  readFixture: (fileName) => readFile(join(FIXTURES_DIRECTORY, fileName), 'utf8'),
  createFixture: async (fileName, content) => {
    await mkdir(FIXTURES_DIRECTORY, { recursive: true })
    await writeFile(join(FIXTURES_DIRECTORY, fileName), content, { flag: 'wx' })
  },
  writeFixture: (fileName, content) => writeFile(join(FIXTURES_DIRECTORY, fileName), content),
  removeFixture: (fileName) => rm(join(FIXTURES_DIRECTORY, fileName)),
  callProvider: async (body) => {
    const response = await fetch(OJP_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKeyOrFail()}`,
        'Content-Type': 'application/xml',
        'User-Agent': USER_AGENT,
      },
      body,
    })

    return {
      status: response.status,
      ok: response.ok,
      text: await response.text(),
      headers: recordableHeaders(response.headers),
    }
  },
  elapsedMilliseconds: () => performance.now(),
  log: (line) => {
    console.log(line)
  },
  allowOverCap: commandLine.includes(allowOverCapFlag),
  runByClaudeCode: isClaudeCodeEnvironment(process.env),
}

function apiKeyOrFail(): string {
  const apiKey = process.env.OJP_API_KEY

  if (apiKey === undefined || apiKey === '') {
    fail('OJP_API_KEY is not set')
  }

  return apiKey
}

if (commandLine.includes(budgetFlag)) {
  const recentCalls = await recentLiveCalls(dependencies, dependencies.now())
  console.log(`${liveCallCountMessage(recentCalls)}.`)
} else {
  const recordingRequest = parseRecordingRequest(commandLine.filter((argument) => !argument.startsWith('--')))
  const stopEventOptions = parseStopEventOptions(optionFlags)
  apiKeyOrFail()

  process.exitCode = await recordLiveFixture(
    (requestedAt) => ({
      baseName: `${fileKindPrefix(recordingRequest.kind)}__${recordingRequest.label}__${zurichFileStamp(requestedAt)}`,
      body: requestXml(recordingRequest, requestedAt.toISOString(), stopEventOptions),
    }),
    dependencies,
  )
}
