import { never } from '@nearby-departures/core'
import { fr, type TranslationKey } from './fr.ts'

type Placeholders<Text extends string> = Text extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Placeholders<Rest>
  : never

export type ParametersOf<Key extends TranslationKey> = Placeholders<(typeof fr)[Key]>

export type ValueArguments<Key extends TranslationKey, Value> = [ParametersOf<Key>] extends [never]
  ? []
  : [Record<ParametersOf<Key>, Value>]

export enum TextPartKind {
  Text = 'Text',
  Value = 'Value',
}

export type TextPart<Value> =
  { kind: TextPartKind.Text; text: string } | { kind: TextPartKind.Value; name: string; value: Value }

const placeholder = /\{(\w+)\}/g

export function partsOfText<Value>(text: string, given: Readonly<Partial<Record<string, Value>>>): TextPart<Value>[] {
  const values = new Map(Object.entries(given))
  const parts: TextPart<Value>[] = []
  let pending = ''
  let from = 0

  for (const match of text.matchAll(placeholder)) {
    const [whole, name = ''] = match
    pending += text.slice(from, match.index)
    from = match.index + whole.length
    const value = values.get(name)

    if (value === undefined) {
      pending += whole
      continue
    }

    if (pending !== '') {
      parts.push({ kind: TextPartKind.Text, text: pending })
      pending = ''
    }

    parts.push({ kind: TextPartKind.Value, name, value })
  }

  pending += text.slice(from)

  if (pending !== '') {
    parts.push({ kind: TextPartKind.Text, text: pending })
  }

  return parts
}

export function textParts<Key extends TranslationKey, Value>(
  key: Key,
  ...parameters: ValueArguments<Key, Value>
): TextPart<Value>[] {
  const given: Partial<Record<string, Value>> = parameters[0] ?? {}

  return partsOfText(fr[key], given)
}

function partText(part: TextPart<string | number>): string {
  switch (part.kind) {
    case TextPartKind.Text:
      return part.text
    case TextPartKind.Value:
      return String(part.value)
    default:
      return never(part)
  }
}

export function t<Key extends TranslationKey>(key: Key, ...parameters: ValueArguments<Key, string | number>): string {
  return textParts<Key, string | number>(key, ...parameters)
    .map(partText)
    .join('')
}
