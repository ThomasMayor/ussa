import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect } from './api-fixtures.ts'

export const shippedFamily = 'Nearby Sans Semi Condensed'
export const shippedWeights = [500, 600, 700, 800]

export enum Face {
  Shipped = 'shipped',
  Fallback = 'fallback',
}

const shippedFontFiles = '**/fonts/nearby-sans-semi-condensed-*.woff2'
const faceHeader = 'x-e2e-face'
const fallbackFont = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'docs',
  'design',
  'redesign',
  'fonts',
  'fallback',
  'Roboto.ttf',
)

export interface FaceWatch {
  served: () => Face[]
}

export function watchFaces(page: Page): FaceWatch {
  const served: Face[] = []
  page.on('response', (response) => {
    if (/\/fonts\/nearby-sans-semi-condensed-\d+\.woff2$/.test(new URL(response.url()).pathname)) {
      served.push(response.headers()[faceHeader] === Face.Fallback ? Face.Fallback : Face.Shipped)
    }
  })

  return { served: () => [...served] }
}

export async function serveFallbackFace(page: Page): Promise<void> {
  const body = await readFile(fallbackFont)
  await page.route(shippedFontFiles, (route) =>
    route.fulfill({ body, contentType: 'font/ttf', headers: { [faceHeader]: Face.Fallback } }),
  )
}

export async function loadedWeights(page: Page): Promise<number[]> {
  return page.evaluate(async (family) => {
    await document.fonts.ready

    return [...document.fonts]
      .filter((face) => face.family.replaceAll('"', '') === family && face.status === 'loaded')
      .map((face) => Number(face.weight))
      .sort((first, second) => first - second)
  }, shippedFamily)
}

export async function expectTheShippedFace(page: Page, faces: FaceWatch): Promise<void> {
  expect(await loadedWeights(page)).toEqual(shippedWeights)
  expect(faces.served().length).toBeGreaterThan(0)
  expect(new Set(faces.served())).toEqual(new Set([Face.Shipped]))
}
