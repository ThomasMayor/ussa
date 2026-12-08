import { defaultClientStore, favouriteOf, TransportMode } from '@nearby-departures/core'
import { t } from '../src/i18n/t.ts'
import {
  acceptTheToken,
  activateControl,
  activateWith,
  activationField,
  activationLinkOf,
  answerAccessChecks,
  copyInThePage,
  keptSentence,
  newAccessToken,
  openedLinkBand,
  openReplace,
  openReplaceFromTheBoard,
  openTheActivatedAppWithALink,
  openTheRefusedBoard,
  refuseTheToken,
  replaceField,
  replaceNote,
  replaceWith,
  storedText,
  storedToken,
} from './activation.ts'
import { cardTitle, rows } from './announcements.ts'
import {
  accessToken,
  blockServerCalls,
  expect,
  failNearbyRequestsWithNetworkError,
  NearbyFixture,
  networkFailureAnswer,
  serveNearbyBoard,
  test,
} from './api-fixtures.ts'
import { recordRequests } from './requests.ts'
import { seedClientStore } from './store.ts'
import { alsoOnWebkit, alsoOnWebkitTurned } from './webkit-tags.ts'

const newerAccessToken = 'e2e-newer-token-0123456789abcdefghijkl'
const plainpalais = favouriteOf({
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  modes: [TransportMode.Tram],
})

test.describe('006 the activation inside the app (US1, FR-001 to FR-006)', { tag: alsoOnWebkit }, () => {
  const accepted: readonly { what: string; textOf: (link: string) => string }[] = [
    { what: 'the link (AS-1)', textOf: (link) => link },
    { what: 'the token alone, with spaces around it (AS-2)', textOf: () => `  ${newAccessToken}  ` },
    { what: 'a sentence around the link', textOf: (link) => `Voici ton lien : « ${link} ». À demain !` },
    { what: 'a title fused to the link by the line break the field removes', textOf: (link) => `Ton accès\n${link}` },
  ]

  for (const { what, textOf } of accepted) {
    test(`pasting ${what} activates the app, and the board follows`, { tag: alsoOnWebkitTurned }, async ({ page }) => {
      const requests = await serveNearbyBoard(page, NearbyFixture.BelAir)
      const recorded = recordRequests(page)
      await page.goto('/')
      const text = textOf(await activationLinkOf(page, newAccessToken))

      await copyInThePage(page, text)
      await activationField(page).tap()
      await page.keyboard.press('Control+V')
      await expect(activationField(page)).not.toHaveValue('')
      await activateControl(page).tap()

      await expect(rows(page).first()).toBeVisible()
      await expect(activationField(page)).toHaveCount(0)
      expect(requests.map(({ authorization }) => authorization)).toEqual([`Bearer ${newAccessToken}`])
      expect(recorded.filter(({ url }) => url.includes('/v1/access'))).toEqual([])
      expect(recorded.filter(({ url }) => url.includes(newAccessToken))).toEqual([])
      expect(await storedToken(page)).toBe(newAccessToken)
      expect(page.url()).not.toContain(newAccessToken)

      await page.goBack()
      await expect(page.getByRole('heading', { level: 1, name: t('start.title') })).toBeVisible()
      expect(page.url()).not.toContain(newAccessToken)
    })
  }

  const refused: readonly { text: string; refusal: string }[] = [
    { text: '', refusal: t('activation.refusal.empty') },
    { text: `https://example.ch/#token=${newAccessToken}`, refusal: t('activation.refusal.otherSite') },
    { text: `localhost:4317/#token=${newAccessToken}`, refusal: t('activation.refusal.notHttps') },
    { text: 'http://localhost:4317/', refusal: t('activation.refusal.noToken') },
    { text: 'https://example.ch https://example.com', refusal: t('activation.refusal.severalLinks') },
    { text: 'bonjour', refusal: t('activation.refusal.notAToken') },
  ]

  test('each text that is not accepted is refused in plain words, nothing stored, sent or written in the address (AS-3)', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    const recorded = recordRequests(page)
    await page.goto('/')
    await expect(activationField(page)).toBeVisible()
    const before = await page.evaluate(() => ({ href: window.location.href, length: window.history.length }))
    const stored = await storedText(page)

    for (const { text, refusal } of refused) {
      await activateWith(page, text)
      await expect(page.getByRole('alert')).toHaveText(refusal)
      await expect(activationField(page)).toHaveAccessibleDescription(`${refusal} ${t('activation.field.hint')}`)
      await expect(cardTitle(page)).toHaveText(t('state.notActivated.title'))
    }

    expect(await page.evaluate(() => ({ href: window.location.href, length: window.history.length }))).toEqual(before)
    expect(await storedText(page)).toBe(stored)
    expect(recorded.filter(({ url }) => url.includes('/v1/'))).toEqual([])
  })

  test('the field is named, described, reached by the keyboard and confirmed by Enter, without suggestions or corrections (AS-6)', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await page.goto('/')
    const field = activationField(page)
    await expect(field).toHaveAccessibleDescription(t('activation.field.hint'))
    await expect(field).toHaveAttribute('autocomplete', 'off')
    expect(
      await field.evaluate((element) =>
        element instanceof HTMLInputElement
          ? { type: element.type, spellcheck: element.spellcheck, form: element.form }
          : undefined,
      ),
    ).toEqual({ type: 'text', spellcheck: false, form: null })

    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(field).toBeFocused()
    await page.keyboard.insertText(newAccessToken)
    await page.keyboard.press('Enter')

    await expect(rows(page).first()).toBeVisible()
  })

  test('pasting without network keeps the token, and the offline state follows', async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await failNearbyRequestsWithNetworkError(page)
    await page.goto('/')

    await activateWith(page, newAccessToken)

    await expect(cardTitle(page)).toHaveText(t('state.serverUnreachable.title'))
    expect(await storedToken(page)).toBe(newAccessToken)
  })

  test('the link put in the address of the page already shown activates the app and leaves the address', async ({
    page,
  }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
    await page.goto('/')
    await expect(activationField(page)).toBeVisible()

    await page.evaluate((token) => {
      window.location.hash = `token=${token}`
    }, newAccessToken)

    await expect(rows(page).first()).toBeVisible()
    expect(page.url()).not.toContain(newAccessToken)
  })

  test('the help on how to copy the link opens and closes', async ({ page }) => {
    await page.goto('/')
    const toggle = page.getByRole('button', { name: t('activation.help.title') })
    await expect(page.getByRole('listitem')).toHaveCount(0)

    await toggle.tap()
    await expect(page.getByRole('listitem')).toHaveCount(3)

    await toggle.tap()
    await expect(page.getByRole('listitem')).toHaveCount(0)
  })

  test('the app refused by the server says so, keeps the rest, and the field brings the board back (AS-5)', async ({
    page,
  }) => {
    await seedClientStore(page, { ...defaultClientStore(), favourites: [plainpalais] })
    await openTheRefusedBoard(page)
    expect(await storedText(page)).toContain(plainpalais.id)

    await activateWith(page, await activationLinkOf(page, newAccessToken))

    await expect(rows(page).first()).toBeVisible()
    expect(await storedToken(page)).toBe(newAccessToken)
    expect(await storedText(page)).toContain(plainpalais.id)
  })
})

