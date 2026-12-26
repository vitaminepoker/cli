import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import { PassThrough, Readable } from 'node:stream'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { configFolder, writeCredentials } from '../credentials.ts'
import {
  accountFor,
  jsonResponse,
  newApiKey,
  okServer,
  runVitamine,
  tempFolder,
  type FakeOptions
} from './fake-io.ts'

const PERMISSIONS = 0o777
const DEFAULT_ADDRESS = 'https://vitaminepoker.com'
const LOCAL_ADDRESS = 'http://127.0.0.1:8081'

let root: string
let configDir: string
let file: string

beforeEach(() => {
  root = tempFolder()
  configDir = path.join(root, 'config', 'vitamine')
  file = path.join(configDir, 'credentials.json')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function modeOf(target: string) {
  return statSync(target).mode & PERMISSIONS
}

function storedFile() {
  return JSON.parse(readFileSync(file, 'utf8')) as {
    apiKey: string
    apiUrl: string
  }
}

function pipedKey(text: string) {
  return Readable.from([text])
}

function storeFile(content: unknown, mode = 0o600) {
  mkdirSync(configDir, { recursive: true, mode: 0o700 })
  writeFileSync(
    file,
    typeof content === 'string' ? content : JSON.stringify(content),
    { mode }
  )
  chmodSync(file, mode)
}

function storeKey(key: string, apiUrl = DEFAULT_ADDRESS) {
  storeFile({ version: 1, apiKey: key, apiUrl })
}

function options(extra: FakeOptions = {}): FakeOptions {
  return {
    homeDir: root,
    ...extra,
    env: { VITAMINE_CONFIG_DIR: configDir, ...extra.env }
  }
}

async function loginWithKey(key: string, extra: FakeOptions = {}) {
  const account = accountFor(key)
  const result = await runVitamine(
    ['login', '--with-key'],
    options({ stdin: pipedKey(`${key}\n`), fetch: okServer(account), ...extra })
  )
  return { result, account }
}

describe('the config folder', () => {
  it('is VITAMINE_CONFIG_DIR first', () => {
    expect(
      configFolder(
        { VITAMINE_CONFIG_DIR: '/a/own', XDG_CONFIG_HOME: '/b/xdg' },
        '/home/ada'
      )
    ).toBe('/a/own')
  })

  it('is XDG_CONFIG_HOME/vitamine second', () => {
    expect(configFolder({ XDG_CONFIG_HOME: '/b/xdg' }, '/home/ada')).toBe(
      '/b/xdg/vitamine'
    )
  })

  it.each([{}, { VITAMINE_CONFIG_DIR: '', XDG_CONFIG_HOME: '' }])(
    'is <home>/.config/vitamine otherwise (%j)',
    (env) => {
      expect(configFolder(env, '/home/ada')).toBe('/home/ada/.config/vitamine')
    }
  )

  it('ignores a relative XDG_CONFIG_HOME', () => {
    expect(configFolder({ XDG_CONFIG_HOME: 'xdg' }, '/home/ada')).toBe(
      '/home/ada/.config/vitamine'
    )
  })

  it('is read by vitamine login: the file lands in VITAMINE_CONFIG_DIR, not in the home folder', async () => {
    const { result } = await loginWithKey(newApiKey())

    expect(result.exitCode).toBe(0)
    expect(existsSync(file)).toBe(true)
    expect(existsSync(path.join(root, '.config'))).toBe(false)
  })

  it('falls back to XDG_CONFIG_HOME, then the home folder, in vitamine login', async () => {
    const key = newApiKey()
    const xdg = path.join(root, 'xdg')
    const viaXdg = await runVitamine(['login', '--with-key'], {
      homeDir: root,
      env: { XDG_CONFIG_HOME: xdg },
      stdin: pipedKey(key),
      fetch: okServer(accountFor(key))
    })
    const viaHome = await runVitamine(['login', '--with-key'], {
      homeDir: root,
      stdin: pipedKey(key),
      fetch: okServer(accountFor(key))
    })

    expect(viaXdg.exitCode).toBe(0)
    expect(existsSync(path.join(xdg, 'vitamine', 'credentials.json'))).toBe(
      true
    )
    expect(viaHome.exitCode).toBe(0)
    expect(
      existsSync(path.join(root, '.config', 'vitamine', 'credentials.json'))
    ).toBe(true)
  })
})

describe('vitamine login on Windows', () => {
  it.each([
    ['--with-key', ['login', '--with-key'], {}],
    ['a prompt', ['login'], { stdinTTY: true, stderrTTY: true }]
  ])(
    'stores no key, reads none and sends nothing with %s',
    async (_how, argv, terminal) => {
      const result = await runVitamine(
        argv,
        options({ ...terminal, platform: 'win32' })
      )

      expect(result.exitCode).toBe(1)
      expect(JSON.parse(result.stderr)).toEqual({
        code: 'internal',
        message:
          'vitamine login stores no key on Windows, because vitamine cannot make the key file private there.',
        hint: 'Use vitamine inside WSL, or set VITAMINE_API_KEY.',
        retryable: false
      })
      expect(result.stdout).toBe('')
      expect(result.stdinRead).toBe(false)
      expect(result.prompt).toBe('')
      expect(result.requests).toEqual([])
      expect(existsSync(configDir)).toBe(false)
    }
  )

  it('leaves VITAMINE_API_KEY working there', async () => {
    const key = newApiKey()
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_KEY: key },
        fetch: okServer(accountFor(key)),
        platform: 'win32'
      })
    )

    expect(result.exitCode).toBe(0)
  })
})

