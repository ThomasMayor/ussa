import type { Plugin } from 'vite'
import { appName } from '../src/app-name.ts'
import { fr } from '../src/i18n/fr.ts'

const textMark = /\{\{([\w.]+)\}\}/g
const nameMark = '{app}'

function isTranslationKey(key: string): key is keyof typeof fr {
  return Object.hasOwn(fr, key)
}

function escaped(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
}

export function withPageTexts(page: string): string {
  return page.replace(textMark, (_mark, key: string) => {
    if (!isTranslationKey(key)) {
      throw new Error(`The page asks for a text that does not exist: ${key}`)
    }

    return escaped(fr[key].replaceAll(nameMark, appName))
  })
}

export function pageTexts(): Plugin {
  return { name: 'page-texts', transformIndexHtml: { order: 'pre', handler: withPageTexts } }
}
