const cffLemanExpressCode = /^RL(\d+)$/
const lineCodeCollator = new Intl.Collator('fr', { numeric: true })

export function compareLineCodes(first: string, second: string): number {
  return lineCodeCollator.compare(first, second)
}

export function normaliseLineCode(reportedCode: string): string {
  const lemanExpressLine = cffLemanExpressCode.exec(reportedCode)?.[1]
  return lemanExpressLine === undefined ? reportedCode : `L${lemanExpressLine}`
}
