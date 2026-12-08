import {
  hiddenModesOf,
  isLastShownMode,
  type KnownTransportMode,
  knownTransportModes,
  toggledShownModes,
} from '@nearby-departures/core'
import { useAnnouncer } from '../app/announcer.tsx'
import { modeBadgeClasses } from '../board/line-badge.tsx'
import { modeLabel, modesLabel } from '../board/mode-label.ts'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { CheckIcon, ModeIcon } from '../ui/icons.tsx'
import type { ShownModesChange } from './shown-modes-change.ts'

export function hiddenModesNotice(hiddenModes: readonly KnownTransportMode[]): string | undefined {
  return hiddenModes.length === 0 ? undefined : t('board.modesHidden', { modes: modesLabel(hiddenModes) })
}

export function modeChoiceTextOf(shownModes: readonly KnownTransportMode[]): string {
  return hiddenModesNotice(hiddenModesOf(shownModes)) ?? t('announce.allModes')
}

export function modeChoiceAnnouncementOf(shownModes: readonly KnownTransportMode[]): string {
  return announce(modeChoiceTextOf(shownModes))
}

interface ModeChoicesProps {
  shownModes: readonly KnownTransportMode[]
  labelledBy: string
  onChange: (change: ShownModesChange, shownModes: KnownTransportMode[]) => void
}

export function ModeChoices({ shownModes, labelledBy, onChange }: ModeChoicesProps) {
  const { send } = useAnnouncer()

  return (
    <div className="mode-choices" role="group" aria-labelledby={labelledBy}>
      {knownTransportModes.map((mode) => {
        const shown = shownModes.includes(mode)
        const locked = isLastShownMode(shownModes, mode)
        return (
          <div key={mode} className="mode-choice-row">
            <button
              type="button"
              className={shown ? 'mode-choice mode-choice-shown' : 'mode-choice'}
              aria-pressed={shown}
              aria-disabled={locked ? true : undefined}
              onClick={() => {
                if (locked) {
                  send(announce(t('announce.oneModeStays')))
                  return
                }

                const change: ShownModesChange = (modes) => toggledShownModes(modes, mode)
                onChange(change, change(shownModes))
              }}
            >
              <span className={`mode-choice-chip ${modeBadgeClasses(mode)}`} aria-hidden="true">
                <ModeIcon mode={mode} size={15} />
              </span>
              <span className="mode-choice-label">{modeLabel(mode)}</span>
              <span className="mode-choice-box" aria-hidden="true">
                {shown ? <CheckIcon size={15} /> : null}
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}
