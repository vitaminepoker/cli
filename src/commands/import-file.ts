import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import {
  open,
  readdir,
  readFile,
  realpath,
  stat,
  type FileHandle
} from 'node:fs/promises'
import path from 'node:path'

import type { Command } from 'commander'
import { z } from 'zod'

import {
  DETECTED_SITE,
  IMPORT_ID_PATTERN,
  IMPORT_UPLOAD_LIMIT_BYTES,
  importUploadPath,
  listTools,
  MAX_FILE_NAME_LENGTH,
  PUBLIC_API_PATH,
  PUBLIC_ERROR_CODE,
  PUBLIC_ERRORS,
  PUBLIC_IMPORT_STATUS,
  publicErrorSchema,
  READ_SITES,
  readSiteChoice,
  siteDisplayName,
  uploadImportOutputSchema,
  type DetectedSite,
  type PublicError,
  type PublicImportView
} from '@repo/api-contract/client'
import {
  DETECTED_FORMAT,
  detectFormat,
  OTHER_SITE,
  type FormatDetection,
  type OtherSite
} from '@repo/hand-history/detect'
import {
  packZip,
  PackZipError,
  type ZipEntry
} from '@repo/hand-history/pack-zip'
import {
  isMetadataMember,
  isZip,
  MAX_MEMBER_BYTES,
  ZipError,
  zipMembers
} from '@repo/hand-history/zip'

import { callTool, CHECK_ADDRESS_AND_VERSION } from '../api-client.ts'
import {
  internalError,
  invalidUsage,
  localFailure,
  printFailure,
  type CliFailure
} from '../cli-error.ts'
import { openCall, type OpenedCall } from '../contract-commands.ts'
import type { ContractRouter } from '../contract-router.ts'
import { errorCode } from '../credentials.ts'
import type { Io } from '../io.ts'
import { addOutputOptions, type OutputOptions } from '../output-options.ts'
import {
  chooseFormat,
  jsonLine,
  OUTPUT_FORMAT,
  plainText,
  printUnknownForm
} from '../output.ts'
import type { RunState } from '../run-state.ts'
import { USER_AGENT } from '../version.ts'
import { builtInSummary } from './describe-commands.ts'

const CREATE_TOOL_NAME = 'create_import'
const HEAD_BYTES = 4096
const MAX_PROBED_MEMBERS = 20
const LARGEST = { file: MAX_MEMBER_BYTES, folder: 1024 * 1024 * 1024 } as const
const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000
const MIB = 1024 * 1024
const FOLDER_FILE_FLAGS =
  constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK

const IMPORT_HELP = [
  '',
  `vitamine import <path> imports a hand-history file of ${readSiteChoice()},`,
  'a zip file of them, all of one site, or a folder of them (its hand-history',
  'files of one site are packed into one zip file first; every other file is',
  'left out).',
  'It reads the first lines on this computer to find the site. When it',
  'recognises no hand history, it stops there and sends nothing. Otherwise it',
  'sends the name, the size, the SHA-256 and the site with create_import. Then',
  `it uploads the file itself, when the site is ${readSiteChoice()}; a file of`,
  'another site is not uploaded.',
  'The same file again answers the same import and uploads nothing.',
  'For a file or a folder named get, list or create, write ./list.',
  `Files larger than ${IMPORT_UPLOAD_LIMIT_BYTES / MIB} MiB are refused.`,
  'Examples:',
  '  vitamine import ~/Downloads/HH20260101.txt',
  '  vitamine import hands.zip --json'
].join('\n')

const OTHER_SITE_WIRE = {
  [OTHER_SITE.ggpoker]: DETECTED_SITE.ggpoker,
  [OTHER_SITE.winamax]: DETECTED_SITE.winamax,
  [OTHER_SITE.partypoker]: DETECTED_SITE.partypoker,
  [OTHER_SITE.pacific888]: DETECTED_SITE.pacific888,
  [OTHER_SITE.ipoker]: DETECTED_SITE.ipoker,
  [OTHER_SITE.wpn]: DETECTED_SITE.wpn,
  [OTHER_SITE.fullTilt]: DETECTED_SITE.fullTilt
} as const satisfies Record<OtherSite, DetectedSite>

