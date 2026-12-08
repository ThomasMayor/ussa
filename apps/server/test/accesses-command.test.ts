import { once } from 'node:events'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { accessTokenSchema, ActivationTextOutcome, readActivationText } from '@nearby-departures/core'
import decodeQR from 'qr/decode.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { accessesLockName, type AccessesTerminal, runAccessesCommand } from '../src/accesses/accesses-command.ts'
import { type AccessesFile, accessesFileName, accessesFileSchema } from '../src/accesses/accesses-file.ts'
import { createAccessesTerminal } from '../src/accesses/accesses-terminal.ts'
import {
  annaAccess,
  annaAccessWithoutLabel,
  benAccess,
  replaceFile,
  sha256Of,
  writeAccesses,
} from './support/accesses.ts'

const publicOrigin = 'https://ussa.example'
const now = Date.parse('2026-12-10T12:00:00+01:00')
const clearing = '\u001B[2J\u001B[3J\u001B[H'
const escapeCharacter = '\u001B'
const qrCell = new RegExp(`${escapeCharacter}\\[([\\d;]+)m {2}${escapeCharacter}\\[0m`, 'g')
const lightCell = '1;47'
const pixelsPerCell = 4

let dataDirectory: string

beforeEach(async () => {
  dataDirectory = await mkdtemp(join(tmpdir(), 'nearby-departures-accesses-command-'))
})

afterEach(async () => {
  await rm(dataDirectory, { recursive: true, force: true })
})

interface RunOptions {
  hasOrigin?: boolean
  isInteractive?: boolean
  isSharedTokenAccepted?: boolean
  time?: number
  onWait?: () => void | Promise<void>
}

async function run(argumentsGiven: string[], options: RunOptions = {}) {
  let beforeEnter = ''
  let printed = ''
  const terminal: AccessesTerminal = {
    isInteractive: options.isInteractive ?? true,
    print: (text) => {
      printed += `${text}\n`
    },
    waitForEnter: async () => {
      beforeEnter = printed
      await options.onWait?.()
    },
  }
  const exitCode = await runAccessesCommand(argumentsGiven, {
    dataDirectory,
    isSharedTokenAccepted: options.isSharedTokenAccepted ?? true,
    terminal,
    now: options.time ?? now,
    ...(options.hasOrigin === false ? {} : { publicOrigin }),
  })

  return { exitCode, printed, beforeEnter }
}

async function fileText(): Promise<string> {
  return readFile(join(dataDirectory, accessesFileName), 'utf8')
}

async function file(): Promise<AccessesFile> {
  return accessesFileSchema.parse(JSON.parse(await fileText()))
}

function linkOfQrCode(printed: string): string {
  const rows = printed
    .split('\n')
    .map((line) => [...line.matchAll(qrCell)].map((cell) => cell[1] === lightCell))
    .filter((row) => row.length > 0)
  const side = rows.length * pixelsPerCell
  const data = new Uint8Array(side * side * 4).fill(255)
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const isLight = rows[Math.floor(y / pixelsPerCell)]?.[Math.floor(x / pixelsPerCell)] ?? true
      data.fill(isLight ? 255 : 0, (y * side + x) * 4, (y * side + x) * 4 + 3)
    }
  }

  return decodeQR({ width: side, height: side, data })
}

function tokenOfQrCode(printed: string): string {
  const reading = readActivationText(linkOfQrCode(printed), publicOrigin)
  if (reading.outcome !== ActivationTextOutcome.Link) {
    throw new Error(`The QR code reads as ${reading.outcome}`)
  }

  return reading.token
}

