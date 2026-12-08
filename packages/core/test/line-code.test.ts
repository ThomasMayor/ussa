import { describe, expect, it } from 'vitest'
import { normaliseLineCode } from '../src/line-code.ts'

describe('normaliseLineCode (FR-012, AS-2.4)', () => {
  it.each([
    ['RL1', 'L1'],
    ['RL4', 'L4'],
    ['RL6', 'L6'],
    ['RL7', 'L7'],
  ])('shows the CFF-run Léman Express code %s under its public name %s', (reported, expected) => {
    expect(normaliseLineCode(reported)).toBe(expected)
  })

  it.each(['L1', 'L2', 'L3'])('keeps the SNCF-run Léman Express code %s', (code) => {
    expect(normaliseLineCode(code)).toBe(code)
  })

  it.each(['18', '1', '91', 'C33', 'G+', 'T1', 'RE33', 'IR15', 'IC1', 'EXT', 'TER', 'TGV', 'RE', 'EC'])(
    'keeps the recorded code %s',
    (code) => {
      expect(normaliseLineCode(code)).toBe(code)
    },
  )

  it.each(['RL', 'RLX', 'RL4A', 'XRL4', 'rl4', 'RL 4'])('keeps %s, which is not an RL<n> code', (code) => {
    expect(normaliseLineCode(code)).toBe(code)
  })
})