type LocalFile = {
  name: string
  bytes: Uint8Array
  head: string
  leftOut: number
}

type Loaded = { ok: true; file: LocalFile } | { ok: false; error: PublicError }

const decoder = new TextDecoder('utf-8')

function headOf(bytes: Uint8Array) {
  return decoder.decode(bytes.subarray(0, HEAD_BYTES))
}

export function detectedSiteOf(detection: FormatDetection): DetectedSite {
  switch (detection.format) {
    case DETECTED_FORMAT.pokerstars:
      return DETECTED_SITE.pokerstars
    case DETECTED_FORMAT.otherSite:
      return OTHER_SITE_WIRE[detection.site]
    case DETECTED_FORMAT.unknown:
      return DETECTED_SITE.unknown
    default: {
      const _exhaustiveCheck: never = detection
      throw new Error(`Unhandled detection: ${String(_exhaustiveCheck)}`)
    }
  }
}

function tooLarge(): PublicError {
  return {
    code: PUBLIC_ERROR_CODE.payloadTooLarge,
    message: `The file is larger than ${IMPORT_UPLOAD_LIMIT_BYTES / MIB} MiB, so vitamine does not send it.`,
    hint: 'Split the hands into smaller files, and import each one.',
    retryable: PUBLIC_ERRORS.payload_too_large.retryable
  }
}

function unreadable(
  target: string,
  error: unknown,
  hint = 'Give the path of a hand-history file, a zip file or a folder.'
): PublicError {
  return invalidUsage(
    `vitamine cannot read ${plainText(target)} (${errorCode(error) ?? 'unknown error'}).`,
    hint
  )
}

function notRecognized(message: string): PublicError {
  return {
    code: PUBLIC_ERROR_CODE.formatNotSupported,
    message: `${message} vitamine sent nothing.`,
    hint: `Give hand histories of ${readSiteChoice()}, as the site saved them.`,
    retryable: PUBLIC_ERRORS.format_not_supported.retryable
  }
}

function recognizedHead(contents: readonly (() => Uint8Array)[]) {
  let fallback = ''
  let probed = 0
  for (const read of contents) {
    if (probed >= MAX_PROBED_MEMBERS) break
    const content = read()
    if (content.byteLength === 0) continue
    probed += 1
    const head = headOf(content)
    if (detectFormat(head).format !== DETECTED_FORMAT.unknown) return head
    if (fallback === '') fallback = head
  }
  return fallback
}

function zipHead(bytes: Uint8Array): string | PublicError {
  try {
    return recognizedHead(
      zipMembers(bytes)
        .filter((member) => member.size > 0 && !isMetadataMember(member.name))
        .map((member) => () => member.read())
    )
  } catch (error) {
    if (error instanceof ZipError) {
      return invalidUsage(
        `The zip file cannot be read (${error.code}).`,
        'Make the zip file again with plain zip compression and no password.'
      )
    }
    throw error
  }
}

const LAST_CONTROL_CODE = 0x1f
const DELETE_CODE = 0x7f

function fileNameOf(name: string) {
  return Array.from(name, (character) => {
    const code = character.charCodeAt(0)
    return code <= LAST_CONTROL_CODE || code === DELETE_CODE ? '_' : character
  })
    .join('')
    .slice(0, MAX_FILE_NAME_LENGTH)
}

class FolderChangedError extends Error {}

class FolderPartError extends Error {
  readonly part: string
  readonly reason: unknown

  constructor(part: string, reason: unknown) {
    super()
    this.part = part
    this.reason = reason
  }
}

const CODES_OF_A_CHANGE = new Set(['ELOOP', 'ENOENT', 'ENOTDIR'])

function isChange(reason: unknown) {
  return (
    reason instanceof FolderChangedError ||
    CODES_OF_A_CHANGE.has(errorCode(reason) ?? '')
  )
}

