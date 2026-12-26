import type { Command } from 'commander'

import {
  invalidInputError,
  listTools,
  PUBLIC_API_PATH,
  PUBLIC_ERROR_CODE,
  PUBLIC_ERRORS,
  toolJsonSchemas,
  type JsonSchema,
  type Tool
} from '@repo/api-contract/client'

import { callTool } from './api-client.ts'
import { apiUrl, nameOtherAddress } from './api-url.ts'
import { invalidUsage, printFailure } from './cli-error.ts'
import { commandPath } from './command-path.ts'
import type { ContractRouter } from './contract-router.ts'
import { API_KEY_VARIABLE, findApiKey } from './credentials.ts'
import { exitCodesLine } from './exit-codes.ts'
import { flagsOf, inputFromOptions, optionsOf, type Flag } from './flags.ts'
import type { Io } from './io.ts'
import {
  addOutputOptions,
  withGroupOutput,
  type OutputOptions
} from './output-options.ts'
import {
  chooseFormat,
  createPrinter,
  jsonLine,
  OUTPUT_FORMAT,
  plainText,
  printUnknownForm,
  renderTable,
  type OutputFormat,
  type Printer
} from './output.ts'
import type { RunState } from './run-state.ts'

type PreparedTool = {
  tool: Tool
  flags: Flag[]
  outputSchema: JsonSchema
}

function prepare(tool: Tool): PreparedTool {
  const schemas = toolJsonSchemas(tool)
  return {
    tool,
    flags:
      tool.inputSchema === undefined ? [] : flagsOf(tool.name, schemas.input),
    outputSchema: schemas.output
  }
}

export type OpenedCall = {
  printer: Printer
  target: { base: URL; origin: string; key: string }
  keySource: string
}

export async function openCall(
  io: Io,
  format: OutputFormat
): Promise<{ ok: true; call: OpenedCall } | { ok: false; exitCode: number }> {
  const apiKey = await findApiKey(io)
  const printer = createPrinter(io, format, apiKey.ok ? apiKey.key : undefined)
  if (!apiKey.ok) {
    return {
      ok: false,
      exitCode: printFailure(io, printer, { error: apiKey.error })
    }
  }
  const address = apiUrl(io.env.VITAMINE_API_URL)
  if (!address.ok) {
    return {
      ok: false,
      exitCode: printFailure(io, printer, {
        error: invalidUsage(address.message)
      })
    }
  }
  if (apiKey.boundTo !== undefined && apiKey.boundTo !== address.address) {
    return {
      ok: false,
      exitCode: printFailure(io, printer, {
        error: {
          code: PUBLIC_ERROR_CODE.unauthorized,
          message: `The stored key was checked against ${apiKey.boundTo}, not ${address.address}, so vitamine does not send it there.`,
          hint: `Run vitamine login again to store a key for ${address.address}, or set VITAMINE_API_URL back.`,
          retryable: PUBLIC_ERRORS.unauthorized.retryable
        }
      })
    }
  }
  nameOtherAddress(io, printer, address.address)
  if (apiKey.hiddenFile !== undefined && io.stderr.isTTY) {
    printer.err(
      `${API_KEY_VARIABLE} is set, so vitamine does not use the key stored in ${plainText(apiKey.hiddenFile)}.\n`
    )
  }
  return {
    ok: true,
    call: {
      printer,
      target: { base: address.base, origin: address.origin, key: apiKey.key },
      keySource: apiKey.source
    }
  }
}