describe('accesses create (006 contracts/accesses-command.md)', () => {
  it('writes the fingerprint of a new token and draws its activation link as a QR code', async () => {
    const { exitCode, beforeEnter } = await run(['create', '--label', 'Anna', '--ends', '2027-01-31'])
    const token = tokenOfQrCode(beforeEnter)

    expect(exitCode).toBe(0)
    expect(linkOfQrCode(beforeEnter)).toBe(`${publicOrigin}/#token=${token}`)
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Buffer.from(token, 'base64url')).toHaveLength(32)
    expect(accessTokenSchema.safeParse(token).success).toBe(true)
    expect(await file()).toEqual({
      schemaVersion: 1,
      nextId: 2,
      accesses: [{ id: 1, label: 'Anna', fingerprint: sha256Of(token), createdOn: '2026-12-10', endsOn: '2027-01-31' }],
    })
  })

  it('never prints the token as text, nor keeps it anywhere', async () => {
    const { printed, beforeEnter } = await run(['create'])
    const token = tokenOfQrCode(beforeEnter)

    expect(printed).not.toContain(token)
    expect(printed).not.toContain('#token=')
    expect(printed).not.toContain(sha256Of(token))
    expect(await fileText()).not.toContain(token)
    expect(await readdir(dataDirectory)).toEqual([accessesFileName])
  })

  it('prints the link as text only with --show-link, after a warning', async () => {
    const { beforeEnter } = await run(['create', '--show-link'])
    const link = linkOfQrCode(beforeEnter)

    expect(beforeEnter).toContain(link)
    expect(beforeEnter.indexOf('Warning')).toBeGreaterThan(-1)
    expect(beforeEnter.indexOf('Warning')).toBeLessThan(beforeEnter.indexOf(link))
  })

  it('makes another token and another id each time, never reusing the id of a withdrawn access', async () => {
    const first = tokenOfQrCode((await run(['create'])).beforeEnter)
    const second = tokenOfQrCode((await run(['create'])).beforeEnter)
    await run(['withdraw', '2'])
    await run(['create'])

    expect(second).not.toBe(first)
    expect((await file()).accesses.map(({ id }) => id)).toEqual([1, 3])
  })

  it('clears the screen and its history after Enter only, without promising it', async () => {
    const { printed, beforeEnter } = await run(['create'])

    expect(beforeEnter).not.toContain(clearing)
    expect(printed.slice(beforeEnter.length).startsWith(clearing)).toBe(true)
    expect(printed.slice(beforeEnter.length)).toContain('not a guarantee')
  })

  it('lets another command run while it waits for Enter', async () => {
    const { exitCode } = await run(['create'], {
      onWait: async () => {
        expect((await run(['create'])).exitCode).toBe(0)
      },
    })

    expect(exitCode).toBe(0)
    expect((await file()).accesses).toHaveLength(2)
  })

  it('takes the day in Zurich as the creation day', async () => {
    await run(['create'], { time: Date.parse('2026-12-10T23:30:00Z') })

    expect((await file()).accesses[0]?.createdOn).toBe('2026-12-11')
  })
})

describe('accesses list', () => {
  it('prints one line per access and the state of the shared token, never a token or a fingerprint', async () => {
    writeAccesses(dataDirectory, [
      { ...annaAccessWithoutLabel, endsOn: '2026-12-09' },
      { ...benAccess, endsOn: '2026-12-10' },
      { ...benAccess, id: 3, label: 'Chloé', fingerprint: 'c'.repeat(64) },
    ])
    const { exitCode, printed } = await run(['list'])

    expect(exitCode).toBe(0)
    expect(printed.trimEnd().split('\n')).toEqual([
      '1 | - | ended on 2026-12-09 | created 2026-12-07 | ends 2026-12-09',
      '2 | Ben | active | created 2026-12-08 | ends 2026-12-10',
      '3 | Chloé | active | created 2026-12-08 | no end day',
      'The shared token is accepted.',
    ])
    expect(printed).not.toMatch(/[0-9a-f]{64}/)
  })

  it('says that there is no access, and that the shared token is off', async () => {
    const { exitCode, printed } = await run(['list'], { isSharedTokenAccepted: false, hasOrigin: false })

    expect(exitCode).toBe(0)
    expect(printed).toBe('No per-person access.\nThe shared token is not accepted.\n')
    expect(await readdir(dataDirectory)).toEqual([])
  })
})

describe('accesses withdraw, renew and end', () => {
  beforeEach(() => {
    writeAccesses(dataDirectory, [annaAccess, { ...benAccess, endsOn: '2027-01-31' }], 3)
  })

  it('withdraws one access and leaves the others', async () => {
    expect(await run(['withdraw', '1'])).toMatchObject({ exitCode: 0, printed: 'Access 1 withdrawn.\n' })
    expect(await file()).toEqual({ schemaVersion: 1, nextId: 3, accesses: [{ ...benAccess, endsOn: '2027-01-31' }] })
  })

  it('renews an access: a new token, the same id, label and days', async () => {
    const { exitCode, beforeEnter, printed } = await run(['renew', '2'])
    const token = tokenOfQrCode(beforeEnter)

    expect(exitCode).toBe(0)
    expect(printed).not.toContain(token)
    expect((await file()).accesses).toEqual([
      annaAccess,
      { ...benAccess, endsOn: '2027-01-31', fingerprint: sha256Of(token) },
    ])
  })

  it('renews an access until another day', async () => {
    const { beforeEnter } = await run(['renew', '2', '--ends', '2027-06-30', '--show-link'])

    expect(beforeEnter).toContain(linkOfQrCode(beforeEnter))
    expect((await file()).accesses[1]?.endsOn).toBe('2027-06-30')
  })

  it('refuses to renew an ended access without a new end day: its link would not work', async () => {
    const before = await fileText()
    const time = Date.parse('2027-02-01T08:00:00+01:00')
    const { exitCode, printed } = await run(['renew', '2'], { time })

    expect(exitCode).toBe(1)
    expect(printed).toContain('--ends')
    expect(await fileText()).toBe(before)
    expect((await run(['renew', '2', '--ends', '2027-02-01'], { time })).exitCode).toBe(0)
  })

  it('sets, changes and clears an end day', async () => {
    expect(await run(['end', '1', '2026-12-31'])).toMatchObject({
      exitCode: 0,
      printed: 'Access 1 ends on 2026-12-31, that day included.\n',
    })
    expect((await file()).accesses[0]).toEqual({ ...annaAccess, endsOn: '2026-12-31' })

    expect((await run(['end', '1', annaAccess.createdOn])).exitCode).toBe(0)
    expect((await file()).accesses[0]).toEqual({ ...annaAccess, endsOn: annaAccess.createdOn })

    expect(await run(['end', '1', 'none'])).toMatchObject({ exitCode: 0, printed: 'Access 1 has no end day.\n' })
    expect((await file()).accesses[0]).toEqual(annaAccess)
  })
})

