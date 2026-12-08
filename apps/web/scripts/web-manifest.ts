import type { ManifestOptions } from 'vite-plugin-pwa'
import { appName } from '../src/app-name.ts'
import { fr } from '../src/i18n/fr.ts'
import { iconFiles, iconPath, iconSizes, IconUseKind } from './icon-set.ts'

export const bandLight = '#00586a'
export const bandDark = '#003540'

const appAddress = '/'

export const webManifest: Partial<ManifestOptions> = {
  name: appName,
  short_name: appName,
  description: fr['app.description'],
  id: appAddress,
  start_url: appAddress,
  scope: appAddress,
  display: 'standalone',
  lang: 'fr',
  theme_color: bandLight,
  background_color: bandLight,
  icons: iconFiles.flatMap((file) =>
    file.use.kind === IconUseKind.Manifest
      ? [{ src: iconPath(file), sizes: iconSizes(file), type: 'image/png', purpose: file.use.purpose }]
      : [],
  ),
}