async function ofPart<Result>(
  part: string,
  work: () => Promise<Result>
): Promise<Result> {
  try {
    return await work()
  } catch (error) {
    throw new FolderPartError(part, error)
  }
}

async function folderFiles(folder: string, prefix = ''): Promise<string[]> {
  const entries = await ofPart(prefix, () =>
    readdir(path.join(folder, prefix), { withFileTypes: true })
  )
  const names: string[] = []
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.')) continue
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory())
      names.push(...(await folderFiles(folder, relative)))
    else if (entry.isFile()) names.push(relative)
  }
  return names
}

function isInside(root: string, file: string) {
  const [first] = path.relative(root, file).split(path.sep)
  return first !== '..' && !path.isAbsolute(path.relative(root, file))
}

type Fingerprint = { length: number; sha256: string }

function fingerprintOf(bytes: Uint8Array): Fingerprint {
  return {
    length: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex')
  }
}

async function fromFolderFile<Result>(
  root: string,
  name: string,
  read: (handle: FileHandle, size: number) => Promise<Result>
): Promise<Result> {
  const file = path.join(root, name)
  const handle = await open(file, FOLDER_FILE_FLAGS)
  try {
    const found = await handle.stat()
    if (
      !found.isFile() ||
      !isInside(root, await realpath(file)) ||
      found.ino !== (await stat(file)).ino
    ) {
      throw new FolderChangedError()
    }
    return await read(handle, found.size)
  } finally {
    await handle.close()
  }
}

function readHead(root: string, name: string) {
  return fromFolderFile(root, name, async (handle, size) => {
    const head = new Uint8Array(Math.min(size, HEAD_BYTES))
    const { bytesRead } = await handle.read(head, 0, head.byteLength, 0)
    return { head: head.subarray(0, bytesRead), size }
  })
}

function readWhole(
  root: string,
  name: string,
  head: Fingerprint,
  largest: number
) {
  return fromFolderFile(root, name, async (handle, size) => {
    if (size > largest) throw new FolderChangedError()
    const content = await handle.readFile()
    const start = fingerprintOf(content.subarray(0, head.length))
    if (content.byteLength > largest || start.sha256 !== head.sha256) {
      throw new FolderChangedError()
    }
    return content
  })
}

async function loadFolder(
  folder: string,
  limits: FolderLimits
): Promise<Loaded> {
  const root = await realpath(folder)
  const names = await folderFiles(root)
  if (names.length === 0) {
    return {
      ok: false,
      error: invalidUsage(
        'The folder holds no file.',
        'Give a folder of hand-history text files.'
      )
    }
  }
  const probes: {
    name: string
    site: DetectedSite
    size: number
    head: Fingerprint
  }[] = []
  for (const name of names) {
    const { head, size } = await ofPart(name, () => readHead(root, name))
    if (isZip(head)) {
      return {
        ok: false,
        error: invalidUsage(
          `${plainText(name)} in the folder has the form of a zip file, and vitamine sends only text files from a folder.`,
          'Move it out of the folder. If it holds hands, import it on its own with vitamine import <file>.'
        )
      }
    }
    const site =
      head.byteLength === 0
        ? DETECTED_SITE.unknown
        : detectedSiteOf(detectFormat(headOf(head)))
    probes.push({
      name,
      size,
      site,
      head: fingerprintOf(head)
    })
  }
  const folderSite =
    probes.find((probe) => READ_SITES.includes(probe.site))?.site ??
    probes.find((probe) => probe.site !== DETECTED_SITE.unknown)?.site ??
    DETECTED_SITE.unknown
  if (folderSite === DETECTED_SITE.unknown) {
    return {
      ok: false,
      error: notRecognized(
        'vitamine recognises no hand history in this folder.'
      )
    }
  }
  const keptProbes = probes.filter((probe) => probe.site === folderSite)
  let total = 0
  for (const { name, size } of keptProbes) {
    if (size > limits.file) {
      return {
        ok: false,
        error: {
          ...tooLarge(),
          message: `${plainText(name)} in the folder holds more than ${limits.file / MIB} MiB, so vitamine does not send it.`
        }
      }
    }
    total += size
    if (total > limits.folder) {
      return {
        ok: false,
        error: {
          ...tooLarge(),
          message: `The files of the folder hold more than ${limits.folder / MIB} MiB, so vitamine does not send them.`
        }
      }
    }
  }
  const kept: ZipEntry[] = []
  let room = limits.folder - total
  for (const { name, size, head } of keptProbes) {
    const largest = Math.min(limits.file, size + room)
    const content = await ofPart(name, () =>
      readWhole(root, name, head, largest)
    )
    room -= content.byteLength - size
    kept.push({ name, content })
  }
  let bytes: Uint8Array
  try {
    bytes = packZip(kept)
  } catch (error) {
    if (error instanceof PackZipError) {
      return {
        ok: false,
        error: invalidUsage(
          error.message,
          'Import the folder in smaller parts.'
        )
      }
    }
    throw error
  }
  if (bytes.byteLength > IMPORT_UPLOAD_LIMIT_BYTES) {
    return { ok: false, error: tooLarge() }
  }
  return {
    ok: true,
    file: {
      name: fileNameOf(`${path.basename(path.resolve(folder))}.zip`),
      bytes,
      head: recognizedHead(kept.map((entry) => () => entry.content)),
      leftOut: probes.length - kept.length
    }
  }
}

