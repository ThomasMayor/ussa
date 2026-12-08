import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  type KnownTransportMode,
  knownTransportModes,
  LineTextColour,
  lineTextColourOf,
  never,
  TransportMode,
} from '@nearby-departures/core'
import type { Locator, Page } from '@playwright/test'
import { z } from 'zod'
import { modeLabel } from '../src/board/mode-label.ts'
import { rows } from './announcements.ts'
import { expect, NearbyFixture, openActivated, serveNearbyBoard, test } from './api-fixtures.ts'

enum ColourScheme {
  Light = 'Light',
  Dark = 'Dark',
}

interface BadgeLook {
  code: string
  modeName: string
  classes: string[]
  background: string
  textColour: string
  fill: string
  edges: string[]
}

interface ExpectedLook {
  code: string
  coloured: boolean
  classes: string[]
  background: string
  textColour: string
  fill: string
  edges: string[]
}

const tpgReference = join(import.meta.dirname, '..', '..', '..', 'docs', 'research', 'data-tpg-line-colours.json')
const tpgReferenceSchema = z.object({
  lines: z.record(z.string(), z.looseObject({ background: z.string().regex(/^#[0-9A-Fa-f]{6}$/) })),
})
const noEdges: string[] = []
const comparedClasses = /^line-badge-(round|rounded|square|text-black|text-white|mode-[a-z]+)$/

async function tpgFills(): Promise<ReadonlyMap<string, string>> {
  const reference = tpgReferenceSchema.parse(JSON.parse(await readFile(tpgReference, 'utf8')))

  return new Map(Object.entries(reference.lines).map(([code, line]) => [code, line.background.toUpperCase()]))
}

function fillOf(fills: ReadonlyMap<string, string>, lineCode: string): string {
  const fill = fills.get(lineCode)
  if (fill === undefined) {
    throw new Error(`TPG line ${lineCode} is not in the reference data`)
  }

  return fill
}

function rgbOf(hex: string): string {
  const channels = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16))

  return `rgb(${channels.join(', ')})`
}

function shapeClassOf(mode: KnownTransportMode): string {
  switch (mode) {
    case TransportMode.Bus:
    case TransportMode.Boat:
      return 'line-badge-round'
    case TransportMode.Tram:
    case TransportMode.CableTransport:
      return 'line-badge-rounded'
    case TransportMode.Train:
      return 'line-badge-square'
    default:
      return never(mode)
  }
}

function textClassOf(colour: LineTextColour): string {
  switch (colour) {
    case LineTextColour.Black:
      return 'line-badge-text-black'
    case LineTextColour.White:
      return 'line-badge-text-white'
    default:
      return never(colour)
  }
}

function textRgbOf(colour: LineTextColour): string {
  switch (colour) {
    case LineTextColour.Black:
      return rgbOf('#000000')
    case LineTextColour.White:
      return rgbOf('#FFFFFF')
    default:
      return never(colour)
  }
}

function onModeTextOf(scheme: ColourScheme): string {
  switch (scheme) {
    case ColourScheme.Light:
      return '#FFFFFF'
    case ColourScheme.Dark:
      return '#05161D'
    default:
      return never(scheme)
  }
}

function busFillOf(scheme: ColourScheme): string {
  switch (scheme) {
    case ColourScheme.Light:
      return '#0073A1'
    case ColourScheme.Dark:
      return '#80C8EE'
    default:
      return never(scheme)
  }
}

function modeNamed(name: string): KnownTransportMode {
  const mode = knownTransportModes.find((known) => modeLabel(known) === name)
  if (mode === undefined) {
    throw new Error(`No mode is named "${name}"`)
  }

  return mode
}

async function colourSchemeOf(page: Page): Promise<ColourScheme> {
  const dark = await page.evaluate(() => window.matchMedia('(prefers-color-scheme: dark)').matches)

  return dark ? ColourScheme.Dark : ColourScheme.Light
}

async function badgeLooks(badges: Locator): Promise<BadgeLook[]> {
  return badges.evaluateAll((elements) =>
    elements.map((badge) => {
      const style = getComputedStyle(badge)
      const code = badge.querySelector('.line-code')
      const borders = [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth]

      return {
        code: code?.textContent ?? '',
        modeName: badge.querySelector('.visually-hidden')?.textContent.trim() ?? '',
        classes: [...badge.classList],
        background: style.backgroundColor,
        textColour: getComputedStyle(code ?? badge).color,
        fill: badge.style.getPropertyValue('--line-fill').trim().toUpperCase(),
        edges: [
          ...(borders.every((width) => width === '0px') ? [] : [`border ${borders.join(' ')}`]),
          ...(style.boxShadow === 'none' ? [] : [`shadow ${style.boxShadow}`]),
          ...(style.outlineStyle === 'none' ? [] : [`outline ${style.outlineStyle}`]),
          ...(badge.querySelector('svg') === null ? ['no mode icon'] : []),
        ],
      }
    }),
  )
}

function lookOf(badge: BadgeLook): ExpectedLook {
  return {
    code: badge.code,
    coloured: badge.classes.includes('line-badge-coloured'),
    classes: badge.classes.filter((name) => comparedClasses.test(name)).sort(),
    background: badge.background,
    textColour: badge.textColour,
    fill: badge.fill,
    edges: badge.edges,
  }
}

function tpgLookOf(badge: BadgeLook, fill: string): ExpectedLook {
  return {
    code: badge.code,
    coloured: true,
    classes: [shapeClassOf(modeNamed(badge.modeName)), textClassOf(lineTextColourOf(fill))].sort(),
    background: rgbOf(fill),
    textColour: textRgbOf(lineTextColourOf(fill)),
    fill,
    edges: noEdges,
  }
}

function lineBadges(page: Page, lineCode: string): Locator {
  return rows(page)
    .filter({ has: page.locator('.line-code', { hasText: new RegExp(`^${lineCode}$`) }) })
    .locator('.line-badge')
}

test.describe('AS-2.6 line colours (FR-011a, decisions 13, 25 and 35)', () => {
  test('paints every TPG line of Bel-Air with its fill from the data, its black or white code text and its mode shape, with no edge', async ({
    page,
  }) => {
    const fills = await tpgFills()
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()

    const looks = await badgeLooks(rows(page).locator('.line-badge'))
    expect(looks.length).toBeGreaterThanOrEqual(10)
    expect(looks.map(lookOf)).toEqual(looks.map((badge) => tpgLookOf(badge, fillOf(fills, badge.code))))
  })

  test('keeps the bus colour and the on-mode text for TAC bus 8 on Annemasse, Place Deffaugt, and paints TPG tram 17 there', async ({
    page,
  }) => {
    const fills = await tpgFills()
    await serveNearbyBoard(page, NearbyFixture.AnnemasseDeffaugt)
    await openActivated(page)
    await expect(rows(page).first()).toBeVisible()
    const scheme = await colourSchemeOf(page)

    const bus8 = await badgeLooks(lineBadges(page, '8'))
    expect(bus8.length).toBeGreaterThan(0)
    expect(bus8.map(lookOf)).toEqual(
      bus8.map(() => ({
        code: '8',
        coloured: false,
        classes: ['line-badge-mode-bus', shapeClassOf(TransportMode.Bus)].sort(),
        background: rgbOf(busFillOf(scheme)),
        textColour: rgbOf(onModeTextOf(scheme)),
        fill: '',
        edges: noEdges,
      })),
    )

    const tram17 = await badgeLooks(lineBadges(page, '17'))
    expect(tram17.length).toBeGreaterThan(0)
    expect(tram17.map(lookOf)).toEqual(tram17.map((badge) => tpgLookOf(badge, fillOf(fills, '17'))))
  })
})
