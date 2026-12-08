import { never } from '@nearby-departures/core'
import { CheckIcon, WarnIcon } from './icons.tsx'

export enum MessageTone {
  Warn = 'Warn',
  Quiet = 'Quiet',
}

function stripClassOf(tone: MessageTone): string {
  switch (tone) {
    case MessageTone.Warn:
      return 'message-strip'
    case MessageTone.Quiet:
      return 'message-strip message-strip-quiet'
    default:
      return never(tone)
  }
}

function StripIcon({ tone }: { tone: MessageTone }) {
  switch (tone) {
    case MessageTone.Warn:
      return <WarnIcon size={20} />
    case MessageTone.Quiet:
      return <CheckIcon size={20} />
    default:
      return never(tone)
  }
}

export function MessageStrip({ text, tone = MessageTone.Warn }: { text: string; tone?: MessageTone }) {
  return (
    <div className={stripClassOf(tone)}>
      <StripIcon tone={tone} />
      <span className="message-strip-text">{text}</span>
    </div>
  )
}
