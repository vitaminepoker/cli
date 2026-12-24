import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, readdir, rename, unlink } from 'node:fs/promises'
import path from 'node:path'

import { z } from 'zod'

import {
  API_KEY_PATTERN,
  PUBLIC_ERROR_CODE,
  PUBLIC_ERRORS,
  type PublicError
} from '@repo/api-contract/client'

import type { Io } from './io.ts'

export const API_KEY_VARIABLE = 'VITAMINE_API_KEY'
export const CONFIG_DIR_VARIABLE = 'VITAMINE_CONFIG_DIR'

const XDG_CONFIG_VARIABLE = 'XDG_CONFIG_HOME'
const CREDENTIALS_FILE_NAME = 'credentials.json'
const CREDENTIALS_VERSION = 1
const FILE_MODE = 0o600
const FOLDER_MODE = 0o700
const KEPT_FOLDER_BITS = 0o7700
const GROUP_AND_OTHER_BITS = 0o077
const PERMISSION_BITS = 0o777
const MAX_FILE_BYTES = 4096
const TEMP_NAME_BYTES = 8

const NO_KEY_HINT =
  'Set VITAMINE_API_KEY to your API key, or run vitamine login. Create a key on the API keys page, /app/connect/keys.'
const LOGIN_AGAIN_HINT = 'Run vitamine login again.'

type Env = Io['env']

const credentialsSchema = z.strictObject({
  version: z.literal(CREDENTIALS_VERSION),
  apiKey: z.string().regex(API_KEY_PATTERN),
  apiUrl: z.string().min(1)
})

export type Credentials = { apiKey: string; apiUrl: string }

export type ApiKey =
  | {
      ok: true
      key: string
      source: string
      boundTo?: string | undefined
      hiddenFile?: string | undefined
    }
  | { ok: false; error: PublicError }

type StoredKey =
  | { kind: 'none' }
  | { kind: 'found'; credentials: Credentials }
  | { kind: 'refused'; error: PublicError }

export const NO_CONFIG_FOLDER =
  'vitamine has no folder for a stored key: the home folder is empty or not an absolute path.'
export const NO_CONFIG_FOLDER_HINT =
  'Set VITAMINE_CONFIG_DIR to an absolute folder, or use VITAMINE_API_KEY.'

export function configFolder(env: Env, homeDir: string) {
  const own = env[CONFIG_DIR_VARIABLE]
  if (own !== undefined && own !== '') return path.resolve(own)
  const xdg = env[XDG_CONFIG_VARIABLE]
  if (xdg !== undefined && path.isAbsolute(xdg))
    return path.join(xdg, 'vitamine')
  if (!path.isAbsolute(homeDir)) return undefined
  return path.join(homeDir, '.config', 'vitamine')
}

export function credentialsFile(env: Env, homeDir: string) {
  const folder = configFolder(env, homeDir)
  return folder === undefined
    ? undefined
    : path.join(folder, CREDENTIALS_FILE_NAME)
}

export function displayPath(file: string, homeDir: string) {
  if (homeDir === '') return file
  const relative = path.relative(homeDir, file)
  const inside =
    relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
  return inside ? `~/${relative}` : file
}