describe('what the commands refuse, in one line and writing nothing', () => {
  it.each([
    ['no verb', []],
    ['an unknown verb', ['remove', '1']],
    ['an unknown option', ['create', '--token', 'abc']],
    ['an option of another verb', ['withdraw', '1', '--ends', '2027-01-31']],
    ['an argument too many', ['create', 'Anna']],
    ['an argument too few', ['withdraw']],
    ['an unknown id', ['withdraw', '7']],
    ['an unknown id to renew', ['renew', '7']],
    ['an unknown id to end', ['end', '7', 'none']],
    ['an id that is no number', ['withdraw', '1x']],
    ['an option without its value', ['create', '--label']],
    ['an empty label', ['create', '--label', '']],
    ['a label of 41 characters', ['create', '--label', 'a'.repeat(41)]],
    ['a control character in a label', ['create', '--label', 'Anna\u001B[2J']],
    ['a line break in a label', ['create', '--label', 'Anna\nBen']],
    ['a day that does not exist', ['create', '--ends', '2027-02-30']],
    ['another way to write a day', ['create', '--ends', '31.01.2027']],
    ['a day already past', ['create', '--ends', '2026-12-09']],
    ['a past day to renew', ['renew', '1', '--ends', '2026-12-09']],
    ['an end before the creation', ['end', '1', '2026-12-06']],
    ['an end day that does not exist', ['end', '1', '2027-13-01']],
  ])('refuses %s', async (_case, argumentsGiven) => {
    writeAccesses(dataDirectory, [annaAccess, benAccess], 3)
    const before = await fileText()
    const { exitCode, printed, beforeEnter } = await run(argumentsGiven)

    expect(exitCode).toBe(1)
    expect(printed.trimEnd().split('\n')).toHaveLength(1)
    expect(printed).not.toContain('\u001B')
    expect(beforeEnter).toBe('')
    expect(await fileText()).toBe(before)
    expect(await readdir(dataDirectory)).toEqual([accessesFileName])
  })

  it.each([[['create']], [['renew', '1']]])('refuses %j without APP_PUBLIC_ORIGIN, named', async (argumentsGiven) => {
    writeAccesses(dataDirectory, [annaAccess])
    const before = await fileText()
    const { exitCode, printed } = await run(argumentsGiven, { hasOrigin: false })

    expect(exitCode).toBe(1)
    expect(printed).toContain('APP_PUBLIC_ORIGIN')
    expect(await fileText()).toBe(before)
  })

  it.each([[['create']], [['list']], [['withdraw', '1']], [['renew', '1']], [['end', '1', 'none']]])(
    'refuses %j over a file it cannot read, and never replaces it',
    async (argumentsGiven) => {
      replaceFile(dataDirectory, '{"schemaVersion":1')
      const { exitCode, printed } = await run(argumentsGiven)

      expect(exitCode).toBe(1)
      expect(printed).toContain(accessesFileName)
      expect(printed).not.toContain('schemaVersion')
      expect(await fileText()).toBe('{"schemaVersion":1')
      expect(await readdir(dataDirectory)).toEqual([accessesFileName])
    },
  )

  it('refuses a second command while one holds the lock, naming a lock left behind, and removes only its own', async () => {
    writeAccesses(dataDirectory, [annaAccess])
    const lockPath = join(dataDirectory, accessesLockName)
    writeFileSync(lockPath, '')
    const before = await fileText()

    for (const argumentsGiven of [['create'], ['withdraw', '1'], ['renew', '1'], ['end', '1', 'none']]) {
      const { exitCode, printed } = await run(argumentsGiven)
      expect(exitCode).toBe(1)
      expect(printed).toContain(lockPath)
    }

    expect(existsSync(lockPath)).toBe(true)
    expect(await fileText()).toBe(before)
    expect((await run(['list'])).exitCode).toBe(0)
  })

  it('lets only one of two commands started together change the file at a time, and loses no change', async () => {
    const results = await Promise.all([run(['create']), run(['create']), run(['create'])])
    const created = results.filter(({ exitCode }) => exitCode === 0)

    expect(created.length).toBeGreaterThan(0)
    expect((await file()).accesses.map(({ fingerprint }) => fingerprint).toSorted()).toEqual(
      created.map(({ beforeEnter }) => sha256Of(tokenOfQrCode(beforeEnter))).toSorted(),
    )
    expect(await readdir(dataDirectory)).toEqual([accessesFileName])
  })

  it.each([[['create', '--show-link']], [['renew', '1']]])(
    'refuses %j outside a terminal: the link would be lost, or end in a file',
    async (argumentsGiven) => {
      writeAccesses(dataDirectory, [annaAccess])
      const before = await fileText()
      const { exitCode, printed, beforeEnter } = await run(argumentsGiven, { isInteractive: false })

      expect(exitCode).toBe(1)
      expect(printed.trimEnd().split('\n')).toHaveLength(1)
      expect(beforeEnter).toBe('')
      expect(await fileText()).toBe(before)
    },
  )

  it('lists, withdraws and ends accesses outside a terminal', async () => {
    writeAccesses(dataDirectory, [annaAccess])

    for (const argumentsGiven of [['list'], ['end', '1', 'none'], ['withdraw', '1']]) {
      expect((await run(argumentsGiven, { isInteractive: false })).exitCode).toBe(0)
    }
  })

  it('never writes a file it could not read again, such as one whose creation day is still to come', async () => {
    writeAccesses(dataDirectory, [{ ...annaAccess, createdOn: '2026-12-11' }])
    const before = await fileText()
    const { exitCode, printed } = await run(['renew', '1', '--ends', '2026-12-10'])

    expect(exitCode).toBe(1)
    expect(printed).toContain('nothing was changed')
    expect(await fileText()).toBe(before)
    expect(await readdir(dataDirectory)).toEqual([accessesFileName])
  })

  it('refuses in one line when the data folder cannot be written', async () => {
    await rm(dataDirectory, { recursive: true })
    const { exitCode, printed } = await run(['create'])

    expect(exitCode).toBe(1)
    expect(printed).toBe('The data folder cannot be written: nothing was changed.\n')
    expect(existsSync(dataDirectory)).toBe(false)
  })

  it('draws no code when the file could not be written', async () => {
    mkdirSync(join(dataDirectory, `${accessesFileName}.tmp`))
    const { exitCode, printed, beforeEnter } = await run(['create'])

    expect(exitCode).toBe(1)
    expect(beforeEnter).toBe('')
    expect(printed).not.toContain('\u001B')
    expect(existsSync(join(dataDirectory, accessesFileName))).toBe(false)
    expect(existsSync(join(dataDirectory, accessesLockName))).toBe(false)
  })
})