async function loadFile(file: string, size: number): Promise<Loaded> {
  if (size > IMPORT_UPLOAD_LIMIT_BYTES) return { ok: false, error: tooLarge() }
  const bytes = await readFile(file)
  if (bytes.byteLength === 0) {
    return {
      ok: false,
      error: invalidUsage('The file is empty.', 'Give a hand-history file.')
    }
  }
  const head = isZip(bytes) ? zipHead(bytes) : headOf(bytes)
  if (typeof head !== 'string') return { ok: false, error: head }
  if (detectFormat(head).format === DETECTED_FORMAT.unknown) {
    return {
      ok: false,
      error: notRecognized('vitamine recognises no hand history in this file.')
    }
  }
  return {
    ok: true,
    file: { name: fileNameOf(path.basename(file)), bytes, head, leftOut: 0 }
  }
}

function partFailure(target: string, { part, reason }: FolderPartError) {
  return isChange(reason)
    ? internalError(
        `${plainText(part)} in the folder changed while vitamine read it. vitamine sent nothing.`,
        'Start the same vitamine import again, or zip the folder and import the zip file.'
      )
    : unreadable(
        `${target.replace(/\/+$/, '')}/${part}`,
        reason,
        'Make it and the folders around it readable, or move it out of the folder. Then start the same vitamine import again.'
      )
}

type FolderLimits = { file: number; folder: number }

export async function loadLocalFile(
  target: string,
  limits: FolderLimits = LARGEST
): Promise<Loaded> {
  try {
    const found = await stat(target)
    if (found.isDirectory()) return await loadFolder(target, limits)
    if (found.isFile()) return await loadFile(target, found.size)
    return {
      ok: false,
      error: invalidUsage(
        `${plainText(target)} is not a plain file or a folder.`,
        'Give the path of a hand-history file, a zip file or a folder.'
      )
    }
  } catch (error) {
    if (error instanceof FolderPartError && error.part !== '') {
      return { ok: false, error: partFailure(target, error) }
    }
    const reason = error instanceof FolderPartError ? error.reason : error
    return { ok: false, error: unreadable(target, reason) }
  }
}

const uploadAnswerSchema = z.looseObject({
  import: z.looseObject({ id: z.string() })
})

const createAnswerSchema = z.looseObject({
  import: uploadImportOutputSchema.shape.import
    .pick({ id: true, receivedAt: true })
    .loose()
})

type ImportAnswer = z.infer<typeof uploadAnswerSchema>

