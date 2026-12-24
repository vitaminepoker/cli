import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import {
  baseTool,
  invalidInputError,
  TOOL_KIND
} from '@repo/api-contract/client'
import { fixtureContract, sampleInputSchema } from '@repo/api-contract/testing'

import {
  jsonResponse,
  newApiKey,
  runVitamine,
  type FakeFetch
} from './fake-io.ts'

const echo: FakeFetch = async (request) =>
  jsonResponse({ echo: await request.json() })

function sample(argv: string[]) {
  return runVitamine(['sample', 'analyze', ...argv], {
    env: { VITAMINE_API_KEY: newApiKey() },
    fetch: echo,
    router: fixtureContract
  })
}

const FULL = [
  '--scenario',
  'btn_open_bb_call',
  '--stack-depth',
  '40',
  '--dry-run',
  '--street',
  'turn',
  '--hands',
  'AhKh,QsQd'
]

function toolWith(inputSchema: z.ZodType) {
  return {
    odd: {
      analyze: baseTool
        .route({
          method: 'POST',
          path: '/odd',
          operationId: 'analyze_odd',
          summary: 'Analyze odd',
          description:
            'Exists only in tests. It has an input field the CLI cannot show as a flag. The CLI must stop at start.'
        })
        .meta({ kind: TOOL_KIND.read })
        .input(inputSchema)
        .output(z.object({ ok: z.boolean() }))
    }
  }
}

describe('a contract command with input, through the fixture contract', () => {
  it('sends one POST with every field taken from its flag', async () => {
    const result = await sample(FULL)

    expect(result.exitCode).toBe(0)
    expect(result.requests).toHaveLength(1)
    const [request] = result.requests
    expect(request?.method).toBe('POST')
    expect(request?.url).toBe('https://vitaminepoker.com/v1/sample')
    expect(JSON.parse(result.stdout)).toEqual({
      echo: {
        scenario: 'btn_open_bb_call',
        stackDepth: 40,
        dryRun: true,
        street: 'turn',
        hands: ['AhKh', 'QsQd']
      }
    })
  })

  it('fills the default and reads --no-dry-run as false', async () => {
    const result = await sample([
      '--scenario',
      'x',
      '--no-dry-run',
      '--street',
      'flop',
      '--hands',
      ''
    ])

    expect(result.exitCode).toBe(0)
    expect(JSON.parse(result.stdout)).toEqual({
      echo: {
        scenario: 'x',
        stackDepth: 100,
        dryRun: false,
        street: 'flop',
        hands: []
      }
    })
  })

  it('shows every field as a flag in the help, with the default and the choices', async () => {
    const result = await runVitamine(['sample', 'analyze', '--help'], {
      router: fixtureContract
    })

    expect(result.exitCode).toBe(0)
    for (const flag of [
      '--scenario <text>',
      '--stack-depth <integer>',
      '--dry-run',
      '--no-dry-run',
      '--street <street>',
      '--hands <list>'
    ]) {
      expect(result.stdout).toContain(flag)
    }
    expect(result.stdout).toContain('Default: 100.')
    expect(result.stdout).toContain('One of: flop, turn, river.')
    expect(result.stdout).toContain('Separate values with commas.')
    expect(result.stdout).toContain(
      'Same tool elsewhere: MCP analyze_sample, HTTP POST /v1/sample.'
    )
  })

  const base = { scenario: 'x', dryRun: true, street: 'flop', hands: ['a'] }
  const baseFlags = [
    '--scenario',
    'x',
    '--dry-run',
    '--street',
    'flop',
    '--hands',
    'a'
  ]

  it.each<[string[], Record<string, unknown>]>([
    [
      ['--scenario', 'x', '--street', 'flop', '--hands', 'a'],
      { scenario: 'x', street: 'flop', hands: ['a'] }
    ],
    [[...baseFlags, '--stack-depth', ''], { ...base, stackDepth: '' }],
    [
      [...baseFlags, '--stack-depth', '12abc'],
      { ...base, stackDepth: '12abc' }
    ],
    [[...baseFlags, '--stack-depth', '0'], { ...base, stackDepth: 0 }],
    [[...baseFlags, '--stack-depth', '2.5'], { ...base, stackDepth: 2.5 }],
    [
      ['--scenario', 'x', '--dry-run', '--street', 'preflop', '--hands', 'a'],
      { ...base, street: 'preflop' }
    ],
    [[], {}]
  ])(
    'refuses %j with exit code 2, the issues of the shared formatter, and no request',
    async (argv, raw) => {
      const result = await sample(argv)

      expect(result.exitCode).toBe(2)
      expect(result.requests).toHaveLength(0)
      expect(result.stdout).toBe('')
      const parsed = sampleInputSchema.safeParse(raw)
      expect(parsed.success).toBe(false)
      expect(JSON.parse(result.stderr)).toEqual(
        invalidInputError(parsed.success ? [] : parsed.error.issues)
      )
    }
  )

  it.each([
    [
      'a nested object',
      z.strictObject({ spot: z.strictObject({ flop: z.string() }) })
    ],
    [
      'a list of objects',
      z.strictObject({ rows: z.array(z.strictObject({ a: z.string() })) })
    ],
    ['a nullable field', z.strictObject({ note: z.string().nullable() })],
    [
      'a field named like a vitamine flag',
      z.strictObject({ json: z.string() })
    ],
    [
      'a boolean field that starts with no',
      z.strictObject({ noCache: z.boolean() })
    ],
    [
      'a text field that starts with no',
      z.strictObject({ noLimit: z.string().optional() })
    ],
    [
      'a field and its no twin',
      z.strictObject({ dryRun: z.boolean(), noDryRun: z.boolean() })
    ]
  ])(
    'stops at start with a plain message for %s, even for --help',
    async (_label, inputSchema) => {
      for (const argv of [['--help'], ['odd', 'analyze']]) {
        const result = await runVitamine(argv, {
          env: { VITAMINE_API_KEY: newApiKey() },
          router: toolWith(inputSchema)
        })

        expect(result.exitCode).toBe(1)
        expect(result.requests).toHaveLength(0)
        expect(result.stdout).toBe('')
        expect(result.stderr).toMatch(
          /^vitamine cannot build a flag for the input field \w+ of analyze_odd: .+\n$/
        )
      }
    }
  )

  it('builds a flag for an optional field that may be null, and sends the value given or nothing', async () => {
    const sent: unknown[] = []
    const router = toolWith(
      z.strictObject({
        seat: z.enum(['bb', 'btn']).nullable().optional().meta({
          title: 'Seat',
          description: 'The seat.'
        })
      })
    )
    const withArgs = (argv: string[]) =>
      runVitamine(['odd', 'analyze', ...argv], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: async (request) => {
          sent.push(await request.json())
          return jsonResponse({ ok: true })
        },
        router
      })
    const given = await withArgs(['--seat', 'bb'])
    expect(given.exitCode).toBe(0)
    const left = await withArgs([])
    expect(left.exitCode).toBe(0)
    expect(sent).toEqual([{ seat: 'bb' }, {}])
    const help = await withArgs(['--help'])
    expect(help.stdout).toContain('--seat <seat>')
    expect(help.stdout).toContain('The seat.')
    expect(help.stdout).toContain('One of: bb, btn.')
  })

  it('the real contract has no command for the fixture tool', async () => {
    const result = await runVitamine(['sample', 'analyze', ...FULL], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: echo
    })

    expect(result.exitCode).toBe(2)
    expect(result.requests).toHaveLength(0)
  })
})
