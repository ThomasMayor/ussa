import type { Departure } from '@nearby-departures/core'
import { platformLabel } from './departure-time.tsx'

export function PlatformSign({ departure }: { departure: Departure | undefined }) {
  const label = platformLabel(departure)

  return label === undefined ? null : <span className="platform-sign">{label}</span>
}
