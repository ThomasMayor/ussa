export const OnRequestPart = Object.freeze({ Scan: 'scan-view', Credits: 'credits-section' })
export type OnRequestPart = (typeof OnRequestPart)[keyof typeof OnRequestPart]

export const onRequestParts: readonly OnRequestPart[] = [OnRequestPart.Scan, OnRequestPart.Credits]

const codeOfTheScan = /\/src\/activation\/scan\/|\/node_modules\/qr\//
const codeOfTheCredits = '/src/about/credits/'

export function onRequestPartOf(moduleId: string): OnRequestPart | undefined {
  if (codeOfTheScan.test(moduleId)) {
    return OnRequestPart.Scan
  }

  return moduleId.includes(codeOfTheCredits) ? OnRequestPart.Credits : undefined
}
