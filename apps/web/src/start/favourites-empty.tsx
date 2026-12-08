import { type ReturnTarget, ReturnTargetKind } from '../app/use-screen-history.ts'
import { t } from '../i18n/t.ts'
import { StateIcon, type StateMessage, StateTone } from '../states/state-copy.ts'
import { StateCard } from '../states/state-message.tsx'

function favouritesEmptyMessage(): StateMessage {
  return {
    title: t('favourites.empty.title'),
    text: t('favourites.empty.text'),
    icon: StateIcon.Star,
    tone: StateTone.Quiet,
  }
}

export function FavouritesEmptyCard({ onSearch }: { onSearch?: (returnTo: ReturnTarget) => void }) {
  return (
    <StateCard
      message={favouritesEmptyMessage()}
      titledByHeader
      actions={
        onSearch === undefined
          ? []
          : [
              {
                label: t('search.placeholder'),
                primary: true,
                opensSearch: true,
                onClick: () => {
                  onSearch({ kind: ReturnTargetKind.StateSearch })
                },
              },
            ]
      }
    />
  )
}