describe('vitamine login --with-key', () => {
  it('checks the key with one request, then stores it with mode 600 in a new folder with mode 700', async () => {
    const key = newApiKey()
    const { result, account } = await loginWithKey(key)

    expect(result.exitCode).toBe(0)
    expect(result.requests).toHaveLength(1)
    const [request] = result.requests
    expect(request?.method).toBe('GET')
    expect(request?.url).toBe(`${DEFAULT_ADDRESS}/v1/account`)
    expect(request?.headers.get('authorization')).toBe(`Bearer ${key}`)
    expect(modeOf(file)).toBe(0o600)
    expect(modeOf(configDir)).toBe(0o700)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
      version: 1,
      apiKey: key,
      apiUrl: DEFAULT_ADDRESS
    })
    expect(JSON.parse(result.stdout)).toEqual({
      email: account.email,
      credentialsFile: file
    })
    expect(`${result.stdout}${result.stderr}`).not.toContain(key)
    expect(readdirSync(configDir)).toEqual(['credentials.json'])
  })

  it('names the e-mail and the path at a terminal, and never the key', async () => {
    const key = newApiKey()
    const { result, account } = await loginWithKey(key, {
      stdoutTTY: true,
      stderrTTY: true
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(`Logged in as ${account.email}.`)
    expect(result.stdout).toContain(
      `The key is stored in ~/config/vitamine/credentials.json, for ${DEFAULT_ADDRESS}.`
    )
    expect(`${result.stdout}${result.stderr}`).not.toContain(key)
  })

  it('stores the normalised address of VITAMINE_API_URL', async () => {
    const key = newApiKey()
    const { result } = await loginWithKey(key, {
      env: { VITAMINE_API_URL: 'https://Example.test/base/' }
    })

    expect(result.exitCode).toBe(0)
    expect(result.requests[0]?.url).toBe('https://example.test/base/v1/account')
    expect(storedFile().apiUrl).toBe('https://example.test/base')
  })

  it.each([
    ['lacks it', { email: undefined }],
    ['holds it as another type', { email: { address: 'x' } }],
    ['holds nothing it knows', undefined]
  ])(
    'stores nothing and says why when the answer that names the e-mail %s',
    async (_label, change) => {
      const key = newApiKey()
      const answer =
        change === undefined ? { ok: true } : { ...accountFor(key), ...change }
      const { result } = await loginWithKey(key, { fetch: okServer(answer) })

      expect(result.exitCode).toBe(1)
      expect(result.stdout).toBe('')
      expect(JSON.parse(result.stderr)).toEqual({
        code: 'internal',
        message:
          'vitamine cannot read "email" in the API answer, so it did not store the key.',
        hint: 'Check that VITAMINE_API_URL names the Vitamine API, and that vitamine is up to date.',
        retryable: false
      })
      expect(existsSync(configDir)).toBe(false)
    }
  )

  it('stores the key when the answer holds the e-mail and lacks another field', async () => {
    const key = newApiKey()
    const account = accountFor(key)
    const { result } = await loginWithKey(key, {
      fetch: okServer({ ...account, usage: undefined, handsPlayed: '120' })
    })

    expect(result.exitCode).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual({
      email: account.email,
      credentialsFile: file
    })
    expect(result.stderr).toBe('')
    expect(storedFile().apiKey).toBe(key)
  })

  it('stores nothing and exits with 3 when the server refuses the key', async () => {
    const key = newApiKey()
    const result = await runVitamine(
      ['login', '--with-key'],
      options({
        stdin: pipedKey(key),
        fetch: () =>
          jsonResponse(
            {
              code: 'unauthorized',
              message: 'This API key is not valid.',
              retryable: false
            },
            401
          )
      })
    )

    expect(result.exitCode).toBe(3)
    expect(result.stdout).toBe('')
    expect(JSON.parse(result.stderr)).toMatchObject({ code: 'unauthorized' })
    expect(existsSync(configDir)).toBe(false)
  })

  it('keeps an older stored key when the server refuses the new one', async () => {
    const older = newApiKey()
    storeKey(older)
    const result = await runVitamine(
      ['login', '--with-key'],
      options({
        stdin: pipedKey(newApiKey()),
        fetch: () =>
          jsonResponse(
            { code: 'unauthorized', message: 'No.', retryable: false },
            401
          )
      })
    )

    expect(result.exitCode).toBe(3)
    expect(storedFile().apiKey).toBe(older)
  })

  it.each([
    ['a short key', 'vit_abc'],
    ['a key of another service', `sk_${newApiKey().slice(4)}`],
    ['two keys', `${newApiKey()}\n${newApiKey()}`],
    ['a long text', 'x'.repeat(5000)],
    ['nothing', '']
  ])(
    'refuses %s with exit code 2, no request and no file',
    async (_label, text) => {
      const result = await runVitamine(
        ['login', '--with-key'],
        options({ stdin: pipedKey(text), fetch: okServer({}) })
      )

      expect(result.exitCode).toBe(2)
      expect(result.requests).toHaveLength(0)
      expect(existsSync(configDir)).toBe(false)
      expect(JSON.parse(result.stderr)).toMatchObject({ code: 'invalid_input' })
      for (const part of text.split('\n').filter((line) => line.length > 8)) {
        expect(result.stderr).not.toContain(part)
      }
    }
  )

  it('refuses an address in clear text before it reads the key', async () => {
    const result = await runVitamine(
      ['login', '--with-key'],
      options({ env: { VITAMINE_API_URL: 'http://example.test' } })
    )

    expect(result.exitCode).toBe(2)
    expect(result.stdinRead).toBe(false)
    expect(result.requests).toHaveLength(0)
  })

  it('refuses --with-key when standard input is a terminal, and reads nothing', async () => {
    const result = await runVitamine(
      ['login', '--with-key'],
      options({ stdinTTY: true, stderrTTY: true })
    )

    expect(result.exitCode).toBe(2)
    expect(result.stdinRead).toBe(false)
    expect(result.stderr).toContain('hidden prompt')
  })

  it('replaces the file on a second login, and the mode stays 600', async () => {
    const first = newApiKey()
    const second = newApiKey()
    await loginWithKey(first)
    chmodSync(configDir, 0o700)
    const { result } = await loginWithKey(second)

    expect(result.exitCode).toBe(0)
    expect(storedFile().apiKey).toBe(second)
    expect(modeOf(file)).toBe(0o600)
    expect(readdirSync(configDir)).toEqual(['credentials.json'])
  })

  it('says at a terminal that VITAMINE_API_KEY still wins', async () => {
    const key = newApiKey()
    const { result } = await loginWithKey(key, {
      stdoutTTY: true,
      stderrTTY: true,
      env: { VITAMINE_API_KEY: newApiKey() }
    })

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain('VITAMINE_API_KEY is set')
  })

  it('says that VITAMINE_API_KEY still wins in JSON mode too', async () => {
    const { result } = await loginWithKey(newApiKey(), {
      stderrTTY: true,
      env: { VITAMINE_API_KEY: newApiKey() }
    })

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain('VITAMINE_API_KEY is set')
    expect(JSON.parse(result.stdout)).toHaveProperty('email')
  })

  it('checks and stores the typed key, not the key of VITAMINE_API_KEY', async () => {
    const typed = newApiKey()
    const { result } = await loginWithKey(typed, {
      env: { VITAMINE_API_KEY: newApiKey() }
    })

    expect(result.requests[0]?.headers.get('authorization')).toBe(
      `Bearer ${typed}`
    )
    expect(storedFile().apiKey).toBe(typed)
  })

  it('replaces an older file with wide rights by a file with mode 600', async () => {
    storeKey(newApiKey())
    chmodSync(file, 0o644)
    const key = newApiKey()
    const { result } = await loginWithKey(key)

    expect(result.exitCode).toBe(0)
    expect(modeOf(file)).toBe(0o600)
    expect(storedFile().apiKey).toBe(key)
  })

  it('replaces a symbolic link and leaves its target unchanged', async () => {
    const target = path.join(root, 'target.json')
    writeFileSync(target, 'old', { mode: 0o644 })
    mkdirSync(configDir, { recursive: true })
    symlinkSync(target, file)
    const key = newApiKey()
    const { result } = await loginWithKey(key)

    expect(result.exitCode).toBe(0)
    expect(readFileSync(target, 'utf8')).toBe('old')
    expect(lstatSync(file).isSymbolicLink()).toBe(false)
    expect(storedFile().apiKey).toBe(key)
  })

  it('exits with 1 and stores nothing when VITAMINE_API_URL makes the file too large', async () => {
    const { result } = await loginWithKey(newApiKey(), {
      env: { VITAMINE_API_URL: `https://example.test/${'a'.repeat(5000)}` }
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('EFBIG')
    expect(existsSync(file)).toBe(false)
  })

  it('says nothing about VITAMINE_API_KEY when standard error is not a terminal', async () => {
    const { result } = await loginWithKey(newApiKey(), {
      stdoutTTY: true,
      env: { VITAMINE_API_KEY: newApiKey() }
    })

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe('')
  })

  it('exits with 1 and stores nothing when the config folder cannot be made', async () => {
    writeFileSync(path.join(root, 'config'), 'a file, not a folder')
    const { result } = await loginWithKey(newApiKey())

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(JSON.parse(result.stderr)).toMatchObject({ code: 'internal' })
  })
})

describe('vitamine login without a terminal and without --with-key', () => {
  it('fails at once with exit code 2, names the flag, and reads nothing', async () => {
    const result = await runVitamine(
      ['login'],
      options({ fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(2)
    expect(result.stdinRead).toBe(false)
    expect(result.requests).toHaveLength(0)
    expect(result.stderr).toContain('--with-key')
    expect(existsSync(configDir)).toBe(false)
  })

  it('also fails when standard input is a pipe and standard error a terminal', async () => {
    const result = await runVitamine(
      ['login'],
      options({ stderrTTY: true, stdoutTTY: true, fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(2)
    expect(result.stdinRead).toBe(false)
    expect(result.requests).toHaveLength(0)
  })

  it('also fails when only standard input is a terminal', async () => {
    const result = await runVitamine(['login'], options({ stdinTTY: true }))

    expect(result.exitCode).toBe(2)
    expect(result.stdinRead).toBe(false)
  })
})

describe('vitamine login at a terminal', () => {
  function terminal(typed: string) {
    const stdin = new PassThrough()
    stdin.end(typed)
    return stdin
  }

  it('asks at a hidden prompt, and the typed key is never written', async () => {
    const key = newApiKey()
    const result = await runVitamine(
      ['login'],
      options({
        stdin: terminal(`${key}\r`),
        stdinTTY: true,
        stderrTTY: true,
        stdoutTTY: true,
        fetch: okServer(accountFor(key))
      })
    )

    expect(result.exitCode).toBe(0)
    expect(result.prompt).toContain('Paste your Vitamine API key')
    expect(result.prompt).toContain('*'.repeat(key.length))
    expect(result.prompt).not.toContain(key.slice(4, 16))
    expect(`${result.stdout}${result.stderr}`).not.toContain(key)
    expect(storedFile().apiKey).toBe(key)
  })

  it('refuses a text of the wrong shape typed at the prompt, with no request', async () => {
    const result = await runVitamine(
      ['login'],
      options({
        stdin: terminal('not-a-key\r'),
        stdinTTY: true,
        stderrTTY: true,
        fetch: okServer({})
      })
    )

    expect(result.exitCode).toBe(2)
    expect(result.requests).toHaveLength(0)
    expect(existsSync(configDir)).toBe(false)
  })

  it('trims spaces around a key typed at the prompt', async () => {
    const key = newApiKey()
    const result = await runVitamine(
      ['login'],
      options({
        stdin: terminal(`  ${key}  \r`),
        stdinTTY: true,
        stderrTTY: true,
        fetch: okServer(accountFor(key))
      })
    )

    expect(result.exitCode).toBe(0)
    expect(storedFile().apiKey).toBe(key)
  })

  it('names the address before the key is typed', async () => {
    const key = newApiKey()
    const result = await runVitamine(
      ['login'],
      options({
        stdin: terminal(`${key}\r`),
        stdinTTY: true,
        stderrTTY: true,
        env: { VITAMINE_API_URL: 'https://example.test' },
        fetch: okServer(accountFor(key))
      })
    )

    expect(result.prompt).toContain(
      'Paste your Vitamine API key for https://example.test'
    )
    expect(result.stderr).not.toContain('VITAMINE_API_URL')
  })

  it('cancels at Ctrl+D, stores nothing and sends nothing', async () => {
    const result = await runVitamine(
      ['login'],
      options({
        stdin: terminal('vit_abc\u0004'),
        stdinTTY: true,
        stderrTTY: true,
        fetch: okServer({})
      })
    )

    expect(result.exitCode).toBe(1)
    expect(JSON.parse(result.stderr)).toMatchObject({ code: 'cancelled' })
    expect(result.requests).toHaveLength(0)
    expect(existsSync(configDir)).toBe(false)
  })

  it('stores nothing when the prompt is cancelled', async () => {
    const result = await runVitamine(
      ['login'],
      options({
        stdin: terminal(`${newApiKey().slice(0, 10)}\u0003`),
        stdinTTY: true,
        stderrTTY: true,
        fetch: okServer({})
      })
    )

    expect(result.exitCode).toBe(1)
    expect(result.requests).toHaveLength(0)
    expect(existsSync(configDir)).toBe(false)
  })
})

describe('the stored key', () => {
  it('is used when VITAMINE_API_KEY is not set, and names its file at a terminal', async () => {
    const key = newApiKey()
    storeKey(key)
    const result = await runVitamine(
      ['whoami'],
      options({
        stdoutTTY: true,
        stderrTTY: true,
        fetch: okServer(accountFor(key))
      })
    )

    expect(result.exitCode).toBe(0)
    expect(result.requests[0]?.headers.get('authorization')).toBe(
      `Bearer ${key}`
    )
    expect(result.stderr).toBe(
      'API key from ~/config/vitamine/credentials.json.\n'
    )
    expect(`${result.stdout}${result.stderr}`).not.toContain(key)
  })

  it.each([0o644, 0o640, 0o604, 0o620, 0o602])(
    'is not used with mode %o: exit code 3, the chmod hint, and no request',
    async (mode) => {
      storeKey(newApiKey())
      chmodSync(file, mode)
      const result = await runVitamine(
        ['whoami'],
        options({ fetch: okServer({}) })
      )

      expect(result.exitCode).toBe(3)
      expect(result.requests).toHaveLength(0)
      const error = JSON.parse(result.stderr) as { code: string; hint: string }
      expect(error.code).toBe('unauthorized')
      expect(error.hint).toContain(`chmod 600 ${file}`)
    }
  )

  it.each([
    ['not JSON', 'vit_not json'],
    [
      'another version',
      { version: 2, apiKey: newApiKey(), apiUrl: DEFAULT_ADDRESS }
    ],
    [
      'a key of the wrong shape',
      { version: 1, apiKey: 'vit_x', apiUrl: DEFAULT_ADDRESS }
    ],
    [
      'an unknown field',
      { version: 1, apiKey: newApiKey(), apiUrl: DEFAULT_ADDRESS, extra: 1 }
    ],
    ['no address', { version: 1, apiKey: newApiKey() }]
  ])(
    'in a file that holds %s gives exit code 3 and "run vitamine login again"',
    async (_label, content) => {
      storeFile(content)
      const result = await runVitamine(
        ['whoami'],
        options({ fetch: okServer({}) })
      )

      expect(result.exitCode).toBe(3)
      expect(result.requests).toHaveLength(0)
      expect(JSON.parse(result.stderr)).toMatchObject({
        code: 'unauthorized',
        hint: 'Run vitamine login again.'
      })
    }
  )

  it('quotes a path with a space or a quote mark in the chmod hint', async () => {
    configDir = path.join(root, "it's here", 'vitamine')
    file = path.join(configDir, 'credentials.json')
    storeKey(newApiKey())
    chmodSync(file, 0o644)
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer({}) })
    )
    const error = JSON.parse(result.stderr) as { hint: string }

    expect(error.hint).toContain(
      `chmod 600 '${root}/it'\\''s here/vitamine/credentials.json'`
    )
  })

  it('is not used when it cannot be read: exit code 3 and no request', async () => {
    storeKey(newApiKey())
    chmodSync(file, 0o000)
    try {
      const result = await runVitamine(
        ['whoami'],
        options({ fetch: okServer({}) })
      )

      expect(result.exitCode).toBe(3)
      expect(result.requests).toHaveLength(0)
      expect(result.stderr).toContain('could not read the key file')
    } finally {
      chmodSync(file, 0o600)
    }
  })

  it('is not used through a symbolic link', async () => {
    const key = newApiKey()
    const target = path.join(root, 'elsewhere.json')
    writeFileSync(
      target,
      JSON.stringify({ version: 1, apiKey: key, apiUrl: DEFAULT_ADDRESS }),
      { mode: 0o600 }
    )
    mkdirSync(configDir, { recursive: true })
    symlinkSync(target, file)
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
  })

  it('is not sent to the default address when it was stored for another one', async () => {
    storeKey(newApiKey(), 'https://example.test')
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
  })

  it('is sent to another address it was stored for, with that address named first', async () => {
    const key = newApiKey()
    storeKey(key, 'https://example.test/a')
    const atRequest: string[] = []
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_URL: 'https://example.test/a' },
        fetch: (_request, printed) => {
          atRequest.push(printed)
          return jsonResponse(accountFor(key))
        },
        stderrTTY: true
      })
    )

    expect(result.exitCode).toBe(0)
    expect(atRequest).toEqual([
      'VITAMINE_API_URL is set, so vitamine sends its requests and your API key to https://example.test/a.\n'
    ])
  })

  it('is refused for another address with the JSON error alone, and no word of a key that is sent', async () => {
    storeKey(newApiKey(), DEFAULT_ADDRESS)
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_URL: LOCAL_ADDRESS },
        fetch: okServer({}),
        stderrTTY: true
      })
    )

    expect(result.requests).toHaveLength(0)
    expect(JSON.parse(result.stderr)).toMatchObject({ code: 'unauthorized' })
  })

  it('goes only to the path it was stored for, on the same host', async () => {
    storeKey(newApiKey(), 'https://example.test/a')
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_URL: 'https://example.test/b' },
        fetch: okServer({})
      })
    )

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
  })

  it('goes only to the address it was stored for', async () => {
    storeKey(newApiKey(), DEFAULT_ADDRESS)
    const result = await runVitamine(
      ['whoami'],
      options({ env: { VITAMINE_API_URL: LOCAL_ADDRESS }, fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
    expect(JSON.parse(result.stderr)).toMatchObject({ code: 'unauthorized' })
    expect(result.stderr).toContain('vitamine login again')
  })

  it.each([
    ['the default address', undefined],
    ['the same address with a trailing slash', `${DEFAULT_ADDRESS}/`]
  ])('is sent to %s', async (_label, address) => {
    const key = newApiKey()
    storeKey(key, DEFAULT_ADDRESS)
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_URL: address },
        fetch: okServer(accountFor(key))
      })
    )

    expect(result.exitCode).toBe(0)
    expect(result.requests[0]?.url).toBe(`${DEFAULT_ADDRESS}/v1/account`)
  })

  it('checks the address rule before the binding: a clear-text address exits with 2', async () => {
    storeKey(newApiKey(), DEFAULT_ADDRESS)
    const result = await runVitamine(
      ['whoami'],
      options({ env: { VITAMINE_API_URL: 'http://example.test' } })
    )

    expect(result.exitCode).toBe(2)
    expect(result.requests).toHaveLength(0)
  })
})

