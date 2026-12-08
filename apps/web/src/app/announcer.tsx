import { type ComponentChildren, createContext } from 'preact'
import { useContext, useMemo, useState } from 'preact/hooks'

export interface Announcer {
  send: (message: string) => void
}

interface Sent {
  message: string
  count: number
}

const repeatMark = '\u00A0'

const AnnouncerContext = createContext<Announcer>({ send: () => undefined })

function regionText({ message, count }: Sent): string {
  return count % 2 === 1 ? message + repeatMark : message
}

export function AnnouncerProvider({ children }: { children: ComponentChildren }) {
  const [sent, setSent] = useState<Sent>({ message: '', count: 0 })
  const announcer = useMemo<Announcer>(
    () => ({
      send: (message) => {
        if (message === '') {
          return
        }

        requestAnimationFrame(() => {
          setSent(({ count }) => ({ message, count: count + 1 }))
        })
      },
    }),
    [],
  )

  return (
    <AnnouncerContext.Provider value={announcer}>
      {children}
      <p className="visually-hidden" role="status">
        {regionText(sent)}
      </p>
    </AnnouncerContext.Provider>
  )
}

export function useAnnouncer(): Announcer {
  return useContext(AnnouncerContext)
}
