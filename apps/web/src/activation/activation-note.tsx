import { never } from '@nearby-departures/core'
import { useLayoutEffect, useRef } from 'preact/hooks'
import { useAnnouncer } from '../app/announcer.tsx'
import { announce } from '../i18n/announce.ts'
import { useMenuOpen } from '../menu/app-menu.tsx'
import { CheckIcon, InfoIcon, WarnIcon } from '../ui/icons.tsx'

export enum NoteLook {
  NotAccepted = 'NotAccepted',
  Failed = 'Failed',
  Cancelled = 'Cancelled',
  Checking = 'Checking',
  Done = 'Done',
}

export interface NoteContent {
  look: NoteLook
  title?: string
  text: string
}

export function noteToneClassOf(look: NoteLook): string {
  switch (look) {
    case NoteLook.NotAccepted:
      return 'status-banner-sand'
    case NoteLook.Failed:
      return 'status-banner-warn'
    case NoteLook.Cancelled:
    case NoteLook.Checking:
    case NoteLook.Done:
      return 'status-banner-quiet'
    default:
      return never(look)
  }
}

export function NoteSign({ look }: { look: NoteLook }) {
  switch (look) {
    case NoteLook.NotAccepted:
    case NoteLook.Cancelled:
      return <InfoIcon size={20} />
    case NoteLook.Failed:
      return <WarnIcon size={20} />
    case NoteLook.Checking:
      return <span className="activation-ring" aria-hidden="true" />
    case NoteLook.Done:
      return <CheckIcon size={20} />
    default:
      return never(look)
  }
}

export function AlertNote({ id, look, text }: Omit<NoteContent, 'title'> & { id: string }) {
  const noteRef = useRef<HTMLParagraphElement>(null)

  useLayoutEffect(() => {
    noteRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  return (
    <p className={`activation-note ${noteToneClassOf(look)}`} id={id} ref={noteRef} role="alert">
      <NoteSign look={look} />
      <span className="activation-note-text">{text}</span>
    </p>
  )
}

export function FocusedNote({ look, title, text }: NoteContent) {
  const noteRef = useRef<HTMLParagraphElement>(null)
  const { send } = useAnnouncer()
  const arrivedUnderTheMenu = useRef(useMenuOpen())

  useLayoutEffect(() => {
    if (arrivedUnderTheMenu.current) {
      send(announce(text))
    } else {
      noteRef.current?.focus()
    }
  }, [send, text])

  return (
    <p className={`activation-note ${noteToneClassOf(look)}`} ref={noteRef} tabIndex={-1}>
      <NoteSign look={look} />
      <span className="activation-note-text">
        {title === undefined ? null : <strong className="activation-note-title">{title}</strong>}
        {text}
      </span>
    </p>
  )
}
