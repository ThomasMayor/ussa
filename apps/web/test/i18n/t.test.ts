import { describe, expect, it } from 'vitest'
import { appName, applyAppName } from '../../src/app-name.ts'
import { fr } from '../../src/i18n/fr.ts'
import { helpFr } from '../../src/i18n/help.fr.ts'
import { partsOfText, t, TextPartKind, textParts } from '../../src/i18n/t.ts'

const sourceFiles = import.meta.glob<string>(
  [
    '../../src/**/*.{ts,tsx,css,json,html,webmanifest}',
    '../**/*.{ts,tsx}',
    '../../index.html',
    '../../*.config.ts',
    '../../e2e/**/*.{ts,md}',
    '../../scripts/**/*.ts',
    '../../public/**/*.{json,webmanifest,html}',
    '!../../src/app-name.ts',
    '!./t.test.ts',
  ],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
)

describe('t (FR-034, research R10)', () => {
  it('gives the French text of a key', () => {
    expect(t('time.nowLabel')).toBe('départ maintenant')
    expect(t('departure.cancelled')).toBe('supprimé')
  })

  it('has the short forms of owner decision 26 beside the full words', () => {
    expect(t('time.nowShort')).toBe('maint.')
    expect(t('departure.cancelledShort')).toBe('suppr.')
    expect(t('time.nowLabel')).toBe('départ maintenant')
  })

  it('fills the parameters of a text', () => {
    expect(t('time.departedAgo', { n: 3 })).toBe('parti il y a 3\u00A0min')
    expect(t('board.staleAgo', { age: '3 min' })).toBe('données anciennes, il y a 3 min')
    expect(t('departure.departedCancelled', { time: '07:32' })).toBe('départ de 07:32 supprimé')
  })

  it('fills a parameter inside a longer text', () => {
    expect(t('board.accuracyPoor', { meters: 120 })).toBe('position imprécise (±\u00A0120\u00A0m)')
    expect(t('departure.platform', { platform: 'D' })).toBe('quai\u00A0D')
    expect(t('departure.track', { platform: '3' })).toBe('voie\u00A03')
  })

  it('shows the data attribution of FR-031 word for word', () => {
    expect(t('attribution')).toBe('Données\u00A0: opentransportdata.swiss')
  })

  it('has a text for every key, without leftover placeholders once filled', () => {
    for (const [key, text] of Object.entries(fr)) {
      expect(text, key).not.toBe('')
      expect(text.replace(/\{\w+\}/g, 'x'), key).not.toMatch(/[{}]/)
    }
  })
})

describe('the key rule (handoff §4, Round 3: Key naming)', () => {
  const entries = Object.entries(fr)

  it('writes each banner without a capital and without a final period', () => {
    const banners = entries.filter(([key]) => key.startsWith('board.banner.'))
    expect(banners.map(([key]) => key)).toEqual(
      expect.arrayContaining(['board.banner.locating', 'board.banner.loading', 'board.banner.stale']),
    )
    for (const [key, text] of banners) {
      expect(text.charAt(0), key).toBe(text.charAt(0).toLocaleLowerCase('fr'))
      expect(text, key).not.toMatch(/\.$/)
    }
  })

  it('writes each state title without a final period, and each state text and more as sentences', () => {
    const titles = entries.filter(([key]) => /^state\.\w+\.title\w*$/.test(key))
    const sentences = entries.filter(([key]) => /^state\.\w+\.(text|more)\w*$/.test(key))
    expect(titles.length).toBeGreaterThanOrEqual(15)
    expect(sentences.length).toBeGreaterThanOrEqual(15)
    for (const [key, text] of titles) {
      expect(text, key).not.toMatch(/\.$/)
    }

    for (const [key, text] of sentences) {
      expect(text, key).toMatch(/\.$/)
    }
  })

  it('has no key left from the copy before the redesign', () => {
    const keys = entries.map(([key]) => key)
    for (const removed of [
      'search.noResult',
      'state.notActivated',
      'state.locationDenied',
      'state.quotaReached',
      'state.offlineNoBoard',
      'board.stale',
      'board.offline',
      'board.serverUnreachable',
    ]) {
      expect(keys, removed).not.toContain(removed)
    }
  })
})

