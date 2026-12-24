import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import {
  baseTool,
  publicErrorSchema,
  TOOL_KIND
} from '@repo/api-contract/client'
import { fixtureContract } from '@repo/api-contract/testing'

import { commandsDescriptionSchema } from '../commands/describe-commands.ts'
import {
  accountFor,
  jsonResponse,
  newApiKey,
  okServer,
  runVitamine,
  type FakeOptions
} from './fake-io.ts'

function probeRouter(
  output: z.ZodType,
  summary = 'Get probe',
  input?: z.ZodType
) {
  const route = baseTool
    .route({
      method: input === undefined ? 'GET' : 'POST',
      path: '/probe',
      operationId: 'get_probe',
      summary,
      description:
        'Exists only in tests. It returns what the fake server sends. It proves how vitamine prints an answer.'
    })
    .meta({ kind: TOOL_KIND.read })
  return {
    probe: {
      get:
        input === undefined
          ? route.output(output)
          : route.input(input).output(output)
    }
  }
}

function keyed(options: FakeOptions = {}) {
  const key = newApiKey()
  return { key, options: { env: { VITAMINE_API_KEY: key }, ...options } }
}

describe('edge cases', () => {
  it('refuses a missing key with retryable false', async () => {
    const result = await runVitamine(['whoami'])

    expect(publicErrorSchema.parse(JSON.parse(result.stderr))).toMatchObject({
      code: 'unauthorized',
      retryable: false
    })
  })

  it.each(['constructor', 'toString', '__proto__'])(
    'exits with 1 for a server code named %s',
    async (code) => {
      const { options } = keyed({
        fetch: () =>
          jsonResponse({ code, message: 'Odd.', retryable: false }, 418)
      })
      const result = await runVitamine(['whoami'], options)

      expect(result.exitCode).toBe(1)
    }
  )

  it('prints JSON for vitamine commands --json at a terminal', async () => {
    const result = await runVitamine(['commands', '--json'], {
      stdoutTTY: true
    })

    expect(
      commandsDescriptionSchema.safeParse(JSON.parse(result.stdout)).success
    ).toBe(true)
  })

  it('prints the list for vitamine commands --format table in a pipe', async () => {
    const result = await runVitamine(['commands', '--format', 'table'])

    expect(result.stdout.split('\n')[0]).toBe(
      'vitamine account get (alias: vitamine whoami): Get account'
    )
  })

  it('cleans every control character at the bounds of the two ranges in the table', async () => {
    const { key, options } = keyed({
      stdoutTTY: true,
      env: { NO_COLOR: '1' }
    })
    options.env = { ...options.env, VITAMINE_API_KEY: key }
    const result = await runVitamine(['whoami'], {
      ...options,
      fetch: okServer({ ...accountFor(key), name: 'a\u001fb\u007fc\u009fd' })
    })

    expect(result.stdout).toContain('Name              a?b?c?d\n')
  })

  const HIDDEN = [
    '\u00ad',
    '\u061c',
    '\u200b',
    '\u200d',
    '\u200e',
    '\u200f',
    '\u2028',
    '\u2029',
    '\u202a',
    '\u202e',
    '\u2060',
    '\u2066',
    '\u2069',
    '\ufeff',
    '\u{e0041}'
  ]

  it('replaces characters that turn or hide text in the table, and keeps every other letter', async () => {
    const { key, options } = keyed({
      stdoutTTY: true,
      env: { NO_COLOR: '1' }
    })
    options.env = { ...options.env, VITAMINE_API_KEY: key }
    const result = await runVitamine(['whoami'], {
      ...options,
      fetch: okServer({
        ...accountFor(key),
        name: `Zoë Cafe\u0301 हिन्दी ไทย \ue000 李 ♠ 🂡${HIDDEN.join('')}.`
      })
    })

    expect(result.stdout).toContain(
      `Name              Zoë Cafe\u0301 हिन्दी ไทย \ue000 李 ♠ 🂡${'?'.repeat(HIDDEN.length)}.\n`
    )
  })

  it.each([
    ['one line', false],
    ['a terminal', true]
  ])(
    'escapes the same characters in the JSON of %s, keeping the value',
    async (_where, stdoutTTY) => {
      const { key, options } = keyed({ stdoutTTY })
      const name = `Zoë 李 ♠ 🂡${HIDDEN.join('')}.`
      const answer = { ...accountFor(key), name, extra: [{ a: 1 }] }
      const result = await runVitamine(['whoami'], {
        ...options,
        fetch: okServer(answer)
      })

      expect(result.stdout).toContain('Zoë 李 ♠ 🂡')
      expect(
        HIDDEN.filter((character) => result.stdout.includes(character))
      ).toEqual([])
      expect(JSON.parse(result.stdout)).toEqual(answer)
    }
  )

  it('escapes DEL and C1 characters in JSON, keeping the value', async () => {
    const { key, options } = keyed()
    const name = 'A\u007f\u009fB'
    const result = await runVitamine(['whoami'], {
      ...options,
      fetch: okServer({ ...accountFor(key), name })
    })

    expect(result.stdout).not.toContain('\u007f')
    expect(result.stdout).not.toContain('\u009f')
    expect((JSON.parse(result.stdout) as { name: string }).name).toBe(name)
  })

  it('escapes C1 characters in the indented JSON of a terminal', async () => {
    const { key, options } = keyed({ stdoutTTY: true })
    const name = 'A\u009bB'
    const answer = { ...accountFor(key), name, extra: [{ a: 1 }] }
    const result = await runVitamine(['whoami'], {
      ...options,
      fetch: okServer(answer)
    })

    expect(result.stdout).not.toContain('\u009b')
    expect(JSON.parse(result.stdout)).toEqual(answer)
  })

  it('cleans a server field name in the table', async () => {
    const { key, options } = keyed({ stdoutTTY: true })
    const result = await runVitamine(['whoami'], {
      ...options,
      env: { ...options.env, NO_COLOR: '1' },
      fetch: okServer({ ...accountFor(key), 'k\u001b[2J': 'v' })
    })

    expect(result.stdout).toContain('k?[2J')
    expect(result.stdout).not.toContain('\u001b')
  })

  it('falls back to indented JSON for a nested record with a list of objects', async () => {
    const { key, options } = keyed({ stdoutTTY: true })
    const answer = { ...accountFor(key), extra: { deep: [{ a: 1 }] } }
    const result = await runVitamine(['whoami'], {
      ...options,
      env: { ...options.env, NO_COLOR: '1' },
      fetch: okServer(answer)
    })

    expect(result.stdout).toBe(`${JSON.stringify(answer, null, 2)}\n`)
  })

  it('shows a server field named constructor in the table', async () => {
    const { key, options } = keyed({ stdoutTTY: true })
    const result = await runVitamine(['whoami'], {
      ...options,
      env: { ...options.env, NO_COLOR: '1' },
      fetch: okServer({ ...accountFor(key), constructor: 'x' })
    })

    expect(result.stdout).toContain('constructor')
  })

  it('prints indented JSON for an answer with no row at a terminal', async () => {
    const { options } = keyed({ stdoutTTY: true })
    const result = await runVitamine(['probe', 'get'], {
      ...options,
      router: probeRouter(z.object({ echo: z.object({}) })),
      fetch: okServer({ echo: {} })
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toBe('{\n  "echo": {}\n}\n')
  })

  it('hides an 8-character VITAMINE_API_KEY echoed by an unknown option', async () => {
    const result = await runVitamine(['--secret12'], {
      env: { VITAMINE_API_KEY: 'secret12' }
    })

    expect(result.exitCode).toBe(2)
    expect(result.stderr).not.toContain('secret12')
  })

  it('redacts vit_ text of 9 characters or more, and keeps a 12-character prefix', async () => {
    const prefix = ['vit', 'abcdefgh'].join('_')
    const longer = `${prefix}i`
    const { options } = keyed({
      fetch: () =>
        jsonResponse(
          {
            code: 'unauthorized',
            message: `Use ${prefix}, not ${longer}.`,
            retryable: false
          },
          401
        )
    })
    const result = await runVitamine(['whoami'], options)

    expect(result.stderr).toContain(`Use ${prefix},`)
    expect(result.stderr).not.toContain(longer)
  })

  it.each([
    ['version', z.strictObject({ version: z.string() })],
    ['format', z.strictObject({ format: z.string() })],
    ['a list of booleans', z.strictObject({ flags: z.array(z.boolean()) })]
  ])('stops at start for a field %s', async (_label, input) => {
    const result = await runVitamine(['--help'], {
      router: probeRouter(z.object({ ok: z.boolean() }), 'Get probe', input)
    })

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(result.stderr).toMatch(/^vitamine cannot build a flag/)
  })

  it('marks a field with a default as not required, and a field without one as required', async () => {
    const result = await runVitamine(['sample', 'analyze', '--help'], {
      router: fixtureContract
    })
    const optionText = (flag: string) => {
      const lines = result.stdout.split('\n')
      const start = lines.findIndex((line) => line.trim().startsWith(flag))
      const text = [lines[start] ?? '']
      for (const line of lines.slice(start + 1)) {
        if (/^\s{3,}\S/.test(line) && !line.trim().startsWith('-')) {
          text.push(line.trim())
        } else break
      }
      return text.join(' ')
    }

    expect(optionText('--stack-depth')).not.toContain('Required.')
    expect(optionText('--stack-depth')).toContain('Default: 100.')
    expect(optionText('--scenario')).toContain('Required.')
  })

  it('checks the key before the address: no key and a refused address exit with 3', async () => {
    const result = await runVitamine(['whoami'], {
      env: { VITAMINE_API_URL: 'http://example.test' }
    })

    expect(result.exitCode).toBe(3)
    expect(result.requests).toHaveLength(0)
  })

  it('cleans a control character of a summary in the commands list', async () => {
    const result = await runVitamine(['commands', '--format', 'table'], {
      router: probeRouter(z.object({ ok: z.boolean() }), 'Get\u001b probe')
    })

    expect(result.stdout).toContain('vitamine probe get: Get? probe')
    expect(result.stdout).not.toContain('\u001b')
  })

  it('never wraps an example command, even when it is wider than the terminal', async () => {
    const example = `vitamine probe get ${'--long-flag value '.repeat(5).trim()}`
    const router = probeRouter(z.object({ ok: z.boolean() }))
    const routerWithExample = {
      probe: {
        get: router.probe.get.meta({
          kind: TOOL_KIND.read,
          cli: { examples: [example] }
        })
      }
    }
    const result = await runVitamine(['probe', 'get', '--help'], {
      router: routerWithExample,
      stdoutTTY: true,
      columns: 70
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout.split('\n')).toContain(`  ${example}`)
  })
})