describe('the key order', () => {
  it('treats an empty VITAMINE_API_KEY as not set, and sends the stored key', async () => {
    const stored = newApiKey()
    storeKey(stored)
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_KEY: '' },
        fetch: okServer(accountFor(stored))
      })
    )

    expect(result.exitCode).toBe(0)
    expect(result.requests[0]?.headers.get('authorization')).toBe(
      `Bearer ${stored}`
    )
  })

  it('refuses a malformed VITAMINE_API_KEY without falling back to a stored key', async () => {
    storeKey(newApiKey())
    const result = await runVitamine(
      ['whoami'],
      options({ env: { VITAMINE_API_KEY: 'vit_short' }, fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
  })

  it('sends the key of VITAMINE_API_KEY when a file is stored too', async () => {
    const fromVariable = newApiKey()
    storeKey(newApiKey())
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_KEY: fromVariable },
        fetch: okServer(accountFor(fromVariable))
      })
    )

    expect(result.exitCode).toBe(0)
    expect(result.requests[0]?.headers.get('authorization')).toBe(
      `Bearer ${fromVariable}`
    )
    expect(result.stderr).toBe('')
  })

  it('says on standard error at a terminal that the variable hides the stored key', async () => {
    const fromVariable = newApiKey()
    storeKey(newApiKey())
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_KEY: fromVariable },
        stdoutTTY: true,
        stderrTTY: true,
        fetch: okServer(accountFor(fromVariable))
      })
    )

    expect(result.stderr).toBe(
      [
        'VITAMINE_API_KEY is set, so vitamine does not use the key stored in ~/config/vitamine/credentials.json.',
        'API key from VITAMINE_API_KEY.',
        ''
      ].join('\n')
    )
  })

  it('says nothing about a stored key when none exists', async () => {
    const key = newApiKey()
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_KEY: key },
        stdoutTTY: true,
        stderrTTY: true,
        fetch: okServer(accountFor(key))
      })
    )

    expect(result.stderr).toBe('API key from VITAMINE_API_KEY.\n')
  })

  it('lets VITAMINE_API_KEY work beside a refused file, and at another address', async () => {
    const fromVariable = newApiKey()
    storeFile('not json', 0o644)
    const result = await runVitamine(
      ['whoami'],
      options({
        env: {
          VITAMINE_API_KEY: fromVariable,
          VITAMINE_API_URL: LOCAL_ADDRESS
        },
        fetch: okServer(accountFor(fromVariable))
      })
    )

    expect(result.exitCode).toBe(0)
    expect(result.requests[0]?.url).toBe(`${LOCAL_ADDRESS}/v1/account`)
  })

  it('sends the variable to a new address while a key is stored for another one', async () => {
    const fromVariable = newApiKey()
    storeKey(newApiKey(), DEFAULT_ADDRESS)
    const result = await runVitamine(
      ['whoami'],
      options({
        env: {
          VITAMINE_API_KEY: fromVariable,
          VITAMINE_API_URL: LOCAL_ADDRESS
        },
        fetch: okServer(accountFor(fromVariable))
      })
    )

    expect(result.exitCode).toBe(0)
    expect(result.requests[0]?.url).toBe(`${LOCAL_ADDRESS}/v1/account`)
    expect(result.requests[0]?.headers.get('authorization')).toBe(
      `Bearer ${fromVariable}`
    )
  })
})

