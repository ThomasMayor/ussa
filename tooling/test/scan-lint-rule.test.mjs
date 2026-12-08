import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import { describe, expect, it } from 'vitest'
import config from '../../eslint.config.js'

const scanFiles = 'apps/web/src/activation/scan/**/*.{ts,tsx}'
const scanRules = config.find(({ files }) => files?.includes(scanFiles))?.rules ?? {}
const linter = new Linter()

function refusalsOf(code) {
  return linter
    .verify(
      code,
      {
        files: ['**/*.tsx'],
        languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
        rules: scanRules,
      },
      'probe.tsx',
    )
    .map(({ ruleId, message }) => (ruleId === null ? message : ruleId))
}

describe('the lint rule of the scan’s folder (006 FR-008, research R7)', () => {
  it.each([
    "fetch('/x')",
    "window.fetch('/x')",
    'new XMLHttpRequest()',
    "new WebSocket('wss://x')",
    "navigator.sendBeacon('/x')",
    'new Image()',
    "image.src = 'x'",
    "localStorage.setItem('a', 'b')",
    "window.localStorage.setItem('a', 'b')",
    "indexedDB.open('a')",
    "caches.open('a')",
    'canvas.toDataURL()',
    'canvas.toBlob(keep)',
    'new MediaRecorder(stream)',
    'new ImageCapture(track)',
    "window.open('x')",
    "window.location.assign('x')",
    "window.location.hash = 'x'",
    "window.name = 'x'",
    "window.location = 'x'",
    "location.href = 'x'",
    "open('x')",
    "element.style.backgroundImage = 'x'",
    "element.insertAdjacentHTML('beforeend', 'x')",
    "element.setAttribute('src', 'x')",
    'const a = <img srcset={text} />',
    'const a = <iframe srcDoc={text} />',
    'const a = <div dangerouslySetInnerHTML={text} />',
    'const a = <img {...rest} />',
    "import { createApiClient } from '../../api/api-client.ts'",
    "import { createAccessInUse } from '../access.ts'",
    "import { createAccessInUse } from './../access.ts'",
    "import('../access.ts')",
  ])('refuses %s', (code) => {
    expect(refusalsOf(code)).not.toEqual([])
  })

  it.each([
    "import { decodeQR } from 'qr/decode.js'",
    "import { ScanOpening } from '../scan-opening.tsx'",
    "import { startScan } from './scan-session.ts'",
    'video.srcObject = stream',
    'readActivationText(text, window.location.origin)',
    'const kind = error.name',
    'const a = <video playsInline muted autoPlay />',
  ])('accepts %s', (code) => {
    expect(refusalsOf(code)).toEqual([])
  })
})
