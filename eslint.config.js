import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const noInOperator = {
  selector: "BinaryExpression[operator='in']",
  message: 'Narrow with a validator or a discriminant, not with the `in` operator.',
}

const neverMessage = 'End an exhaustive switch with `default: return never(value)` from @nearby-departures/core.'

const sharedSyntaxBans = [
  noInOperator,
  ...[
    'VariableDeclarator > Identifier > TSTypeAnnotation > TSNeverKeyword',
    'TSSatisfiesExpression > TSNeverKeyword',
    ":function[id.name!='never'] > Identifier > TSTypeAnnotation > TSNeverKeyword",
  ].map((selector) => ({ selector, message: neverMessage })),
]

const userTextMessage = 'User-facing text must come from the i18n dictionary (FR-034).'
const userTextAttribute =
  'JSXAttribute[name.name=/^(aria-(label|description|roledescription|valuetext|placeholder)|title|placeholder|alt|label)$/]'

const noLiteralUserText = [
  'JSXText[value=/\\S/]',
  'JSXElement > JSXExpressionContainer > Literal[value=/\\S/]',
  'JSXFragment > JSXExpressionContainer > Literal[value=/\\S/]',
  'JSXElement > JSXExpressionContainer > TemplateLiteral',
  'JSXFragment > JSXExpressionContainer > TemplateLiteral',
  `${userTextAttribute} > Literal[value=/\\S/]`,
  `${userTextAttribute} > JSXExpressionContainer > Literal[value=/\\S/]`,
  `${userTextAttribute} > JSXExpressionContainer > TemplateLiteral`,
].map((selector) => ({ selector, message: userTextMessage }))

const scanMessage = 'The image of the camera is never sent, recorded or kept (006 FR-008, research R7).'
const bannedInTheScan = {
  barePageNames: ['location', 'history', 'open', 'name'],
  pageMembers: [
    "MemberExpression[object.name='window'][property.name='name']",
    "MemberExpression[object.property.name='location'][property.name!='origin']",
    "AssignmentExpression > MemberExpression.left[property.name='location']",
  ],
  globals: [
    'fetch',
    'fetchLater',
    'XMLHttpRequest',
    'WebSocket',
    'WebSocketStream',
    'WebTransport',
    'EventSource',
    'RTCPeerConnection',
    'Request',
    'Image',
    'Audio',
    'Worker',
    'SharedWorker',
    'BroadcastChannel',
    'MessageChannel',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'caches',
    'cookieStore',
    'MediaRecorder',
    'ImageCapture',
    'MediaStreamTrackProcessor',
    'VideoEncoder',
    'ImageEncoder',
    'VideoFrame',
    'FileReader',
    'Blob',
    'File',
    'globalThis',
    'self',
  ],
  properties: [
    'sendBeacon',
    'serviceWorker',
    'storage',
    'cookie',
    'clipboard',
    'share',
    'toDataURL',
    'toBlob',
    'convertToBlob',
    'createObjectURL',
    'captureStream',
    'postMessage',
    'src',
    'srcset',
    'href',
    'innerHTML',
    'outerHTML',
    'insertAdjacentHTML',
    'write',
    'writeln',
    'setAttribute',
    'setAttributeNS',
    'style',
    'cssText',
    'submit',
    'open',
    'assign',
    'history',
    'pushState',
    'replaceState',
  ],
}

export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/coverage/',
    '**/playwright-report/',
    '**/test-results/',
    'docs/',
    'specs/',
    '.specify/',
    '.claude/',
  ]),
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    plugins: { '@stylistic': stylistic },
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { requireDefaultForNonUnion: true }],
      'no-restricted-syntax': ['error', ...sharedSyntaxBans],
      curly: ['error', 'all'],
      eqeqeq: 'error',
      'no-console': 'error',
      'no-else-return': 'error',
      'object-shorthand': 'error',
      'prefer-template': 'error',
      '@stylistic/padding-line-between-statements': [
        'error',
        { blankLine: 'always', prev: 'block-like', next: '*' },
        { blankLine: 'never', prev: '*', next: ['case', 'default'] },
      ],
    },
  },
  {
    files: [
      'apps/server/scripts/check-bundle.ts',
      'apps/server/scripts/extract-french-stations.ts',
      'apps/server/scripts/build-tpg-colour-copy.ts',
      'apps/server/scripts/refresh-tpg-colour-copy.ts',
      'apps/server/scripts/measure-latency.ts',
      'apps/web/scripts/build-licence-inventory.ts',
      'apps/web/scripts/check-bundle-size.ts',
      'packages/ojp/scripts/record-fixture.ts',
      'apps/web/e2e/build-api-fixtures.ts',
      'apps/web/e2e/build-map-fixtures.ts',
      'apps/web/scripts/record-map-tiles.ts',
      'apps/web/scripts/build-icons.ts',
      'apps/server/src/main.ts',
    ],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-syntax': ['error', ...sharedSyntaxBans, ...noLiteralUserText],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}', 'apps/web/test/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'zod', message: 'Use zod/mini in the web app, for the bundle budget (research R2).' },
            { name: '@nearby-departures/ojp', message: 'The OJP package is server-only (constitution VI).' },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/web/src/activation/scan/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...[...bannedInTheScan.globals, ...bannedInTheScan.barePageNames].map((name) => ({
          name,
          message: scanMessage,
        })),
      ],
      'no-restricted-properties': [
        'error',
        ...[...bannedInTheScan.globals, ...bannedInTheScan.properties].map((property) => ({
          property,
          message: scanMessage,
        })),
      ],
      'no-restricted-syntax': [
        'error',
        ...sharedSyntaxBans,
        ...noLiteralUserText,
        {
          selector:
            'JSXAttribute[name.name=/^(src|srcset|srcdoc|href|poster|style|action|formaction|data|dangerouslysetinnerhtml)$/i]',
          message: scanMessage,
        },
        { selector: 'JSXSpreadAttribute', message: scanMessage },
        ...bannedInTheScan.pageMembers.map((selector) => ({ selector, message: scanMessage })),
        { selector: 'ImportExpression', message: scanMessage },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex:
                '^(?!@nearby-departures/core$|preact/hooks$|qr/decode\\.js$|\\./[^.]|\\.\\./scan-(opening\\.tsx|outcome\\.ts)$)',
              message: scanMessage,
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'apps/web/vite.config.ts',
      'apps/web/playwright.config.ts',
      'apps/web/e2e/**/*.ts',
      'apps/web/scripts/**/*.ts',
    ],
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: false,
        project: './apps/web/tsconfig.node.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
  },
)
