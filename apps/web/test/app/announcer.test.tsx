import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { useRef } from 'preact/hooks'
import { afterEach, describe, expect, it } from 'vitest'
import { AnnouncerProvider, useAnnouncer } from '../../src/app/announcer.tsx'
import { t } from '../../src/i18n/t.ts'
import { nextFrame } from '../support/frames.ts'

const headingText = t('board.departures')
const sendText = t('state.action.retry')

afterEach(cleanup)

function region(): HTMLElement {
  return screen.getByRole('status')
}

function Sender({ message }: { message: string }) {
  const { send } = useAnnouncer()
  const target = useRef<HTMLHeadingElement>(null)

  return (
    <>
      <h1 tabIndex={-1} ref={target}>
        {headingText}
      </h1>
      <button
        type="button"
        onClick={() => {
          target.current?.focus()
          send(message)
        }}
      >
        {sendText}
      </button>
    </>
  )
}

function Other() {
  return <p>{t('attribution')}</p>
}

describe('AnnouncerProvider: the one status region (Round 3, Focus and announcements)', () => {
  it('keeps one region, always mounted and never re-keyed, while the screens change and messages are sent', async () => {
    const { rerender } = render(
      <AnnouncerProvider>
        <Sender message="Hors ligne." />
      </AnnouncerProvider>,
    )
    const first = region()

    for (let send = 0; send < 2; send += 1) {
      fireEvent.click(screen.getByRole('button', { name: sendText }))
      await nextFrame()

      expect(region()).toBe(first)
    }

    rerender(
      <AnnouncerProvider>
        <Other />
      </AnnouncerProvider>,
    )

    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(region()).toBe(first)
  })

  it('changes the text of the region when the same message is sent again, so it is heard again', async () => {
    render(
      <AnnouncerProvider>
        <Sender message="Hors ligne." />
      </AnnouncerProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: sendText }))
    await nextFrame()
    const once = region().textContent

    fireEvent.click(screen.getByRole('button', { name: sendText }))
    await nextFrame()
    const twice = region().textContent

    expect(once.trim()).toBe('Hors ligne.')
    expect(twice.trim()).toBe('Hors ligne.')
    expect(twice).not.toBe(once)
  })

  it('lets the focus move first, and changes the region on the next frame', async () => {
    render(
      <AnnouncerProvider>
        <Sender message="Chargement des départs…" />
      </AnnouncerProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: sendText }))

    expect(document.activeElement).toBe(screen.getByRole('heading', { name: headingText }))
    expect(region().textContent).toBe('')

    await nextFrame()

    expect(region().textContent.trim()).toBe('Chargement des départs…')
  })

  it('sends nothing for an empty message', async () => {
    render(
      <AnnouncerProvider>
        <Sender message="" />
      </AnnouncerProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: sendText }))
    await nextFrame()

    expect(region().textContent).toBe('')
  })
})
