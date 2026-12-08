import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { appName } from '../src/app-name.ts'
import { withPageTexts } from './page-texts.ts'
import { webManifest } from './web-manifest.ts'

const webRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(webRoot, 'index.html'), 'utf8')
const page = withPageTexts(source)
const baseStyles = readFileSync(join(webRoot, 'src', 'styles', 'base.css'), 'utf8')
const description = 'Avancer, maintenant. Les prochains départs des transports publics autour de vous, en temps réel.'

describe('the texts of the page itself (006 T085, T087, FR-043, FR-046, design evaluation rule 36)', () => {
  it('describes the app in the page and in the manifest with the same words', () => {
    expect(page).toContain(`<meta name="description" content="${description}" />`)
    expect(webManifest.description).toBe(description)
  })

  it('has the name of the app as its title, with no script', () => {
    expect(page).toContain(`<title>${appName}</title>`)
  })

  it('keeps the message inside the cut-outs and the bars of the screen', () => {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(page).toContain(`max(1em, env(safe-area-inset-${side}))`)
    }
  })

  it('has the ground and the ink of the app in both themes, before any stylesheet', () => {
    const tokenOf = (name: string) => new RegExp(`--${name}: (light-dark\\([^)]*\\))`).exec(baseStyles)?.[1]

    expect(tokenOf('bg')).toBeDefined()
    expect(page).toContain(`background: ${tokenOf('bg') ?? ''};`)
    expect(page).toContain(`color: ${tokenOf('ink') ?? ''};`)
  })

  it('says, with no script, that the app could not start, and how to reload it', () => {
    const fallback = /<div id="root">([\s\S]*?)<\/div>/.exec(page)?.[1] ?? ''

    expect(fallback).toContain(`<h1>${appName} n'a pas pu démarrer</h1>`)
    expect(fallback).toContain("<p>Rechargez l'app pour réessayer.</p>")
    expect(fallback).toContain("<p>Si cela ne suffit pas, fermez complètement l'app, puis rouvrez-la.</p>")
    expect(fallback).toContain(`<a href="/">Recharger l'app</a>`)
    expect(fallback).not.toContain('<script')
  })

  it('shows it by style only, 5 seconds after the page started, a value written once', () => {
    expect(page.match(/--start-fallback-delay: 5s;/g)).toHaveLength(1)
    expect(page).toMatch(
      /\.start-fallback \{[^}]*visibility: hidden;[^}]*animation: start-fallback-shown 0s var\(--start-fallback-delay\) forwards;/,
    )
  })

  it('writes no text of its own: each comes from its key, and an unknown key stops the build', () => {
    expect(source).not.toMatch(/démarrer|Avancer|Recharge/)
    expect(page).not.toContain('{{')
    expect(() => withPageTexts('<p>{{state.unknown}}</p>')).toThrow('state.unknown')
  })

  it('keeps the mark-up safe from what a text holds', () => {
    expect(withPageTexts('{{map.attribution}}')).not.toMatch(/[<"]/)
  })
})
