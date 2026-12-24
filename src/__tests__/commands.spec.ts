import { PassThrough, Readable } from 'node:stream'

import { describe, expect, it } from 'vitest'

import { contract, listTools, toolJsonSchemas } from '@repo/api-contract/client'
import { fixtureContract } from '@repo/api-contract/testing'

import { commandsDescriptionSchema } from '../commands/describe-commands.ts'
import { buildProgram } from '../program.ts'
import { runVitamine } from './fake-io.ts'

const silentIo = {
  stdin: { stream: Readable.from([]), isTTY: false },
  stdout: { write: () => undefined, isTTY: false },
  stderr: { write: () => undefined, isTTY: false },
  promptOutput: new PassThrough(),
  env: {},
  homeDir: '/nonexistent-vitamine-test-home',
  platform: 'linux' as const,
  fetch: () => Promise.reject(new Error('no request')),
  requestTimeoutMs: 1_000
}

describe('vitamine commands', () => {
  it.each([
    ['the real contract', contract],
    ['the fixture contract', fixtureContract]
  ])(
    'describes every tool of %s with the schemas of the shared helper',
    async (_label, router) => {
      const result = await runVitamine(['commands', '--json'], { router })

      expect(result.exitCode).toBe(0)
      expect(result.stdout.trimEnd().split('\n')).toHaveLength(1)
      const description = commandsDescriptionSchema.parse(
        JSON.parse(result.stdout)
      )
      const tools = listTools(router)
      const toolCommands = description.commands.filter(
        (command) => command.tool !== null
      )
      expect(toolCommands.map((command) => command.tool).sort()).toEqual(
        tools.map((tool) => tool.name).sort()
      )
      for (const tool of tools) {
        const command = toolCommands.find((entry) => entry.tool === tool.name)
        const schemas = toolJsonSchemas(tool)
        expect(command).toEqual({
          path: [tool.meta.cli?.noun ?? tool.path[0], ...tool.path.slice(1)],
          aliases: tool.meta.cli?.aliases ?? [],
          tool: tool.name,
          http: { method: tool.method, path: `/v1${tool.httpPath}` },
          summary: tool.summary,
          description: tool.description,
          input: schemas.input,
          output: schemas.output
        })
      }
      expect(description.exitCodes).toEqual({
        '0': 'done',
        '1': 'failure',
        '2': 'invalid input',
        '3': 'no valid API key',
        '4': 'limit reached',
        '5': 'not found',
        '6': 'request too large',
        '7': 'format not supported',
        '8': 'conflict'
      })
      expect(Object.keys(description.environment).sort()).toEqual([
        'NO_COLOR',
        'VITAMINE_API_KEY',
        'VITAMINE_API_URL',
        'VITAMINE_CONFIG_DIR'
      ])
    }
  )

  it('prints JSON in a pipe without --json, and a list at a terminal', async () => {
    const piped = await runVitamine(['commands'])
    const terminal = await runVitamine(['commands'], { stdoutTTY: true })

    expect(
      commandsDescriptionSchema.safeParse(JSON.parse(piped.stdout)).success
    ).toBe(true)
    expect(terminal.stdout).toBe(
      [
        'vitamine account get (alias: vitamine whoami): Get account',
        'vitamine import create: Create import',
        'vitamine import get: Get import',
        'vitamine import list: List imports',
        'vitamine catalog get: Get catalog',
        'vitamine decisions analyze: Analyze decisions',
        'vitamine decisions list: List decisions',
        'vitamine equity get: Get equity',
        'vitamine icm get: Get ICM',
        'vitamine hand get: Get hand',
        'vitamine hand analyze: Analyze hand',
        'vitamine ranges analyze: Analyze ranges',
        'vitamine strategy get: Get strategy',
        'vitamine strategy analyze: Analyze strategy',
        'vitamine feedback create: Create feedback',
        'vitamine import: Import a hand-history file, a zip file or a folder',
        'vitamine login: Store an API key',
        'vitamine logout: Delete the stored API key',
        'vitamine commands: Describe every command of vitamine as JSON',
        'vitamine help: Show the help of vitamine, of a command, or of a topic',
        ''
      ].join('\n')
    )
  })

  it('names exactly the commands that the program has', async () => {
    const result = await runVitamine(['commands', '--json'])
    const description = commandsDescriptionSchema.parse(
      JSON.parse(result.stdout)
    )

    for (const command of description.commands) {
      const help = await runVitamine([...command.path, '--help'])
      expect(help.exitCode, command.path.join(' ')).toBe(0)
      for (const alias of command.aliases) {
        expect((await runVitamine([alias, '--help'])).exitCode, alias).toBe(0)
      }
    }
  })

  it('lists every command of the program, and no other', async () => {
    const result = await runVitamine(['commands', '--json'])
    const description = commandsDescriptionSchema.parse(
      JSON.parse(result.stdout)
    )
    const described = description.commands.flatMap((command) => [
      command.path.join(' '),
      ...command.aliases
    ])
    const program = buildProgram(silentIo, contract, { exitCode: 0 })
    const leaves = program.commands.flatMap((command) => [
      ...(command.commands.length === 0 ||
      command.registeredArguments.length > 0
        ? [command.name()]
        : []),
      ...command.commands.map((child) => `${command.name()} ${child.name()}`)
    ])

    expect(leaves.sort()).toEqual(described.sort())
  })
})
