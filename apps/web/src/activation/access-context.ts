import { createContext } from 'preact'
import { useContext } from 'preact/hooks'
import { AccessCheck } from '../api/api-client.ts'
import { type Access, AccessWrite } from './access.ts'

const noAccess: Access = {
  token: () => undefined,
  activate: () => Promise.resolve(),
  startAttempt: () => new AbortController(),
  catchUp: () => Promise.resolve(),
  replace: () => Promise.resolve(AccessWrite.NotKept),
  askAgain: () => undefined,
  onChange: () => () => undefined,
  check: () => Promise.resolve(AccessCheck.Unreachable),
}

const AccessContext = createContext<Access>(noAccess)

export const AccessProvider = AccessContext.Provider

export function useAccess(): Access {
  return useContext(AccessContext)
}
