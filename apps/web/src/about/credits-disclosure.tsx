import { never } from '@nearby-departures/core'
import { useEffect, useId, useRef, useState } from 'preact/hooks'
import { useAnnouncer } from '../app/announcer.tsx'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { ChevronIcon } from '../ui/icons.tsx'

export type CreditsModule = Pick<typeof import('./credits/credits-section.tsx'), 'CreditsSection'>

export interface CreditsDisclosureProps {
  loadCredits?: () => Promise<CreditsModule | undefined>
}

enum CreditsLoad {
  Waiting = 'Waiting',
  Failed = 'Failed',
  Loaded = 'Loaded',
}

type LoadState =
  { kind: CreditsLoad.Waiting } | { kind: CreditsLoad.Failed } | { kind: CreditsLoad.Loaded; module: CreditsModule }

// A failed part resolves with undefined when the page is about to reload for it (use-app-update.ts, 004 FR-016).
const importCredits = (): Promise<CreditsModule | undefined> => import('./credits/credits-section.tsx')

function CreditsBody({ load, onRetry }: { load: LoadState; onRetry: () => void }) {
  switch (load.kind) {
    case CreditsLoad.Waiting:
      return <p className="about-text">{t('about.credits.loading')}</p>
    case CreditsLoad.Failed:
      return (
        <div className="about-credits-failure">
          <p className="about-text">{t('about.credits.failed')}</p>
          <button type="button" className="state-action" onClick={onRetry}>
            {t('state.action.retry')}
          </button>
        </div>
      )
    case CreditsLoad.Loaded:
      return <load.module.CreditsSection />
    default:
      return never(load)
  }
}

export function CreditsDisclosure({ loadCredits = importCredits }: CreditsDisclosureProps) {
  const bodyId = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const { send } = useAnnouncer()
  const [open, setOpen] = useState(false)
  const [load, setLoad] = useState<LoadState>({ kind: CreditsLoad.Waiting })
  const wanted = open && load.kind === CreditsLoad.Waiting

  useEffect(() => {
    if (!wanted) {
      return
    }

    let dropped = false
    loadCredits().then(
      (module) => {
        if (!dropped && module !== undefined) {
          setLoad({ kind: CreditsLoad.Loaded, module })
        }
      },
      () => {
        if (!dropped) {
          setLoad({ kind: CreditsLoad.Failed })
          send(announce(t('about.credits.failed')))
        }
      },
    )

    return () => {
      dropped = true
    }
  }, [wanted, loadCredits, send])

  return (
    <section className="about-disclosure">
      <h2 className="help-chapter-title">
        <button
          ref={toggle}
          type="button"
          className="help-chapter-toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => {
            setOpen(!open)
          }}
        >
          <span className="help-chapter-name">{t('about.credits.title')}</span>
          <ChevronIcon up={open} size={20} />
        </button>
      </h2>
      <div id={bodyId} hidden={!open}>
        {open ? (
          <CreditsBody
            load={load}
            onRetry={() => {
              toggle.current?.focus()
              setLoad({ kind: CreditsLoad.Waiting })
            }}
          />
        ) : null}
      </div>
    </section>
  )
}
