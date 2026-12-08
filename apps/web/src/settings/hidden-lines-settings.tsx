import { type HiddenLine, sortHiddenLines } from '@nearby-departures/core'
import { useId, useRef } from 'preact/hooks'
import { useAnnouncer } from '../app/announcer.tsx'
import { LineBadge } from '../board/line-badge.tsx'
import { modeLabel } from '../board/mode-label.ts'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { linesShownAnnouncement, linesShowRefusal } from '../states/hidden-lines-copy.ts'
import { ScreenMessageStrip, useScreenMessages } from '../ui/screen-message.tsx'

export interface HiddenLinesSettingsProps {
  hiddenLines: readonly HiddenLine[]
  onShowLine: (line: HiddenLine) => Promise<boolean>
}

function lineKeyOf(line: HiddenLine): string {
  return line.lineIds.join(' ')
}

export function HiddenLinesSettings({ hiddenLines, onShowLine }: HiddenLinesSettingsProps) {
  const { show } = useScreenMessages()
  const { send } = useAnnouncer()
  const headingId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const lines = sortHiddenLines(hiddenLines)

  const showAgain = (line: HiddenLine) => {
    void onShowLine(line).then((kept) => {
      if (!kept) {
        const text = linesShowRefusal([line])
        show({ text, subject: 'hiddenLines' })
        send(announce(text))
        return
      }

      headingRef.current?.focus()
      send(linesShownAnnouncement([line]))
    })
  }

  return (
    <section className="settings-section" aria-labelledby={headingId}>
      <div className="settings-section-head">
        <h2 className="settings-section-title" id={headingId} ref={headingRef} tabIndex={-1}>
          {t('settings.lines.title')}
        </h2>
      </div>
      {lines.length === 0 ? (
        <p className="settings-hint">{t('settings.lines.empty')}</p>
      ) : (
        <ul className="hidden-lines" aria-labelledby={headingId}>
          {lines.map((line) => {
            const mode = modeLabel(line.mode)

            return (
              <li className="hidden-line" key={lineKeyOf(line)}>
                <span className="hidden-line-badge" aria-hidden="true">
                  <LineBadge mode={line.mode} lineCode={line.lineCode} />
                </span>
                <span className="hidden-line-label">{t('settings.lines.item', { mode, line: line.lineCode })}</span>
                <button
                  type="button"
                  className="text-button"
                  aria-label={t('settings.lines.showName', { line: line.lineCode, mode })}
                  onClick={() => {
                    showAgain(line)
                  }}
                >
                  {t('settings.lines.show')}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <ScreenMessageStrip />
    </section>
  )
}
