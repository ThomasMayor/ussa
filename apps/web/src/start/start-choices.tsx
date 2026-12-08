import { type ReturnTarget, ReturnTargetKind } from '../app/use-screen-history.ts'
import { t } from '../i18n/t.ts'
import { FocusMark, focusMarkOf } from '../ui/dom-marks.ts'
import { LocateIcon, SearchIcon } from '../ui/icons.tsx'

export function StartChoices({
  onNearby,
  onSearch,
}: {
  onNearby: () => void
  onSearch: (returnTo: ReturnTarget) => void
}) {
  return (
    <div className="start-choices">
      <button type="button" className="start-choice" {...focusMarkOf(FocusMark.NearbyChoice)} onClick={onNearby}>
        <LocateIcon size={24} />
        <span className="start-choice-label">{t('start.nearby')}</span>
      </button>
      <button
        type="button"
        className="start-choice start-choice-search"
        {...focusMarkOf(FocusMark.StartSearch)}
        onClick={() => {
          onSearch({ kind: ReturnTargetKind.StartSearch })
        }}
      >
        <SearchIcon size={24} />
        <span className="start-choice-label">{t('search.placeholder')}</span>
      </button>
    </div>
  )
}
