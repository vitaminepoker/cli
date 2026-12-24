import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { open, type FileHandle } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { isSupportedNode, NODE_VERSION_LINE } from '../../bin/node-version.mjs'
import manifest from '../../package.json' with { type: 'json' }
import { noticeOf } from '../../scripts/build.mjs'
import { commandsDescriptionSchema } from '../commands/describe-commands.ts'
import { buildProgramFiles, type ProgramFiles } from './built-program.ts'
import { accountFor, isolatedConfig, newApiKey } from './fake-io.ts'

const SPAWN_TIME_LIMIT_MS = 15_000
const HIDE_CURSOR = '\u001b[?25l'
const ESCAPE_SEQUENCE = new RegExp(`${HIDE_CURSOR[0]}\\[[0-9;?]*[A-Za-z]`, 'g')

let files: ProgramFiles

beforeAll(async () => {
  files = await buildProgramFiles()
})

afterAll(() => {
  files.remove()
})

function vitamine(args: string[], env: Record<string, string>) {
  return spawnSync(process.execPath, [files.start, ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '', ...isolatedConfig(), ...env },
    timeout: SPAWN_TIME_LIMIT_MS,
    killSignal: 'SIGKILL'
  })
}

async function vitamineAsync(
  args: string[],
  env: Record<string, string>,
  input?: string
) {
  const child = spawn(process.execPath, [files.start, ...args], {
    env: { PATH: process.env.PATH ?? '', ...isolatedConfig(), ...env }
  })
  child.stdin.end(input)
  const timer = setTimeout(() => child.kill('SIGKILL'), SPAWN_TIME_LIMIT_MS)
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()))
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()))
  const [status] = (await once(child, 'close')) as [number | null]
  clearTimeout(timer)
  return { status, stdout, stderr }
}