describe('no output holds a stored or a typed key', () => {
  it.each([false, true])(
    'hides a stored key that the server echoes (terminal: %s)',
    async (terminal) => {
      const key = newApiKey()
      storeKey(key)
      const result = await runVitamine(
        ['whoami'],
        options({
          stdoutTTY: terminal,
          stderrTTY: terminal,
          fetch: okServer({ ...accountFor(key), name: `name ${key}` })
        })
      )

      expect(result.exitCode).toBe(0)
      expect(result.stdout).toContain('vit_[redacted]')
      expect(`${result.stdout}${result.stderr}`).not.toContain(key)
    }
  )

  it.each([false, true])(
    'hides a typed key that the server echoes in vitamine login (terminal: %s)',
    async (terminal) => {
      const key = newApiKey()
      const result = await runVitamine(
        ['login', '--with-key'],
        options({
          stdin: pipedKey(key),
          stdoutTTY: terminal,
          stderrTTY: terminal,
          fetch: okServer({
            ...accountFor(key),
            email: `${key}@example.test`
          })
        })
      )

      expect(result.exitCode).toBe(0)
      expect(`${result.stdout}${result.stderr}`).not.toContain(key)
    }
  )

  it('hides a typed key that the server echoes in a refusal', async () => {
    const key = newApiKey()
    const result = await runVitamine(
      ['login', '--with-key'],
      options({
        stdin: pipedKey(key),
        fetch: () =>
          jsonResponse(
            { code: 'unauthorized', message: `Bad ${key}.`, retryable: false },
            401
          )
      })
    )

    expect(result.exitCode).toBe(3)
    expect(result.stderr).not.toContain(key)
  })
})

