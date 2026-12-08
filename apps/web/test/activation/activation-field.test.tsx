import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ActivationField } from '../../src/activation/activation-field.tsx'
import { t } from '../../src/i18n/t.ts'
import { newToken, tokenInUse } from '../support/access.ts'
import { forgetScrollIntoView, watchScrollIntoView } from '../support/scroll-into-view.ts'

const link = `${window.location.origin}/#token=${newToken}`

function renderField({ refusalOf }: { refusalOf?: (refusal: string) => string } = {}) {
  const onToken = vi.fn<(token: string) => void>()
  render(
    <ActivationField
      label={t('activation.field.label')}
      action={t('activation.confirm')}
      onToken={onToken}
      outcomeNote={<p className="outcome" />}
      {...(refusalOf === undefined ? {} : { refusalOf })}
    />,
  )

  return onToken
}

function field(): HTMLInputElement {
  return screen.getByLabelText<HTMLInputElement>(t('activation.field.label'))
}

function confirm(): void {
  fireEvent.click(screen.getByRole('button', { name: t('activation.confirm') }))
}

function paste(text: string): void {
  fireEvent.input(field(), { target: { value: text } })
}

afterEach(() => {
  cleanup()
  forgetScrollIntoView()
})

describe('the activation field (006 FR-001, FR-002, FR-004)', () => {
  it.each([
    ['the link', link],
    ['the token alone, with spaces around it', `  ${newToken} `],
    ['a sentence around the link', `Voici ton lien : ${link}. À demain`],
    ['a title fused to the link', `Ton accès${link}`],
  ])('gives the token of %s and is emptied', (_what, text) => {
    const onToken = renderField()

    paste(text)
    confirm()

    expect(onToken).toHaveBeenCalledExactlyOnceWith(newToken)
    expect(field().value).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['an empty text', ' ', t('activation.refusal.empty')],
    ['a link to another address', `https://example.ch/#token=${newToken}`, t('activation.refusal.otherSite')],
    ['a link without its scheme', `${window.location.host}/#token=${newToken}`, t('activation.refusal.notHttps')],
    ['two links', `${link} ${link}`, t('activation.refusal.severalLinks')],
    ['a link without a token', `${window.location.origin}/`, t('activation.refusal.noToken')],
    ['another text', 'bonjour', t('activation.refusal.notAToken')],
  ])('refuses %s in plain words, tied to the field, and gives nothing', (_what, text, refusal) => {
    const onToken = renderField()

    paste(text)
    confirm()

    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe(refusal)
    expect(alert.classList.contains('status-banner-sand')).toBe(true)
    expect(field().getAttribute('aria-describedby')?.split(' ')).toContain(alert.id)
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(onToken).not.toHaveBeenCalled()
  })

  it('never repeats in a refusal what was pasted, nor the name of the other address', () => {
    renderField()

    paste(`https://example.ch/#token=${tokenInUse}`)
    confirm()

    expect(screen.getByRole('alert').textContent).not.toContain('example.ch')
    expect(screen.getByRole('alert').textContent).not.toContain(tokenInUse)
  })

  it('brings the refusal into view, which large text or the keyboard may hide', () => {
    const scrolled = watchScrollIntoView()
    renderField()

    confirm()

    expect(scrolled).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('says the same refusal again at a second try, as a new alert', () => {
    renderField()
    paste('bonjour')
    confirm()
    const first = screen.getByRole('alert')

    confirm()

    expect(screen.getByRole('alert')).not.toBe(first)
  })

  it('takes the refusal away as soon as the text changes', () => {
    renderField()
    paste('bonjour')
    confirm()

    paste(link)

    expect(screen.queryByRole('alert')).toBeNull()
    expect(field().getAttribute('aria-invalid')).toBe('false')
  })

  it('confirms with the Enter key, and no other, without any form to submit (research R6)', () => {
    const onToken = renderField()
    paste(link)

    fireEvent.keyDown(field(), { key: 'a' })
    expect(onToken).not.toHaveBeenCalled()

    fireEvent.keyDown(field(), { key: 'Enter' })
    expect(onToken).toHaveBeenCalledExactlyOnceWith(newToken)
    expect(field().closest('form')).toBeNull()
  })

  it('keeps the text away from suggestions, corrections and saved forms (FR-004, research R6)', () => {
    renderField()

    expect(field().type).toBe('text')
    expect(field().name).toBe('')
    expect(Object.fromEntries([...field().attributes].map(({ name, value }) => [name, value]))).toMatchObject({
      autocomplete: 'off',
      autocorrect: 'off',
      autocapitalize: 'none',
      enterkeyhint: 'go',
    })
  })

  it('ends a refusal with the words its screen adds', () => {
    renderField({ refusalOf: (refusal) => `${refusal} Rien ne change.` })

    confirm()

    expect(screen.getByRole('alert').textContent).toBe(`${t('activation.refusal.empty')} Rien ne change.`)
  })

  it('shows the outcome of the last try until the field is used again', () => {
    renderField()
    expect(document.querySelector('.outcome')).not.toBeNull()

    paste('b')
    expect(document.querySelector('.outcome')).toBeNull()

    confirm()
    paste('')
    expect(document.querySelector('.outcome')).toBeNull()
  })

  it('folds the three steps that explain how to copy the link, the last one naming the action', () => {
    renderField()
    const toggle = screen.getByRole('button', { name: t('activation.help.title') })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryAllByRole('listitem')).toEqual([])

    fireEvent.click(toggle)

    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getAllByRole('listitem').map((step) => step.textContent)).toEqual([
      t('activation.help.copy'),
      t('activation.help.paste', { app: t('app.name') }),
      t('activation.help.confirm', { action: t('activation.confirm') }),
    ])
  })
})
