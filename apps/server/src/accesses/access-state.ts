import { dayKeyOf } from '../swiss-day.ts'
import type { Access } from './accesses-file.ts'

export enum AccessState {
  Active = 'Active',
  Ended = 'Ended',
}

export function accessStateOf({ endsOn }: Pick<Access, 'endsOn'>, now: number): AccessState {
  return endsOn === undefined || dayKeyOf(now) <= endsOn ? AccessState.Active : AccessState.Ended
}
