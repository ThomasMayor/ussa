import { describe, expect, it } from 'vitest'
import {
  ActivationTextOutcome,
  decodedAccessToken,
  fragmentTokenText,
  readActivationText,
} from '../src/activation-text.ts'

const pageOrigin = 'https://ussa.ch'
const localOrigin = 'http://localhost:5173'
const base64Token = 'q+3J/k9Lm2Nb7Vc4Xz8Wa1Sd6Fg0Hh5Jk7Ll9Pp2OoA='
const base64urlToken = 'q-3J_k9Lm2Nb7Vc4Xz8Wa1Sd6Fg0Hh5Jk7Ll9Pp2OoA'
const link = `${pageOrigin}/#token=${base64urlToken}`

function tokenRead(text: string, origin = pageOrigin) {
  return readActivationText(text, origin)
}

describe('reading a pasted or scanned text (006 FR-002, contracts/activation-text.md)', () => {
  it.each([
    ['the bare link', link],
    ['a sentence around it', `Bonjour, ouvre ${link} sur ton téléphone`],
    ['a sentence that ends with it', `Voici ton lien : ${link}.`],
    ['a title fused to it, the line break removed by the field', `Activer ussa${link}`],
    ['French quotes', `« ${link} »`],
    ['French quotes without spaces', `«${link}»`],
    ['straight quotes', `"${link}"`],
    ['curly quotes', `“${link}”`],
    ['low and high quotes', `„${link}“`],
    ['single curly quotes', `‘${link}’`],
    ['single angle quotes', `‹${link}›`],
    ['brackets', `(voir ${link})`],
    ['angle brackets', `<${link}>`],
    ['several closing marks', `(${link}).!?`],
    ['line breaks around it', `\n${link}\r\n`],
    ['a host and a scheme in capitals', `HTTPS://USSA.CH/#token=${base64urlToken}`],
    ['the default port written out', `https://ussa.ch:443/#token=${base64urlToken}`],
    ['another part in the fragment', `${pageOrigin}/#from=mail&token=${base64urlToken}`],
  ])('takes the token of a link: %s', (_case, text) => {
    expect(tokenRead(text)).toEqual({ outcome: ActivationTextOutcome.Link, token: base64urlToken })
  })

  it.each([base64Token, encodeURIComponent(base64Token)])(
    "takes today's base64 token of a link, raw or encoded, as 001 does: %s",
    (written) => {
      expect(tokenRead(`${pageOrigin}/#token=${written}`)).toEqual({
        outcome: ActivationTextOutcome.Link,
        token: base64Token,
      })
    },
  )

  it.each([base64Token, base64urlToken, 'a'.repeat(32), 'a'.repeat(256)])('takes a token alone: %s', (token) => {
    expect(tokenRead(token)).toEqual({ outcome: ActivationTextOutcome.Token, token })
    expect(tokenRead(` \n${token}\r\n\t`)).toEqual({ outcome: ActivationTextOutcome.Token, token })
  })

  it.each([
    ['two links of the app', `${link} ${link}`],
    ['two links without a space', `${link}${link}`],
    ['a link of the app and one of another site', `${link} https://example.ch/`],
    ["a link of the app inside another site's", `https://example.ch/?next=${link}`],
  ])('refuses several links: %s', (_case, text) => {
    expect(tokenRead(text)).toEqual({ outcome: ActivationTextOutcome.SeveralLinks })
  })

  it.each([
    ["another of the app's names", `https://ussa.app/#token=${base64urlToken}`],
    ['a sub-domain', `https://www.ussa.ch/#token=${base64urlToken}`],
    ['another site', `https://example.ch/#token=${base64urlToken}`],
    ['a site whose name starts with the app host', `https://ussa.ch.example.ch/#token=${base64urlToken}`],
    ['the app host before an @', `https://ussa.ch@example.ch/#token=${base64urlToken}`],
    ['another port', `https://ussa.ch:8443/#token=${base64urlToken}`],
  ])('refuses a link to another site: %s', (_case, text) => {
    expect(tokenRead(text)).toEqual({ outcome: ActivationTextOutcome.OtherSite })
  })

  it.each([
    ['no fragment', `${pageOrigin}/`],
    ['a token in the query string', `${pageOrigin}/?token=${base64urlToken}`],
    ['an empty token', `${pageOrigin}/#token=`],
    ['a token too short', `${pageOrigin}/#token=${'a'.repeat(31)}`],
    ['a token too long', `${pageOrigin}/#token=${'a'.repeat(257)}`],
    ['a character outside the alphabet', `${pageOrigin}/#token=${base64urlToken}~`],
    ['an encoding that cannot be read', `${pageOrigin}/#token=%E0%A4%A`],
  ])('refuses a link of the app without a valid token: %s', (_case, text) => {
    expect(tokenRead(text)).toEqual({ outcome: ActivationTextOutcome.NoToken })
  })

  it.each([
    ['a link without its scheme', `ussa.ch/#token=${base64urlToken}`],
    ['the same in capitals, in a sentence', `Ouvre USSA.CH/#token=${base64urlToken}`],
    ['an http link of the app', `http://ussa.ch/#token=${base64urlToken}`],
    ['an http link to localhost', `http://localhost:5173/#token=${base64urlToken}`],
  ])('asks for the whole https link: %s', (_case, text) => {
    expect(tokenRead(text)).toEqual({ outcome: ActivationTextOutcome.NotHttps })
  })

  it.each([
    ['an empty text', ''],
    ['spaces only', ' \n '],
    ['31 characters', 'a'.repeat(31)],
    ['257 characters', 'a'.repeat(257)],
    ['a character outside the alphabet', `${base64urlToken}~`],
    ['a token cut by a space', `${base64urlToken.slice(0, 20)} ${base64urlToken.slice(20)}`],
    ['a sentence', 'Bonjour, voici le lien que tu attendais'],
    ['a scheme without an address', 'https://'],
  ])('refuses a text that is no token: %s', (_case, text) => {
    expect(tokenRead(text)).toEqual({ outcome: ActivationTextOutcome.NotAToken })
  })

  it('reads a text of 2,048 characters and refuses one more, whatever it holds', () => {
    expect(tokenRead(link.padEnd(2048))).toMatchObject({ outcome: ActivationTextOutcome.Link })
    expect(tokenRead(link.padEnd(2049))).toEqual({ outcome: ActivationTextOutcome.NotAToken })
  })

  it("accepts http on the tests' localhost origin only", () => {
    expect(tokenRead(`${localOrigin}/#token=${base64urlToken}`, localOrigin)).toEqual({
      outcome: ActivationTextOutcome.Link,
      token: base64urlToken,
    })
    expect(tokenRead(`http://ussa.ch/#token=${base64urlToken}`, 'http://ussa.ch')).toEqual({
      outcome: ActivationTextOutcome.NotHttps,
    })
    expect(tokenRead(`http://localhost.example.ch/#token=${base64urlToken}`, 'http://localhost.example.ch')).toEqual({
      outcome: ActivationTextOutcome.NotHttps,
    })
  })
})

describe("the token of an address's fragment, read as 001 reads an opened link", () => {
  it('finds the token part, raw, with or without the # and beside other parts', () => {
    expect(fragmentTokenText(`#token=${base64Token}`)).toBe(base64Token)
    expect(fragmentTokenText(`from=mail&token=${base64Token}`)).toBe(base64Token)
    expect(fragmentTokenText('#token=')).toBe('')
    expect(fragmentTokenText('#nottoken=a')).toBeUndefined()
    expect(fragmentTokenText('')).toBeUndefined()
  })

  it('decodes it and gives it only when it has the form of a token', () => {
    expect(decodedAccessToken(encodeURIComponent(base64Token))).toBe(base64Token)
    expect(decodedAccessToken('%E0%A4%A')).toBeUndefined()
    expect(decodedAccessToken('short-token')).toBeUndefined()
  })
})