test.describe('006 « Remplacer mon activation » (FR-006a)', { tag: alsoOnWebkit }, () => {
  test('the new token replaces the old one once the server accepted it, everything else kept (AS-7, AS-9)', async ({
    page,
  }) => {
    await seedClientStore(page, { ...defaultClientStore(), favourites: [plainpalais], mapShown: false })
    const checks = await answerAccessChecks(page, acceptTheToken)
    await openReplace(page)
    expect(await page.content()).not.toContain(accessToken)

    await replaceWith(page, await activationLinkOf(page, newAccessToken))

    await expect(replaceNote(page)).toHaveText(t('replace.done'))
    await expect(replaceNote(page)).toBeFocused()
    expect(checks.tokens).toEqual([`Bearer ${newAccessToken}`])
    expect(await storedToken(page)).toBe(newAccessToken)
    expect(await storedText(page)).toContain(plainpalais.id)
    expect(page.url()).not.toContain(newAccessToken)

    await page.getByRole('button', { name: t('replace.backToSettings') }).tap()
    await expect(page.getByRole('button', { name: t('settings.activation.replace') })).toBeFocused()
  })

  const kept = [
    { what: 'refuses it', answer: refuseTheToken, refusal: t('replace.refusal.refused') },
    { what: 'cannot be reached', answer: networkFailureAnswer, refusal: t('replace.refusal.unreachable') },
  ]

  for (const { what, answer, refusal } of kept) {
    test(`the activation stays when the server ${what} (AS-8)`, async ({ page }) => {
      await answerAccessChecks(page, answer)
      await openReplace(page)
      const stored = await storedText(page)

      await replaceWith(page, newAccessToken)

      await expect(replaceNote(page)).toHaveText(`${refusal} ${keptSentence()}`)
      await expect(replaceNote(page)).toBeFocused()
      await expect(replaceField(page)).toHaveValue('')
      expect(await storedText(page)).toBe(stored)
      expect(await storedToken(page)).toBe(accessToken)
    })
  }

  test('a slow check is cancelled, and its late answer changes nothing (AS-8)', async ({ page }) => {
    let answerLate: () => void = () => undefined
    const late = new Promise<void>((resolve) => {
      answerLate = resolve
    })
    await answerAccessChecks(page, async (route) => {
      await late
      await acceptTheToken(route).catch(() => undefined)
    })
    await openReplace(page)
    await replaceWith(page, newAccessToken)
    await expect(replaceNote(page)).toHaveText(t('replace.checking'))
    await expect(replaceField(page)).toHaveCount(0)

    await page.getByRole('button', { name: t('replace.cancel') }).tap()
    answerLate()

    await expect(replaceNote(page)).toHaveText(`${t('replace.refusal.cancelled')} ${keptSentence()}`)
    await expect(replaceField(page)).toBeVisible()
    expect(await storedToken(page)).toBe(accessToken)
  })

  for (const { what, tokenElsewhere, said } of [
    {
      what: 'a newer token: the late answer never takes its place',
      tokenElsewhere: newerAccessToken,
      said: `${t('replace.refusal.cancelled')} ${keptSentence()}`,
    },
    { what: 'the same token: nothing is cancelled', tokenElsewhere: newAccessToken, said: t('replace.done') },
  ]) {
    test(`another tab keeps ${what}`, async ({ page, context }) => {
      const { promise: held, resolve: release } = Promise.withResolvers<undefined>()
      const { tokens } = await answerAccessChecks(page, async (route) => {
        await held
        await acceptTheToken(route).catch(() => undefined)
      })
      await openReplace(page)
      const other = await context.newPage()
      await blockServerCalls(other)
      await serveNearbyBoard(other, NearbyFixture.BelAir)
      await answerAccessChecks(other, acceptTheToken)
      await other.goto('/')
      await openReplaceFromTheBoard(other)

      await replaceWith(page, newAccessToken)
      await expect.poll(() => tokens).toEqual([`Bearer ${newAccessToken}`])
      await replaceWith(other, tokenElsewhere)
      await expect(replaceNote(other)).toHaveText(t('replace.done'))

      release(undefined)
      await expect(replaceNote(page)).toHaveText(said)
      await expect(replaceNote(other)).toHaveText(t('replace.done'))
      expect(await storedToken(page)).toBe(tokenElsewhere)
      expect(await storedToken(other)).toBe(tokenElsewhere)
    })
  }

  test('a text that is not accepted is never sent, and the activation stays', async ({ page }) => {
    const checks = await answerAccessChecks(page, acceptTheToken)
    await openReplace(page)

    await replaceWith(page, 'bonjour')

    await expect(page.getByRole('alert')).toHaveText(`${t('activation.refusal.notAToken')} ${keptSentence()}`)
    expect(checks.tokens).toEqual([])
    expect(await storedToken(page)).toBe(accessToken)
  })
})

