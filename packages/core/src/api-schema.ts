import { never } from './never.ts'
import * as z from 'zod/mini'
import { ApiErrorCode, HealthStatus, SearchRadius } from './enums.ts'
import { knownTransportModes, TransportMode } from './transport-mode.ts'

export const minimumAccessTokenLength = 32
export const maximumAccessTokenLength = 256
export const accessTokenPattern = /^[A-Za-z0-9+/=_-]+$/
export const accessTokenSchema = z
  .string()
  .check(z.minLength(minimumAccessTokenLength), z.maxLength(maximumAccessTokenLength), z.regex(accessTokenPattern))

export const maximumNearbyStops = 6
export const maximumSearchResults = 20
export const minimumSearchQueryLength = 2
export const maximumSearchQueryLength = 60
export const walkingDistanceRoundingMeters = 10

export const nonEmptyStringSchema = z.string().check(z.minLength(1))
const timestampSchema = z.iso.datetime({ offset: true })
export const latitudeSchema = z.number().check(z.gte(-90), z.lte(90))
export const longitudeSchema = z.number().check(z.gte(-180), z.lte(180))
const distanceMetersSchema = z.number().check(z.gte(0))

export const lineColourSchema = z.string().check(z.regex(/^#[0-9A-F]{6}$/))

export const transportModeSchema = z.enum(TransportMode)
export const knownTransportModeSchema = z.enum(knownTransportModes)

export const hiddenModesSchema = z.array(knownTransportModeSchema).check(
  z.refine((modes) => new Set(modes).size === modes.length, 'A hidden mode is listed twice'),
  z.refine((modes) => knownTransportModes.some((mode) => !modes.includes(mode)), 'At least one mode stays shown'),
)

export const nearbyRequestSchema = z.strictObject({
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  radiusMeters: z.enum(SearchRadius),
  maxStops: z.int().check(z.gte(1), z.lte(maximumNearbyStops)),
  hiddenModes: hiddenModesSchema,
})

export const stopSearchRequestSchema = z.strictObject({
  q: z.string().check(z.minLength(minimumSearchQueryLength), z.maxLength(maximumSearchQueryLength)),
  position: z.optional(z.strictObject({ latitude: latitudeSchema, longitude: longitudeSchema })),
})

export const stopIdSchema = z.string().check(z.regex(/^(ch:1:sloid:\d+|\d{7})$/))

export const stopSchema = z.object({
  id: stopIdSchema,
  name: nonEmptyStringSchema,
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  modes: z.array(transportModeSchema).check(z.minLength(1)),
})

export const nearbyStopSchema = z.extend(stopSchema, {
  distanceMeters: distanceMetersSchema,
  walkingDistanceMeters: distanceMetersSchema.check(z.multipleOf(walkingDistanceRoundingMeters)),
})

export const departureSchema = z.object({
  stopId: stopIdSchema,
  platform: z.exactOptional(nonEmptyStringSchema),
  lineId: nonEmptyStringSchema,
  directionId: nonEmptyStringSchema,
  lineCode: nonEmptyStringSchema,
  mode: knownTransportModeSchema,
  destination: nonEmptyStringSchema,
  destinationId: nonEmptyStringSchema,
  timetabledAt: timestampSchema,
  estimatedAt: z.exactOptional(timestampSchema),
  cancelled: z.boolean(),
  extraTrip: z.boolean(),
  tripId: nonEmptyStringSchema,
  situationIds: z.array(nonEmptyStringSchema),
  operatorId: z.exactOptional(nonEmptyStringSchema),
  lineColour: z.exactOptional(lineColourSchema),
})

const partialStopIdsSchema = z.exactOptional(z.array(stopIdSchema))

export const nearbyBoardSchema = z.object({
  generatedAt: timestampSchema,
  stops: z.array(nearbyStopSchema).check(z.maxLength(maximumNearbyStops)),
  departures: z.array(departureSchema),
  hiddenModes: hiddenModesSchema,
  partialStopIds: partialStopIdsSchema,
})

export const stopBoardSchema = z.object({
  generatedAt: timestampSchema,
  stops: z.tuple([stopSchema]),
  departures: z.array(departureSchema),
  hiddenModes: hiddenModesSchema,
  partialStopIds: partialStopIdsSchema,
})

export const boardSchema = z.union([nearbyBoardSchema, stopBoardSchema])

export const storedBoardSchema = z.object({
  generatedAt: timestampSchema,
  stops: z.array(stopSchema).check(z.maxLength(maximumNearbyStops)),
  departures: z.array(departureSchema),
  hiddenModes: hiddenModesSchema,
  partialStopIds: partialStopIdsSchema,
})

export const stopSearchResponseSchema = z.object({
  stops: z.array(stopSchema).check(z.maxLength(maximumSearchResults)),
})

const healthyStopIndexSchema = z.strictObject({
  loadedAt: timestampSchema,
  stopCount: z.int().check(z.gte(0)),
})

const degradedStopIndexSchema = z.extend(healthyStopIndexSchema, {
  lastRefreshFailedAt: z.exactOptional(timestampSchema),
})

export const appVersionSchema = z.string().check(z.regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/))

const serverRunSchema = { version: appVersionSchema, startedAt: timestampSchema }

export const healthResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal(HealthStatus.Ok), ...serverRunSchema, stopIndex: healthyStopIndexSchema }),
  z.object({
    status: z.literal(HealthStatus.Degraded),
    ...serverRunSchema,
    stopIndex: z.exactOptional(degradedStopIndexSchema),
  }),
])

export type RetryFreeApiErrorCode = Exclude<ApiErrorCode, ApiErrorCode.QuotaReached>

function isRetryFreeApiErrorCode(code: ApiErrorCode): code is RetryFreeApiErrorCode {
  switch (code) {
    case ApiErrorCode.InvalidRequest:
    case ApiErrorCode.Unauthorized:
    case ApiErrorCode.ProviderUnavailable:
    case ApiErrorCode.StopIndexUnavailable:
    case ApiErrorCode.MapUnavailable:
    case ApiErrorCode.ServerError:
      return true
    case ApiErrorCode.QuotaReached:
      return false
    default:
      return never(code)
  }
}

const retryFreeApiErrorCodes: readonly RetryFreeApiErrorCode[] =
  Object.values(ApiErrorCode).filter(isRetryFreeApiErrorCode)

export const apiErrorBodySchema = z.object({
  error: z.discriminatedUnion('code', [
    z.object({
      code: z.literal(ApiErrorCode.QuotaReached),
      message: nonEmptyStringSchema,
      retryAfterSeconds: z.int().check(z.gte(0)),
    }),
    z.object({
      code: z.enum(retryFreeApiErrorCodes),
      message: nonEmptyStringSchema,
    }),
  ]),
})

export type NearbyRequest = z.infer<typeof nearbyRequestSchema>
export type Stop = z.infer<typeof stopSchema>
export type NearbyStop = z.infer<typeof nearbyStopSchema>
export type Departure = z.infer<typeof departureSchema>
export type NearbyBoard = z.infer<typeof nearbyBoardSchema>
export type StopBoard = z.infer<typeof stopBoardSchema>
export type Board = z.infer<typeof boardSchema>
export type StoredBoard = z.infer<typeof storedBoardSchema>
export type StopSearchRequest = z.infer<typeof stopSearchRequestSchema>
export type StopSearchResponse = z.infer<typeof stopSearchResponseSchema>
export type HealthResponse = z.infer<typeof healthResponseSchema>
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>
