import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { importUploadPath } from '@repo/api-contract/client'
import { packZip } from '@repo/hand-history/pack-zip'
import { zipMembers } from '@repo/hand-history/zip'

import manifest from '../../package.json' with { type: 'json' }
import { DEFAULT_API_URL } from '../api-url.ts'
import { USER_AGENT } from '../version.ts'
import { buildProgramFiles, type ProgramFiles } from './built-program.ts'
import {
  accountFor,
  IMPORT_ID,
  importView,
  newApiKey,
  runVitamine
} from './fake-io.ts'

const README = path.join(import.meta.dirname, '../../README.md')
const HEADING = '## What it reads, writes and sends'
const TIME_LIMIT_MS = 15_000
const POKERSTARS_HAND = "PokerStars Hand #1: Hold'em No Limit ($0.05/$0.10)\n"
const GGPOKER_HAND = "Poker Hand #HD1: Hold'em No Limit ($0.05/$0.10)\n"
const WINAMAX_HAND = 'Winamax Poker - CashGame\n'

const NODE_MODULES_USED = [
  'node:child_process',
  'node:crypto',
  'node:events',
  'node:fs',
  'node:fs/promises',
  'node:os',
  'node:path',
  'node:process',
  'node:readline',
  'node:tty',
  'node:util',
  'node:zlib'
]

const PROCESS_TRACE = `
import childProcess from 'node:child_process'
import plainFiles, { appendFileSync } from 'node:fs'
import files from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import net from 'node:net'
import path from 'node:path'

const append = appendFileSync
let noting = false
const note = (entry) => {
  if (noting) return
  noting = true
  append(process.env.TRACE_FILE, JSON.stringify(entry) + '\\n')
  noting = false
}
const inside = (file) =>
  typeof file === 'string' &&
  path.resolve(file).startsWith(process.env.TRACE_FOLDER + path.sep) &&
  !file.endsWith('trace.mjs')
const noteFile = (act, file, extra = {}) => {
  if (inside(file)) note({ act, file, ...extra })
}
const { open, readFile, readdir } = files
files.open = async (file, ...rest) => {
  const handle = await open(file, ...rest)
  const read = handle.read.bind(handle)
  handle.read = async (...args) => {
    const result = await read(...args)
    noteFile('head', file, { bytes: result.bytesRead })
    return result
  }
  const readAll = handle.readFile.bind(handle)
  handle.readFile = async (...args) => {
    noteFile('whole', file)
    return readAll(...args)
  }
  noteFile('open', file)
  return handle
}
files.readFile = async (file, ...rest) => {
  noteFile('whole', file)
  return readFile(file, ...rest)
}
files.readdir = async (folder, ...rest) => {
  noteFile('list', folder)
  return readdir(folder, ...rest)
}
for (const name of ['readFileSync', 'openSync', 'readdirSync', 'createReadStream', 'readFile', 'open', 'readdir', 'opendir', 'opendirSync', 'copyFileSync']) {
  const real = plainFiles[name]
  plainFiles[name] = (file, ...rest) => {
    noteFile('other read', file)
    return real(file, ...rest)
  }
}
for (const name of ['spawn', 'exec', 'execFile', 'fork', 'spawnSync', 'execSync', 'execFileSync']) {
  childProcess[name] = () => note({ act: 'program', file: name })
}
const { connect } = net.Socket.prototype
net.Socket.prototype.connect = function (...args) {
  const [given] = args
  const to = Array.isArray(given) ? given[0] : given
  note({ act: 'connect', file: 'http://' + to.host + ':' + to.port })
  return connect.apply(this, args)
}
syncBuiltinESMExports()
`

type Trace = { act: string; file: string; bytes?: number }

type Seen = {
  method: string
  url: string
  headers: IncomingHttpHeaders
  body: Buffer
}

let files: ProgramFiles
let folder = ''
let config = ''
let temporary = ''
let seen: Seen[] = []
let address = ''
const key = newApiKey()

function importAnswer(input: unknown, receivedAt: string | null) {
  const { fileName } = input as { fileName: string }
  return {
    formatVersion: 1,
    created: receivedAt === null,
    uploadPath: importUploadPath(IMPORT_ID),
    import: importView('pending', { fileName, receivedAt })
  }
}

let described: unknown

