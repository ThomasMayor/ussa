export const installedTestModePrefix = 'installed-'

export function installedVersionOfMode(mode: string): string | undefined {
  return mode.startsWith(installedTestModePrefix) ? mode.slice(installedTestModePrefix.length) : undefined
}