describe('the terminal of the commands', () => {
  it.each([
    ['Enter', '\n'],
    ['Enter after some text', 'ok\n'],
  ])('goes on at %s', async (_case, typed) => {
    const input = new PassThrough()
    const terminal = createAccessesTerminal(input, new PassThrough())
    const waiting = terminal.waitForEnter()
    input.write(typed)

    await expect(waiting).resolves.toBeUndefined()
  })

  it('goes on at the end of the input, so that the screen is cleared anyway', async () => {
    const input = new PassThrough()
    const waiting = createAccessesTerminal(input, new PassThrough()).waitForEnter()
    input.end()

    await expect(waiting).resolves.toBeUndefined()
  })

  it('goes on at Ctrl-C in a terminal, so that the screen is cleared anyway', async () => {
    const input = Object.assign(new PassThrough(), { isTTY: true })
    const output = Object.assign(new PassThrough(), { isTTY: true })
    const waiting = createAccessesTerminal(input, output).waitForEnter()
    input.write('\u0003')

    await expect(waiting).resolves.toBeUndefined()
  })

  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
    [undefined, undefined, false],
  ])(
    'is interactive with an input of terminal %s and an output of terminal %s: %s',
    (inputTTY, outputTTY, expected) => {
      const input = Object.assign(new PassThrough(), inputTTY === undefined ? {} : { isTTY: inputTTY })
      const output = Object.assign(new PassThrough(), outputTTY === undefined ? {} : { isTTY: outputTTY })

      expect(createAccessesTerminal(input, output).isInteractive).toBe(expected)
    },
  )

  it('prints each text on lines of its own', async () => {
    const output = new PassThrough()
    createAccessesTerminal(new PassThrough(), output).print('Access 1 withdrawn.')
    await once(output, 'readable')

    expect(String(output.read())).toBe('Access 1 withdrawn.\n')
  })
})
