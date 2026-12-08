import { act } from '@testing-library/preact'
import { vi } from 'vitest'

export async function nextFrame(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      requestAnimationFrame(resolve)
    })
  })
}

export async function advanceFrame(): Promise<void> {
  await act(() => {
    vi.advanceTimersToNextFrame()
  })
}
