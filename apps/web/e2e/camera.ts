import type { Locator, Page } from '@playwright/test'
import encodeQR from 'qr'
import { t } from '../src/i18n/t.ts'
import { expect } from './api-fixtures.ts'

export enum CameraAnswer {
  Granted = 'Granted',
  Held = 'Held',
  Denied = 'NotAllowedError',
  Absent = 'NotFoundError',
  Unavailable = 'NotReadableError',
}

type CodeModules = boolean[][]

interface StandInCamera {
  asked: number
  tracks: MediaStreamTrack[]
  modules: CodeModules
  give: () => void
}

declare global {
  interface Window {
    e2eCamera?: StandInCamera
  }
}

const cameraSize = { width: 640, height: 480 }
const modulePixels = 8
const releaseLimitMilliseconds = 1000

interface CameraUse {
  asked: number
  tracks: string[]
}

function modulesOf(text: string): CodeModules {
  return encodeQR(text, 'raw', { border: 4 })
}

export async function standInForTheCamera(page: Page, answer: CameraAnswer, codeText?: string): Promise<void> {
  await page.addInitScript(
    ({ size, side, modules, error, held }) => {
      const camera: StandInCamera = { asked: 0, tracks: [], modules, give: () => undefined }
      window.e2eCamera = camera

      function openStream(): MediaStream {
        const canvas = document.createElement('canvas')
        canvas.width = size.width
        canvas.height = size.height
        const context = canvas.getContext('2d')
        const draw = () => {
          if (context === null) {
            return
          }

          context.fillStyle = '#e9e7e1'
          context.fillRect(0, 0, size.width, size.height)
          context.fillStyle = '#1c1f22'
          const start = (length: number) => Math.round((length - camera.modules.length * side) / 2)
          for (const [row, dark] of camera.modules.entries()) {
            for (const [column, isDark] of dark.entries()) {
              if (isDark) {
                context.fillRect(start(size.width) + column * side, start(size.height) + row * side, side, side)
              }
            }
          }

          requestAnimationFrame(draw)
        }

        draw()
        const stream = canvas.captureStream()
        camera.tracks.push(...stream.getTracks())

        return stream
      }

      MediaDevices.prototype.getUserMedia = () => {
        camera.asked += 1
        if (error !== undefined) {
          return Promise.reject(new DOMException('Refused by the test', error))
        }

        if (!held) {
          return Promise.resolve(openStream())
        }

        return new Promise((resolve) => {
          camera.give = () => {
            resolve(openStream())
          }
        })
      }
    },
    {
      size: cameraSize,
      side: modulePixels,
      modules: codeText === undefined ? [] : modulesOf(codeText),
      error: answer === CameraAnswer.Granted || answer === CameraAnswer.Held ? undefined : answer,
      held: answer === CameraAnswer.Held,
    },
  )
}

export async function showTheCode(page: Page, text: string): Promise<void> {
  await page.evaluate((modules) => {
    if (window.e2eCamera !== undefined) {
      window.e2eCamera.modules = modules
    }
  }, modulesOf(text))
}

export async function giveTheHeldCamera(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.e2eCamera?.give()
  })
}

export async function breakTheCamera(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.e2eCamera?.tracks[0]?.dispatchEvent(new Event('ended'))
  })
}

export async function withoutCanvasToRead(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const getImageData = () => {
      throw new DOMException('Refused by the test', 'SecurityError')
    }

    CanvasRenderingContext2D.prototype.getImageData = getImageData
  })
}

export async function cameraUse(page: Page): Promise<CameraUse> {
  return page.evaluate(() => ({
    asked: window.e2eCamera?.asked ?? 0,
    tracks: (window.e2eCamera?.tracks ?? []).map((track) => track.readyState),
  }))
}

export async function expectTheCameraReleased(page: Page): Promise<void> {
  await expect
    .poll(async () => (await cameraUse(page)).tracks, { timeout: releaseLimitMilliseconds, intervals: [50] })
    .toEqual(['ended'])
}

export async function withoutCameraInPages(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
  })
}

export function scanControl(page: Page): Locator {
  return page.getByRole('button', { name: t('activation.scan'), exact: true })
}

export function scanView(page: Page): Locator {
  return page.getByRole('dialog', { name: t('scan.title') })
}

export function scanCancel(page: Page): Locator {
  return scanView(page).getByRole('button', { name: t('scan.cancel'), exact: true })
}

export async function openTheScan(page: Page): Promise<void> {
  await scanControl(page).tap()
  await expect(scanView(page)).toBeVisible()
}

export async function openTheScanWithItsCamera(page: Page): Promise<void> {
  await openTheScan(page)
  await expect(scanView(page).locator('.scan-guide')).toBeVisible()
}

export async function startScanning(page: Page): Promise<void> {
  await openTheScanWithItsCamera(page)
  await expect
    .poll(() =>
      scanView(page)
        .locator('video')
        .evaluate((video) => (video instanceof HTMLVideoElement ? video.videoWidth : 0)),
    )
    .toBe(cameraSize.width)
}
