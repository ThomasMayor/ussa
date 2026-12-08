import { accessTokenSchema } from '@nearby-departures/core'
import { z } from 'zod'

export enum ConfigOutcome {
  Loaded = 'Loaded',
  Invalid = 'Invalid',
}

export interface Config {
  ojpApiKey: string
  appAccessToken?: string
  port: number
  dataDirectory: string
  debugLogFile?: string
  mapTilesContact?: string
  publicOrigin?: string
}

export interface LoadedConfig {
  outcome: ConfigOutcome.Loaded
  config: Config
}

export interface InvalidConfig {
  outcome: ConfigOutcome.Invalid
  invalidVariables: string[]
  message: string
}

export type ConfigResult = LoadedConfig | InvalidConfig

const defaultPort = 3000

const originWritten = /^https:\/\/[^/?#@\\\s]+\/?$/i

function publicOriginOf(written: string): string | undefined {
  return originWritten.test(written) && URL.canParse(written) ? new URL(written).origin : undefined
}

const environmentSchema = z
  .object({
    OJP_API_KEY: z.string().min(1),
    APP_ACCESS_TOKEN: z.optional(accessTokenSchema),
    PORT: z
      .string()
      .regex(/^\d+$/)
      .transform((value) => Number(value))
      .pipe(z.int().min(1).max(65_535))
      .optional(),
    DATA_DIR: z.string().min(1),
    DEBUG_LOG_FILE: z.string().min(1).optional(),
    MAP_TILES_CONTACT: z
      .string()
      .regex(/^[\x20-\x7E]{1,200}$/)
      .optional(),
    APP_DEPLOYED: z.literal('1').optional(),
    APP_PUBLIC_ORIGIN: z
      .string()
      .refine((written) => publicOriginOf(written) !== undefined)
      .transform(publicOriginOf)
      .optional(),
  })
  .check(
    z.refine((environment) => environment.APP_DEPLOYED === undefined || environment.DEBUG_LOG_FILE === undefined, {
      path: ['DEBUG_LOG_FILE'],
      message: 'The local debug log is refused on the deployed server',
    }),
  )

const variableNames = environmentSchema.keyof().options

export function loadConfig(environment: Record<string, string | undefined>): ConfigResult {
  const parsed = environmentSchema.safeParse(environment)
  if (parsed.success) {
    return {
      outcome: ConfigOutcome.Loaded,
      config: {
        ojpApiKey: parsed.data.OJP_API_KEY,
        port: parsed.data.PORT ?? defaultPort,
        dataDirectory: parsed.data.DATA_DIR,
        ...(parsed.data.DEBUG_LOG_FILE === undefined ? {} : { debugLogFile: parsed.data.DEBUG_LOG_FILE }),
        ...(parsed.data.MAP_TILES_CONTACT === undefined ? {} : { mapTilesContact: parsed.data.MAP_TILES_CONTACT }),
        ...(parsed.data.APP_ACCESS_TOKEN === undefined ? {} : { appAccessToken: parsed.data.APP_ACCESS_TOKEN }),
        ...(parsed.data.APP_PUBLIC_ORIGIN === undefined ? {} : { publicOrigin: parsed.data.APP_PUBLIC_ORIGIN }),
      },
    }
  }

  const failingPaths = new Set(parsed.error.issues.map((issue) => issue.path[0]))
  const invalidVariables = variableNames.filter((name) => failingPaths.has(name))
  return {
    outcome: ConfigOutcome.Invalid,
    invalidVariables,
    message: `Invalid or missing environment variables: ${invalidVariables.join(', ')}`,
  }
}
