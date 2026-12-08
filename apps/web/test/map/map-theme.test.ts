import { afterEach, describe, expect, it, vi } from 'vitest'
import { MapTheme } from '../../src/map/map-style.ts'
import { darkScheme, themeNow } from '../../src/map/map-theme.ts'

function phoneInDarkMode(dark: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: dark && query === darkScheme, media: query }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the theme of the map (T057)', () => {
  it('follows the colour scheme of the phone, as the rest of the app does', () => {
    phoneInDarkMode(true)
    expect(themeNow()).toBe(MapTheme.Dark)

    phoneInDarkMode(false)
    expect(themeNow()).toBe(MapTheme.Light)
  })

  it('asks the phone about the dark scheme only', () => {
    expect(darkScheme).toBe('(prefers-color-scheme: dark)')
  })
})