describe('a home folder that is empty or not absolute', () => {
  it.each(['', `relative-home-${randomBytes(6).toString('hex')}`])(
    'stores nothing and reads nothing with the home folder %j',
    async (homeDir) => {
      const key = newApiKey()
      let read = false
      const stdin = new Readable({
        read() {
          read = true
          this.push(key)
          this.push(null)
        }
      })
      const stray = path.resolve(homeDir === '' ? '.config' : homeDir)
      expect(existsSync(stray)).toBe(false)
      let login, whoami, logout
      try {
        login = await runVitamine(['login', '--with-key'], {
          homeDir,
          stdin,
          fetch: okServer(accountFor(key))
        })
        whoami = await runVitamine(['whoami'], { homeDir, fetch: okServer({}) })
        logout = await runVitamine(['logout'], { homeDir })
        expect(existsSync(stray)).toBe(false)
      } finally {
        rmSync(stray, { recursive: true, force: true })
      }

      expect(login.exitCode).toBe(1)
      expect(read).toBe(false)
      expect(login.requests).toHaveLength(0)
      expect(whoami.exitCode).toBe(3)
      expect(whoami.requests).toHaveLength(0)
      expect(logout.exitCode).toBe(1)
    }
  )

  it('still works with VITAMINE_API_KEY', async () => {
    const key = newApiKey()
    const result = await runVitamine(['whoami'], {
      homeDir: '',
      env: { VITAMINE_API_KEY: key },
      fetch: okServer(accountFor(key))
    })

    expect(result.exitCode).toBe(0)
  })
})

