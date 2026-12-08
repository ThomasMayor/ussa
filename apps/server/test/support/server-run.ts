import { type AccessListSource, AccessListState } from '../../src/accesses/accesses-file.ts'

const noAccesses: AccessListSource = { current: () => ({ state: AccessListState.Absent }) }

export const fixedServerRun = {
  version: '0.4.0',
  startedAt: new Date('2026-12-10T07:15:02.000Z'),
  accesses: noAccesses,
}
