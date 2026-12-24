import { z } from 'zod'

import {
  listTools,
  PUBLIC_API_PATH,
  toolJsonSchemas
} from '@repo/api-contract/client'

import { commandPath } from '../command-path.ts'
import type { ContractRouter } from '../contract-router.ts'
import { EXIT_CODE_LABELS } from '../exit-codes.ts'
import { ENVIRONMENT } from '../help-topics.ts'

const COMMANDS_DESCRIPTION_VERSION = 1

const commandPathSchema = z.array(z.string().min(1)).min(1)

const toolCommandSchema = z.strictObject({
  path: commandPathSchema,
  aliases: z.array(z.string().min(1)),
  tool: z.string().min(1),
  http: z.strictObject({
    method: z.enum(['GET', 'POST']),
    path: z.string().startsWith(PUBLIC_API_PATH)
  }),
  summary: z.string().min(1),
  description: z.string().min(1),
  input: z.record(z.string(), z.unknown()),
  output: z.record(z.string(), z.unknown())
})

const builtInCommandSchema = z.strictObject({
  path: commandPathSchema,
  aliases: z.array(z.string().min(1)),
  tool: z.null(),
  summary: z.string().min(1)
})

export const commandsDescriptionSchema = z.strictObject({
  version: z.literal(COMMANDS_DESCRIPTION_VERSION),
  commands: z.array(z.union([toolCommandSchema, builtInCommandSchema])),
  exitCodes: z.record(z.string().regex(/^\d+$/), z.string().min(1)),
  environment: z.record(z.string(), z.string().min(1))
})

type CommandsDescription = z.infer<typeof commandsDescriptionSchema>

export const BUILT_IN_COMMANDS = [
  {
    path: ['import'],
    summary: 'Import a hand-history file, a zip file or a folder'
  },
  {
    path: ['login'],
    summary: 'Store an API key'
  },
  {
    path: ['logout'],
    summary: 'Delete the stored API key'
  },
  {
    path: ['commands'],
    summary: 'Describe every command of vitamine as JSON'
  },
  {
    path: ['help'],
    summary: 'Show the help of vitamine, of a command, or of a topic'
  }
] as const

export function builtInSummary(path: readonly string[]) {
  return (
    BUILT_IN_COMMANDS.find(
      (command) => command.path.join(' ') === path.join(' ')
    )?.summary ?? ''
  )
}

export function describeCommands(router: ContractRouter): CommandsDescription {
  const toolCommands = listTools(router).map((tool) => {
    const schemas = toolJsonSchemas(tool)
    return {
      path: [...commandPath(tool)],
      aliases: [...(tool.meta.cli?.aliases ?? [])],
      tool: tool.name,
      http: { method: tool.method, path: `${PUBLIC_API_PATH}${tool.httpPath}` },
      summary: tool.summary,
      description: tool.description,
      input: schemas.input,
      output: schemas.output
    }
  })
  return {
    version: COMMANDS_DESCRIPTION_VERSION,
    commands: [
      ...toolCommands,
      ...BUILT_IN_COMMANDS.map((command) => ({
        path: [...command.path],
        aliases: [],
        tool: null,
        summary: command.summary
      }))
    ],
    exitCodes: { ...EXIT_CODE_LABELS },
    environment: { ...ENVIRONMENT }
  }
}
