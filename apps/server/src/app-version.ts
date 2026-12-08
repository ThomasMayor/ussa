import { appVersionSchema } from '@nearby-departures/core'
import webPackage from '../../web/package.json' with { type: 'json' }

export const appVersion: string = appVersionSchema.parse(webPackage.version)
