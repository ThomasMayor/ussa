import type { Locator } from '@playwright/test'

export const lightBand = 'rgb(0, 88, 106)'

const forbiddenOnTheLightBand = [
  { token: '--bus', hex: '#0073a1' },
  { token: '--tram', hex: '#7b4247' },
  { token: '--train', hex: '#7b5100' },
  { token: '--boat', hex: '#4d68dc' },
  { token: '--cable', hex: '#4f5687' },
  { token: '--ongate', hex: '#593301' },
  { token: '--onhero', hex: '#003645' },
  { token: '--onwarnbg', hex: '#7a1c0b' },
  { token: '--btn', hex: '#00586a' },
  { token: '--ink and --focus', hex: '#041d2a' },
  { token: '--ink2', hex: '#16556a' },
  { token: '--grey', hex: '#666666' },
  { token: '--live', hex: '#006836' },
  { token: '--warn', hex: '#b12a13' },
]

export async function forbiddenColoursOnTheBand(header: Locator): Promise<string[]> {
  return header.evaluate(
    (root, { forbidden, band }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1
      canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (context === null) {
        return ['no canvas to read colours with']
      }

      const drawing = context

      function channelsOf(colour: string): number[] {
        drawing.clearRect(0, 0, 1, 1)
        drawing.fillStyle = '#000000'
        drawing.fillStyle = colour
        drawing.fillRect(0, 0, 1, 1)

        return [...drawing.getImageData(0, 0, 1, 1).data]
      }

      function sameColour(first: readonly number[], second: readonly number[]): boolean {
        return [0, 1, 2].every((channel) => Math.abs((first[channel] ?? 0) - (second[channel] ?? 0)) <= 1)
      }

      const opaque = 255
      const bandChannels = channelsOf(band)
      const forbiddenChannels = forbidden.map(({ token, hex }) => ({ token, channels: channelsOf(hex) }))

      function forbiddenTokenOf(colour: string): string | undefined {
        const channels = channelsOf(colour)
        if ((channels[3] ?? 0) === 0) {
          return undefined
        }

        return forbiddenChannels.find((entry) => sameColour(entry.channels, channels))?.token
      }

      function isPainted(colour: string): boolean {
        return (channelsOf(colour)[3] ?? 0) === opaque
      }

      function paintedBackgroundFromIsTheBand(start: Element | null): boolean {
        let current = start
        while (current !== null) {
          const background = getComputedStyle(current).backgroundColor
          if (isPainted(background)) {
            return sameColour(channelsOf(background), bandChannels)
          }

          if (current === root) {
            return false
          }

          current = current.parentElement
        }

        return false
      }

      function insideIsTheBand(element: Element, pseudo: string | null): boolean {
        const pseudoBackground = pseudo === null ? undefined : getComputedStyle(element, pseudo).backgroundColor
        if (pseudoBackground !== undefined && isPainted(pseudoBackground)) {
          return sameColour(channelsOf(pseudoBackground), bandChannels)
        }

        return paintedBackgroundFromIsTheBand(element)
      }

      function aroundIsTheBand(element: Element, pseudo: string | null): boolean {
        if (pseudo !== null || element === root) {
          return paintedBackgroundFromIsTheBand(element)
        }

        return paintedBackgroundFromIsTheBand(element.parentElement)
      }

      function nameOf(element: Element, pseudo: string | null): string {
        const classes = [...element.classList].map((name) => `.${name}`).join('')

        return `${element.tagName.toLowerCase()}${classes}${pseudo ?? ''}`
      }

      interface DrawnColour {
        property: string
        value: string
        aroundTheBox: boolean
      }

      function splitOutsideParentheses(list: string): string[] {
        const parts: string[] = []
        let depth = 0
        let part = ''
        for (const character of list) {
          if (character === '(') {
            depth += 1
          } else if (character === ')') {
            depth -= 1
          }

          if (character === ',' && depth === 0) {
            parts.push(part.trim())
            part = ''
          } else {
            part += character
          }
        }

        return [...parts, part.trim()].filter((shadow) => shadow !== '')
      }

      function shadowsOf(boxShadow: string): DrawnColour[] {
        return splitOutsideParentheses(boxShadow).map((shadow) => ({
          property: 'box-shadow',
          value: /[a-z-]+\([^()]*\)/i.exec(shadow)?.[0] ?? shadow.split(/\s+/)[0] ?? shadow,
          aroundTheBox: !/(^|\s)inset(\s|$)/.test(shadow),
        }))
      }

      function drawnColours(element: Element, style: CSSStyleDeclaration): DrawnColour[] {
        const sides = ['top', 'right', 'bottom', 'left']
        const borders = sides.flatMap((side) => {
          const width = parseFloat(style.getPropertyValue(`border-${side}-width`))
          const lineStyle = style.getPropertyValue(`border-${side}-style`)

          return width > 0 && lineStyle !== 'none' && lineStyle !== 'hidden'
            ? [
                {
                  property: `border-${side}-color`,
                  value: style.getPropertyValue(`border-${side}-color`),
                  aroundTheBox: false,
                },
              ]
            : []
        })
        const outline =
          style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
            ? [
                {
                  property: 'outline-color',
                  value: style.outlineColor,
                  aroundTheBox: parseFloat(style.outlineOffset) > -parseFloat(style.outlineWidth),
                },
              ]
            : []
        const shadows = style.boxShadow === 'none' ? [] : shadowsOf(style.boxShadow)
        const paints =
          element instanceof SVGElement
            ? [
                { property: 'fill', value: style.fill, aroundTheBox: false },
                { property: 'stroke', value: style.stroke, aroundTheBox: false },
              ].filter(({ value }) => value !== 'none' && !value.startsWith('url('))
            : []

        return [
          { property: 'color', value: style.color, aroundTheBox: false },
          ...borders,
          ...outline,
          ...shadows,
          ...paints,
        ]
      }

      const problems: string[] = []
      const drawnParts = [root, ...root.querySelectorAll('*')].flatMap((element) =>
        [null, '::before', '::after'].map((pseudo) => ({ element, pseudo })),
      )
      for (const { element, pseudo } of drawnParts) {
        const style = getComputedStyle(element, pseudo)
        const absent =
          pseudo === null
            ? element.getClientRects().length === 0 && !(element instanceof SVGElement)
            : style.content === 'none' || style.content === 'normal'
        if (absent || style.display === 'none' || style.visibility === 'hidden') {
          continue
        }

        if (element !== root || pseudo !== null) {
          const ownBackground = forbiddenTokenOf(style.backgroundColor)
          if (ownBackground !== undefined) {
            problems.push(`${nameOf(element, pseudo)}: background-color ${style.backgroundColor} is ${ownBackground}`)
          }
        }

        const inside = insideIsTheBand(element, pseudo)
        const around = aroundIsTheBand(element, pseudo)
        for (const { property, value, aroundTheBox } of drawnColours(element, style)) {
          const token = forbiddenTokenOf(value)
          if (token !== undefined && (aroundTheBox ? around : inside)) {
            problems.push(`${nameOf(element, pseudo)}: ${property} ${value} is ${token}`)
          }
        }
      }

      return problems
    },
    { forbidden: forbiddenOnTheLightBand, band: lightBand },
  )
}
