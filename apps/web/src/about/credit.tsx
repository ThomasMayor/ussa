import type { ComponentChildren } from 'preact'

export function Credit({ term, children }: { term: string; children: ComponentChildren }) {
  return (
    <div className="about-credit">
      <dt className="about-credit-term">{term}</dt>
      <dd className="about-credit-value">{children}</dd>
    </div>
  )
}
