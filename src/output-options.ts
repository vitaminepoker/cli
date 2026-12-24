import { Option, type Command } from 'commander'

import { FORMAT_VALUES, type OutputFormat } from './output.ts'

export type OutputOptions = {
  json?: boolean | undefined
  format?: OutputFormat | undefined
}

export function withGroupOutput<Options extends OutputOptions>(
  options: Options,
  group: OutputOptions | undefined
): Options {
  return options.json === undefined && options.format === undefined
    ? { ...options, json: group?.json, format: group?.format }
    : options
}

export function addOutputOptions(command: Command) {
  command
    .addOption(
      new Option(
        '--json',
        'Print the result as JSON. Default when the output is piped.'
      ).conflicts('format')
    )
    .addOption(
      new Option('--format <format>', 'Print as a table or as JSON.').choices(
        FORMAT_VALUES
      )
    )
}
