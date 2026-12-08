import { createHash } from 'node:crypto'
import { writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { type Access, accessesFileName } from '../../src/accesses/accesses-file.ts'

export const annaToken = 'q-3J_k9Lm2Nb7Vc4Xz8Wa1Sd6Fg0Hh5Jk7Ll9Pp2OoA'
export const benToken = 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2H1g0F_e'

export function sha256Of(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export const annaAccessWithoutLabel: Access = {
  id: 1,
  fingerprint: sha256Of(annaToken),
  createdOn: '2026-12-07',
}

export const annaAccess: Access = { ...annaAccessWithoutLabel, label: 'Anna' }

export const benAccess: Access = {
  id: 2,
  label: 'Ben',
  fingerprint: sha256Of(benToken),
  createdOn: '2026-12-08',
}

export function accessesFileOf(accesses: readonly unknown[], nextId = 10): unknown {
  return { schemaVersion: 1, nextId, accesses }
}

export function replaceFile(dataDirectory: string, content: string): void {
  const path = join(dataDirectory, accessesFileName)
  writeFileSync(`${path}.tmp`, content)
  renameSync(`${path}.tmp`, path)
}

export function writeAccesses(dataDirectory: string, accesses: readonly unknown[], nextId?: number): void {
  replaceFile(dataDirectory, JSON.stringify(accessesFileOf(accesses, nextId)))
}
