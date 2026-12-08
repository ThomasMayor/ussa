import { randomBytes } from 'node:crypto'
import { open, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util'
import { never } from '@nearby-departures/core'
import encodeQR from 'qr'
import { z } from 'zod'
import { FilesWriteOutcome, writeFilesAtomically } from '../remote-files/atomic-files.ts'
import { dayKeyOf } from '../swiss-day.ts'
import { AccessState, accessStateOf } from './access-state.ts'
import {
  type Access,
  accessDaySchema,
  type AccessesFile,
  accessesFileName,
  accessesFileSchema,
  accessLabelSchema,
  AccessListState,
  readAccessList,
} from './accesses-file.ts'
import { tokenDigest } from './token-digest.ts'

export const accessesArgument = 'accesses'
export const accessesLockName = 'accesses.lock'

const tokenBytes = 32
const noEndDay = 'none'
const clearScreenAndHistory = '\u001B[2J\u001B[3J\u001B[H'

enum AccessesVerb {
  Create = 'create',
  List = 'list',
  Withdraw = 'withdraw',
  Renew = 'renew',
  End = 'end',
}

export interface AccessesTerminal {
  isInteractive: boolean
  print(text: string): void
  waitForEnter(): Promise<void>
}

export interface AccessesCommandOptions {
  dataDirectory: string
  publicOrigin?: string
  isSharedTokenAccepted: boolean
  terminal: AccessesTerminal
  now?: number
}

interface CommandContext extends AccessesCommandOptions {
  now: number
}

interface IssuedAccess {
  access: Access
  token: string
}

class Refusal extends Error {}

const labelOption = { label: { type: 'string' } } as const
const linkOptions = { ends: { type: 'string' }, 'show-link': { type: 'boolean' } } as const

function parsed<Options extends ParseArgsOptionsConfig>(
  argumentsGiven: readonly string[],
  options: Options,
  positionalCount: number,
  usage: string,
) {
  const refusal = new Refusal(`Unexpected arguments. Use: ${accessesArgument} ${usage}`)
  try {
    const reading = parseArgs({ args: [...argumentsGiven], options, allowPositionals: true, strict: true })
    if (reading.positionals.length === positionalCount) {
      return reading
    }
  } catch {
    throw refusal
  }

  throw refusal
}

function labelOf(written: string | undefined): string | undefined {
  if (written !== undefined && !accessLabelSchema.safeParse(written).success) {
    throw new Refusal('The label must have 1 to 40 characters, without any control character.')
  }

  return written
}

function dayOf(written: string): string {
  const day = accessDaySchema.safeParse(written)
  if (!day.success) {
    throw new Refusal('The end day must be an existing day written YYYY-MM-DD.')
  }

  return day.data
}

function comingDayOf(written: string | undefined, now: number): string | undefined {
  const day = written === undefined ? undefined : dayOf(written)
  if (day !== undefined && day < dayKeyOf(now)) {
    throw new Refusal('The end day is already past.')
  }

  return day
}

function originOf({ publicOrigin, terminal }: CommandContext): string {
  if (!terminal.isInteractive) {
    throw new Refusal('The link is shown only in a terminal: run this command in one, without redirecting it.')
  }

  if (publicOrigin === undefined) {
    throw new Refusal('APP_PUBLIC_ORIGIN is not set: no activation link can be made.')
  }

  return publicOrigin
}

function heldFile({ dataDirectory }: CommandContext): AccessesFile {
  const list = readAccessList(dataDirectory)
  switch (list.state) {
    case AccessListState.Absent:
      return { schemaVersion: 1, nextId: 1, accesses: [] }
    case AccessListState.Usable:
      return list.file
    case AccessListState.Unusable:
      throw new Refusal(`${accessesFileName} cannot be read: nothing was changed.`)
    default:
      return never(list)
  }
}

function accessOf(file: AccessesFile, written: string | undefined): Access {
  const access = file.accesses.find(({ id }) => String(id) === written)
  if (access === undefined) {
    throw new Refusal('No access has this id.')
  }

  return access
}

function withAccess(file: AccessesFile, changed: Access): AccessesFile {
  return { ...file, accesses: file.accesses.map((access) => (access.id === changed.id ? changed : access)) }
}

function withEndDay({ id, label, fingerprint, createdOn }: Access, endsOn: string | undefined): Access {
  return {
    id,
    ...(label === undefined ? {} : { label }),
    fingerprint,
    createdOn,
    ...(endsOn === undefined ? {} : { endsOn }),
  }
}

async function takeLock(path: string): Promise<void> {
  try {
    const lock = await open(path, 'wx')
    await lock.close()
  } catch (error) {
    throw z.object({ code: z.literal('EEXIST') }).safeParse(error).success
      ? new Refusal(`Another accesses command is running. If none is, one was stopped halfway: remove ${path}.`)
      : new Refusal('The data folder cannot be written: nothing was changed.')
  }
}

async function changeFile<Result>(
  context: CommandContext,
  change: (file: AccessesFile) => { file: AccessesFile; result: Result },
): Promise<Result> {
  const { dataDirectory } = context
  const lockPath = join(dataDirectory, accessesLockName)
  await takeLock(lockPath)
  try {
    const { file, result } = change(heldFile(context))
    if (!accessesFileSchema.safeParse(file).success) {
      throw new Refusal(`The change would make ${accessesFileName} invalid (a wrong day?): nothing was changed.`)
    }

    const write = await writeFilesAtomically(dataDirectory, [[accessesFileName, `${JSON.stringify(file)}\n`]])
    if (write.outcome === FilesWriteOutcome.Failed) {
      throw new Refusal(`${accessesFileName} could not be written: nothing was changed.`)
    }

    return result
  } finally {
    await rm(lockPath, { force: true })
  }
}

function newToken(): string {
  return randomBytes(tokenBytes).toString('base64url')
}

function fingerprintOf(token: string): string {
  return tokenDigest(token).toString('hex')
}

async function showLink(
  { access, token }: IssuedAccess,
  origin: string,
  isLinkShown: boolean,
  terminal: AccessesTerminal,
): Promise<void> {
  const link = `${origin}/#token=${token}`
  const end = access.endsOn === undefined ? 'no end day' : `until ${access.endsOn}`
  terminal.print(`Access ${String(access.id)} (${access.label ?? 'no label'}), ${end}.`)
  terminal.print('This QR code is the access itself: never photograph, capture, send or paste it.')
  terminal.print(encodeQR(link, 'term'))
  if (isLinkShown) {
    terminal.print('Warning: the link below is the access in clear. Whoever reads it can use the app.')
    terminal.print(link)
  }

  terminal.print('It is shown only now. Press Enter once the phone has read it, to clear the screen.')
  await terminal.waitForEnter()
  terminal.print(
    `${clearScreenAndHistory}The terminal was asked to clear its screen and history: a precaution, not a guarantee.`,
  )
}

async function create(argumentsGiven: readonly string[], context: CommandContext): Promise<void> {
  const usage = 'create [--label <text>] [--ends <YYYY-MM-DD>] [--show-link]'
  const { values } = parsed(argumentsGiven, { ...labelOption, ...linkOptions }, 0, usage)
  const label = labelOf(values.label)
  const endsOn = comingDayOf(values.ends, context.now)
  const origin = originOf(context)
  const token = newToken()
  const access = await changeFile(context, (file) => {
    const withoutEndDay: Access = {
      id: file.nextId,
      ...(label === undefined ? {} : { label }),
      fingerprint: fingerprintOf(token),
      createdOn: dayKeyOf(context.now),
    }
    const created = withEndDay(withoutEndDay, endsOn)

    return { file: { ...file, nextId: file.nextId + 1, accesses: [...file.accesses, created] }, result: created }
  })

  await showLink({ access, token }, origin, values['show-link'] === true, context.terminal)
}

async function renew(argumentsGiven: readonly string[], context: CommandContext): Promise<void> {
  const { values, positionals } = parsed(
    argumentsGiven,
    linkOptions,
    1,
    'renew <id> [--ends <YYYY-MM-DD>] [--show-link]',
  )
  const endsOn = comingDayOf(values.ends, context.now)
  const origin = originOf(context)
  const token = newToken()
  const access = await changeFile(context, (file) => {
    const held = accessOf(file, positionals[0])
    const renewed = { ...withEndDay(held, endsOn ?? held.endsOn), fingerprint: fingerprintOf(token) }
    if (accessStateOf(renewed, context.now) === AccessState.Ended) {
      throw new Refusal('This access has ended: give it a new end day with --ends, or none with the end command.')
    }

    return { file: withAccess(file, renewed), result: renewed }
  })

  await showLink({ access, token }, origin, values['show-link'] === true, context.terminal)
}

async function withdraw(argumentsGiven: readonly string[], context: CommandContext): Promise<void> {
  const { positionals } = parsed(argumentsGiven, {}, 1, 'withdraw <id>')
  const { id } = await changeFile(context, (file) => {
    const withdrawn = accessOf(file, positionals[0])

    return { file: { ...file, accesses: file.accesses.filter((access) => access !== withdrawn) }, result: withdrawn }
  })

  context.terminal.print(`Access ${String(id)} withdrawn.`)
}

async function end(argumentsGiven: readonly string[], context: CommandContext): Promise<void> {
  const { positionals } = parsed(argumentsGiven, {}, 2, `end <id> <YYYY-MM-DD|${noEndDay}>`)
  const [writtenId, writtenDay = ''] = positionals
  const endsOn = writtenDay === noEndDay ? undefined : dayOf(writtenDay)
  const { id } = await changeFile(context, (file) => {
    const held = accessOf(file, writtenId)
    if (endsOn !== undefined && endsOn < held.createdOn) {
      throw new Refusal('The end day is before the day this access was created.')
    }

    return { file: withAccess(file, withEndDay(held, endsOn)), result: held }
  })

  context.terminal.print(
    endsOn === undefined
      ? `Access ${String(id)} has no end day.`
      : `Access ${String(id)} ends on ${endsOn}, that day included.`,
  )
}

function stateText(access: Access, now: number): string {
  const state = accessStateOf(access, now)
  switch (state) {
    case AccessState.Active:
      return 'active'
    case AccessState.Ended:
      return `ended on ${access.endsOn ?? ''}`
    default:
      return never(state)
  }
}

function list(argumentsGiven: readonly string[], context: CommandContext): void {
  parsed(argumentsGiven, {}, 0, 'list')
  const { accesses } = heldFile(context)
  const lines = accesses.map((access) =>
    [
      String(access.id),
      access.label ?? '-',
      stateText(access, context.now),
      `created ${access.createdOn}`,
      access.endsOn === undefined ? 'no end day' : `ends ${access.endsOn}`,
    ].join(' | '),
  )

  context.terminal.print(lines.length === 0 ? 'No per-person access.' : lines.join('\n'))
  context.terminal.print(`The shared token is ${context.isSharedTokenAccepted ? '' : 'not '}accepted.`)
}

async function runVerb(argumentsGiven: readonly string[], context: CommandContext): Promise<void> {
  const reading = z.enum(AccessesVerb).safeParse(argumentsGiven[0])
  if (!reading.success) {
    throw new Refusal(`Use: ${accessesArgument} ${Object.values(AccessesVerb).join('|')}`)
  }

  const verb = reading.data
  const rest = argumentsGiven.slice(1)
  switch (verb) {
    case AccessesVerb.Create:
      await create(rest, context)
      return
    case AccessesVerb.List:
      list(rest, context)
      return
    case AccessesVerb.Withdraw:
      await withdraw(rest, context)
      return
    case AccessesVerb.Renew:
      await renew(rest, context)
      return
    case AccessesVerb.End:
      await end(rest, context)
      return
    default:
      never(verb)
  }
}

export async function runAccessesCommand(
  argumentsGiven: readonly string[],
  options: AccessesCommandOptions,
): Promise<0 | 1> {
  try {
    await runVerb(argumentsGiven, { ...options, now: options.now ?? Date.now() })
    return 0
  } catch (error) {
    if (error instanceof Refusal) {
      options.terminal.print(error.message)
      return 1
    }

    throw error
  }
}
