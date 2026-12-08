import type { HiddenLine, KnownTransportMode } from '@nearby-departures/core'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useAnnouncer } from '../app/announcer.tsx'
import { screenArrivalElement } from '../app/return-target.ts'
import type { ArrivalKind, ReturnTarget } from '../app/use-screen-history.ts'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { modeChoiceAnnouncementOf, modeChoiceTextOf } from '../modes/mode-filter.tsx'
import type { ShownModesChange } from '../modes/shown-modes-change.ts'
import { ScreenHeader } from '../ui/screen-header.tsx'
import { ActivationSection } from './activation-section.tsx'
import { HiddenLinesSettings } from './hidden-lines-settings.tsx'
import { ModesSection } from './modes-section.tsx'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'

export interface SettingsScreenProps {
  shownModes: readonly KnownTransportMode[]
  onShownModesChange: (change: ShownModesChange) => Promise<boolean>
  hiddenLines: readonly HiddenLine[]
  onShowLine: (line: HiddenLine) => Promise<boolean>
  onReplaceActivation: () => void
  onBack: () => void
  arrival: ArrivalKind
  returnTo: ReturnTarget | undefined
}

export function SettingsScreen({
  shownModes,
  onShownModesChange,
  hiddenLines,
  onShowLine,
  onReplaceActivation,
  onBack,
  arrival,
  returnTo,
}: SettingsScreenProps) {
  const { send } = useAnnouncer()
  const main = useRef<HTMLElement>(null)
  const arrivedWith = useRef({ arrival, returnTo })
  const [modesNotKept, setModesNotKept] = useState(false)

  useLayoutEffect(() => {
    if (main.current !== null) {
      screenArrivalElement(main.current, arrivedWith.current.arrival, arrivedWith.current.returnTo)?.focus()
    }
  }, [])

  return (
    <main className="settings-screen" ref={main} {...componentMarkOf(ComponentMark.Screen)}>
      <ScreenHeader title={t('settings.title')} onBack={onBack} />
      <div className="settings-body">
        <div className="settings-sections">
          <ModesSection
            shownModes={shownModes}
            notKept={modesNotKept}
            onChange={(change, chosen) => {
              setModesNotKept(false)
              send(modeChoiceAnnouncementOf(chosen))
              void onShownModesChange(change).then((kept) => {
                if (!kept) {
                  setModesNotKept(true)
                  send(announce(modeChoiceTextOf(chosen), t('modes.notKept')))
                }
              })
            }}
          />
          <HiddenLinesSettings hiddenLines={hiddenLines} onShowLine={onShowLine} />
          <ActivationSection onReplace={onReplaceActivation} />
        </div>
      </div>
    </main>
  )
}
