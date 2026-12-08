import { never } from '@nearby-departures/core'
import { fr, type TranslationKey } from '../i18n/fr.ts'
import { numberText } from '../i18n/number.ts'
import { type ParametersOf, partsOfText, t, type TextPart, TextPartKind, type ValueArguments } from '../i18n/t.ts'

export enum HelpValueKind {
  Label = 'Label',
  Figure = 'Figure',
}

type AppLabelKey<Key extends TranslationKey> = Key extends 'help.title'
  ? Key
  : Key extends `help.${string}`
    ? never
    : Key

export type PlainKey = {
  [Key in TranslationKey]: [ParametersOf<Key>] extends [never] ? AppLabelKey<Key> : never
}[TranslationKey]

export type HelpValue = { kind: HelpValueKind.Label; key: PlainKey } | { kind: HelpValueKind.Figure; value: number }

export interface HelpText {
  key: TranslationKey
  values: Readonly<Record<string, HelpValue>>
}

export function helpText<Key extends TranslationKey>(key: Key, ...values: ValueArguments<Key, HelpValue>): HelpText {
  return { key, values: values[0] ?? {} }
}

export function label(key: PlainKey): HelpValue {
  return { kind: HelpValueKind.Label, key }
}

export function figure(value: number): HelpValue {
  return { kind: HelpValueKind.Figure, value }
}

function valueText(value: HelpValue): string {
  switch (value.kind) {
    case HelpValueKind.Label:
      return t(value.key)
    case HelpValueKind.Figure:
      return numberText(value.value)
    default:
      return never(value)
  }
}

export function helpTextParts({ key, values }: HelpText): TextPart<HelpValue>[] {
  return partsOfText(fr[key], values)
}

export function helpPlainText(text: HelpText): string {
  return helpTextParts(text)
    .map((part) => partPlainText(part))
    .join('')
}

function partPlainText(part: TextPart<HelpValue>): string {
  switch (part.kind) {
    case TextPartKind.Text:
      return part.text
    case TextPartKind.Value:
      return valueText(part.value)
    default:
      return never(part)
  }
}

function HelpValueView({ value }: { value: HelpValue }) {
  switch (value.kind) {
    case HelpValueKind.Label:
      return <span className="help-label">{valueText(value)}</span>
    case HelpValueKind.Figure:
      return <>{valueText(value)}</>
    default:
      return never(value)
  }
}

function HelpPart({ part }: { part: TextPart<HelpValue> }) {
  switch (part.kind) {
    case TextPartKind.Text:
      return <>{part.text}</>
    case TextPartKind.Value:
      return <HelpValueView value={part.value} />
    default:
      return never(part)
  }
}

export function HelpTextView({ text }: { text: HelpText }) {
  return (
    <>
      {helpTextParts(text).map((part, index) => (
        <HelpPart key={index} part={part} />
      ))}
    </>
  )
}