describe('typography (handoff §4)', () => {
  it('uses one straight apostrophe', () => {
    for (const [key, text] of Object.entries(fr)) {
      expect(text, key).not.toMatch(/[\u2018\u2019]/)
    }
  })

  it('puts a no-break space before ":" and between a number and its unit', () => {
    for (const [key, text] of Object.entries(fr)) {
      expect(text, key).not.toMatch(/ :/)
      expect(text, key).not.toMatch(/(\d|\}) (m|min|s|h|j)\b/)
      expect(text, key).not.toMatch(/(quai|voie|±) /)
    }
  })
})

function nameAsWord(name: string): RegExp {
  return new RegExp(`(?<!\\p{L})${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'iu')
}

describe('product name (constitution XI)', () => {
  it('is « ussa », written in lower case wherever it shows (docs/changes/2026-12-ussa.md, D59)', () => {
    expect(appName).toBe('ussa')
    expect(appName).toBe(appName.toLocaleLowerCase('fr'))
  })

  it('is defined once and used by the dictionary and the document title', () => {
    const document = { title: '' }
    applyAppName(document)
    expect(document.title).toBe(appName)
    expect(t('app.name')).toBe(appName)
  })

  it('does not contain "TPG" or suggest an official app', () => {
    expect(appName).not.toMatch(/tpg|cff|sbb|officiel/i)
  })

  it('appears in no other source file of the web app', () => {
    expect(Object.keys(sourceFiles)).toEqual(
      expect.arrayContaining(['../../src/app/app.tsx', '../../src/i18n/fr.ts', '../board/board-screen.test.tsx']),
    )
    for (const [path, content] of Object.entries(sourceFiles)) {
      expect(content, path).not.toMatch(nameAsWord(appName))
    }
  })

  it('tells the name written as a word in any case, never the same letters inside another word', () => {
    expect('« ussa » signifie').toMatch(nameAsWord('ussa'))
    expect('<text>ussa</text>').toMatch(nameAsWord('ussa'))
    expect('Ussa affiche').toMatch(nameAsWord('ussa'))
    expect('USSA').toMatch(nameAsWord('ussa'))
    expect('en poussant la porte').not.toMatch(nameAsWord('ussa'))
    expect('il poussa la porte').not.toMatch(nameAsWord('ussa'))
  })
})

describe('textParts (002 T109, research R16)', () => {
  it('splits a text into typed parts, keeping each value as given', () => {
    expect(textParts('board.otherStops', { stops: 42 })).toEqual([
      { kind: TextPartKind.Text, text: 'aussi à ' },
      { kind: TextPartKind.Value, name: 'stops', value: 42 },
    ])
    expect(textParts('time.departedAgo', { n: { any: 'value' } })).toEqual([
      { kind: TextPartKind.Text, text: 'parti il y a ' },
      { kind: TextPartKind.Value, name: 'n', value: { any: 'value' } },
      { kind: TextPartKind.Text, text: '\u00A0min' },
    ])
  })

  it('gives a text without placeholder as one text part', () => {
    expect(textParts('time.nowLabel')).toEqual([{ kind: TextPartKind.Text, text: 'départ maintenant' }])
  })

  it('leaves a missing value as its placeholder, inside the surrounding text', () => {
    expect(partsOfText<number>('position imprécise (±\u00A0{meters}\u00A0m)', {})).toEqual([
      { kind: TextPartKind.Text, text: 'position imprécise (±\u00A0{meters}\u00A0m)' },
    ])
    expect(partsOfText('{a} et {b}', { b: 2 })).toEqual([
      { kind: TextPartKind.Text, text: '{a} et ' },
      { kind: TextPartKind.Value, name: 'b', value: 2 },
    ])
  })

  it('keeps two values side by side as two value parts', () => {
    expect(textParts('board.stopSub', { locality: 'Genève', status: 'en direct' }).map(({ kind }) => kind)).toEqual([
      TextPartKind.Value,
      TextPartKind.Text,
      TextPartKind.Value,
    ])
  })
})

describe('the help keys (002 T109, research R16)', () => {
  it('starts every key of help.fr.ts with "help.", and no other key does', () => {
    for (const key of Object.keys(helpFr)) {
      expect(key.startsWith('help.'), key).toBe(true)
    }

    const helpKeys = Object.keys(helpFr)
    const ownKeys = Object.keys(fr).filter((key) => !helpKeys.includes(key))
    for (const key of ownKeys) {
      expect(key.startsWith('help.'), key).toBe(false)
    }
  })

  it('spreads every help key into the dictionary, unchanged', () => {
    for (const [key, text] of Object.entries(helpFr)) {
      expect(Object.entries(fr).find(([frKey]) => frKey === key)?.[1], key).toBe(text)
    }
  })
})
