import { type ComponentChildren, createContext } from 'preact'
import { useContext, useEffect, useMemo, useState } from 'preact/hooks'
import { MessageStrip, type MessageTone } from './message-strip.tsx'

export interface ScreenMessage {
  text: string
  subject: string
  tone?: MessageTone
  underPlaceBand?: boolean
}

interface ScreenMessages {
  message: ScreenMessage | undefined
  show: (message: ScreenMessage) => void
}

const ScreenMessageContext = createContext<ScreenMessages>({ message: undefined, show: () => undefined })

export function ScreenMessageProvider({ screenKey, children }: { screenKey: string; children: ComponentChildren }) {
  const [message, setMessage] = useState<ScreenMessage | undefined>(undefined)

  useEffect(() => {
    setMessage(undefined)
  }, [screenKey])

  useEffect(() => {
    if (message === undefined) {
      return
    }

    const clear = () => {
      setMessage(undefined)
    }

    document.addEventListener('click', clear, { capture: true, once: true })
    return () => {
      document.removeEventListener('click', clear, { capture: true })
    }
  }, [message])

  const messages = useMemo<ScreenMessages>(() => ({ message, show: setMessage }), [message])

  return <ScreenMessageContext.Provider value={messages}>{children}</ScreenMessageContext.Provider>
}

export function useScreenMessages(): ScreenMessages {
  return useContext(ScreenMessageContext)
}

export function ScreenMessageStrip({ underPlaceBand = false }: { underPlaceBand?: boolean }) {
  const { message } = useScreenMessages()

  if (message === undefined || (message.underPlaceBand === true) !== underPlaceBand) {
    return null
  }

  return message.tone === undefined ? (
    <MessageStrip text={message.text} />
  ) : (
    <MessageStrip text={message.text} tone={message.tone} />
  )
}