describe('the limits of the stored file and of standard input', () => {
  it('refuses a stored file larger than 4 KB', async () => {
    const valid = JSON.stringify({
      version: 1,
      apiKey: newApiKey(),
      apiUrl: DEFAULT_ADDRESS
    })
    storeFile(`${valid}${' '.repeat(5000)}`)
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
  })

  it('refuses a folder in place of the stored file', async () => {
    mkdirSync(file, { recursive: true })
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.stderr).toContain('not a plain file')
  })

  it('refuses a named pipe in place of the stored file, without waiting for a writer', async () => {
    mkdirSync(configDir, { recursive: true, mode: 0o700 })
    expect(spawnSync('mkfifo', ['-m', '600', file]).status).toBe(0)
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.stderr).toContain('not a plain file')
  })

  it('stops reading an endless standard input and refuses it', async () => {
    let chunks = 0
    const endless = new Readable({
      read() {
        chunks += 1
        this.push('x'.repeat(100))
      }
    })
    const result = await runVitamine(
      ['login', '--with-key'],
      options({ stdin: endless, fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(2)
    expect(result.requests).toHaveLength(0)
    expect(chunks).toBeLessThan(50)
  })

  it('refuses a valid key followed by more input than a key, with no request', async () => {
    const key = newApiKey()
    const result = await runVitamine(
      ['login', '--with-key'],
      options({
        stdin: Readable.from([`${key}${' '.repeat(1100)}`, 'more']),
        fetch: okServer(accountFor(key))
      })
    )

    expect(result.exitCode).toBe(2)
    expect(result.requests).toHaveLength(0)
    expect(existsSync(configDir)).toBe(false)
  })

  it('exits with 1 and no stack trace when standard input fails', async () => {
    const failing = new Readable({
      read() {
        this.destroy(
          Object.assign(new Error('read failed'), { code: 'EISDIR' })
        )
      }
    })
    const result = await runVitamine(
      ['login', '--with-key'],
      options({ stdin: failing, fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(1)
    expect(result.requests).toHaveLength(0)
    expect(JSON.parse(result.stderr)).toMatchObject({ code: 'internal' })
    expect(result.stderr).toContain('EISDIR')
    expect(existsSync(configDir)).toBe(false)
  })

  it('leaves no temporary file when the rename fails', async () => {
    mkdirSync(file, { recursive: true })
    const key = newApiKey()
    const result = await runVitamine(
      ['login', '--with-key'],
      options({ stdin: pipedKey(key), fetch: okServer(accountFor(key)) })
    )

    expect(result.exitCode).toBe(1)
    expect(readdirSync(configDir)).toEqual(['credentials.json'])
    expect(result.stderr).not.toContain(key)
  })
})

describe('a config path with a control character', () => {
  beforeEach(() => {
    configDir = path.join(root, 'odd\u001b[31m', 'vitamine')
    file = path.join(configDir, 'credentials.json')
  })

  it('is cleaned in the login line, the key-source line, the notice and the logout line', async () => {
    const key = newApiKey()
    const terminalRun = { stdoutTTY: true, stderrTTY: true }
    const { result: login } = await loginWithKey(key, terminalRun)
    const whoami = await runVitamine(
      ['whoami'],
      options({
        ...terminalRun,
        env: { NO_COLOR: '1' },
        fetch: okServer(accountFor(key))
      })
    )
    const notice = await runVitamine(
      ['whoami'],
      options({
        ...terminalRun,
        env: { VITAMINE_API_KEY: key, NO_COLOR: '1' },
        fetch: okServer(accountFor(key))
      })
    )
    const logout = await runVitamine(['logout'], options(terminalRun))

    for (const printed of [login, whoami, notice, logout]) {
      expect(printed.exitCode).toBe(0)
      expect(`${printed.stdout}${printed.stderr}`).toContain('odd?[31m')
      expect(`${printed.stdout}${printed.stderr}`).not.toContain('\u001b')
    }
  })
})

describe('vitamine logout', () => {
  it('deletes the file, and a second logout exits with 0 and says no key is stored', async () => {
    storeKey(newApiKey())
    const first = await runVitamine(['logout'], options({ stdoutTTY: true }))
    const second = await runVitamine(['logout'], options({ stdoutTTY: true }))

    expect(first.exitCode).toBe(0)
    expect(existsSync(file)).toBe(false)
    expect(first.stdout).toBe(
      'Deleted the stored API key: ~/config/vitamine/credentials.json.\n'
    )
    expect(second.exitCode).toBe(0)
    expect(second.stdout).toBe(
      'No API key is stored in ~/config/vitamine/credentials.json.\n'
    )
  })

  it('prints JSON in a pipe', async () => {
    storeKey(newApiKey())
    const result = await runVitamine(['logout'], options())

    expect(JSON.parse(result.stdout)).toEqual({
      deleted: true,
      credentialsFile: file,
      apiKeyVariableSet: false
    })
  })

  it('reports in JSON that VITAMINE_API_KEY is set', async () => {
    const result = await runVitamine(
      ['logout'],
      options({ env: { VITAMINE_API_KEY: newApiKey() } })
    )

    expect(JSON.parse(result.stdout)).toMatchObject({
      apiKeyVariableSet: true
    })
  })

  it('says that VITAMINE_API_KEY still applies', async () => {
    const result = await runVitamine(
      ['logout'],
      options({ stdoutTTY: true, env: { VITAMINE_API_KEY: newApiKey() } })
    )

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(
      'VITAMINE_API_KEY is still set, so vitamine still uses that key.'
    )
  })

  it('deletes a temporary key file that an interrupted login left, and nothing else', async () => {
    storeKey(newApiKey())
    const stale = path.join(configDir, '.credentials.json.0123456789abcdef.tmp')
    const other = path.join(configDir, 'notes.txt')
    writeFileSync(stale, 'a key', { mode: 0o600 })
    writeFileSync(other, 'keep')
    const result = await runVitamine(['logout'], options())

    expect(result.exitCode).toBe(0)
    expect(readdirSync(configDir)).toEqual(['notes.txt'])
  })

  it('exits with 1 and keeps the file when it cannot delete it', async () => {
    storeKey(newApiKey())
    chmodSync(configDir, 0o500)
    try {
      const result = await runVitamine(['logout'], options())

      expect(result.exitCode).toBe(1)
      expect(JSON.parse(result.stderr)).toMatchObject({ code: 'internal' })
      expect(result.stderr).toContain('EACCES')
      expect(existsSync(file)).toBe(true)
    } finally {
      chmodSync(configDir, 0o700)
    }
  })

  it('exits with 1 when it cannot delete a temporary key file, even with no key file', async () => {
    mkdirSync(configDir, { recursive: true, mode: 0o700 })
    const stale = path.join(configDir, '.credentials.json.0123456789abcdef.tmp')
    writeFileSync(stale, 'a key', { mode: 0o600 })
    chmodSync(configDir, 0o500)
    try {
      const result = await runVitamine(['logout'], options())

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain('EACCES')
      expect(existsSync(stale)).toBe(true)
    } finally {
      chmodSync(configDir, 0o700)
    }
  })

  it('deletes a file with wide rights too, and sends no request', async () => {
    storeKey(newApiKey())
    chmodSync(file, 0o644)
    const result = await runVitamine(['logout'], options())

    expect(result.exitCode).toBe(0)
    expect(result.requests).toHaveLength(0)
    expect(existsSync(file)).toBe(false)
  })

  it('makes the next call without a key exit with 3', async () => {
    const key = newApiKey()
    await loginWithKey(key)
    await runVitamine(['logout'], options())
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
  })
})

describe('more cases of login and logout', () => {
  it('refuses a key stored for an origin when VITAMINE_API_URL adds a path', async () => {
    storeKey(newApiKey(), 'https://example.test')
    const result = await runVitamine(
      ['whoami'],
      options({
        env: { VITAMINE_API_URL: 'https://example.test/b' },
        fetch: okServer({})
      })
    )

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
  })

  it('makes a relative VITAMINE_CONFIG_DIR absolute', async () => {
    const key = newApiKey()
    const target = path.join(root, 'rel')
    const result = await runVitamine(['login', '--with-key'], {
      homeDir: root,
      env: { VITAMINE_CONFIG_DIR: path.relative(process.cwd(), target) },
      stdin: pipedKey(key),
      fetch: okServer(accountFor(key))
    })

    expect(result.exitCode).toBe(0)
    expect(
      (JSON.parse(result.stdout) as { credentialsFile: string }).credentialsFile
    ).toBe(path.join(target, 'credentials.json'))
  })

  function paddedFile(bytes: number, key: string) {
    const json = JSON.stringify({
      version: 1,
      apiKey: key,
      apiUrl: DEFAULT_ADDRESS
    })
    return `${json}${' '.repeat(bytes - json.length)}`
  }

  it('refuses a valid stored file of 4097 bytes', async () => {
    storeFile(paddedFile(4097, newApiKey()))
    expect(statSync(file).size).toBe(4097)
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
  })

  it('uses a valid stored file of exactly 4096 bytes', async () => {
    const key = newApiKey()
    storeFile(paddedFile(4096, key))
    expect(statSync(file).size).toBe(4096)
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer(accountFor(key)) })
    )

    expect(result.exitCode).toBe(0)
    expect(result.requests).toHaveLength(1)
  })

  it('writes a key file of exactly 4096 bytes, and refuses 4097', async () => {
    const key = newApiKey()
    const base = `${JSON.stringify({ version: 1, apiKey: key, apiUrl: 'https://example.test/' })}\n`
    const url = (extra: number) =>
      `https://example.test/${'a'.repeat(4096 - base.length + extra)}`
    await writeCredentials(file, { apiKey: key, apiUrl: url(0) })

    expect(statSync(file).size).toBe(4096)
    await expect(
      writeCredentials(file, { apiKey: key, apiUrl: url(1) })
    ).rejects.toMatchObject({ code: 'EFBIG' })
  })

  it('calls a stored file with an empty address damaged', async () => {
    storeFile({ version: 1, apiKey: newApiKey(), apiUrl: '' })
    const result = await runVitamine(
      ['whoami'],
      options({ fetch: okServer({}) })
    )

    expect(result.exitCode).toBe(3)
    expect(result.stderr).toContain('damaged')
  })

  it('prints the notice when standard error is a terminal and standard output is not', async () => {
    const key = newApiKey()
    storeKey(newApiKey())
    const result = await runVitamine(
      ['whoami'],
      options({
        stderrTTY: true,
        env: { VITAMINE_API_KEY: key },
        fetch: okServer(accountFor(key))
      })
    )

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain(
      'VITAMINE_API_KEY is set, so vitamine does not use the key stored in'
    )
  })

  it('treats an empty VITAMINE_API_KEY as not set in logout', async () => {
    const result = await runVitamine(
      ['logout'],
      options({ env: { VITAMINE_API_KEY: '' } })
    )

    expect(JSON.parse(result.stdout)).toMatchObject({
      apiKeyVariableSet: false
    })
  })

  it('shows a config folder outside the home folder as an absolute path', async () => {
    const result = await runVitamine(
      ['logout'],
      options({ stdoutTTY: true, homeDir: path.join(root, 'home') })
    )

    expect(result.stdout).toBe(`No API key is stored in ${file}.\n`)
  })

  it('never shows a ~ path with an empty home folder', async () => {
    const folder = path.resolve(
      `.vitamine-login-${randomBytes(6).toString('hex')}`
    )
    expect(existsSync(folder)).toBe(false)
    try {
      const result = await runVitamine(['logout'], {
        homeDir: '',
        stdoutTTY: true,
        env: { VITAMINE_CONFIG_DIR: folder }
      })

      expect(result.stdout).toBe(
        `No API key is stored in ${path.join(folder, 'credentials.json')}.\n`
      )
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })

  it('tightens an existing vitamine folder of mode 755 to 700 at login', async () => {
    const key = newApiKey()
    const own = path.join(root, '.config', 'vitamine')
    mkdirSync(own, { recursive: true })
    chmodSync(own, 0o755)
    const result = await runVitamine(['login', '--with-key'], {
      homeDir: root,
      stdin: pipedKey(key),
      fetch: okServer(accountFor(key))
    })

    expect(result.exitCode).toBe(0)
    expect(modeOf(own)).toBe(0o700)
  })

  it('leaves the mode of a folder named by VITAMINE_CONFIG_DIR alone', async () => {
    mkdirSync(configDir, { recursive: true })
    chmodSync(configDir, 0o755)
    const { result } = await loginWithKey(newApiKey())

    expect(result.exitCode).toBe(0)
    expect(modeOf(configDir)).toBe(0o755)
    expect(modeOf(file)).toBe(0o600)
  })
})

describe('tightening vitamine own config folder', () => {
  const own = () => path.join(root, '.config', 'vitamine')

  async function loginAtHome(env: Record<string, string> = {}) {
    const key = newApiKey()
    return runVitamine(['login', '--with-key'], {
      homeDir: root,
      env,
      stdin: pipedKey(key),
      fetch: okServer(accountFor(key))
    })
  }

  it.each([0o750, 0o705])('tightens mode %o to 700', async (mode) => {
    mkdirSync(own(), { recursive: true })
    chmodSync(own(), mode)
    const result = await loginAtHome()

    expect(result.exitCode).toBe(0)
    expect(modeOf(own())).toBe(0o700)
  })

  it('leaves a writable folder without group or other bits alone (mode 300)', async () => {
    mkdirSync(own(), { recursive: true })
    chmodSync(own(), 0o300)
    try {
      const result = await loginAtHome()

      expect(result.exitCode).toBe(0)
      expect(modeOf(own())).toBe(0o300)
    } finally {
      chmodSync(own(), 0o700)
    }
  })

  it('stores nothing when the folder needs tightening and cannot be opened (mode 311)', async () => {
    mkdirSync(own(), { recursive: true })
    chmodSync(own(), 0o311)
    try {
      const result = await loginAtHome()

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain('EACCES')
      chmodSync(own(), 0o700)
      expect(readdirSync(own())).toEqual([])
    } finally {
      chmodSync(own(), 0o700)
    }
  })

  it('removes only group and other bits, and keeps a read-only folder read-only (mode 555)', async () => {
    mkdirSync(own(), { recursive: true })
    chmodSync(own(), 0o555)
    try {
      const result = await loginAtHome()

      expect(result.exitCode).toBe(1)
      expect(modeOf(own())).toBe(0o500)
    } finally {
      chmodSync(own(), 0o700)
    }
  })

  it('keeps the sticky bit (mode 1755 becomes 1700)', async () => {
    mkdirSync(own(), { recursive: true })
    chmodSync(own(), 0o1755)
    const result = await loginAtHome()

    expect(result.exitCode).toBe(0)
    expect(statSync(own()).mode & 0o7777).toBe(0o1700)
  })

  it('treats an empty VITAMINE_CONFIG_DIR as not set, and tightens', async () => {
    mkdirSync(own(), { recursive: true })
    chmodSync(own(), 0o755)
    const result = await loginAtHome({ VITAMINE_CONFIG_DIR: '' })

    expect(result.exitCode).toBe(0)
    expect(modeOf(own())).toBe(0o700)
  })

  it('does not follow a symbolic link to another folder', async () => {
    const target = path.join(root, 'elsewhere')
    mkdirSync(target)
    chmodSync(target, 0o755)
    mkdirSync(path.join(root, '.config'))
    symlinkSync(target, own())
    const result = await loginAtHome()

    expect(result.exitCode).toBe(0)
    expect(modeOf(target)).toBe(0o755)
  })

  it('leaves a folder owned by another user alone', async () => {
    mkdirSync(own(), { recursive: true })
    chmodSync(own(), 0o755)
    const getuid = vi.spyOn(process, 'getuid').mockReturnValue(-1)
    try {
      const result = await loginAtHome()

      expect(result.exitCode).toBe(0)
      expect(modeOf(own())).toBe(0o755)
    } finally {
      getuid.mockRestore()
    }
  })
})
