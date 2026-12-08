import { useEffect } from 'preact/hooks'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'

export interface PlaceDropNotice {
  shown: boolean
  onSeen: (() => void) | undefined
}

export const noPlaceDropNotice: PlaceDropNotice = { shown: false, onSeen: undefined }

export function placeDroppedAnnouncement(): string {
  return announce(t('place.dropped'))
}

export function usePlaceDropSeenAtTheNextTap({ shown, onSeen }: PlaceDropNotice): void {
  useEffect(() => {
    if (!shown || onSeen === undefined) {
      return
    }

    document.addEventListener('click', onSeen, { capture: true, once: true })

    return () => {
      document.removeEventListener('click', onSeen, { capture: true })
    }
  }, [shown, onSeen])
}
