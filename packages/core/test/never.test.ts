import { describe, expect, it } from 'vitest'
import { never } from '../src/never.ts'

describe('never', () => {
  it('throws with the value the types ruled out, so that a gap fails loudly at run time', () => {
    expect(() => {
      Reflect.apply(never, undefined, [{ kind: 'Unknown' }])
    }).toThrow('Unexpected value: {"kind":"Unknown"}')
  })
})
