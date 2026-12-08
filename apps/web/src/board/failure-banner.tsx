import { never } from '@nearby-departures/core'
import { t } from '../i18n/t.ts'
import { type Banner, BannerTone, loadingBanner } from '../states/status-banner.ts'
import { RefreshIcon, StateIconImage } from '../ui/icons.tsx'

function bannerClass(tone: BannerTone): string {
  switch (tone) {
    case BannerTone.Quiet:
      return 'status-banner status-banner-quiet'
    case BannerTone.Sand:
      return 'status-banner status-banner-sand'
    case BannerTone.Warn:
      return 'status-banner status-banner-warn'
    default:
      return never(tone)
  }
}

interface FailureBannerProps {
  banner: Banner
  busy: boolean
  onRetry: () => void
}

function RetryBanner({ banner, busy, onRetry }: FailureBannerProps) {
  const shown = busy ? loadingBanner() : banner

  return (
    <button
      type="button"
      className={`${bannerClass(shown.tone)} status-banner-retry`}
      aria-label={busy ? undefined : t('board.banner.retry', { banner: banner.text })}
      aria-disabled={busy ? 'true' : undefined}
      onClick={busy ? undefined : onRetry}
    >
      <StateIconImage icon={shown.icon} size={20} className="status-banner-icon" />
      <span className="status-banner-text">{shown.text}</span>
      <RefreshIcon size={20} className="status-banner-icon" />
    </button>
  )
}

export function FailureBanner({ banner, busy, onRetry }: FailureBannerProps) {
  if (banner.retries) {
    return <RetryBanner banner={banner} busy={busy} onRetry={onRetry} />
  }

  return (
    <div className={bannerClass(banner.tone)} aria-hidden="true">
      <StateIconImage icon={banner.icon} size={20} className="status-banner-icon" />
      <span className="status-banner-text">{banner.text}</span>
    </div>
  )
}
