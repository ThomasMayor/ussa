import { never } from '@nearby-departures/core'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { movesWithoutMotion } from '../map/map-panel.tsx'
import { ComponentMark, componentMarkOf } from '../ui/dom-marks.ts'
import { useAnnouncer } from './announcer.tsx'

enum BandPhase {
  Away = 'Away',
  Shown = 'Shown',
  Leaving = 'Leaving',
}

function bandPhaseOf(shown: boolean, present: boolean): BandPhase {
  if (shown) {
    return BandPhase.Shown
  }

  return present ? BandPhase.Leaving : BandPhase.Away
}

function bandClassOf(phase: BandPhase.Shown | BandPhase.Leaving): string {
  switch (phase) {
    case BandPhase.Shown:
      return 'update-message'
    case BandPhase.Leaving:
      return 'update-message update-message-leaving'
    default:
      return never(phase)
  }
}

export function UpdateMessage({ shown }: { shown: boolean }) {
  const [present, setPresent] = useState(shown)
  const bandRef = useRef<HTMLDivElement>(null)
  const { send } = useAnnouncer()
  const phase = bandPhaseOf(shown, present)

  useEffect(() => {
    if (shown) {
      setPresent(true)
      send(announce(t('announce.updating')))
    }
  }, [shown, send])

  useLayoutEffect(() => {
    const band = bandRef.current

    if (phase !== BandPhase.Leaving) {
      return undefined
    }

    const forgetTheBand = () => {
      setPresent(false)
    }

    if (band === null || movesWithoutMotion()) {
      forgetTheBand()
      return undefined
    }

    band.addEventListener('animationend', forgetTheBand)

    return () => {
      band.removeEventListener('animationend', forgetTheBand)
    }
  }, [phase])

  if (phase === BandPhase.Away) {
    return null
  }

  return (
    <div
      className={bandClassOf(phase)}
      aria-hidden="true"
      ref={bandRef}
      {...componentMarkOf(ComponentMark.UpdateMessage)}
    >
      <UpdateBandParts />
    </div>
  )
}

function UpdateBandParts() {
  return (
    <>
      <span className="update-message-sign" />
      <span className="update-message-text">{t('update.message')}</span>
    </>
  )
}

export function UpdateBandStill() {
  return (
    <div className={bandClassOf(BandPhase.Shown)}>
      <UpdateBandParts />
    </div>
  )
}
