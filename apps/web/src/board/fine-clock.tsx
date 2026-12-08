import { type ComponentChildren, createContext } from 'preact'
import { useContext } from 'preact/hooks'
import { useNow } from './use-now.ts'

const fineTickMilliseconds = 1000

const FineNow = createContext<number | undefined>(undefined)

export function FineClock({ children }: { children: ComponentChildren }) {
  const now = useNow(undefined, fineTickMilliseconds)
  return <FineNow.Provider value={now}>{children}</FineNow.Provider>
}

export function WithoutFineClock({ children }: { children: ComponentChildren }) {
  return <FineNow.Provider value={undefined}>{children}</FineNow.Provider>
}

export function useFineNow(boardNow: number): number {
  const fineNow = useContext(FineNow)
  return fineNow === undefined ? boardNow : Math.max(fineNow, boardNow)
}
