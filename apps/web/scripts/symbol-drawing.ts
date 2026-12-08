const symbolPattern = /<symbol\b([^>]*)>([\s\S]*?)<\/symbol>/g
const elementPattern = /<([a-zA-Z][\w:-]*)\b([^>]*?)\/?>/g
const attributePattern = /([\w:-]+)="([^"]*)"/g

export interface DrawingElement {
  tag: string
  attributes: Readonly<Record<string, string>>
}

export interface SymbolDrawing {
  viewBox: string
  body: string
}

export function attributesOf(text: string): Record<string, string> {
  const attributes: Record<string, string> = {}
  for (const [, name, value] of text.matchAll(attributePattern)) {
    if (name !== undefined && value !== undefined) {
      attributes[name] = value
    }
  }

  return attributes
}

function withStyleSpread(attributes: Record<string, string>): Record<string, string> {
  const { style, ...rest } = attributes
  const spread: Record<string, string> = { ...rest }
  for (const declaration of (style ?? '').split(';')) {
    const [name, value] = declaration.split(':').map((part) => part.trim())
    if (name !== undefined && name !== '' && value !== undefined) {
      spread[name] = value
    }
  }

  return Object.fromEntries(
    Object.entries(spread).map(([name, value]) => [name, value.startsWith('#') ? value.toLowerCase() : value]),
  )
}

export function symbolOf(document: string, id: string, source: string): SymbolDrawing {
  for (const [, opening, body] of document.matchAll(symbolPattern)) {
    const attributes = attributesOf(opening ?? '')
    if (attributes.id === id && body !== undefined) {
      return { viewBox: attributes.viewBox ?? '', body }
    }
  }

  throw new Error(`The symbol "${id}" is missing from ${source}`)
}

export function drawingElementsOf(drawing: SymbolDrawing): DrawingElement[] {
  return [...drawing.body.matchAll(elementPattern)].map(([, tag, attributes]) => ({
    tag: tag ?? '',
    attributes: withStyleSpread(attributesOf(attributes ?? '')),
  }))
}

export function differencesBetween(drawing: SymbolDrawing, reference: SymbolDrawing): string[] {
  const elements = drawingElementsOf(drawing)
  const referenceElements = drawingElementsOf(reference)
  const differences: string[] = []

  if (drawing.viewBox !== reference.viewBox) {
    differences.push(`viewBox ${drawing.viewBox} ≠ ${reference.viewBox}`)
  }

  if (elements.length !== referenceElements.length) {
    differences.push(`${String(elements.length)} elements ≠ ${String(referenceElements.length)}`)
    return differences
  }

  elements.forEach((element, index) => {
    const expected = referenceElements[index]
    if (element.tag !== expected?.tag) {
      differences.push(`element ${String(index)}: <${element.tag}> ≠ <${expected?.tag ?? ''}>`)
      return
    }

    for (const name of new Set([...Object.keys(element.attributes), ...Object.keys(expected.attributes)])) {
      if (element.attributes[name] !== expected.attributes[name]) {
        differences.push(
          `element ${String(index)} ${name}: ${String(element.attributes[name])} ≠ ${String(expected.attributes[name])}`,
        )
      }
    }
  })

  return differences
}
