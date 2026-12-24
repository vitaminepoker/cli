import type { Command } from 'commander'

import { localFailure, printFailure } from '../cli-error.ts'
import {
  API_KEY_VARIABLE,
  credentialsFile,
  deleteCredentials,
  displayPath,
  errorCode,
  NO_CONFIG_FOLDER,
  NO_CONFIG_FOLDER_HINT
} from '../credentials.ts'
import type { Io } from '../io.ts'
import { addOutputOptions, type OutputOptions } from '../output-options.ts'
import {
  chooseFormat,
  createPrinter,
  jsonLine,
  OUTPUT_FORMAT,
  plainText
} from '../output.ts'
import type { RunState } from '../run-state.ts'
import { builtInSummary } from './describe-commands.ts'

async function logout(io: Io, options: OutputOptions): Promise<number> {
  const format = chooseFormat(options, io.stdout)
  const variable = io.env[API_KEY_VARIABLE]
  const printer = createPrinter(io, format, variable)
  const file = credentialsFile(io.env, io.homeDir)
  if (file === undefined) {
    return printFailure(io, printer, {
      error: localFailure(NO_CONFIG_FOLDER, NO_CONFIG_FOLDER_HINT)
    })
  }
  let result
  try {
    result = await deleteCredentials(file)
  } catch (error) {
    return printFailure(io, printer, {
      error: localFailure(
        `vitamine could not delete the key file ${displayPath(file, io.homeDir)} (${errorCode(error) ?? 'unknown error'}).`,
        'Delete the file yourself.'
      )
    })
  }
  const variableSet = variable !== undefined && variable !== ''
  if (format === OUTPUT_FORMAT.json) {
    printer.out(
      `${jsonLine({
        deleted: result.deleted,
        credentialsFile: result.file,
        apiKeyVariableSet: variableSet
      })}\n`
    )
    return 0
  }
  const shown = plainText(displayPath(result.file, io.homeDir))
  printer.out(
    [
      result.deleted
        ? `Deleted the stored API key: ${shown}.`
        : `No API key is stored in ${shown}.`,
      ...(variableSet
        ? [`${API_KEY_VARIABLE} is still set, so vitamine still uses that key.`]
        : []),
      ''
    ].join('\n')
  )
  return 0
}

export function addLogoutCommand(program: Command, io: Io, state: RunState) {
  const command = program
    .command('logout')
    .description(`${builtInSummary(['logout'])}.`)
  addOutputOptions(command)
  command.action(async (options: OutputOptions) => {
    state.exitCode = await logout(io, options)
  })
}
