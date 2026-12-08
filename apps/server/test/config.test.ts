import { never } from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { type Config, ConfigOutcome, loadConfig } from '../src/config.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'
const apiKey = 'ojp-key-that-must-never-be-printed'
const validEnvironment = {
  OJP_API_KEY: apiKey,
  APP_ACCESS_TOKEN: accessToken,
  PORT: '8080',
  DATA_DIR: '/var/lib/nearby-departures',
}

function configOf(environment: Record<string, string | undefined>): Config {
  const result = loadConfig(environment)
  switch (result.outcome) {
    case ConfigOutcome.Loaded:
      return result.config
    case ConfigOutcome.Invalid:
      throw new Error(`Expected a config, got invalid ${result.invalidVariables.join(', ')}`)
    default:
      return never(result)
  }
}

function invalidVariablesOf(environment: Record<string, string | undefined>): string[] {
  const result = loadConfig(environment)
  switch (result.outcome) {
    case ConfigOutcome.Loaded:
      throw new Error('Expected an invalid config')
    case ConfigOutcome.Invalid:
      expect(result.message).not.toContain(apiKey)
      expect(result.message).not.toContain(accessToken)
      return result.invalidVariables
    default:
      return never(result)
  }
}

describe('loadConfig (research R15)', () => {
  it('reads the four variables', () => {
    expect(configOf(validEnvironment)).toEqual({
      ojpApiKey: apiKey,
      appAccessToken: accessToken,
      port: 8080,
      dataDirectory: '/var/lib/nearby-departures',
    })
  })

  it('listens on port 3000 by default', () => {
    expect(configOf({ ...validEnvironment, PORT: undefined }).port).toBe(3000)
  })

  it('ignores the other variables of the environment', () => {
    expect(configOf({ ...validEnvironment, HOME: '/root', PATH: '/usr/bin' })).not.toHaveProperty('HOME')
  })

  it.each(['OJP_API_KEY', 'DATA_DIR'])('requires %s', (name) => {
    expect(invalidVariablesOf({ ...validEnvironment, [name]: undefined })).toEqual([name])
    expect(invalidVariablesOf({ ...validEnvironment, [name]: '' })).toEqual([name])
  })

  it('requires an access token of at least 32 characters', () => {
    expect(invalidVariablesOf({ ...validEnvironment, APP_ACCESS_TOKEN: 'short-token' })).toEqual(['APP_ACCESS_TOKEN'])
  })

  it('starts without the shared token once its line is removed, and refuses an empty one (006 FR-064)', () => {
    expect(configOf({ ...validEnvironment, APP_ACCESS_TOKEN: undefined })).not.toHaveProperty('appAccessToken')
    expect(invalidVariablesOf({ ...validEnvironment, APP_ACCESS_TOKEN: '' })).toEqual(['APP_ACCESS_TOKEN'])
  })

  it.each([
    `${accessToken.slice(0, 20)} ${accessToken.slice(20)}`,
    `${accessToken}\n`,
    `${accessToken}é`,
    `${accessToken}#`,
    'a'.repeat(257),
  ])('rejects an access token outside the form shared with the phone (006 research R2)', (token) => {
    expect(invalidVariablesOf({ ...validEnvironment, APP_ACCESS_TOKEN: token })).toEqual(['APP_ACCESS_TOKEN'])
  })

  it('accepts a base64 access token as written by openssl rand -base64 32', () => {
    expect(
      configOf({ ...validEnvironment, APP_ACCESS_TOKEN: 'q+3J/k9Lm2Nb7Vc4Xz8Wa1Sd6Fg0Hh5Jk7Ll9Pp2Oo=' }).appAccessToken,
    ).toBe('q+3J/k9Lm2Nb7Vc4Xz8Wa1Sd6Fg0Hh5Jk7Ll9Pp2Oo=')
  })

  it.each(['0', '65536', '80.5', 'http', '-1'])('rejects the port %s', (port) => {
    expect(invalidVariablesOf({ ...validEnvironment, PORT: port })).toEqual(['PORT'])
  })

  it('turns the local debug log off without DEBUG_LOG_FILE, and on with a file path (Phase 27)', () => {
    expect(configOf(validEnvironment)).not.toHaveProperty('debugLogFile')
    expect(configOf({ ...validEnvironment, DEBUG_LOG_FILE: '/tmp/nearby-departures-debug.jsonl' }).debugLogFile).toBe(
      '/tmp/nearby-departures-debug.jsonl',
    )
  })

  it('rejects an empty DEBUG_LOG_FILE', () => {
    expect(invalidVariablesOf({ ...validEnvironment, DEBUG_LOG_FILE: '' })).toEqual(['DEBUG_LOG_FILE'])
  })

  it('loads with APP_DEPLOYED=1 alone, and with DEBUG_LOG_FILE alone as before (004 FR-004)', () => {
    expect(configOf({ ...validEnvironment, APP_DEPLOYED: '1' })).toEqual(configOf(validEnvironment))
    expect(configOf({ ...validEnvironment, DEBUG_LOG_FILE: '/tmp/debug.jsonl' }).debugLogFile).toBe('/tmp/debug.jsonl')
  })

  it('refuses the debug log on the deployed server, naming DEBUG_LOG_FILE and never its value (004 FR-004)', () => {
    const result = loadConfig({
      ...validEnvironment,
      APP_DEPLOYED: '1',
      DEBUG_LOG_FILE: '/srv/secret-debug-place.jsonl',
    })

    expect(result).toEqual({
      outcome: ConfigOutcome.Invalid,
      invalidVariables: ['DEBUG_LOG_FILE'],
      message: 'Invalid or missing environment variables: DEBUG_LOG_FILE',
    })
    expect(JSON.stringify(result)).not.toContain('secret-debug-place')
  })

  it.each(['', '0', 'true', 'yes', '01', '1 ', 'TRUE'])('takes only 1 as APP_DEPLOYED, not %j', (deployed) => {
    expect(invalidVariablesOf({ ...validEnvironment, APP_DEPLOYED: deployed })).toEqual(['APP_DEPLOYED'])
  })

  it('relays no map tile from OpenStreetMap without MAP_TILES_CONTACT, and carries the contact when it is set (003 research R1)', () => {
    expect(configOf(validEnvironment)).not.toHaveProperty('mapTilesContact')
    expect(configOf({ ...validEnvironment, MAP_TILES_CONTACT: 'carte@example.ch' }).mapTilesContact).toBe(
      'carte@example.ch',
    )
    expect(configOf({ ...validEnvironment, MAP_TILES_CONTACT: 'https://example.ch/contact' }).mapTilesContact).toBe(
      'https://example.ch/contact',
    )
  })

  it('takes a contact of 1 to 200 printable ASCII characters, since it becomes a header value', () => {
    expect(configOf({ ...validEnvironment, MAP_TILES_CONTACT: 'a' }).mapTilesContact).toBe('a')
    expect(configOf({ ...validEnvironment, MAP_TILES_CONTACT: 'a'.repeat(200) }).mapTilesContact).toHaveLength(200)

    for (const contact of [
      '',
      'a'.repeat(201),
      'carte@example.ch\r\nX-Injected: 1',
      'carte\n',
      'é@example.ch',
      'a\tb',
    ]) {
      expect(invalidVariablesOf({ ...validEnvironment, MAP_TILES_CONTACT: contact })).toEqual(['MAP_TILES_CONTACT'])
    }
  })

  it('names MAP_TILES_CONTACT when it is refused, never its value', () => {
    const result = loadConfig({ ...validEnvironment, MAP_TILES_CONTACT: 'secret@example.ch\n' })

    expect(result).toMatchObject({
      outcome: ConfigOutcome.Invalid,
      message: 'Invalid or missing environment variables: MAP_TILES_CONTACT',
    })
    expect(JSON.stringify(result)).not.toContain('secret@example.ch')
  })

  it('has no public origin without APP_PUBLIC_ORIGIN (006 contracts/accesses-command.md)', () => {
    expect(configOf(validEnvironment)).not.toHaveProperty('publicOrigin')
  })

  it.each([
    ['https://ussa.example', 'https://ussa.example'],
    ['https://ussa.example/', 'https://ussa.example'],
    ['https://USSA.example:443', 'https://ussa.example'],
    ['https://ussa.example:8443', 'https://ussa.example:8443'],
  ])('reads the public origin %s as %s', (written, origin) => {
    expect(configOf({ ...validEnvironment, APP_PUBLIC_ORIGIN: written }).publicOrigin).toBe(origin)
  })

  it.each([
    '',
    'ussa.example',
    'https://',
    'http://ussa.example',
    'https:ussa.example',
    'https://someone@ussa.example',
    'https://someone:secret@ussa.example',
    'https://@ussa.example',
    'https://ussa.example/app',
    'https://ussa.example//',
    'https://ussa.example/..',
    'https://ussa.example?',
    'https://ussa.example/?from=mail',
    'https://ussa.example#',
    'https://ussa.example/#token=',
    'https://ussa.example\\app',
    'https://ussa.example:99999',
    ' https://ussa.example',
    'https://ussa.example\n',
    'https://ussa.example, https://other.example',
  ])('refuses the public origin %j (owner precision of 2026-12-06)', (origin) => {
    expect(invalidVariablesOf({ ...validEnvironment, APP_PUBLIC_ORIGIN: origin })).toEqual(['APP_PUBLIC_ORIGIN'])
  })

  it('names every invalid variable, and only names', () => {
    const result = loadConfig({ PORT: 'x', OJP_API_KEY: apiKey, APP_ACCESS_TOKEN: 'short' })
    expect(result).toEqual({
      outcome: ConfigOutcome.Invalid,
      invalidVariables: ['APP_ACCESS_TOKEN', 'PORT', 'DATA_DIR'],
      message: 'Invalid or missing environment variables: APP_ACCESS_TOKEN, PORT, DATA_DIR',
    })
  })
})
