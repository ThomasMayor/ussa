import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mapStyleOf, MapTheme } from '../src/map/map-style.ts'

const webDirectory = join(import.meta.dirname, '..')
const ours = readFileSync(join(webDirectory, 'src', 'styles', 'map.css'), 'utf8')
const library = readFileSync(join(webDirectory, 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl.css'), 'utf8')

function ruleOf(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  return new RegExp(`(^|\\}|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[2] ?? ''
}

function declarationsOf(rule: string): string[] {
  return rule
    .split(';')
    .map((declaration) => declaration.replace(/(\D)0\./g, '$1.').replace(/\s+/g, ''))
    .filter((declaration) => declaration !== '')
}

function landOf(theme: MapTheme): unknown {
  const land = mapStyleOf(theme, 'https://departs.example').layers.find(({ id }) => id === 'land')

  return land?.type === 'background' ? land.paint?.['background-color'] : undefined
}

describe('the styles of the map (T059, review F: the library stylesheet is not loaded, map.css holds its rules)', () => {
  it.each(['.maplibregl-canvas', '.maplibregl-marker'])(
    'carries every declaration of the library for %s',
    (selector) => {
      const theirs = declarationsOf(ruleOf(library, selector))
      const kept = declarationsOf(ruleOf(ours, `.map-canvas ${selector}`))

      expect(theirs.length).toBeGreaterThan(0)
      expect(kept).toEqual(expect.arrayContaining(theirs))
    },
  )

  it('sets on the canvas what the library sets on its container, but its font and its position', () => {
    const container = declarationsOf(ruleOf(library, '.maplibregl-map')).filter(
      (declaration) => !declaration.startsWith('font:') && !declaration.startsWith('position:'),
    )
    const kept = declarationsOf(ruleOf(ours, '.map-room .map-canvas').replace(/transparent/g, 'rgb(0 0 0/0)'))

    expect(container.length).toBeGreaterThan(0)
    expect(kept).toEqual(expect.arrayContaining(container))
  })

  it('is not imported by the code of the map, which would bring a stylesheet that is asked only once', () => {
    const view = readFileSync(join(webDirectory, 'src', 'map', 'map-view.ts'), 'utf8')

    expect(view).not.toMatch(/maplibre-gl\.css/)
  })

  it('gives the room of the map the land colour of the style in both themes, so a missing piece does not show', () => {
    const land = /--mapland:\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/i.exec(ruleOf(ours, ':root'))

    expect(land?.[1]?.toUpperCase()).toBe(landOf(MapTheme.Light))
    expect(land?.[2]?.toUpperCase()).toBe(landOf(MapTheme.Dark))
  })
})
