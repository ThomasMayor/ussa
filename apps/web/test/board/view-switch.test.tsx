import { BoardView } from '@nearby-departures/core'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../src/i18n/t.ts'
import { ViewSwitch } from '../../src/board/view-switch.tsx'

afterEach(() => {
  cleanup()
})

function renderSwitch(view: BoardView, onChange = vi.fn<(view: BoardView) => void>()) {
  render(<ViewSwitch view={view} onChange={onChange} />)
  const group = screen.getByRole('group', { name: t('board.view') })
  return {
    byLine: within(group).getByRole('button', { name: t('board.view.byLine') }),
    byStop: within(group).getByRole('button', { name: t('board.view.byStop') }),
    onChange,
  }
}

describe('ViewSwitch (FR-026, design ViewSwitch)', () => {
  it('says which view is shown', () => {
    const { byLine, byStop } = renderSwitch(BoardView.ByLine)
    expect(byLine.getAttribute('aria-pressed')).toBe('true')
    expect(byStop.getAttribute('aria-pressed')).toBe('false')
  })

  it('asks for the other view in one tap', () => {
    const { byStop, onChange } = renderSwitch(BoardView.ByLine)
    fireEvent.click(byStop)
    expect(onChange).toHaveBeenCalledWith(BoardView.ByStop)
  })

  it('asks for the line view from the stop view', () => {
    const { byLine, byStop, onChange } = renderSwitch(BoardView.ByStop)
    expect(byStop.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(byLine)
    expect(onChange).toHaveBeenCalledWith(BoardView.ByLine)
  })
})
