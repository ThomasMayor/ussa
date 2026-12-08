const partSeparator = ' · '
const sentenceEnds = ['.', '…']

function capitalised(part: string): string {
  const [first = '', ...rest] = part
  return first.toLocaleUpperCase('fr') + rest.join('')
}

function endsASentence(text: string): boolean {
  return sentenceEnds.some((end) => text.endsWith(end))
}

function joined(sentences: string, part: string): string {
  if (sentences === '') {
    return part
  }

  return endsASentence(sentences) ? `${sentences} ${part}` : `${sentences}. ${part}`
}

export function spokenPlaceName(name: string): string {
  return name.replaceAll(partSeparator.trim(), ',').replace(/\s+,/g, ',')
}

export function announce(...texts: readonly string[]): string {
  const parts = texts
    .flatMap((text) => text.split(partSeparator))
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map(capitalised)
  const sentences = parts.reduce(joined, '')

  if (sentences === '' || endsASentence(sentences)) {
    return sentences
  }

  return `${sentences}.`
}