type Uploaded =
  { ok: true; answer: ImportAnswer } | { ok: false; failure: CliFailure }

async function upload(
  io: Io,
  call: OpenedCall,
  importId: string,
  bytes: Uint8Array
): Promise<Uploaded> {
  const prefix = call.target.base.pathname.slice(0, -PUBLIC_API_PATH.length)
  const url = new URL(call.target.base.href)
  url.pathname = `${prefix}${importUploadPath(importId)}`
  let response: Response
  try {
    response = await io.fetch(
      new Request(url, {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${call.target.key}`,
          'user-agent': USER_AGENT,
          'content-type': 'application/octet-stream'
        },
        body: bytes,
        redirect: 'manual',
        signal: AbortSignal.timeout(
          Math.max(io.requestTimeoutMs, UPLOAD_TIMEOUT_MS)
        )
      })
    )
  } catch {
    return {
      ok: false,
      failure: {
        error: internalError(
          `The upload to ${call.target.origin} did not finish.`,
          'Start the same vitamine import again: it continues with the same import.'
        )
      }
    }
  }
  if (response.status >= 300 && response.status < 400) {
    return {
      ok: false,
      failure: {
        error: internalError(
          `The upload answered with a redirect (status ${response.status}), which vitamine does not follow with a hand file.`,
          'Check that VITAMINE_API_URL names the Vitamine API.'
        )
      }
    }
  }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    body = undefined
  }
  if (response.ok) {
    const parsed = uploadAnswerSchema.safeParse(body)
    if (!parsed.success) {
      return {
        ok: false,
        failure: {
          error: internalError(
            'vitamine sent the file, but cannot read "import.id" in the answer.',
            `${CHECK_ADDRESS_AND_VERSION} Then start the same vitamine import again: it sends the file only when it has not arrived.`
          )
        }
      }
    }
    if (parsed.data.import.id === importId) {
      return { ok: true, answer: parsed.data }
    }
  } else {
    const parsed = publicErrorSchema.safeParse(body)
    if (parsed.success)
      return { ok: false, failure: { error: parsed.data, body } }
  }
  return {
    ok: false,
    failure: {
      error: internalError(
        `The upload answered with status ${response.status} in a form vitamine does not understand.`,
        'Check that VITAMINE_API_URL names the Vitamine API.'
      )
    }
  }
}

function createTool(router: ContractRouter) {
  const tool = listTools(router).find(
    (entry) => entry.name === CREATE_TOOL_NAME
  )
  if (tool === undefined) {
    throw new Error(`The contract has no tool ${CREATE_TOOL_NAME}.`)
  }
  return tool
}

function handsLine(view: PublicImportView) {
  const { hands } = view
  if (view.status === PUBLIC_IMPORT_STATUS.completed || hands.found > 0) {
    return [
      `Hands: ${hands.found} found, ${hands.stored} stored, ${hands.repeated} repeated, ${hands.rejected} rejected, ${hands.unreadable} unreadable`
    ]
  }
  if (
    view.status === PUBLIC_IMPORT_STATUS.pending ||
    view.status === PUBLIC_IMPORT_STATUS.processing
  ) {
    return ['Hands: counted when the reading of the file ends']
  }
  return []
}

function analysedLine(view: PublicImportView) {
  const { toAnalyze, analyzed } = view.hands
  if (toAnalyze === null || analyzed === null) return []
  return [`Analysed: ${analyzed} of ${toAnalyze} hands`]
}

function summaryLines(view: PublicImportView, uploaded: boolean) {
  return [
    `Import ${plainText(view.id)}: ${plainText(view.status)}${uploaded ? ' (uploaded now)' : ''}`,
    `File: ${plainText(view.fileName)} (${view.sizeBytes} bytes)`,
    ...handsLine(view),
    ...analysedLine(view),
    ...(view.failure === null
      ? []
      : [`Failure: ${plainText(view.failure.text)}`]),
    `Next: vitamine import get --import-id ${plainText(view.id)}`
  ]
}

async function importFile(
  io: Io,
  router: ContractRouter,
  target: string,
  options: OutputOptions
): Promise<number> {
  const format = chooseFormat(options, io.stdout)
  const opened = await openCall(io, format)
  if (!opened.ok) return opened.exitCode
  const { call } = opened
  const { printer } = call
  const loaded = await loadLocalFile(target)
  if (!loaded.ok) return printFailure(io, printer, { error: loaded.error })
  const { file } = loaded
  if (file.leftOut > 0 && format !== OUTPUT_FORMAT.json) {
    printer.err(
      `Left out ${file.leftOut} ${file.leftOut === 1 ? 'file' : 'files'} of the folder that ${file.leftOut === 1 ? 'is not a hand history' : 'are not hand histories'} of the same site.\n`
    )
  }
  const input = {
    fileName: file.name,
    sizeBytes: file.bytes.byteLength,
    sha256: createHash('sha256').update(file.bytes).digest('hex'),
    site: detectedSiteOf(detectFormat(file.head))
  }
  const created = await callTool(
    io,
    router,
    createTool(router),
    input,
    call.target
  )
  if (!created.ok) return printFailure(io, printer, created.failure)
  const parsed = createAnswerSchema.safeParse(created.output)
  if (!parsed.success) {
    const unread = parsed.error.issues.map(
      (issue) => `"${issue.path.join('.')}"`
    )
    return printFailure(io, printer, {
      error: localFailure(
        `vitamine cannot read ${unread.join(' and ')} in the API answer, so it did not send the file.`,
        CHECK_ADDRESS_AND_VERSION
      )
    })
  }
  const { id, receivedAt } = parsed.data.import
  if (!IMPORT_ID_PATTERN.test(id)) {
    return printFailure(io, printer, {
      error: internalError(
        'The API answered with an import id of the wrong form, so vitamine does not send the file.',
        'Check that VITAMINE_API_URL names the Vitamine API.'
      )
    })
  }
  const uploaded = receivedAt === null
  let answer: ImportAnswer = parsed.data
  if (uploaded) {
    if (!READ_SITES.includes(input.site)) {
      return printFailure(io, printer, {
        error: {
          code: PUBLIC_ERROR_CODE.formatNotSupported,
          message: `This version of vitamine does not send the files of ${siteDisplayName(input.site)}, so the file was not sent.`,
          hint: `Give hand histories of ${readSiteChoice()}, or update vitamine.`,
          retryable: PUBLIC_ERRORS.format_not_supported.retryable
        }
      })
    }
    const sent = await upload(io, call, id, file.bytes)
    if (!sent.ok) return printFailure(io, printer, sent.failure)
    answer = sent.answer
  }
  const known = uploadImportOutputSchema.safeParse(answer)
  if (!known.success) {
    printUnknownForm(printer, { ...answer, uploaded, leftOut: file.leftOut })
    return 0
  }
  const { formatVersion, import: view } = known.data
  if (format === OUTPUT_FORMAT.json) {
    printer.out(
      `${jsonLine({ formatVersion, uploaded, leftOut: file.leftOut, import: answer.import })}\n`
    )
  } else {
    printer.out(`${summaryLines(view, uploaded).join('\n')}\n`)
  }
  return 0
}

export function addImportFileCommand(
  program: Command,
  io: Io,
  router: ContractRouter,
  state: RunState
) {
  const group =
    program.commands.find((command) => command.name() === 'import') ??
    program.command('import').helpCommand(false)
  group
    .enablePositionalOptions()
    .argument('[path]', 'A hand-history file, a zip file or a folder.')
    .summary(`${builtInSummary(['import'])}.`)
    .description(
      `${builtInSummary(['import'])}, or call one of the import tools below.`
    )
    .addHelpText('after', IMPORT_HELP)
  addOutputOptions(group)
  group.action(async (target: string | undefined, options: OutputOptions) => {
    if (target === undefined) {
      group.outputHelp()
      state.exitCode = 0
      return
    }
    state.exitCode = await importFile(io, router, target, options)
  })
}
