import { Command } from 'commander'

import { invalidUsage, printFailure } from './cli-error.ts'
import {
  builtInSummary,
  describeCommands
} from './commands/describe-commands.ts'
import { addImportFileCommand } from './commands/import-file.ts'
import { addLoginCommand } from './commands/login.ts'
import { addLogoutCommand } from './commands/logout.ts'
import { addContractCommands } from './contract-commands.ts'
import type { ContractRouter } from './contract-router.ts'
import { API_KEY_VARIABLE } from './credentials.ts'
import { HELP_TOPICS } from './help-topics.ts'
import type { Io } from './io.ts'
import { addOutputOptions, type OutputOptions } from './output-options.ts'
import {
  chooseFormat,
  createPrinter,
  jsonLine,
  OUTPUT_FORMAT,
  plainText
} from './output.ts'
import { withoutKeyShapes } from './redact.ts'
import type { RunState } from './run-state.ts'
import { CLI_VERSION } from './version.ts'

const DESCRIPTION =
  'vitamine: the poker study API on the command line. At a terminal it prints a table when the answer fits one, and JSON otherwise. In a pipe it prints JSON.'

const DEFAULT_HELP_WIDTH = 80

const HELP_FOOTER = [
  '',
  'Topics (vitamine help <topic>): exit-codes, environment, records.',
  'For agents: vitamine commands --json describes every command.'
].join('\n')

function addCommandsCommand(
  program: Command,
  io: Io,
  router: ContractRouter,
  state: RunState
) {
  const command = program
    .command('commands')
    .description(`${builtInSummary(['commands'])}.`)
  addOutputOptions(command)
  command.action((options: OutputOptions) => {
    const description = describeCommands(router)
    const format = chooseFormat(options, io.stdout)
    const printer = createPrinter(io, format, undefined)
    if (format === OUTPUT_FORMAT.json) {
      printer.out(`${jsonLine(description)}\n`)
    } else {
      const lines = description.commands.map((entry) => {
        const aliases =
          entry.aliases.length === 0
            ? ''
            : ` (alias: ${entry.aliases.map((alias) => `vitamine ${alias}`).join(', ')})`
        return `vitamine ${entry.path.join(' ')}${aliases}: ${plainText(entry.summary)}`
      })
      printer.out(`${lines.join('\n')}\n`)
    }
    state.exitCode = 0
  })
}

function findCommand(program: Command, words: readonly string[]) {
  let command: Command | undefined = program
  for (const word of words) {
    command = command.commands.find(
      (child) => child.name() === word || child.aliases().includes(word)
    )
    if (command === undefined) return undefined
  }
  return command
}

function addHelpCommand(program: Command, io: Io, state: RunState) {
  program
    .command('help')
    .description(`${builtInSummary(['help'])}.`)
    .argument(
      '[words...]',
      'A command, or a topic: exit-codes, environment, records.'
    )
    .action((words: string[]) => {
      const [first] = words
      const topic =
        first !== undefined && Object.hasOwn(HELP_TOPICS, first)
          ? HELP_TOPICS[first]
          : undefined
      if (topic !== undefined && words.length === 1) {
        io.stdout.write(topic())
        state.exitCode = 0
        return
      }
      const command = findCommand(program, words)
      if (command === undefined) {
        const printer = createPrinter(
          io,
          chooseFormat({}, io.stdout),
          io.env[API_KEY_VARIABLE]
        )
        state.exitCode = printFailure(io, printer, {
          error: invalidUsage(
            'vitamine has no command or help topic with that name.',
            'Run vitamine --help.'
          )
        })
        return
      }
      command.outputHelp()
      state.exitCode = 0
    })
}

export function buildProgram(io: Io, router: ContractRouter, state: RunState) {
  const key = io.env[API_KEY_VARIABLE]
  const program = new Command('vitamine')
    .description(DESCRIPTION)
    .version(CLI_VERSION, '-V, --version', 'Print the version of vitamine.')
    .helpOption('-h, --help', 'Show this help.')
    .helpCommand(false)
    .enablePositionalOptions()
    .exitOverride()
    .configureOutput({
      writeOut: (text) => io.stdout.write(text),
      writeErr: (text) => io.stderr.write(withoutKeyShapes(text, key)),
      getOutHelpWidth: () => io.stdout.columns ?? DEFAULT_HELP_WIDTH,
      getErrHelpWidth: () => io.stderr.columns ?? DEFAULT_HELP_WIDTH,
      getOutHasColors: () => false,
      getErrHasColors: () => false
    })
    .showSuggestionAfterError(true)
  program.addHelpText('after', HELP_FOOTER)
  addContractCommands(program, io, router, state)
  addImportFileCommand(program, io, router, state)
  addLoginCommand(program, io, state)
  addLogoutCommand(program, io, state)
  addCommandsCommand(program, io, router, state)
  addHelpCommand(program, io, state)
  return program
}
