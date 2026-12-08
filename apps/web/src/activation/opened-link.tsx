import { type ComponentChildren, createContext } from 'preact'
import { useCallback, useContext, useEffect, useMemo, useState } from 'preact/hooks'
import { type OpenedLink, OpenedLinkKind } from '../app/activation.ts'
import { useAnnouncer } from '../app/announcer.tsx'
import { launchedElement } from '../app/return-target.ts'
import { announce } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { RemoveIcon } from '../ui/icons.tsx'
import { useAccess } from './access-context.ts'
import { openedLinkNoteOf } from './activation-copy.ts'
import { type NoteContent, NoteLook, NoteSign, noteToneClassOf } from './activation-note.tsx'
import { useReplaceActivation } from './replace-activation.ts'

interface OpenedLinkMessage {
  note: NoteContent | undefined
  close: () => void
}

const OpenedLinkContext = createContext<OpenedLinkMessage>({ note: undefined, close: () => undefined })

export function OpenedLinkProvider({
  openedLink,
  children,
}: {
  openedLink: OpenedLink | undefined
  children: ComponentChildren
}) {
  const { send } = useAnnouncer()
  const { progress, start } = useReplaceActivation(useAccess())
  const [closed, setClosed] = useState(false)
  const tokenToCheck = openedLink?.kind === OpenedLinkKind.ToCheck ? openedLink.token : undefined
  const note = openedLink === undefined || closed ? undefined : openedLinkNoteOf(openedLink, progress)
  const look = note?.look
  const text = note?.text
  const outcome = look === NoteLook.Checking ? undefined : text

  useEffect(() => {
    if (tokenToCheck !== undefined) {
      start(tokenToCheck)
    }
  }, [tokenToCheck, start])

  useEffect(() => {
    if (outcome !== undefined) {
      send(announce(outcome))
    }
  }, [outcome, send])

  const close = useCallback(() => {
    setClosed(true)
  }, [])
  const message = useMemo<OpenedLinkMessage>(
    () => ({ note: look === undefined || text === undefined ? undefined : { look, text }, close }),
    [look, text, close],
  )

  return <OpenedLinkContext.Provider value={message}>{children}</OpenedLinkContext.Provider>
}

export function useOpenedLinkNote(): NoteContent | undefined {
  return useContext(OpenedLinkContext).note
}

export function OpenedLinkBand() {
  const { note, close } = useContext(OpenedLinkContext)
  const ended = note !== undefined && note.look !== NoteLook.Checking

  useEffect(() => (ended ? close : undefined), [ended, close])

  if (note === undefined) {
    return null
  }

  return (
    <div className={`status-banner opened-link-band ${noteToneClassOf(note.look)}`}>
      <NoteSign look={note.look} />
      <span className="opened-link-text">{note.text}</span>
      {ended ? (
        <button
          type="button"
          className="icon-button opened-link-close"
          aria-label={t('openedLink.close')}
          onClick={() => {
            launchedElement(document.body)?.focus()
            close()
          }}
        >
          <RemoveIcon size={24} />
        </button>
      ) : null}
    </div>
  )
}
