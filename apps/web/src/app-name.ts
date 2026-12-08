export const appName = 'ussa'

export function applyAppName(document: { title: string }): void {
  document.title = appName
}
