import { mapStopsRequestSchema, nearbyRequestSchema, stopSearchRequestSchema } from '@nearby-departures/core'
import type { Page, Request } from '@playwright/test'
import { expect } from './api-fixtures.ts'

const quietMilliseconds = 500

export interface RecordedRequest {
  method: string
  url: string
  body: unknown
}

export function recordRequests(page: Page): RecordedRequest[] {
  const recorded: RecordedRequest[] = []
  page.on('request', (request: Request) => {
    const text = request.postData()
    recorded.push({ method: request.method(), url: request.url(), body: text === null ? undefined : JSON.parse(text) })
  })

  return recorded
}

export function apiRequestsOf(recorded: readonly RecordedRequest[]): RecordedRequest[] {
  return recorded.filter((request) => new URL(request.url).pathname.startsWith('/v1/'))
}

export function bodyProblemsOf(recorded: readonly RecordedRequest[]): string[] {
  return apiRequestsOf(recorded).flatMap((request) => {
    const path = new URL(request.url).pathname

    if (path === '/v1/nearby') {
      return nearbyRequestSchema.safeParse(request.body).success ? [] : [`${path}: ${JSON.stringify(request.body)}`]
    }

    if (path === '/v1/stops/search') {
      return stopSearchRequestSchema.safeParse(request.body).success ? [] : [`${path}: ${JSON.stringify(request.body)}`]
    }

    if (path === '/v1/map-stops') {
      return mapStopsRequestSchema.safeParse(request.body).success ? [] : [`${path}: ${JSON.stringify(request.body)}`]
    }

    return request.body === undefined ? [] : [`${path} carries a body`]
  })
}

export async function expectNearbyRequestsToStayAt(
  page: Page,
  requests: readonly unknown[],
  count: number,
): Promise<void> {
  const askedMore = await page.waitForRequest('**/v1/nearby', { timeout: quietMilliseconds }).then(
    () => true,
    () => false,
  )

  expect({ askedMore, count: requests.length }).toEqual({ askedMore: false, count })
}
