import { describe, expect, it } from 'vitest'

import { fixtureContract } from '@repo/api-contract/testing'

import {
  accountFor,
  jsonResponse,
  newApiKey,
  runVitamine,
  type FakeFetch,
  type FakeOptions
} from './fake-io.ts'

type Scenario = [
  label: string,
  argv: (key: string) => string[],
  fetch: (key: string) => FakeFetch,
  options?: Partial<FakeOptions>
]

const account = (key: string) => accountFor(key)

const scenarios: Scenario[] = [
  ['a good call', () => ['whoami'], (key) => () => jsonResponse(account(key))],
  [
    'a 200 body that echoes the key',
    () => ['whoami'],
    (key) => () => jsonResponse({ ...account(key), name: `name ${key}` })
  ],
  [
    'an error hint that echoes the key',
    () => ['whoami'],
    (key) => () =>
      jsonResponse(
        {
          code: 'unauthorized',
          message: `Key ${key} is not valid.`,
          hint: `Remove ${key}.`,
          retryable: false
        },
        401
      )
  ],
  [
    'an unknown error code that echoes the key',
    () => ['whoami'],
    (key) => () =>
      jsonResponse(
        { code: 'odd', message: key, retryable: false, extra: key },
        418
      )
  ],
  [
    'an HTML page that echoes the key',
    () => ['whoami'],
    (key) => () =>
      new Response(`<p>${key}</p>`, {
        status: 500,
        headers: { 'content-type': 'text/html' }
      })
  ],
  [
    'a network failure whose message holds the key',
    () => ['whoami'],
    (key) => () => Promise.reject(new TypeError(`fetch failed for ${key}`))
  ],
  [
    'the key as an unknown option',
    (key) => [`--key=${key}`],
    () => () => jsonResponse({})
  ],
  [
    'the key as an unknown command',
    (key) => [key],
    () => () => jsonResponse({})
  ],
  [
    'the key as an extra argument',
    (key) => ['whoami', key],
    () => () => jsonResponse({})
  ],
  [
    'the key as a help word',
    (key) => ['help', key],
    () => () => jsonResponse({})
  ],
  [
    'the key in an input flag that fails the check',
    (key) => ['sample', 'analyze', '--stack-depth', key],
    () => () => jsonResponse({}),
    { router: fixtureContract }
  ]
]

describe('each redaction rule alone', () => {
  it('hides another vitamine key that a server error names', async () => {
    const other = newApiKey()
    const result = await runVitamine(['whoami'], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: () =>
        jsonResponse(
          { code: 'unauthorized', message: `Try ${other}.`, retryable: false },
          401
        )
    })

    expect(result.stderr).not.toContain(other)
    expect(result.stderr).toContain('vit_[redacted]')
  })

  it.each([
    ['an unknown option', (secret: string) => [`--key=${secret}`]],
    ['a help word', (secret: string) => ['help', secret]]
  ])(
    'hides a secret of another shape in VITAMINE_API_KEY echoed by %s',
    async (_label, argv) => {
      const secret = `sk_live_${newApiKey().slice(4)}`
      const result = await runVitamine(argv(secret), {
        env: { VITAMINE_API_KEY: secret }
      })

      expect(result.exitCode).toBe(2)
      expect(result.stderr).not.toContain(secret)
    }
  )

  it.each(['e', 'unknown'])(
    'leaves standard error readable when VITAMINE_API_KEY is the short value %s',
    async (value) => {
      const option = await runVitamine(['--nope'], {
        env: { VITAMINE_API_KEY: value }
      })
      const help = await runVitamine(['help', 'nope'], {
        env: { VITAMINE_API_KEY: value }
      })

      expect(option.stderr).toContain("error: unknown option '--nope'")
      expect(JSON.parse(help.stderr)).toMatchObject({ code: 'invalid_input' })
    }
  )
})

describe('no output ever holds the key', () => {
  for (const [label, argv, fetch, options] of scenarios) {
    for (const terminal of [false, true]) {
      it(`${label}, ${terminal ? 'at a terminal' : 'in a pipe'}`, async () => {
        const key = newApiKey()
        const result = await runVitamine(argv(key), {
          env: { VITAMINE_API_KEY: key },
          fetch: fetch(key),
          stdoutTTY: terminal,
          stderrTTY: terminal,
          ...options
        })

        expect(result.stdout).not.toContain(key)
        expect(result.stderr).not.toContain(key)
        expect(`${result.stdout}${result.stderr}`).not.toMatch(
          /vit_[A-Za-z0-9_-]{13,}/
        )
      })
    }
  }
})