function shellWord(text: string) {
  return /^[A-Za-z0-9_./-]+$/.test(text)
    ? text
    : `'${text.replaceAll("'", `'\\''`)}'`
}

export function errorCode(error: unknown) {
  return error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string'
    ? error.code
    : undefined
}

function unauthorized(message: string, hint: string): PublicError {
  return {
    code: PUBLIC_ERROR_CODE.unauthorized,
    message,
    hint,
    retryable: PUBLIC_ERRORS.unauthorized.retryable
  }
}

async function readStoredKey(file: string, shown: string): Promise<StoredKey> {
  let handle
  try {
    handle = await open(
      file,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    )
  } catch (error) {
    const code = errorCode(error)
    if (code === 'ENOENT') return { kind: 'none' }
    return {
      kind: 'refused',
      error: unauthorized(
        code === 'ELOOP'
          ? `The key file ${shown} is a symbolic link, so vitamine does not use it.`
          : `vitamine could not read the key file ${shown} (${code ?? 'unknown error'}).`,
        LOGIN_AGAIN_HINT
      )
    }
  }
  try {
    const stat = await handle.stat()
    if (!stat.isFile()) {
      return {
        kind: 'refused',
        error: unauthorized(
          `The key file ${shown} is not a plain file, so vitamine does not use it.`,
          LOGIN_AGAIN_HINT
        )
      }
    }
    if ((stat.mode & GROUP_AND_OTHER_BITS) !== 0) {
      const mode = (stat.mode & PERMISSION_BITS).toString(8).padStart(4, '0')
      return {
        kind: 'refused',
        error: unauthorized(
          `The key file ${shown} has mode ${mode}: other users can read it, so vitamine does not use it.`,
          `Make the file private with chmod 600 ${shellWord(file)}, or run vitamine login again.`
        )
      }
    }
    const damaged: StoredKey = {
      kind: 'refused',
      error: unauthorized(
        `The key file ${shown} is damaged or comes from another version of vitamine.`,
        LOGIN_AGAIN_HINT
      )
    }
    if (stat.size > MAX_FILE_BYTES) return damaged
    let value: unknown
    try {
      value = JSON.parse(await handle.readFile('utf8'))
    } catch {
      return damaged
    }
    const parsed = credentialsSchema.safeParse(value)
    if (!parsed.success) return damaged
    return {
      kind: 'found',
      credentials: { apiKey: parsed.data.apiKey, apiUrl: parsed.data.apiUrl }
    }
  } finally {
    await handle.close()
  }
}

async function exists(file: string) {
  try {
    await lstat(file)
    return true
  } catch {
    return false
  }
}

export async function findApiKey(
  io: Pick<Io, 'env' | 'homeDir'>
): Promise<ApiKey> {
  const file = credentialsFile(io.env, io.homeDir)
  const key = io.env[API_KEY_VARIABLE]
  if (key !== undefined && key !== '') {
    if (!API_KEY_PATTERN.test(key)) {
      return {
        ok: false,
        error: unauthorized(
          'VITAMINE_API_KEY does not hold a Vitamine API key. A key starts with vit_ and has 47 characters.',
          'Copy the whole key from the API keys page (/app/connect/keys), with no space or line break.'
        )
      }
    }
    return {
      ok: true,
      key,
      source: API_KEY_VARIABLE,
      hiddenFile:
        file !== undefined && (await exists(file))
          ? displayPath(file, io.homeDir)
          : undefined
    }
  }
  if (file === undefined) {
    return {
      ok: false,
      error: unauthorized(`No API key. ${NO_CONFIG_FOLDER}`, NO_KEY_HINT)
    }
  }
  const shown = displayPath(file, io.homeDir)
  const stored = await readStoredKey(file, shown)
  switch (stored.kind) {
    case 'none':
      return { ok: false, error: unauthorized('No API key.', NO_KEY_HINT) }
    case 'refused':
      return { ok: false, error: stored.error }
    case 'found':
      return {
        ok: true,
        key: stored.credentials.apiKey,
        source: shown,
        boundTo: stored.credentials.apiUrl
      }
    default: {
      const unknown: never = stored
      return unknown
    }
  }
}

export function isDefaultFolder(env: Env) {
  const own = env[CONFIG_DIR_VARIABLE]
  return own === undefined || own === ''
}

function needsTightening(stat: { uid: number; mode: number }) {
  return (
    stat.uid === process.getuid?.() && (stat.mode & GROUP_AND_OTHER_BITS) !== 0
  )
}

async function tightenFolder(folder: string) {
  const before = await lstat(folder)
  if (!before.isDirectory() || !needsTightening(before)) return
  let handle
  try {
    handle = await open(
      folder,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
    )
  } catch (error) {
    if (errorCode(error) === 'ELOOP' || errorCode(error) === 'ENOTDIR') return
    throw error
  }
  try {
    const stat = await handle.stat()
    if (needsTightening(stat)) await handle.chmod(stat.mode & KEPT_FOLDER_BITS)
  } finally {
    await handle.close()
  }
}

export async function writeCredentials(
  file: string,
  credentials: Credentials,
  options: { tightenFolder: boolean } = { tightenFolder: false }
) {
  const folder = path.dirname(file)
  const content = `${JSON.stringify({ version: CREDENTIALS_VERSION, ...credentials })}\n`
  if (Buffer.byteLength(content) > MAX_FILE_BYTES) {
    throw Object.assign(new Error('The key file would be too large.'), {
      code: 'EFBIG'
    })
  }
  await mkdir(folder, { recursive: true, mode: FOLDER_MODE })
  if (options.tightenFolder) await tightenFolder(folder)
  const temp = path.join(
    folder,
    `.${CREDENTIALS_FILE_NAME}.${randomBytes(TEMP_NAME_BYTES).toString('hex')}.tmp`
  )
  let created = false
  try {
    const handle = await open(temp, 'wx', FILE_MODE)
    created = true
    try {
      await handle.writeFile(content)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(temp, file)
  } catch (error) {
    if (created) await unlink(temp).catch(() => undefined)
    throw error
  }
  return file
}

export const TEMP_FILE_PATTERN = /^\.credentials\.json\.[0-9a-f]{16}\.tmp$/

async function ignoreMissing(action: Promise<unknown>) {
  try {
    await action
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error
  }
}

async function deleteTempFiles(folder: string) {
  let names: string[]
  try {
    names = await readdir(folder)
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return
    throw error
  }
  for (const name of names.filter((entry) => TEMP_FILE_PATTERN.test(entry))) {
    await ignoreMissing(unlink(path.join(folder, name)))
  }
}

export async function deleteCredentials(file: string) {
  await deleteTempFiles(path.dirname(file))
  try {
    await unlink(file)
    return { file, deleted: true }
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { file, deleted: false }
    throw error
  }
}
