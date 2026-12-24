import { describe, expect, it } from 'vitest'

import manifest from '../../package.json' with { type: 'json' }
import {
  accountFor,
  ANSI,
  jsonResponse,
  newApiKey,
  okServer,
  runVitamine
} from './fake-io.ts'

const TABLE_LABELS = [
  'Format version',
  'Account id',
  'E-mail',
  'Name',
  'API key',
  'Calls today',
  'Calls this month',
  'Calls in total',
  'Hands played',
  'Hands watched',
  'First hand',
  'Last hand',
  'Imports',
  'Jobs in progress',
  'Data version'
]

function setup() {
  const key = newApiKey()
  const account = accountFor(key)
  return {
    key,
    account,
    env: { VITAMINE_API_KEY: key },
    fetch: okServer(account)
  }
}

describe('vitamine account get and vitamine whoami', () => {
  it.each([[['whoami']], [['account', 'get']]])(
    '%j sends one GET to /v1/account with the key and the user agent',
    async (argv) => {
      const { env, fetch } = setup()
      const result = await runVitamine(argv, { env, fetch })

      expect(result.exitCode).toBe(0)
      expect(result.requests).toHaveLength(1)
      const [request] = result.requests
      expect(request?.method).toBe('GET')
      expect(request?.url).toBe('https://vitaminepoker.com/v1/account')
      expect(request?.headers.get('authorization')).toBe(
        `Bearer ${env.VITAMINE_API_KEY}`
      )
      expect(request?.headers.get('user-agent')).toBe(
        `vitamine-cli/${manifest.version}`
      )
      expect(result.inits[0]?.redirect).toBe('manual')
    }
  )

  it('keeps the path of VITAMINE_API_URL in front of /v1', async () => {
    const { env, fetch } = setup()
    const result = await runVitamine(['whoami'], {
      env: { ...env, VITAMINE_API_URL: 'https://example.test/base/' },
      fetch
    })

    expect(result.requests[0]?.url).toBe('https://example.test/base/v1/account')
  })

  it('prints one JSON line equal to the server object in a pipe, and nothing on standard error', async () => {
    const { env, account } = setup()
    const withNewField = { ...account, fieldOfALaterVersion: 7 }
    const result = await runVitamine(['whoami'], {
      env,
      fetch: okServer(withNewField)
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout.endsWith('\n')).toBe(true)
    expect(result.stdout.trimEnd().split('\n')).toHaveLength(1)
    expect(JSON.parse(result.stdout)).toEqual(withNewField)
    expect(result.stderr).toBe('')
  })

  it('prints the table and the key source at a terminal', async () => {
    const { env, fetch, account } = setup()
    const result = await runVitamine(['whoami'], {
      env: { ...env, NO_COLOR: '1' },
      fetch,
      stdoutTTY: true,
      stderrTTY: true
    })

    expect(result.exitCode).toBe(0)
    const lines = result.stdout.trimEnd().split('\n')
    expect(lines.map((line) => line.split(/\s{2,}/)[0])).toEqual(TABLE_LABELS)
    expect(lines).toContain(`E-mail            ${account.email}`)
    expect(lines).toContain(
      `API key           ${String(account.apiKey?.prefix)}`
    )
    expect(lines).toContain('Calls in total    2')
    expect(result.stderr).toBe('API key from VITAMINE_API_KEY.\n')
  })

  it('prints the table at a terminal for an account with no stored hand, a dash for each missing date', async () => {
    const { env, account } = setup()
    const result = await runVitamine(['whoami'], {
      env: { ...env, NO_COLOR: '1' },
      fetch: okServer({
        ...account,
        handsPlayed: 0,
        handsWatched: 0,
        firstPlayedAt: null,
        lastPlayedAt: null
      }),
      stdoutTTY: true
    })

    expect(result.exitCode).toBe(0)
    const lines = result.stdout.trimEnd().split('\n')
    expect(lines.map((line) => line.split(/\s{2,}/)[0])).toEqual(TABLE_LABELS)
    expect(lines).toContain('First hand        -')
    expect(lines).toContain('Last hand         -')
  })

  it('prints JSON at a terminal with --json', async () => {
    const { env, fetch, account } = setup()
    const result = await runVitamine(['account', 'get', '--json'], {
      env,
      fetch,
      stdoutTTY: true
    })

    expect(JSON.parse(result.stdout)).toEqual(account)
    expect(result.stderr).toBe('')
  })

  it('prints JSON at a terminal with --format json', async () => {
    const { env, fetch, account } = setup()
    const result = await runVitamine(['whoami', '--format', 'json'], {
      env,
      fetch,
      stdoutTTY: true
    })

    expect(JSON.parse(result.stdout)).toEqual(account)
  })

  it('prints the table in a pipe with --format table, with no colour', async () => {
    const { env, fetch } = setup()
    const result = await runVitamine(['whoami', '--format', 'table'], {
      env,
      fetch
    })

    expect(result.stdout).toContain('Calls in total    2\n')
    expect(result.stdout).not.toContain(ANSI)
    expect(result.stderr).toBe('API key from VITAMINE_API_KEY.\n')
  })

  it('colours the table labels at a terminal', async () => {
    const { env, fetch } = setup()
    const result = await runVitamine(['whoami'], {
      env,
      fetch,
      stdoutTTY: true
    })

    expect(result.stdout).toContain(ANSI)
  })

  it.each([['1'], ['true']])(
    'prints no colour at a terminal with NO_COLOR=%s',
    async (value) => {
      const { env, fetch } = setup()
      const result = await runVitamine(['whoami'], {
        env: { ...env, NO_COLOR: value },
        fetch,
        stdoutTTY: true,
        stderrTTY: true
      })

      expect(result.stdout).not.toContain(ANSI)
      expect(result.stderr).not.toContain(ANSI)
    }
  )

  it('keeps colour at a terminal when NO_COLOR is empty', async () => {
    const { env, fetch } = setup()
    const result = await runVitamine(['whoami'], {
      env: { ...env, NO_COLOR: '' },
      fetch,
      stdoutTTY: true
    })

    expect(result.stdout).toContain(ANSI)
  })

  it('replaces control characters of a server value in the table', async () => {
    const { env, account } = setup()
    const result = await runVitamine(['whoami'], {
      env: { ...env, NO_COLOR: '1' },
      fetch: okServer({ ...account, name: 'A\u001b]0;x\u0007\u009bda\nB' }),
      stdoutTTY: true
    })

    expect(result.stdout).toContain('Name              A?]0;x??da?B\n')
  })

  it('escapes C1 control characters in JSON, keeping the same value', async () => {
    const { env, account } = setup()
    const name = 'A\u009b2J'
    const result = await runVitamine(['whoami'], {
      env,
      fetch: okServer({ ...account, name })
    })

    expect(result.stdout).not.toContain('\u009b')
    expect((JSON.parse(result.stdout) as { name: string }).name).toBe(name)
  })

  it('prints indented JSON at a terminal when the answer has a shape the table cannot draw', async () => {
    const { env, account } = setup()
    const odd = { ...account, extra: [{ a: 1 }] }
    const result = await runVitamine(['whoami'], {
      env,
      fetch: okServer(odd),
      stdoutTTY: true
    })

    expect(result.stdout).toBe(`${JSON.stringify(odd, null, 2)}\n`)
  })

  it('answers with exit code 0 and the server JSON for a 200 from a status of the 2xx range', async () => {
    const { env, account } = setup()
    const result = await runVitamine(['whoami'], {
      env,
      fetch: () => jsonResponse(account, 203)
    })

    expect(result.exitCode).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual(account)
  })
})
