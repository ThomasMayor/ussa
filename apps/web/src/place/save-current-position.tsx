import { isInsideCoveredArea, never } from '@nearby-departures/core'
import type { RefObject } from 'preact'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'
import { isPoorAccuracy, type PositionFix } from '../position/position-source.ts'
import { PinAddIcon } from '../ui/icons.tsx'

enum SaveStep {
  Ask = 'Ask',
  Confirm = 'Confirm',
}

const newPositionWaitMilliseconds = 2000

export interface SavePositionOffer {
  fix: PositionFix
  awaitsNewPosition?: boolean
  busy: boolean
  onSave: (fix: PositionFix) => void
}

export interface SavePositionControl {
  fix: PositionFix
  askedAbout: PositionFix | undefined
  confirming: boolean
  busy: boolean
  focusTurn: number
  start: () => void
  startFromElsewhere: () => void
  confirm: () => void
  cancel: () => void
}

export function savePositionOfferOf(
  { fix, awaitsNewPosition = false }: { fix: PositionFix | undefined; awaitsNewPosition?: boolean },
  placeInUse: boolean,
  busy: boolean,
  onSave: (fix: PositionFix) => void,
): SavePositionOffer | undefined {
  return fix === undefined || placeInUse || !isInsideCoveredArea(fix)
    ? undefined
    : { fix, busy, onSave, ...(awaitsNewPosition ? { awaitsNewPosition } : {}) }
}

export function useSavePosition(offer: SavePositionOffer | undefined): SavePositionControl | undefined {
  const [askedAbout, setAskedAbout] = useState<PositionFix | undefined>(undefined)
  const [focusTurn, setFocusTurn] = useState(0)
  const [heldStep, setHeldStep] = useState<SaveStep | undefined>(undefined)
  const offerRef = useRef(offer)
  const awaitsNewPosition = offer?.awaitsNewPosition === true

  useLayoutEffect(() => {
    offerRef.current = offer
  })

  useEffect(() => {
    if (heldStep === undefined) {
      return undefined
    }

    const goOn = () => {
      setHeldStep(undefined)
      if (offerRef.current !== undefined) {
        take(heldStep, offerRef.current)
      }
    }

    if (!awaitsNewPosition) {
      goOn()
      return undefined
    }

    const timer = setTimeout(goOn, newPositionWaitMilliseconds)

    return () => {
      clearTimeout(timer)
    }
  }, [heldStep, awaitsNewPosition])

  function take(step: SaveStep, { fix, onSave }: SavePositionOffer): void {
    switch (step) {
      case SaveStep.Ask:
        if (isPoorAccuracy(fix)) {
          setAskedAbout(fix)
        } else {
          onSave(fix)
        }

        return
      case SaveStep.Confirm:
        onSave(fix)
        return
      default:
        never(step)
    }
  }

  if (offer === undefined) {
    if (askedAbout !== undefined) {
      setAskedAbout(undefined)
    }

    return undefined
  }

  const { fix } = offer
  const busy = offer.busy || heldStep !== undefined
  const confirming = askedAbout !== undefined
  const takeTheFocus = () => {
    setFocusTurn((turn) => turn + 1)
  }

  const takeOnceCurrent = (step: SaveStep) => {
    if (awaitsNewPosition) {
      setHeldStep(step)
    } else {
      take(step, offer)
    }
  }

  const start = () => {
    if (!confirming && !busy) {
      takeOnceCurrent(SaveStep.Ask)
    }
  }

  return {
    fix,
    askedAbout,
    confirming,
    busy,
    focusTurn,
    start,
    startFromElsewhere: () => {
      if (confirming || awaitsNewPosition || !isPoorAccuracy(fix)) {
        takeTheFocus()
      }

      start()
    },
    confirm: () => {
      setAskedAbout(undefined)
      takeTheFocus()
      takeOnceCurrent(SaveStep.Confirm)
    },
    cancel: () => {
      setAskedAbout(undefined)
      takeTheFocus()
    },
  }
}

function AccuracyConfirmation({ control, askedAbout }: { control: SavePositionControl; askedAbout: PositionFix }) {
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const cardRef = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    titleRef.current?.focus()
  }, [control.focusTurn])

  useLayoutEffect(() => {
    cardRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  return (
    <section className="save-position-confirm" aria-labelledby={titleId} ref={cardRef}>
      <h2 className="save-position-confirm-title" id={titleId} tabIndex={-1} ref={titleRef}>
        {t('position.accuracy.title', { n: numberText(Math.round(askedAbout.accuracyMeters)) })}
      </h2>
      <p className="save-position-confirm-text">{t('position.accuracy.text')}</p>
      <div className="save-position-confirm-actions">
        <button type="button" className="state-action state-action-primary" onClick={control.confirm}>
          {t('position.accuracy.save')}
        </button>
        <button type="button" className="state-action" onClick={control.cancel}>
          {t('position.accuracy.cancel')}
        </button>
      </div>
    </section>
  )
}

function Shortcut({ control, focusedTurnRef }: { control: SavePositionControl; focusedTurnRef: RefObject<number> }) {
  const buttonRef = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    if (control.focusTurn !== focusedTurnRef.current) {
      focusedTurnRef.current = control.focusTurn
      buttonRef.current?.focus()
    }
  }, [control.focusTurn, focusedTurnRef])

  return (
    <button
      type="button"
      className={control.busy ? 'save-position save-position-busy' : 'save-position'}
      aria-busy={control.busy}
      ref={buttonRef}
      onClick={control.start}
    >
      <PinAddIcon size={24} />
      <span className="save-position-label">{t('position.save')}</span>
    </button>
  )
}

export function SavePositionShortcut({ control }: { control: SavePositionControl }) {
  const focusedTurnRef = useRef(control.focusTurn)

  return (
    <div className="save-position-place">
      {control.askedAbout === undefined ? (
        <Shortcut control={control} focusedTurnRef={focusedTurnRef} />
      ) : (
        <AccuracyConfirmation control={control} askedAbout={control.askedAbout} />
      )}
    </div>
  )
}
