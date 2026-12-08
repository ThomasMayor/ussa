import { type ComponentChildren, createContext } from 'preact'
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Overlay, type ScreenHistory } from '../app/use-screen-history.ts'
import { t } from '../i18n/t.ts'
import { canUseCamera } from '../platform/camera.ts'
import { ComponentMark, componentMarkSelector } from '../ui/dom-marks.ts'
import { BackIcon } from '../ui/icons.tsx'
import { useInertParts } from '../ui/inert-parts.ts'
import { NoteLook, NoteSign, noteToneClassOf } from './activation-note.tsx'
import { ScanOpening } from './scan-opening.tsx'
import { CameraRefusal, ScanEnd, type ScanOutcome } from './scan-outcome.ts'

export type ScanPart = Pick<typeof import('./scan/scan-view.tsx'), 'ScanView'>

export type LoadScan = () => Promise<ScanPart | undefined>

export type StartScan = (onOutcome: (outcome: ScanOutcome) => void) => void

// A failed part resolves with undefined when the page is about to reload for it (use-app-update.ts, 004 FR-016).
const importScan: LoadScan = () => import('./scan/scan-view.tsx')

const ScanContext = createContext<StartScan | undefined>(undefined)

export function useScan(): StartScan | undefined {
  return useContext(ScanContext)
}

function saysNoCamera(outcome: ScanOutcome): boolean {
  return outcome.end === ScanEnd.CameraRefused && outcome.refusal === CameraRefusal.Absent
}

function screensOf(shell: HTMLElement): readonly Element[] {
  return [...shell.querySelectorAll(`:scope > ${componentMarkSelector(ComponentMark.Screen)}`)]
}

function usePageLeft(onLeft: () => void, onBack: () => void): void {
  const latestRef = useRef({ onLeft, onBack })

  useLayoutEffect(() => {
    latestRef.current = { onLeft, onBack }
  })

  useLayoutEffect(() => {
    let left = false

    function leave(): void {
      left = true
      latestRef.current.onLeft()
    }

    function comeBack(): void {
      if (left && document.visibilityState === 'visible') {
        latestRef.current.onBack()
      }
    }

    function onVisibilityChange(): void {
      if (document.visibilityState === 'hidden') {
        leave()
      } else {
        comeBack()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', comeBack)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', comeBack)
    }
  }, [])
}

function ScanDialog({ loadScan, onClose }: { loadScan: LoadScan; onClose: (outcome: ScanOutcome) => void }) {
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [dialog, setDialog] = useState<HTMLElement | null>(null)
  const [part, setPart] = useState<ScanPart | undefined>(undefined)
  const [ended, setEnded] = useState(false)
  const [codeRefused, setCodeRefused] = useState(false)
  useInertParts(dialog?.parentElement ?? null, screensOf)

  const end = (outcome: ScanOutcome) => {
    setEnded(true)
    onClose(outcome)
  }

  const cancel = () => {
    end({ end: ScanEnd.Cancelled })
  }

  const latestRef = useRef({ end, cancel })

  usePageLeft(() => {
    setEnded(true)
  }, cancel)

  useLayoutEffect(() => {
    latestRef.current = { end, cancel }
  })

  useLayoutEffect(() => {
    titleRef.current?.focus()

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault()
        latestRef.current.cancel()
      }
    }

    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  useEffect(() => {
    let dropped = false
    loadScan().then(setPart, () => {
      if (!dropped) {
        latestRef.current.end({ end: ScanEnd.NotLoaded })
      }
    })

    return () => {
      dropped = true
    }
  }, [loadScan])

  function image(): ComponentChildren {
    if (ended) {
      return null
    }

    return part === undefined ? (
      <ScanOpening />
    ) : (
      <part.ScanView
        onCodeRefused={() => {
          setCodeRefused(true)
        }}
        onEnd={end}
      />
    )
  }

  return (
    <div className="scan" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={setDialog}>
      <div className="scan-layout">
        <header className="board-header screen-header scan-header">
          <button type="button" className="icon-button back-button" aria-label={t('board.back')} onClick={cancel}>
            <BackIcon size={24} />
          </button>
          <h1 className="screen-title" id={titleId} tabIndex={-1} ref={titleRef}>
            {t('scan.title')}
          </h1>
        </header>
        <div className="scan-image">{image()}</div>
        <div className="scan-words">
          <div className="scan-status" role="status">
            {codeRefused ? (
              <p className={`activation-note ${noteToneClassOf(NoteLook.NotAccepted)}`}>
                <NoteSign look={NoteLook.NotAccepted} />
                <span className="activation-note-text">{t('scan.notActivation')}</span>
              </p>
            ) : null}
          </div>
          <p className="scan-line">{t('scan.line')}</p>
          <p className="scan-privacy">{t('activation.scan.privacy')}</p>
        </div>
        <div className="scan-actions">
          <button type="button" className="state-action scan-cancel" onClick={cancel}>
            {t('scan.cancel')}
          </button>
        </div>
      </div>
    </div>
  )
}

interface ScanRequest {
  onOutcome: (outcome: ScanOutcome) => void
}

export interface ScanProviderProps {
  history: Pick<ScreenHistory, 'overlay' | 'openScan' | 'closeScan'>
  loadScan?: LoadScan
  children: ComponentChildren
}

export function ScanProvider({ history, loadScan = importScan, children }: ScanProviderProps) {
  const { overlay, openScan, closeScan } = history
  const [request, setRequest] = useState<ScanRequest | undefined>(undefined)
  const [cameraAbsent, setCameraAbsent] = useState(false)
  const firstOutcomeRef = useRef<ScanOutcome | undefined>(undefined)
  const closeScanRef = useRef(closeScan)
  const open = overlay === Overlay.Scan

  const start: StartScan = (onOutcome) => {
    if (openScan()) {
      setRequest({ onOutcome })
    }
  }

  useLayoutEffect(() => {
    closeScanRef.current = closeScan
  })

  useLayoutEffect(() => {
    if (open && request === undefined) {
      closeScanRef.current()
    }

    if (!open && request !== undefined) {
      const outcome = firstOutcomeRef.current ?? { end: ScanEnd.Cancelled }
      firstOutcomeRef.current = undefined
      setRequest(undefined)
      setCameraAbsent(saysNoCamera(outcome))
      request.onOutcome(outcome)
    }
  }, [open, request])

  return (
    <ScanContext.Provider value={canUseCamera(window.navigator) && !cameraAbsent ? start : undefined}>
      {children}
      {open && request !== undefined ? (
        <ScanDialog
          loadScan={loadScan}
          onClose={(outcome) => {
            firstOutcomeRef.current ??= outcome
            closeScan()
          }}
        />
      ) : null}
    </ScanContext.Provider>
  )
}