function answerTo(request: Seen): { status: number; body: unknown } {
  if (request.url === '/v1/account') {
    return { status: 200, body: accountFor(key) }
  }
  if (request.method === 'PUT') {
    return {
      status: 200,
      body: importAnswer(described, '2026-12-21T12:00:01.000Z')
    }
  }
  described = JSON.parse(request.body.toString('utf8'))
  return { status: 200, body: importAnswer(described, null) }
}

const server = createServer((request, response) => {
  const chunks: Buffer[] = []
  request.on('data', (chunk: Buffer) => chunks.push(chunk))
  request.on('end', () => {
    const entry = {
      method: request.method ?? '',
      url: request.url ?? '',
      headers: request.headers,
      body: Buffer.concat(chunks)
    }
    seen.push(entry)
    const { status, body } = answerTo(entry)
    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(JSON.stringify(body))
  })
})

async function vitamine(
  args: readonly string[],
  env: Record<string, string> = { VITAMINE_API_KEY: key },
  input = ''
) {
  const trace = path.join(folder, 'trace.jsonl')
  rmSync(trace, { force: true })
  const child = spawn(process.execPath, [files.start, ...args], {
    env: {
      PATH: process.env.PATH ?? '',
      HOME: folder,
      TMPDIR: temporary,
      VITAMINE_CONFIG_DIR: config,
      VITAMINE_API_URL: address,
      NODE_OPTIONS: `--import=${pathToFileURL(path.join(folder, 'trace.mjs')).href}`,
      TRACE_FILE: trace,
      TRACE_FOLDER: folder,
      ...env
    }
  })
  child.stdin.end(input)
  const timer = setTimeout(() => child.kill('SIGKILL'), TIME_LIMIT_MS)
  let output = ''
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()))
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()))
  const [status] = (await once(child, 'close')) as [number | null]
  clearTimeout(timer)
  const traced = existsSync(trace)
    ? readFileSync(trace, 'utf8')
        .trimEnd()
        .split('\n')
        .map((line) => JSON.parse(line) as Trace)
    : []
  return { status, output, traced }
}

function handFolder() {
  const hands = path.join(folder, 'session')
  mkdirSync(path.join(hands, 'day-2'), { recursive: true })
  writeFileSync(path.join(hands, 'day-2', 'c.txt'), POKERSTARS_HAND)
  writeFileSync(path.join(hands, 'a.txt'), POKERSTARS_HAND.repeat(200))
  writeFileSync(path.join(hands, 'b.txt'), POKERSTARS_HAND)
  writeFileSync(path.join(hands, 'diary.txt'), 'Dear diary\n'.repeat(1_000))
  writeFileSync(path.join(hands, 'gg.txt'), GGPOKER_HAND)
  writeFileSync(path.join(hands, '.hidden.txt'), POKERSTARS_HAND)
  const outside = path.join(folder, 'outside.txt')
  writeFileSync(outside, POKERSTARS_HAND)
  const link = path.join(hands, 'link.txt')
  if (!existsSync(link)) symlinkSync(outside, link)
  return hands
}

function handFile(name: string, text: string) {
  const file = path.join(folder, name)
  writeFileSync(file, text)
  return file
}

function describedImport() {
  return JSON.parse(seen[0]?.body.toString('utf8') ?? '{}') as Record<
    string,
    unknown
  >
}

function namesOf(traced: readonly Trace[], act: string) {
  return traced
    .filter((entry) => entry.act === act)
    .map((entry) => path.basename(entry.file))
}

function readsOf(traced: readonly Trace[]) {
  return traced.filter(({ act }) => act !== 'connect')
}