async function runTool(
  io: Io,
  router: ContractRouter,
  prepared: PreparedTool,
  options: OutputOptions & Record<string, unknown>
): Promise<number> {
  const { tool, flags, outputSchema } = prepared
  const format = chooseFormat(options, io.stdout)
  const opened = await openCall(io, format)
  if (!opened.ok) return opened.exitCode
  const { printer, target, keySource } = opened.call
  let input: unknown
  if (tool.inputSchema !== undefined) {
    const parsed = tool.inputSchema.safeParse(inputFromOptions(flags, options))
    if (!parsed.success) {
      return printFailure(io, printer, {
        error: invalidInputError(parsed.error.issues)
      })
    }
    input = parsed.data
  }
  const result = await callTool(io, router, tool, input, target)
  if (!result.ok) return printFailure(io, printer, result.failure)
  if (!result.matchesSchema) {
    printUnknownForm(printer, result.output)
    return 0
  }
  if (format === OUTPUT_FORMAT.json) {
    printer.out(`${jsonLine(result.output)}\n`)
    return 0
  }
  printer.out(renderTable(outputSchema, result.output, io.stdout, io))
  if (tool.meta.cli?.showKeySource === true) {
    printer.err(`API key from ${plainText(keySource)}.\n`)
  }
  return 0
}

const DEFAULT_HELP_WIDTH = 80
const CONTINUATION_INDENT = '  '

function wrapLine(line: string, width: number) {
  if (line.startsWith(' ')) return line
  const lines: string[] = []
  let current = ''
  for (const word of line.split(' ')) {
    const next = current === '' ? word : `${current} ${word}`
    if (next.length > width && current !== '') {
      lines.push(current)
      current = `${CONTINUATION_INDENT}${word}`
    } else {
      current = next
    }
  }
  lines.push(current)
  return lines.join('\n')
}

function wrapText(text: string, width: number) {
  return text
    .split('\n')
    .map((line) => wrapLine(line, width))
    .join('\n')
}

function helpAfter(tool: Tool, aliasOf?: string) {
  const aliases = tool.meta.cli?.aliases ?? []
  const examples = tool.meta.cli?.examples ?? []
  const lines = [
    '',
    ...(aliasOf === undefined
      ? aliases.map((alias) => `Alias: vitamine ${alias}`)
      : [`Alias of: vitamine ${aliasOf}`]),
    ...(examples.length === 0
      ? []
      : ['', 'Examples:', ...examples.map((example) => `  ${example}`)]),
    '',
    exitCodesLine(),
    `Same tool elsewhere: MCP ${tool.name}, HTTP ${tool.method} ${PUBLIC_API_PATH}${tool.httpPath}.`
  ]
  return lines.join('\n')
}

function defineToolCommand(
  command: Command,
  io: Io,
  router: ContractRouter,
  prepared: PreparedTool,
  state: RunState,
  aliasOf?: string
) {
  command
    .description(prepared.tool.description)
    .summary(`${prepared.tool.summary}.`)
  for (const flag of prepared.flags) {
    for (const option of optionsOf(flag)) command.addOption(option)
  }
  addOutputOptions(command)
  command.addHelpText('after', () =>
    wrapText(
      helpAfter(prepared.tool, aliasOf),
      io.stdout.columns ?? DEFAULT_HELP_WIDTH
    )
  )
  command.action(async (options: OutputOptions & Record<string, unknown>) => {
    state.exitCode = await runTool(
      io,
      router,
      prepared,
      withGroupOutput(options, command.parent?.opts<OutputOptions>())
    )
  })
}

export function addContractCommands(
  program: Command,
  io: Io,
  router: ContractRouter,
  state: RunState
) {
  const prepared = listTools(router).map(prepare)
  const groups = new Map<string, Command>()
  for (const entry of prepared) {
    const [noun, verb] = commandPath(entry.tool)
    if (noun === undefined || verb === undefined) continue
    let group = groups.get(noun)
    if (group === undefined) {
      group = program.command(noun).helpCommand(false)
      groups.set(noun, group)
    }
    defineToolCommand(group.command(verb), io, router, entry, state)
  }
  for (const [noun, group] of groups) {
    const summaries = prepared
      .filter((entry) => commandPath(entry.tool)[0] === noun)
      .map((entry) => entry.tool.summary)
    group.description(`${summaries.join('. ')}.`)
  }
  for (const entry of prepared) {
    for (const alias of entry.tool.meta.cli?.aliases ?? []) {
      defineToolCommand(
        program.command(alias),
        io,
        router,
        entry,
        state,
        commandPath(entry.tool).join(' ')
      )
    }
  }
}