test.describe('006 an activation link opened in an activated app (FR-006b)', { tag: alsoOnWebkit }, () => {
  test.beforeEach(async ({ page }) => {
    await serveNearbyBoard(page, NearbyFixture.BelAir)
  })

  test('a refused link keeps the activation and says so under the header, until the rider closes the message', async ({
    page,
  }) => {
    const checks = await answerAccessChecks(page, refuseTheToken)
    await openTheActivatedAppWithALink(page, newAccessToken)

    await expect(openedLinkBand(page)).toHaveText(`${t('openedLink.refused')} ${keptSentence()}`)
    await expect(rows(page).first()).toBeVisible()
    expect(checks.tokens).toEqual([`Bearer ${newAccessToken}`])
    expect(await storedToken(page)).toBe(accessToken)
    expect(page.url()).not.toContain(newAccessToken)

    await page.getByRole('button', { name: t('openedLink.close') }).tap()
    await expect(openedLinkBand(page)).toHaveCount(0)
    await expect(rows(page).first()).toBeVisible()
  })

  test('an accepted link takes the place of the activation', async ({ page }) => {
    await answerAccessChecks(page, acceptTheToken)
    await openTheActivatedAppWithALink(page, newAccessToken)

    await expect(openedLinkBand(page)).toHaveText(t('replace.done'))
    expect(await storedToken(page)).toBe(newAccessToken)
  })

  test('a link that cannot be checked, then a malformed one, keep the activation', async ({ page }) => {
    const checks = await answerAccessChecks(page, networkFailureAnswer)
    await openTheActivatedAppWithALink(page, newAccessToken)
    await expect(openedLinkBand(page)).toHaveText(
      `${t('openedLink.unchecked')} ${keptSentence()} ${t('openedLink.again')}`,
    )

    await openTheActivatedAppWithALink(page, 'court')
    await expect(openedLinkBand(page)).toHaveText(`${t('openedLink.malformed')} ${keptSentence()}`)
    expect(page.url()).not.toContain('court')
    expect(checks.tokens).toHaveLength(1)
    expect(await storedToken(page)).toBe(accessToken)
  })

  test('the link of the activation in use opens the app as usual: nothing asked, nothing said', async ({ page }) => {
    const checks = await answerAccessChecks(page, acceptTheToken)
    await openTheActivatedAppWithALink(page, accessToken)

    await expect(rows(page).first()).toBeVisible()
    await expect(openedLinkBand(page)).toHaveCount(0)
    expect(checks.tokens).toEqual([])
  })

  test('a link opened in the page already shown is read too, and leaves the address', async ({ page }) => {
    await answerAccessChecks(page, acceptTheToken)
    await openTheActivatedAppWithALink(page, accessToken)
    await expect(rows(page).first()).toBeVisible()

    await page.evaluate((token) => {
      window.location.hash = `token=${token}`
    }, newAccessToken)

    await expect(openedLinkBand(page)).toHaveText(t('replace.done'))
    await expect(rows(page).first()).toBeVisible()
    expect(page.url()).not.toContain(newAccessToken)
    expect(await storedToken(page)).toBe(newAccessToken)
  })
})
