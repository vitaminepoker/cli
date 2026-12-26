import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable, Writable } from 'node:stream'

import {
  contract,
  type Account,
  type PublicImportView
} from '@repo/api-contract/client'

import type { ContractRouter } from '../contract-router.ts'
import type { Io } from '../io.ts'
import { run } from '../run.ts'

export type FakeFetch = (
  request: Request,
  stderr: string
) => Promise<Response> | Response

export type FakeRun = {
  exitCode: number
  stdout: string
  stderr: string
  requests: Request[]
  inits: (RequestInit | undefined)[]
  prompt: string
  stdinRead: boolean
}

export type FakeOptions = {
  stdoutTTY?: boolean
  stderrTTY?: boolean
  env?: Record<string, string | undefined>
  fetch?: FakeFetch
  router?: ContractRouter
  requestTimeoutMs?: number
  columns?: number
  stdin?: Readable
  stdinTTY?: boolean
  homeDir?: string
  platform?: NodeJS.Platform
}

export function tempFolder() {
  return mkdtempSync(path.join(tmpdir(), 'vitamine-cli-test-'))
}

export function isolatedConfig() {
  const missing = path.join(
    tmpdir(),
    `vitamine-cli-test-missing-${randomBytes(6).toString('hex')}`
  )
  return { HOME: missing, VITAMINE_CONFIG_DIR: path.join(missing, 'vitamine') }
}

function recordingStdin() {
  const state = { read: false }
  const stream = new Readable({
    read() {
      state.read = true
      this.push(null)
    }
  })
  return { stream, state }
}

export function newApiKey() {
  return `vit_${randomBytes(32).toString('base64url')}`
}

export function newEmail() {
  return [`user-${randomBytes(4).toString('hex')}`, 'example.test'].join('@')
}

export function accountFor(key: string, calls = 2): Account {
  return {
    formatVersion: 1,
    id: '019a0000-0000-7000-8000-000000000001',
    email: newEmail(),
    name: 'Ada',
    apiKey: { prefix: key.slice(0, 12) },
    usage: { callsToday: calls, callsThisMonth: calls, callsTotal: calls },
    handsPlayed: 120,
    handsWatched: 3,
    firstPlayedAt: '2026-07-01T12:00:00.000Z',
    lastPlayedAt: '2026-08-12T12:00:00.000Z',
    imports: 2,
    jobsInProgress: 0,
    dataVersion: 41
  }
}

export const IMPORT_ID = '019a0000-0000-7000-8000-0000000000aa'

export function importView(
  status: string,
  extra: Partial<PublicImportView> = {}
): PublicImportView {
  return {
    id: IMPORT_ID,
    fileName: 'hands.txt',
    source: 'api_upload',
    status,
    site: 'pokerstars',
    sizeBytes: 10,
    sha256: 'a'.repeat(64),
    hands: {
      found: 0,
      stored: 0,
      repeated: 0,
      rejected: 0,
      unreadable: 0,
      toAnalyze: null,
      analyzed: null
    },
    rejectionsByCode: [],
    unreadableByCode: [],
    failure: null,
    createdAt: '2026-11-17T10:00:00.000Z',
    receivedAt: status === 'pending' ? null : '2026-11-17T10:00:01.000Z',
    ...extra
  }
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

export function okServer(body: unknown): FakeFetch {
  return () => jsonResponse(body)
}

export async function runVitamine(
  argv: readonly string[],
  options: FakeOptions = {}
): Promise<FakeRun> {
  let stdout = ''
  let stderr = ''
  const requests: Request[] = []
  const inits: (RequestInit | undefined)[] = []
  const fetchImpl = options.fetch ?? (() => jsonResponse({}, 500))
  let prompt = ''
  const promptOutput = new Writable({
    write(chunk, _encoding, done) {
      prompt += String(chunk)
      done()
    }
  })
  const defaultStdin = recordingStdin()
  const ownHome = options.homeDir === undefined ? tempFolder() : undefined
  const io: Io = {
    stdin: {
      stream: options.stdin ?? defaultStdin.stream,
      isTTY: options.stdinTTY ?? false
    },
    promptOutput,
    homeDir: options.homeDir ?? ownHome ?? '',
    platform: options.platform ?? 'linux',
    stdout: {
      write: (text) => {
        stdout += text
      },
      isTTY: options.stdoutTTY ?? false,
      columns: options.columns
    },
    stderr: {
      write: (text) => {
        stderr += text
      },
      isTTY: options.stderrTTY ?? false
    },
    env: options.env ?? {},
    fetch: async (request, init) => {
      requests.push(request)
      inits.push(init)
      return fetchImpl(request, stderr)
    },
    requestTimeoutMs: options.requestTimeoutMs ?? 5_000
  }
  try {
    const exitCode = await run(argv, io, options.router ?? contract)
    return {
      exitCode,
      stdout,
      stderr,
      requests,
      inits,
      prompt,
      stdinRead: defaultStdin.state.read
    }
  } finally {
    if (ownHome !== undefined) rmSync(ownHome, { recursive: true, force: true })
  }
}

export const UNKNOWN_FORM_LINE =
  'This version of vitamine does not know the form of this answer: a field is missing or has changed. vitamine printed the whole answer as JSON. If VITAMINE_API_URL is set, check it. To update vitamine: npm install -g @vitaminepoker/cli\n'

export const ANSI = '\u001b['
