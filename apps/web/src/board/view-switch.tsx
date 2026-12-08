import { BoardView, never } from '@nearby-departures/core'
import { t } from '../i18n/t.ts'

interface ViewSwitchProps {
  view: BoardView
  onChange: (view: BoardView) => void
}

function viewLabel(view: BoardView): string {
  switch (view) {
    case BoardView.ByLine:
      return t('board.view.byLine')
    case BoardView.ByStop:
      return t('board.view.byStop')
    default:
      return never(view)
  }
}

export function ViewSwitch({ view, onChange }: ViewSwitchProps) {
  return (
    <div className="view-switch" role="group" aria-label={t('board.view')}>
      {[BoardView.ByLine, BoardView.ByStop].map((option) => (
        <button
          key={option}
          type="button"
          className={option === view ? 'view-switch-option view-switch-option-selected' : 'view-switch-option'}
          aria-pressed={option === view}
          onClick={() => {
            onChange(option)
          }}
        >
          {viewLabel(option)}
        </button>
      ))}
    </div>
  )
}
