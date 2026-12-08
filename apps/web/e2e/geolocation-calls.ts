import type { Page } from '@playwright/test'
import { z } from 'zod'

export enum PositionLogEntry {
  CurrentPosition = 'CurrentPosition',
  WatchPosition = 'WatchPosition',
  ClearWatch = 'ClearWatch',
  NearbyRequest = 'NearbyRequest',
}

const positionLogSchema = z.array(z.enum(PositionLogEntry))

export async function countGeolocationCalls(page: Page): Promise<void> {
  await page.addInitScript(
    (entries) => {
      const geolocation = navigator.geolocation
      const current = geolocation.getCurrentPosition.bind(geolocation)
      const watch = geolocation.watchPosition.bind(geolocation)
      const clear = geolocation.clearWatch.bind(geolocation)
      const fetchOfThePage = window.fetch.bind(window)
      const log: string[] = []
      Reflect.set(window, 'e2ePositionLog', log)

      geolocation.getCurrentPosition = (success, error, options) => {
        log.push(entries.current)
        current(success, error, options)
      }

      geolocation.watchPosition = (success, error, options) => {
        log.push(entries.watch)
        return watch(success, error, options)
      }

      geolocation.clearWatch = (id) => {
        log.push(entries.clear)
        clear(id)
      }

      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input)
        if (new URL(url, window.location.href).pathname === '/v1/nearby') {
          log.push(entries.nearby)
        }

        return fetchOfThePage(input, init)
      }
    },
    {
      current: PositionLogEntry.CurrentPosition,
      watch: PositionLogEntry.WatchPosition,
      clear: PositionLogEntry.ClearWatch,
      nearby: PositionLogEntry.NearbyRequest,
    },
  )
}

export async function positionLog(page: Page): Promise<PositionLogEntry[]> {
  return positionLogSchema.parse(await page.evaluate((): unknown => Reflect.get(window, 'e2ePositionLog')))
}

function callsOf(log: readonly PositionLogEntry[], call: PositionLogEntry): number {
  return log.filter((entry) => entry === call).length
}

export async function geolocationCalls(page: Page): Promise<number> {
  const log = await positionLog(page)

  return callsOf(log, PositionLogEntry.CurrentPosition) + callsOf(log, PositionLogEntry.WatchPosition)
}

export async function runningWatches(page: Page): Promise<number> {
  const log = await positionLog(page)

  return callsOf(log, PositionLogEntry.WatchPosition) - callsOf(log, PositionLogEntry.ClearWatch)
}
