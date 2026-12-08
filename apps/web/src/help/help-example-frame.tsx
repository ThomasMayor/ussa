import type { ComponentChildren } from 'preact'
import { t } from '../i18n/t.ts'
import type { HelpSample } from './help-chapters.ts'
import { helpSampleName, helpSampleParts } from './help-sample-texts.ts'
import { helpPlainText, type HelpText, HelpTextView } from './help-text.tsx'

function exampleName(name: HelpText): string {
  return t('help.example.name', { caption: helpPlainText(name) })
}

export function ExampleList({ name, children }: { name: HelpText; children: ComponentChildren }) {
  return (
    <figure className="help-example" aria-label={exampleName(name)}>
      <span className="help-example-tag" aria-hidden="true">
        {t('help.example')}
      </span>
      <ul className="help-samples">{children}</ul>
    </figure>
  )
}

export interface HelpExampleProps {
  sample: HelpSample
  children: ComponentChildren
}

export function HelpExample({ sample, children }: HelpExampleProps) {
  return (
    <figure className="help-example help-example-live" aria-label={exampleName(helpSampleName(sample))}>
      <span className="help-example-tag" aria-hidden="true">
        {t('help.example')}
      </span>
      <div className="help-example-view" inert aria-hidden="true">
        {children}
      </div>
      <ul className="help-example-parts">
        {helpSampleParts(sample).map((part) => (
          <li key={part.key} className="help-example-part">
            <HelpTextView text={part} />
          </li>
        ))}
      </ul>
    </figure>
  )
}