async function exitStatusOf(file: string) {
  const deadline = Date.now() + SPAWN_TIME_LIMIT_MS
  while (Date.now() < deadline) {
    if (existsSync(file)) {
      const text = readFileSync(file, 'utf8').trim()
      if (text !== '') return text
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return 'still open after the longest wait'
}

async function listen(server: Server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return (server.address() as AddressInfo).port
}

describe('the package', () => {
  it('has no install script', () => {
    expect(
      ['preinstall', 'install', 'postinstall', 'prepare'].filter((name) =>
        Object.hasOwn(manifest.scripts, name)
      )
    ).toEqual([])
  })

  it.each([
    ['24.0.0', true],
    ['25.1.0', true],
    ['22.22.0', false],
    ['23.11.1', false]
  ])('accepts Node %s: %s', (version, supported) => {
    expect(isSupportedNode(version)).toBe(supported)
  })

  it('names Node 24 and where to get it in its one line for an older Node', () => {
    expect(NODE_VERSION_LINE).toBe(
      'vitamine needs Node 24 or newer. Install it from https://nodejs.org, then run vitamine again.'
    )
  })
})

describe('the built program, started by its start file', () => {
  it('prints the machine description with plain Node', () => {
    const result = vitamine(['commands', '--json'], {})

    expect(result.status).toBe(0)
    expect(result.stderr).toBe('')
    expect(
      commandsDescriptionSchema.safeParse(JSON.parse(result.stdout)).success
    ).toBe(true)
  })

  it('prints no colour on a piped standard error', () => {
    const result = vitamine(['whoami', '--format', 'table'], {})

    expect(result.status).toBe(3)
    expect(result.stderr).toContain('Error:')
    expect(result.stderr).not.toContain('\u001b[')
  })

  it('carries the licence of each package in its code', () => {
    const notices = readFileSync(files.notices, 'utf8')

    expect(files.packages).toContain('zod')
    expect(files.packages).toContain('commander')
    expect(files.packages).toContain('rolldown')
    for (const name of files.packages) {
      expect(notices).toMatch(
        new RegExp(`^${name} \\d+\\.\\d+\\.\\d+ \\(`, 'm')
      )
    }
    expect(notices.match(/^Permission is hereby granted/gm)?.length).toBe(
      files.packages.length
    )
    expect(readFileSync(files.program, 'utf8').split('\n')[0]).toContain(
      'THIRD-PARTY-NOTICES.txt'
    )
  })

  it.each([
    ['a licence that is not on the list', 'GPL-3.0-only', true, 'GPL-3.0-only'],
    ['no licence file', 'MIT', false, 'has no licence file']
  ])(
    'stops the build on a package with %s',
    (_label, license, hasFile, text) => {
      const folder = mkdtempSync(path.join(tmpdir(), 'vitamine-licence-'))
      try {
        writeFileSync(
          path.join(folder, 'package.json'),
          JSON.stringify({ name: 'x', version: '1.0.0', license })
        )
        if (hasFile) writeFileSync(path.join(folder, 'LICENSE'), 'Text\n')
        expect(() => noticeOf(folder)).toThrow(text)
      } finally {
        rmSync(folder, { recursive: true, force: true })
      }
    }
  )

  it('gives the same bytes when it is built again', async () => {
    const again = await buildProgramFiles()
    try {
      for (const name of ['start', 'program', 'notices'] as const) {
        expect(
          readFileSync(again[name]).equals(readFileSync(files[name])),
          name
        ).toBe(true)
      }
    } finally {
      again.remove()
    }
  })

  it('exits with 3 and no output on standard output without a key', () => {
    const result = vitamine(['whoami'], {})

    expect(result.status).toBe(3)
    expect(result.stdout).toBe('')
    expect(JSON.parse(result.stderr)).toMatchObject({ code: 'unauthorized' })
  })

  it('stores the key of vitamine login in <HOME>/.config/vitamine by default, and uses it', async () => {
    const key = newApiKey()
    const home = mkdtempSync(path.join(tmpdir(), 'vitamine-cli-home-'))
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(accountFor(key)))
    })
    try {
      const port = await listen(server)
      const env = {
        HOME: home,
        VITAMINE_CONFIG_DIR: '',
        VITAMINE_API_URL: `http://127.0.0.1:${port}`
      }
      const login = await vitamineAsync(
        ['login', '--with-key'],
        env,
        `${key}\n`
      )
      const whoami = await vitamineAsync(['whoami'], env)
      const file = path.join(home, '.config', 'vitamine', 'credentials.json')

      expect(login.status).toBe(0)
      expect(statSync(file).mode & 0o777).toBe(0o600)
      expect(whoami.status).toBe(0)
      expect(`${login.stdout}${login.stderr}${whoami.stdout}`).not.toContain(
        key
      )
    } finally {
      server.close()
      rmSync(home, { recursive: true, force: true })
    }
  })

  it.runIf(process.platform === 'darwin')(
    'asks at a hidden prompt in a real pseudo-terminal, and keeps standard output clean',
    async () => {
      const key = newApiKey()
      const home = mkdtempSync(path.join(tmpdir(), 'vitamine-cli-pty-'))
      const out = path.join(home, 'out.json')
      const keyboard = path.join(home, 'keyboard')
      expect(spawnSync('mkfifo', ['-m', '600', keyboard]).status).toBe(0)
      const server = createServer((_request, response) => {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify(accountFor(key)))
      })
      let group: number | undefined
      let writer: FileHandle | undefined
      const killGroup = () => {
        if (group === undefined) return
        try {
          process.kill(-group, 'SIGKILL')
        } catch {
          group = undefined
        }
      }
      try {
        const port = await listen(server)
        const child = spawn(
          '/bin/sh',
          [
            '-c',
            'cat "$3" | script -q /dev/null /bin/sh -c \'"$0" "$1" login > "$2"; echo $? > "$2.status"\' "$0" "$1" "$2"',
            process.execPath,
            files.start,
            out,
            keyboard
          ],
          {
            detached: true,
            env: {
              PATH: process.env.PATH ?? '',
              HOME: home,
              VITAMINE_CONFIG_DIR: path.join(home, 'vitamine'),
              VITAMINE_API_URL: `http://127.0.0.1:${port}`
            }
          }
        )
        group = child.pid
        writer = await open(keyboard, 'w')
        let screen = ''
        let typed = false
        child.stdout.on('data', (chunk: Buffer) => {
          screen += chunk.toString()
          if (!typed && screen.includes(HIDE_CURSOR)) {
            typed = true
            void writer?.write(`${key}\r`)
          }
        })
        const status = await exitStatusOf(`${out}.status`)

        const text = screen.replace(ESCAPE_SEQUENCE, '').replace(/[\r\n]/g, '')
        expect(status).toBe('0')
        expect(text).toContain('Paste your Vitamine API key')
        expect(screen).not.toContain(key.slice(4, 16))
        expect(text).not.toContain(key.slice(4, 16))
        const written = readFileSync(out, 'utf8')
        expect(written).not.toContain('\u001b')
        expect(JSON.parse(written)).toHaveProperty('email')
        expect(
          statSync(path.join(home, 'vitamine', 'credentials.json')).mode & 0o777
        ).toBe(0o600)
      } finally {
        killGroup()
        await writer?.close()
        server.close()
        rmSync(home, { recursive: true, force: true })
      }
    },
    SPAWN_TIME_LIMIT_MS + 5_000
  )

  it('asks Node which system this is: login stores no key on Windows', () => {
    const windows = `Object.defineProperty(process, 'platform', { value: 'win32' })`
    const result = vitamine(['login', '--with-key'], {
      NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(windows)}`
    })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('stores no key on Windows')
  })

  it('never follows a redirect, even to an answer that would pass', async () => {
    const key = newApiKey()
    const paths: string[] = []
    const server = createServer((request, response) => {
      paths.push(request.url ?? '')
      if (request.url === '/v1/account') {
        response.writeHead(302, { location: '/followed' })
        response.end()
        return
      }
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(accountFor(key)))
    })
    try {
      const port = await listen(server)
      const result = await vitamineAsync(['whoami'], {
        VITAMINE_API_KEY: key,
        VITAMINE_API_URL: `http://127.0.0.1:${port}`
      })

      expect(result.status).toBe(1)
      expect(result.stdout).toBe('')
      expect(JSON.parse(result.stderr)).toMatchObject({ code: 'internal' })
      expect(paths).toEqual(['/v1/account'])
    } finally {
      server.close()
    }
  })
})
