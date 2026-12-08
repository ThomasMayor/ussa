import { cleanup, render } from '@testing-library/preact'
import { afterEach, describe, expect, it } from 'vitest'
import delivered from '../../../../docs/design/006/internal-error.svg?raw'
import { BoardScreenState } from '@nearby-departures/core'
import { internalErrorMessage } from '../../src/errors/internal-error-message.ts'
import { InternalFailure } from '../../src/errors/internal-failure.ts'
import drawn from '../../src/errors/internal-error.svg?raw'
import { stateMessageOf } from '../../src/states/state-copy.ts'
import { StateCard } from '../../src/states/state-message.tsx'

afterEach(() => {
  cleanup()
})

describe('the illustration « Le nuage » (006 T086, FR-047, FR-049, design evaluation rules 40 to 42)', () => {
  it('is the delivered drawing, to the letter', () => {
    expect(drawn).toBe(delivered)
  })

  it('stands in the card between the title and the text, and after the actions on a small screen, for the eye only', () => {
    render(<StateCard message={internalErrorMessage(InternalFailure.Screen, false)} />)
    const [inCard, afterActions, ...others] = document.querySelectorAll('.internal-error-drawing')

    expect(others).toEqual([])
    expect(inCard?.previousElementSibling?.className).toBe('state-head')
    expect(inCard?.nextElementSibling?.className).toBe('state-text')
    expect(afterActions?.parentElement?.className).toBe('state-ways')
    for (const drawing of [inCard, afterActions]) {
      expect(drawing?.getAttribute('aria-hidden')).toBe('true')
      expect(drawing?.querySelectorAll('svg')).toHaveLength(1)
    }
  })

  it('is in none of the states that name their cause', () => {
    for (const state of Object.values(BoardScreenState)) {
      expect(stateMessageOf(state, undefined)?.showsTheCloud, state).toBeUndefined()
    }
  })
})
