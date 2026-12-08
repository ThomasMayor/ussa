import { createHash } from 'node:crypto'

export function tokenDigest(token: string): Buffer {
  return createHash('sha256').update(token).digest()
}
