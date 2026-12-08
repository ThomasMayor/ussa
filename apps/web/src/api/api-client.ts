import {
  apiErrorBodySchema,
  ApiErrorCode,
  BoardScreenState,
  type GeoPoint,
  type MapBox,
  type MapStopsResponse,
  mapStopsResponseSchema,
  type NearbyBoard,
  nearbyBoardSchema,
  type NearbyRequest,
  type StopBoard,
  stopBoardSchema,
  type StopSearchRequest,
  type StopSearchResponse,
  stopSearchResponseSchema,
  never,
} from '@nearby-departures/core'

export enum ApiOutcome {
  Ok = 'Ok',
  Failed = 'Failed',
}

export interface ApiSuccess<Value> {
  outcome: ApiOutcome.Ok
  value: Value
}

export type FailureScreenState =
  | BoardScreenState.NotActivated
  | BoardScreenState.Offline
  | BoardScreenState.ProviderUnavailable
  | BoardScreenState.QuotaReached
  | BoardScreenState.ServerError
  | BoardScreenState.StopNotFound

export interface ApiFailure {
  outcome: ApiOutcome.Failed
  state: FailureScreenState
  code?: ApiErrorCode
  retryAfterSeconds?: number
}

export type ApiResult<Value> = ApiSuccess<Value> | ApiFailure

export enum AccessCheck {
  Accepted = 'Accepted',
  Refused = 'Refused',
  Unreachable = 'Unreachable',
}

export interface ApiClientOptions {
  fetch: typeof fetch
  accessToken: () => string | undefined
  baseUrl?: string
}

export interface ApiClient {
  nearby(request: NearbyRequest, signal?: AbortSignal): Promise<ApiResult<NearbyBoard>>
  searchStops(
    query: string,
    position: GeoPoint | undefined,
    signal?: AbortSignal,
  ): Promise<ApiResult<StopSearchResponse>>
  stopBoard(stopId: string, signal?: AbortSignal): Promise<ApiResult<StopBoard>>
  mapStops(box: MapBox, signal?: AbortSignal): Promise<ApiResult<MapStopsResponse>>
  checkAccess(token: string, signal?: AbortSignal): Promise<AccessCheck>
  accessToken(): string | undefined
}

interface ResponseSchema<Value> {
  safeParse(data: unknown): { success: true; data: Value } | { success: false }
}

export const requestDeadlineMilliseconds = 10_000

const acceptedStatus = 204
const unauthorizedStatus = 401
const notFoundStatus = 404

enum HttpMethod {
  Get = 'GET',
  Post = 'POST',
}

type ApiRequest = { method: HttpMethod.Get } | { method: HttpMethod.Post; body: unknown }

function requestInitOf(request: ApiRequest, token: string): RequestInit {
  const authorisation = { Authorization: `Bearer ${token}`, Accept: 'application/json' }
  switch (request.method) {
    case HttpMethod.Get:
      return { method: request.method, headers: authorisation }
    case HttpMethod.Post:
      return {
        method: request.method,
        headers: { ...authorisation, 'Content-Type': 'application/json' },
        body: JSON.stringify(request.body),
      }
    default:
      return never(request)
  }
}

export function screenStateOf(code: ApiErrorCode): FailureScreenState {
  switch (code) {
    case ApiErrorCode.Unauthorized:
      return BoardScreenState.NotActivated
    case ApiErrorCode.ProviderUnavailable:
      return BoardScreenState.ProviderUnavailable
    case ApiErrorCode.QuotaReached:
      return BoardScreenState.QuotaReached
    case ApiErrorCode.InvalidRequest:
    case ApiErrorCode.StopIndexUnavailable:
    case ApiErrorCode.MapUnavailable:
    case ApiErrorCode.ServerError:
      return BoardScreenState.ServerError
    default:
      return never(code)
  }
}

function failureStateOf(code: ApiErrorCode, status: number): FailureScreenState {
  return code === ApiErrorCode.InvalidRequest && status === notFoundStatus
    ? BoardScreenState.StopNotFound
    : screenStateOf(code)
}

function failed(state: FailureScreenState): ApiFailure {
  return { outcome: ApiOutcome.Failed, state }
}

function searchRequestOf(query: string, position: GeoPoint | undefined): StopSearchRequest {
  return position === undefined
    ? { q: query }
    : { q: query, position: { latitude: position.latitude, longitude: position.longitude } }
}

function accessCheckOf(status: number): AccessCheck {
  switch (status) {
    case acceptedStatus:
      return AccessCheck.Accepted
    case unauthorizedStatus:
      return AccessCheck.Refused
    default:
      return AccessCheck.Unreachable
  }
}