const CHECKS: Readonly<Record<string, () => Promise<void> | void>> = {
  'It sends requests to one address only: `https://vitaminepoker.com`, or the address you set in `VITAMINE_API_URL`. At a terminal it names that other address on standard error before it sends anything. It follows no redirect.':
    async () => {
      expect(DEFAULT_API_URL).toBe('https://vitaminepoker.com')
      const byDefault = await runVitamine(['whoami'], {
        env: { VITAMINE_API_KEY: key }
      })
      expect(byDefault.requests.map((request) => request.url)).toEqual([
        'https://vitaminepoker.com/v1/account'
      ])
      let printedAtRequest: string | undefined
      const elsewhere = await runVitamine(['whoami'], {
        env: { VITAMINE_API_KEY: key, VITAMINE_API_URL: address },
        stderrTTY: true,
        fetch: (_request, printed) => {
          printedAtRequest = printed
          return new Response('{}', { status: 500 })
        }
      })
      expect(elsewhere.requests).toHaveLength(1)
      expect(printedAtRequest).toContain(address)
      for (const args of [
        ['whoami'],
        ['import', handFolder()],
        ['import', 'list']
      ]) {
        const { traced } = await vitamine(args)
        const hosts = traced.filter(({ act }) => act === 'connect')
        expect(hosts.length).toBeGreaterThan(0)
        expect(new Set(hosts.map(({ file }) => file))).toEqual(
          new Set([address])
        )
      }
      seen = []
      for (const [method, args] of [
        ['GET', ['whoami']],
        ['POST', ['import', handFile('r.txt', POKERSTARS_HAND)]]
      ] as const) {
        const asked: string[] = []
        const redirect = createServer((request, response) => {
          asked.push(request.method ?? '')
          response.writeHead(302, { location: `${address}/v1/account` })
          response.end()
        })
        redirect.listen(0, '127.0.0.1')
        await once(redirect, 'listening')
        const { port } = redirect.address() as AddressInfo
        const result = await vitamine(args, {
          VITAMINE_API_KEY: key,
          VITAMINE_API_URL: `http://127.0.0.1:${port}`
        })
        redirect.close()
        expect(result.status).toBe(1)
        expect(asked).toEqual([method])
      }
      expect(seen).toEqual([])
    },
  'It has no telemetry and no update check: `vitamine --help`, `vitamine commands` and `vitamine logout` send nothing.':
    async () => {
      for (const args of [['--help'], ['commands'], ['logout']]) {
        const { status, traced } = await vitamine(args)
        expect(status).toBe(0)
        expect(namesOf(traced, 'connect')).toEqual([])
      }
      expect(seen).toEqual([])
      const { status, traced } = await vitamine(['whoami'])
      expect(status).toBe(0)
      expect(namesOf(traced, 'connect')).toHaveLength(1)
      expect(seen.map((request) => request.url)).toEqual(['/v1/account'])
    },
  'Each request carries your API key, the version of `vitamine`, and the values you give to the command. `vitamine help records` says what the service keeps.':
    async () => {
      await vitamine(['import', 'list', '--limit', '5'])
      expect(seen[0]?.headers).toMatchObject({
        authorization: `Bearer ${key}`,
        'user-agent': USER_AGENT
      })
      expect(Object.keys(seen[0]?.headers ?? {}).sort()).toEqual([
        'accept',
        'accept-encoding',
        'accept-language',
        'authorization',
        'connection',
        'content-length',
        'content-type',
        'host',
        'sec-fetch-mode',
        'user-agent'
      ])
      expect(describedImport()).toEqual({ limit: 5 })
      const records = await vitamine(['help', 'records'])
      expect(records.output).toContain('What the service records:')
    },
  'A key stored by `vitamine login` is sent only to the address it was stored for.':
    async () => {
      const login = await vitamine(['login', '--with-key'], {}, `${key}\n`)
      expect(login.status).toBe(0)
      seen = []
      const elsewhere = await vitamine(['whoami'], {
        VITAMINE_API_URL: `${address}/other`
      })
      expect(elsewhere.status).toBe(3)
      expect(seen).toEqual([])
      expect((await vitamine(['whoami'], {})).status).toBe(0)
      expect(seen[0]?.headers.authorization).toBe(`Bearer ${key}`)
    },
  'It writes one file: `credentials.json`, in the folder of `VITAMINE_CONFIG_DIR`, else in `$XDG_CONFIG_HOME/vitamine`, else in `~/.config/vitamine`. Only your user can read it. `vitamine login` writes it and `vitamine logout` deletes it. Login makes its own folder (the last two) private to you; a folder you name in `VITAMINE_CONFIG_DIR` keeps its mode.':
    async () => {
      const home = mkdtempSync(path.join(folder, 'home-'))
      const env = { HOME: home, VITAMINE_CONFIG_DIR: '' }
      const everything = () =>
        readdirSync(home, { recursive: true }).map(String).sort()
      for (const args of [['whoami'], ['import', handFolder()]]) {
        const used = await vitamine(args, { ...env, VITAMINE_API_KEY: key })
        expect(used.status).toBe(0)
      }
      expect(everything()).toEqual([])
      expect(
        (await vitamine(['login', '--with-key'], env, `${key}\n`)).status
      ).toBe(0)
      expect(everything()).toEqual([
        '.config',
        '.config/vitamine',
        '.config/vitamine/credentials.json'
      ])
      const stored = path.join(home, '.config/vitamine/credentials.json')
      expect(statSync(path.dirname(stored)).mode & 0o777).toBe(0o700)
      expect(statSync(stored).mode & 0o777).toBe(0o600)
      expect((await vitamine(['logout'], env)).status).toBe(0)
      expect(existsSync(stored)).toBe(false)
      expect((await vitamine(['login', '--with-key'], {}, key)).status).toBe(0)
      expect(readdirSync(config)).toEqual(['credentials.json'])
      expect(readdirSync(temporary)).toEqual([])
      const shared = path.join(folder, 'shared')
      const own = path.join(home, 'open', 'vitamine')
      for (const [place, given, mode] of [
        [shared, { VITAMINE_CONFIG_DIR: shared }, 0o755],
        [own, { ...env, XDG_CONFIG_HOME: path.dirname(own) }, 0o700]
      ] as const) {
        mkdirSync(place, { recursive: true })
        chmodSync(place, 0o755)
        await vitamine(['login', '--with-key'], given, key)
        expect(readdirSync(place)).toEqual(['credentials.json'])
        expect(statSync(place).mode & 0o777).toBe(mode)
      }
      const xdg = path.join(home, 'xdg')
      await vitamine(
        ['login', '--with-key'],
        { ...env, XDG_CONFIG_HOME: xdg },
        key
      )
      expect(readdirSync(xdg, { recursive: true }).map(String).sort()).toEqual([
        'vitamine',
        'vitamine/credentials.json'
      ])
    },
  'It never prints your API key. `vitamine whoami` shows the first 12 characters.':
    async () => {
      const outputs = [
        await vitamine(['login', '--with-key'], {}, key),
        await vitamine(['whoami']),
        await vitamine(['whoami', `--${key}`]),
        await vitamine(['import', handFolder()]),
        await vitamine(['logout'])
      ]
      expect(outputs.map(({ status }) => status)).toEqual([0, 0, 2, 0, 0])
      for (const { output } of outputs) {
        expect(output).not.toContain(key.slice(0, 13))
      }
      expect(
        outputs.map(({ output }) => output.includes(key.slice(0, 12)))
      ).toEqual([false, true, false, false, false])
    },
  'It opens no hand history unless you name it: `vitamine import <path>` reads only that file, or that folder with its subfolders.':
    async () => {
      const file = handFile('one.txt', POKERSTARS_HAND)
      handFile('two.txt', POKERSTARS_HAND)
      const named = await vitamine(['import', file])
      expect(named.status).toBe(0)
      expect(readsOf(named.traced)).toEqual([{ act: 'whole', file }])
      expect(readsOf((await vitamine(['whoami'])).traced)).toEqual([])
      expect(readsOf((await vitamine(['import', 'list'])).traced)).toEqual([])
    },
  'In a folder and its subfolders it skips names that start with a dot and does not follow symbolic links. It reads the first 4,096 bytes of each other file, then reads whole only the hand histories of one site.':
    async () => {
      const { status, traced } = await vitamine(['import', handFolder()])
      expect(status).toBe(0)
      expect(namesOf(traced, 'list')).toEqual(['session', 'day-2'])
      expect(namesOf(traced, 'other read')).toEqual([])
      expect(namesOf(traced, 'open')).toEqual([
        'a.txt',
        'b.txt',
        'c.txt',
        'diary.txt',
        'gg.txt',
        'a.txt',
        'b.txt',
        'c.txt'
      ])
      expect(
        traced.filter(({ act }) => act === 'head').map(({ bytes }) => bytes)
      ).toEqual([
        4096,
        POKERSTARS_HAND.length,
        POKERSTARS_HAND.length,
        4096,
        GGPOKER_HAND.length
      ])
      expect(namesOf(traced, 'whole')).toEqual(['a.txt', 'b.txt', 'c.txt'])
    },
  'A single file, or a zip file, is read and sent whole, with everything in it.':
    async () => {
      const zip = path.join(folder, 'mixed.zip')
      const bytes = packZip([
        { name: 'hands.txt', content: Buffer.from(POKERSTARS_HAND) },
        { name: 'diary.txt', content: Buffer.from('Dear diary\n') }
      ])
      writeFileSync(zip, bytes)
      expect((await vitamine(['import', zip])).status).toBe(0)
      expect(seen[1]?.body.equals(bytes)).toBe(true)
    },
  'When it recognises no hand history in the path you name, it stops and sends nothing.':
    async () => {
      const papers = path.join(folder, 'papers')
      mkdirSync(papers, { recursive: true })
      writeFileSync(path.join(papers, 'diary.txt'), 'Dear diary\n')
      for (const target of [papers, path.join(papers, 'diary.txt')]) {
        expect((await vitamine(['import', target])).status).toBe(7)
      }
      expect(seen).toEqual([])
    },
  'For an import it sends the name, the size, the SHA-256 and the poker site of the file, then the file. A folder is sent as one zip file with the name of the folder, and the zip file holds the names of the files in it, with their subfolders.':
    async () => {
      const file = handFile('one.txt', POKERSTARS_HAND)
      expect((await vitamine(['import', file])).status).toBe(0)
      expect(describedImport()).toEqual({
        fileName: 'one.txt',
        sizeBytes: POKERSTARS_HAND.length,
        sha256: createHash('sha256').update(POKERSTARS_HAND).digest('hex'),
        site: 'pokerstars'
      })
      expect(seen[1]?.body.toString('utf8')).toBe(POKERSTARS_HAND)
      seen = []
      expect((await vitamine(['import', handFolder()])).status).toBe(0)
      expect(describedImport()).toMatchObject({ fileName: 'session.zip' })
      expect(
        zipMembers(new Uint8Array(seen[1]?.body ?? [])).map(({ name }) => name)
      ).toEqual(['a.txt', 'b.txt', 'day-2/c.txt'])
      expect(seen).toHaveLength(2)
    },
  'When Vitamine does not read the poker site of a file, it sends the name, the size, the SHA-256 and the site, and not the file itself.':
    async () => {
      const file = handFile('winamax.txt', WINAMAX_HAND)
      expect((await vitamine(['import', file])).status).toBe(7)
      expect(seen.map(({ method, url }) => [method, url])).toEqual([
        ['POST', '/v1/imports']
      ])
      expect(describedImport()).toMatchObject({ site: 'winamax' })
    },
  "It is two JavaScript files that use only Node's own modules. One of these modules, `node:child_process`, can start programs, and `vitamine` starts none. The package has no dependency and no install script.":
    async () => {
      const sources = [files.start, files.program].map((file) =>
        readFileSync(file, 'utf8')
      )
      const imported = sources.flatMap((source) =>
        [...source.matchAll(/^import .*?from "([^"]+)";$/gm)].map(
          ([, name]) => name
        )
      )
      expect([...new Set(imported)].sort()).toEqual(NODE_MODULES_USED)
      expect(sources[0]).toContain('await import("./main.mjs")')
      expect(sources[1]).not.toMatch(/^(?!\s*\*).*\b(import|require)\(/m)
      const { traced } = await vitamine(['import', handFolder()])
      expect(namesOf(traced, 'program')).toEqual([])
      for (const name of ['preinstall', 'install', 'postinstall', 'prepare']) {
        expect(manifest.scripts).not.toHaveProperty(name)
      }
      if (!Object.hasOwn(manifest, 'private')) {
        for (const name of [
          'dependencies',
          'optionalDependencies',
          'peerDependencies',
          'bundleDependencies'
        ]) {
          expect(manifest).not.toHaveProperty(name)
        }
        expect(manifest).toHaveProperty('files', [
          'dist/main.mjs',
          'dist/vitamine.mjs',
          'dist/THIRD-PARTY-NOTICES.txt',
          'CHANGELOG.md',
          'SECURITY.md'
        ])
      }
    }
}

beforeAll(async () => {
  files = await buildProgramFiles()
  folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'vitamine-statement-')))
  writeFileSync(path.join(folder, 'trace.mjs'), PROCESS_TRACE)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

beforeEach(() => {
  seen = []
  config = mkdtempSync(path.join(folder, 'config-'))
  temporary = mkdtempSync(path.join(folder, 'temporary-'))
})

afterAll(() => {
  server.close()
  files.remove()
  rmSync(folder, { recursive: true, force: true })
})

describe('what the readme says vitamine reads, writes and sends', () => {
  it('has a check for each line, and no check without its line', () => {
    const [, after = ''] = readFileSync(README, 'utf8').split(`${HEADING}\n`)
    const [part = ''] = after.split('\n## ')
    const lines = part
      .split('\n')
      .filter((line) => line.startsWith('- '))
      .map((line) => line.slice(2))

    expect(lines).toEqual(Object.keys(CHECKS))
  })

  it.each(Object.entries(CHECKS))(
    '%s',
    async (_line, check) => {
      await check()
    },
    60_000
  )
})
