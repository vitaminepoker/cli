import { Readable } from 'node:stream'

import { describe, expect, it } from 'vitest'

import { apiUrl, DEFAULT_API_URL } from '../api-url.ts'
import {
  accountFor,
  jsonResponse,
  newApiKey,
  okServer,
  runVitamine
} from './fake-io.ts'

describe('apiUrl', () => {
  it.each([undefined, ''])('uses the default address for %j', (value) => {
    const address = apiUrl(value)

    expect(DEFAULT_API_URL).toBe('https://vitaminepoker.com')
    expect(address.ok && address.base.href).toBe('https://vitaminepoker.com/v1')
  })

  it.each([
    ['http://127.0.0.1:8081', 'http://127.0.0.1:8081/v1'],
    ['http://localhost:8081', 'http://localhost:8081/v1'],
    ['HTTP://LOCALHOST:8081/', 'http://localhost:8081/v1'],
    ['http://[::1]:8081', 'http://[::1]:8081/v1'],
    ['https://example.test', 'https://example.test/v1'],
    ['https://example.test:8443/base//', 'https://example.test:8443/base/v1']
  ])('accepts %s', (value, base) => {
    const address = apiUrl(value)

    expect(address.ok && address.base.href).toBe(base)
  })

  it.each([
    'http://example.test',
    'http://127.0.0.2:8080',
    'http://0.0.0.0:8080',
    'http://localhost.example.test',
    'http://example.test#@localhost',
    'ftp://localhost',
    'file:///tmp/x',
    'not an address',
    'https://example.test/?token=x',
    'https://example.test/?',
    'https://example.test/#part',
    'https://example.test/#'
  ])('refuses %s', (value) => {
    expect(apiUrl(value).ok).toBe(false)
  })

  it.each([
    ['a user name and a password', 'someone', 'hidden'],
    ['a user name only', 'someone', ''],
    ['a password only', '', 'hidden']
  ])('refuses an address with %s', (_label, username, password) => {
    const url = new URL('http://localhost:8081')
    url.username = username
    url.password = password

    expect(apiUrl(url.href).ok).toBe(false)
  })
})

describe('the address rule of a contract command', () => {
  it.each(['http://example.test', 'not an address'])(
    'refuses VITAMINE_API_URL=%s with exit code 2 and no request',
    async (value) => {
      const result = await runVitamine(['whoami'], {
        env: { VITAMINE_API_KEY: newApiKey(), VITAMINE_API_URL: value }
      })

      expect(result.exitCode).toBe(2)
      expect(result.requests).toHaveLength(0)
      expect(result.stdout).toBe('')
      expect(JSON.parse(result.stderr)).toMatchObject({
        code: 'invalid_input'
      })
    }
  )

  it('never prints the refused address', async () => {
    const url = new URL('http://example.test')
    url.password = 'hidden-secret'
    const result = await runVitamine(['whoami'], {
      env: { VITAMINE_API_KEY: newApiKey(), VITAMINE_API_URL: url.href }
    })

    expect(result.exitCode).toBe(2)
    expect(result.stderr).not.toContain('hidden-secret')
  })

  it.each([
    ['http://localhost:8081', 'http://localhost:8081/v1/account'],
    ['https://example.test', 'https://example.test/v1/account']
  ])('sends the request to %s', async (value, url) => {
    const key = newApiKey()
    const result = await runVitamine(['whoami'], {
      env: { VITAMINE_API_KEY: key, VITAMINE_API_URL: value },
      fetch: okServer(accountFor(key))
    })

    expect(result.exitCode).toBe(0)
    expect(result.requests.map((request) => request.url)).toEqual([url])
  })
})

describe('the line that names another address', () => {
  const OTHER = 'https://example.test/base'
  const LINE = `VITAMINE_API_URL is set, so vitamine sends its requests and your API key to ${OTHER}.\n`

  async function whoami(
    address: string | undefined,
    options: { stdoutTTY?: boolean; stderrTTY?: boolean }
  ) {
    const key = `vit_${'k'.repeat(43)}`
    return await runVitamine(['whoami'], {
      env: { VITAMINE_API_KEY: key, VITAMINE_API_URL: address },
      fetch: okServer({ ...accountFor(key), email: 'ada@example.test' }),
      ...options
    })
  }

  it('stands on standard error of a terminal, before the request, and changes nothing on standard output', async () => {
    const named = await whoami(`${OTHER}/`, { stderrTTY: true })
    const quiet = await whoami(`${OTHER}/`, {})

    expect(named.stderr).toBe(LINE)
    expect(quiet.stderr).toBe('')
    expect(named.stdout).toBe(quiet.stdout)
    expect(quiet.exitCode).toBe(0)
  })

  it('is printed before a call that never gets an answer', async () => {
    const result = await runVitamine(['whoami'], {
      env: { VITAMINE_API_KEY: newApiKey(), VITAMINE_API_URL: OTHER },
      fetch: () => {
        throw new Error('no network')
      },
      stderrTTY: true
    })

    expect(result.stderr.startsWith(LINE)).toBe(true)
    expect(result.exitCode).toBe(1)
  })

  it('stands on a line of its own before a JSON error at a terminal', async () => {
    const refusal = {
      code: 'unauthorized',
      message: 'The API key is not valid.',
      retryable: false
    }
    const result = await runVitamine(['whoami', '--json'], {
      env: { VITAMINE_API_KEY: newApiKey(), VITAMINE_API_URL: OTHER },
      fetch: () => jsonResponse(refusal, 401),
      stderrTTY: true
    })

    expect(result.stderr).toBe(`${LINE}${JSON.stringify(refusal)}\n`)
    expect(result.stdout).toBe('')
    expect(result.exitCode).toBe(3)
  })

  it.each([
    `${DEFAULT_API_URL}.example.test`,
    `${DEFAULT_API_URL}:8443`,
    `${DEFAULT_API_URL}/v2`
  ])('names %s, which only starts like the default', async (address) => {
    const result = await whoami(address, { stderrTTY: true })

    expect(result.stderr).toBe(LINE.replace(OTHER, address))
  })

  it.each([undefined, '', DEFAULT_API_URL, `${DEFAULT_API_URL}/`])(
    'is not printed for the default address (%j)',
    async (address) => {
      const result = await whoami(address, { stderrTTY: true })

      expect(result.stderr).toBe('')
      expect(result.exitCode).toBe(0)
    }
  )

  it('is printed by vitamine login --with-key, before the key is sent', async () => {
    const key = newApiKey()
    const atRequest: string[] = []
    const result = await runVitamine(['login', '--with-key'], {
      env: { VITAMINE_API_URL: OTHER },
      stdin: Readable.from([key]),
      fetch: (_request, printed) => {
        atRequest.push(printed)
        return jsonResponse(accountFor(key))
      },
      stderrTTY: true
    })

    expect(atRequest).toEqual([LINE])
    expect(result.stderr).toBe(LINE)
    expect(result.exitCode).toBe(0)
  })
})