function isRefusal<Value>(result: ApiResult<Value>): boolean {
  return result.outcome === ApiOutcome.Failed && result.state === BoardScreenState.NotActivated
}

function answeredAtTheDeadline<Answer>(deadline: AbortSignal, answer: Answer): Promise<Answer> {
  return new Promise((resolve) => {
    deadline.addEventListener('abort', () => {
      resolve(answer)
    })
  })
}

async function withinTheDeadline<Answer>(
  signal: AbortSignal | undefined,
  atTheDeadline: Answer,
  send: (requestSignal: AbortSignal) => Promise<Answer>,
): Promise<Answer> {
  const deadline = new AbortController()
  const sent = new AbortController()
  const abortSent = () => {
    sent.abort()
  }

  deadline.signal.addEventListener('abort', abortSent)
  signal?.addEventListener('abort', abortSent)
  if (signal?.aborted === true) {
    sent.abort()
  }

  const timer = setTimeout(() => {
    deadline.abort()
  }, requestDeadlineMilliseconds)
  try {
    return await Promise.race([send(sent.signal), answeredAtTheDeadline(deadline.signal, atTheDeadline)])
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abortSent)
  }
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export function createApiClient({ fetch: fetchFunction, accessToken, baseUrl = '' }: ApiClientOptions): ApiClient {
  async function call<Value>(
    path: string,
    request: ApiRequest,
    schema: ResponseSchema<Value>,
    signal: AbortSignal | undefined,
  ): Promise<ApiResult<Value>> {
    let token = accessToken()

    while (token !== undefined) {
      const sentToken = token
      const result = await withinTheDeadline<ApiResult<Value>>(
        signal,
        failed(BoardScreenState.Offline),
        (requestSignal) => exchange(path, request, schema, sentToken, requestSignal, signal),
      )
      token = accessToken()

      if (token === sentToken || !isRefusal(result)) {
        return result
      }
    }

    return failed(BoardScreenState.NotActivated)
  }

  async function exchange<Value>(
    path: string,
    request: ApiRequest,
    schema: ResponseSchema<Value>,
    token: string,
    requestSignal: AbortSignal,
    signal: AbortSignal | undefined,
  ): Promise<ApiResult<Value>> {
    let response: Response
    try {
      response = await fetchFunction(`${baseUrl}${path}`, { ...requestInitOf(request, token), signal: requestSignal })
    } catch (error) {
      if (signal?.aborted === true) {
        throw error
      }

      return failed(BoardScreenState.Offline)
    }

    let text: string
    try {
      text = await response.text()
    } catch (error) {
      if (signal?.aborted === true) {
        throw error
      }

      return failed(BoardScreenState.Offline)
    }

    const answer = parsedJson(text)
    if (response.ok) {
      const parsed = schema.safeParse(answer)
      return parsed.success ? { outcome: ApiOutcome.Ok, value: parsed.data } : failed(BoardScreenState.ServerError)
    }

    const errorBody = apiErrorBodySchema.safeParse(answer)
    if (!errorBody.success) {
      return failed(
        response.status === unauthorizedStatus ? BoardScreenState.NotActivated : BoardScreenState.ServerError,
      )
    }

    const { error } = errorBody.data
    return {
      outcome: ApiOutcome.Failed,
      state: failureStateOf(error.code, response.status),
      code: error.code,
      ...(error.code === ApiErrorCode.QuotaReached ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
    }
  }

  return {
    nearby: (request, signal) =>
      call('/v1/nearby', { method: HttpMethod.Post, body: request }, nearbyBoardSchema, signal),
    searchStops: (query, position, signal) =>
      call(
        '/v1/stops/search',
        { method: HttpMethod.Post, body: searchRequestOf(query, position) },
        stopSearchResponseSchema,
        signal,
      ),
    stopBoard: (stopId, signal) =>
      call(`/v1/stops/${encodeURIComponent(stopId)}/departures`, { method: HttpMethod.Get }, stopBoardSchema, signal),
    mapStops: ({ south, west, north, east }, signal) =>
      call(
        '/v1/map-stops',
        { method: HttpMethod.Post, body: { south, west, north, east } },
        mapStopsResponseSchema,
        signal,
      ),
    checkAccess: (token, signal) =>
      withinTheDeadline(signal, AccessCheck.Unreachable, async (requestSignal) => {
        try {
          const response = await fetchFunction(`${baseUrl}/v1/access`, {
            ...requestInitOf({ method: HttpMethod.Get }, token),
            cache: 'no-store',
            signal: requestSignal,
          })

          return accessCheckOf(response.status)
        } catch {
          return AccessCheck.Unreachable
        }
      }),
    accessToken,
  }
}
