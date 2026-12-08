import type { Page } from '@playwright/test'

export interface FedPosition {
  latitude: number
  longitude: number
  accuracy?: number
  observedAgo?: number
}

const positionTold = 'test-position'
const positionFailed = 'test-position-failed'

export async function feedPositions(page: Page, first: FedPosition): Promise<void> {
  await page.addInitScript(
    ({ told, failed, first }) => {
      const watches = new Map<number, { done: PositionCallback; fail: PositionErrorCallback | null | undefined }>()
      Reflect.set(window, 'e2eWatches', watches)
      let next = 1
      let known: typeof first | undefined = first

      function tell(done: PositionCallback, { latitude, longitude, accuracy = 12, observedAgo = 0 }: typeof first) {
        const coords = {
          latitude,
          longitude,
          accuracy,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        }
        done({ coords: { ...coords, toJSON: () => coords }, timestamp: Date.now() - observedAgo, toJSON: () => coords })
      }

      navigator.geolocation.getCurrentPosition = () => undefined
      navigator.geolocation.watchPosition = (done, fail) => {
        const id = next
        next += 1
        watches.set(id, { done, fail })
        if (known !== undefined) {
          const point = known
          known = undefined
          setTimeout(() => {
            tell(done, point)
          }, 0)
        }

        return id
      }

      navigator.geolocation.clearWatch = (id) => {
        watches.delete(id)
      }

      window.addEventListener(told, () => {
        const given = (name: string) => Number(Reflect.get(window, name))
        const position = {
          latitude: given('e2eLatitude'),
          longitude: given('e2eLongitude'),
          accuracy: given('e2eAccuracy'),
          observedAgo: given('e2eObservedAgo'),
        }
        for (const { done } of watches.values()) {
          tell(done, position)
        }
      })
      window.addEventListener(failed, () => {
        const code = Number(Reflect.get(window, 'e2eFailureCode'))
        for (const { fail } of watches.values()) {
          fail?.({ code, message: 'failed', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
        }
      })
    },
    { told: positionTold, failed: positionFailed, first },
  )
}

export async function watchesRunning(page: Page): Promise<number> {
  return page.evaluate(() => {
    const watches: unknown = Reflect.get(window, 'e2eWatches')

    return watches instanceof Map ? watches.size : 0
  })
}

export async function tellPosition(page: Page, position: FedPosition): Promise<void> {
  await page.waitForFunction(() => {
    const watches: unknown = Reflect.get(window, 'e2eWatches')

    return watches instanceof Map && watches.size > 0
  })
  await page.evaluate(
    ({ told, position: { latitude, longitude, accuracy = 12, observedAgo = 0 } }) => {
      Reflect.set(window, 'e2eLatitude', latitude)
      Reflect.set(window, 'e2eLongitude', longitude)
      Reflect.set(window, 'e2eAccuracy', accuracy)
      Reflect.set(window, 'e2eObservedAgo', observedAgo)
      window.dispatchEvent(new Event(told))
    },
    { told: positionTold, position },
  )
}

async function failThePosition(page: Page, code: number): Promise<void> {
  await page.evaluate(
    ({ failed, code }) => {
      Reflect.set(window, 'e2eFailureCode', code)
      window.dispatchEvent(new Event(failed))
    },
    { failed: positionFailed, code },
  )
}

export async function loseThePosition(page: Page): Promise<void> {
  await failThePosition(page, 2)
}

export async function refuseThePosition(page: Page): Promise<void> {
  await failThePosition(page, 1)
}
