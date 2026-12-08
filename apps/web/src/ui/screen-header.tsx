import { t } from '../i18n/t.ts'
import { MenuControl } from '../menu/app-menu.tsx'
import { BackIcon } from './icons.tsx'
import { ComponentMark, componentMarkOf, FocusMark, focusMarkOf } from './dom-marks.ts'

export function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="board-header screen-header" {...componentMarkOf(ComponentMark.ScreenHeader)}>
      <button type="button" className="icon-button back-button" aria-label={t('board.back')} onClick={onBack}>
        <BackIcon size={24} />
      </button>
      <h1 className="screen-title" tabIndex={-1} {...focusMarkOf(FocusMark.Heading)}>
        {title}
      </h1>
      <MenuControl />
    </header>
  )
}
