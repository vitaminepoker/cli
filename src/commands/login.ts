import { emitKeypressEvents } from 'node:readline'
import type { Readable } from 'node:stream'

import type { Command } from 'commander'

import {
  accountSchema,
  API_KEY_PATTERN,
  contract,
  listTools
} from '@repo/api-contract/client'

import { callTool, CHECK_ADDRESS_AND_VERSION } from '../api-client.ts'
import { apiUrl, nameOtherAddress } from '../api-url.ts'
import {
  invalidUsage,
  localFailure,
  printFailure,
  type CliFailure
} from '../cli-error.ts'
import {
  API_KEY_VARIABLE,
  credentialsFile,
  displayPath,
  errorCode,
  isDefaultFolder,
  NO_CONFIG_FOLDER,
  NO_CONFIG_FOLDER_HINT,
  writeCredentials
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

const MAX_KEY_INPUT_BYTES = 1024
const ACCOUNT_TOOL_NAME = 'get_account'
const CANCELLED_CODE = 'cancelled'
const WINDOWS = 'win32'
const accountEmailSchema = accountSchema.pick({ email: true })

const LOGIN_HELP = [
  '',
  'At a terminal, vitamine login asks for the key at a hidden prompt.',
  'Wait for the prompt before you paste the key: the terminal shows what you type before it.',
  'In a script, pipe the key in: vitamine login --with-key < key-file',
  'vitamine checks the key with the API, then stores it with the API address in',
  'credentials.json (mode 600) in the config folder (vitamine help environment).',
  'The stored key is sent only to that address. VITAMINE_API_KEY wins over it.',
  'On Windows, it stores a key only inside WSL.'
].join('\n')

type LoginOptions = OutputOptions & { withKey?: boolean | undefined }

type EnteredKey = { ok: true; key: string } | { ok: false; failure: CliFailure }

async function readKeyFromStream(stream: Readable): Promise<EnteredKey> {
  let text = ''
  try {
    for await (const chunk of stream) {
      text += String(chunk)
      if (text.length > MAX_KEY_INPUT_BYTES) {
        return {
          ok: false,
          failure: {
            error: invalidUsage(
              'Standard input holds more than one key.',
              'Pipe in only the key, on one line.'
            )
          }
        }
      }
    }
  } catch (error) {
    return {
      ok: false,
      failure: {
        error: localFailure(
          `vitamine could not read standard input (${errorCode(error) ?? 'unknown error'}).`,
          'Pipe the key into vitamine login --with-key.'
        )
      }
    }
  }
  return { ok: true, key: text.trim() }
}

type Keypress = { ctrl?: boolean; name?: string } | undefined

async function askForKey(io: Io, address: string): Promise<EnteredKey> {
  const { isCancel, password } = await import('@clack/prompts')
  const input = io.stdin.stream
  const endOfInput = new AbortController()
  const onKeypress = (_text: unknown, key: Keypress) => {
    if (key?.ctrl === true && key.name === 'd') endOfInput.abort()
  }
  emitKeypressEvents(input)
  input.on('keypress', onKeypress)
  let value
  try {
    value = await password({
      message: `Paste your Vitamine API key for ${plainText(address)} (it stays hidden)`,
      mask: '*',
      input,
      output: io.promptOutput,
      signal: endOfInput.signal
    })
  } finally {
    input.off('keypress', onKeypress)
  }
  if (isCancel(value)) {
    return {
      ok: false,
      failure: {
        error: {
          code: CANCELLED_CODE,
          message: 'Login cancelled. No key was stored.',
          retryable: false
        }
      }
    }
  }
  return { ok: true, key: value.trim() }
}

function accountTool() {
  const tool = listTools(contract).find(
    (entry) => entry.name === ACCOUNT_TOOL_NAME
  )
  if (tool === undefined) {
    throw new Error(`The contract has no tool ${ACCOUNT_TOOL_NAME}.`)
  }
  return tool
}

async function login(io: Io, options: LoginOptions): Promise<number> {
  const format = chooseFormat(options, io.stdout)
  const plainPrinter = createPrinter(io, format, io.env[API_KEY_VARIABLE])
  if (io.platform === WINDOWS) {
    return printFailure(io, plainPrinter, {
      error: localFailure(
        'vitamine login stores no key on Windows, because vitamine cannot make the key file private there.',
        'Use vitamine inside WSL, or set VITAMINE_API_KEY.'
      )
    })
  }
  const withKey = options.withKey === true
  if (withKey && io.stdin.isTTY) {
    return printFailure(io, plainPrinter, {
      error: invalidUsage(
        '--with-key reads the key from a pipe, not from a terminal.',
        'At a terminal, run vitamine login without --with-key: it asks for the key at a hidden prompt.'
      )
    })
  }
  if (!withKey && !(io.stdin.isTTY && io.stderr.isTTY)) {
    return printFailure(io, plainPrinter, {
      error: invalidUsage(
        'vitamine login has no terminal to ask for the key.',
        'Pipe the key into vitamine login --with-key.'
      )
    })
  }
  const address = apiUrl(io.env.VITAMINE_API_URL)
  if (!address.ok) {
    return printFailure(io, plainPrinter, {
      error: invalidUsage(address.message)
    })
  }
  const file = credentialsFile(io.env, io.homeDir)
  if (file === undefined) {
    return printFailure(io, plainPrinter, {
      error: localFailure(NO_CONFIG_FOLDER, NO_CONFIG_FOLDER_HINT)
    })
  }
  const entered = withKey
    ? await readKeyFromStream(io.stdin.stream)
    : await askForKey(io, address.address)
  if (!entered.ok) return printFailure(io, plainPrinter, entered.failure)
  const { key } = entered
  const printer = createPrinter(io, format, key)
  if (!API_KEY_PATTERN.test(key)) {
    return printFailure(io, printer, {
      error: invalidUsage(
        'That is not a Vitamine API key. A key starts with vit_ and has 47 characters.',
        'Copy the whole key from the API keys page (/app/connect/keys), with no space or line break.'
      )
    })
  }
  if (withKey) nameOtherAddress(io, printer, address.address)
  const result = await callTool(io, contract, accountTool(), undefined, {
    base: address.base,
    origin: address.origin,
    key
  })
  if (!result.ok) return printFailure(io, printer, result.failure)
  const account = accountEmailSchema.safeParse(result.output)
  if (!account.success) {
    return printFailure(io, printer, {
      error: localFailure(
        'vitamine cannot read "email" in the API answer, so it did not store the key.',
        CHECK_ADDRESS_AND_VERSION
      )
    })
  }
  const { email } = account.data
  try {
    await writeCredentials(
      file,
      { apiKey: key, apiUrl: address.address },
      { tightenFolder: isDefaultFolder(io.env) }
    )
  } catch (error) {
    return printFailure(io, printer, {
      error: localFailure(
        `vitamine could not store the key in ${displayPath(file, io.homeDir)} (${errorCode(error) ?? 'unknown error'}).`,
        'Check that the config folder can be written, or use VITAMINE_API_KEY.'
      )
    })
  }
  const variable = io.env[API_KEY_VARIABLE]
  if (variable !== undefined && variable !== '' && io.stderr.isTTY) {
    printer.err(
      `${API_KEY_VARIABLE} is set, and vitamine uses it before the stored key.\n`
    )
  }
  if (format === OUTPUT_FORMAT.json) {
    printer.out(`${jsonLine({ email, credentialsFile: file })}\n`)
    return 0
  }
  const shown = displayPath(file, io.homeDir)
  printer.out(
    [
      `Logged in as ${plainText(email)}.`,
      `The key is stored in ${plainText(shown)}, for ${plainText(address.address)}.`,
      ''
    ].join('\n')
  )
  return 0
}

export function addLoginCommand(program: Command, io: Io, state: RunState) {
  const command = program
    .command('login')
    .description(`${builtInSummary(['login'])}.`)
    .option(
      '--with-key',
      'Read the key from standard input (a pipe), for scripts.'
    )
  addOutputOptions(command)
  command.addHelpText('after', LOGIN_HELP)
  command.action(async (options: LoginOptions) => {
    state.exitCode = await login(io, options)
  })
}
