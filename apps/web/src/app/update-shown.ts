import { createContext } from 'preact'
import { useContext } from 'preact/hooks'

const UpdateShownContext = createContext(false)

export const UpdateShownProvider = UpdateShownContext.Provider

export function useUpdateShown(): boolean {
  return useContext(UpdateShownContext)
}
