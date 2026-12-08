import { describe, expect, it } from 'vitest'
import tpgLineColours from '../../../docs/research/data-tpg-line-colours.json' with { type: 'json' }
import { LineTextColour } from '../src/enums.ts'
import { lineTextColourOf } from '../src/line-colour.ts'

const textHex = { [LineTextColour.Black]: '#000000', [LineTextColour.White]: '#FFFFFF' }
const tpgLines = Object.entries(tpgLineColours.lines)

describe('lineTextColourOf (FR-011a, data-model LineTextColour)', () => {
  it('is checked on the 93 TPG lines and their 22 distinct colours', () => {
    expect(tpgLines).toHaveLength(93)
    expect(new Set(tpgLines.map(([, { background }]) => background)).size).toBe(22)
  })

  it.each(tpgLines)(
    'gives TPG line %s the text colour of the research snapshot, at least 4.5:1',
    (_line, { background, text, contrast }) => {
      expect(textHex[lineTextColourOf(background)]).toBe(text)
      expect(contrast).toBeGreaterThanOrEqual(4.5)
    },
  )

  it.each([
    ['#FF7E00', LineTextColour.Black],
    ['#00B0A4', LineTextColour.Black],
    ['#E2001D', LineTextColour.White],
    ['#5A1E82', LineTextColour.White],
    ['#000000', LineTextColour.White],
    ['#FFFFFF', LineTextColour.Black],
    ['#FF0000', LineTextColour.Black],
    ['#0000FF', LineTextColour.White],
    ['#008901', LineTextColour.White],
  ])('gives %s %s text', (background, text) => {
    expect(lineTextColourOf(background)).toBe(text)
  })
})
