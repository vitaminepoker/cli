import {
  PUBLIC_ERRORS,
  RESERVED_EXIT_CODE,
  WHAT_IS_RECORDED
} from '@repo/api-contract/client'

import { DEFAULT_API_URL } from './api-url.ts'
import { API_KEY_VARIABLE, CONFIG_DIR_VARIABLE } from './credentials.ts'

export const ENVIRONMENT = {
  [API_KEY_VARIABLE]:
    'Your API key. It wins over a key stored by vitamine login. vitamine sends it only as "Authorization: Bearer <key>" to VITAMINE_API_URL.',
  VITAMINE_API_URL: `The address of the Vitamine API. Default: ${DEFAULT_API_URL}. It must use https, or http to 127.0.0.1, localhost or [::1]. A key stored by vitamine login goes only to the address it was stored for.`,
  [CONFIG_DIR_VARIABLE]:
    'The folder of the key stored by vitamine login (credentials.json). Default: $XDG_CONFIG_HOME/vitamine, else ~/.config/vitamine.',
  NO_COLOR: 'Any value other than an empty one turns colour off.'
} as const

function exitCodesTopic() {
  const lines = [
    'Exit codes of vitamine:',
    '',
    `  ${RESERVED_EXIT_CODE.done}  Done.`,
    `  ${PUBLIC_ERRORS.internal.exitCode}  Failure: the server failed, could not be reached, or gave no answer`,
    '     in time. The "retryable" field of the error says whether to try again.',
    '     Also: vitamine could not store or delete its key file, a file changed while',
    '     vitamine read it, or a login was cancelled (the code "cancelled").',
    `  ${PUBLIC_ERRORS.invalid_input.exitCode}  Invalid input: a wrong command, flag, flag value or address, or a key`,
    '     of the wrong shape given to vitamine login.',
    '     vitamine sent no request, unless the server answered invalid_input.',
    `  ${PUBLIC_ERRORS.unauthorized.exitCode}  No valid API key: none was set or stored, the stored key file was refused,`,
    '     the stored key belongs to another address, or the server refused the key.',
    `  ${PUBLIC_ERRORS.limit_reached.exitCode}  Limit reached: a limit of the key, the account or the address is`,
    '     reached, or the call cannot be answered now. Wait the seconds in the',
    '     "retryAfterSeconds" field of the error when it is given; otherwise call',
    '     again later.',
    `  ${PUBLIC_ERRORS.not_found.exitCode}  Not found: the server has no such endpoint, or nothing with this id in`,
    '     the account.',
    `  ${PUBLIC_ERRORS.payload_too_large.exitCode}  Request too large: the input is larger than the server accepts.`,
    `  ${PUBLIC_ERRORS.format_not_supported.exitCode}  Format not supported: Vitamine does not read this file format.`,
    `  ${PUBLIC_ERRORS.conflict.exitCode}  Conflict: the call does not fit the current state of the object. The`,
    '     "hint" field of the error says what to do next.',
    '',
    'An error code that vitamine does not know gives exit code 1.'
  ]
  return `${lines.join('\n')}\n`
}

function environmentTopic() {
  const width = Math.max(...Object.keys(ENVIRONMENT).map((name) => name.length))
  const lines = [
    'Environment variables of vitamine:',
    '',
    ...Object.entries(ENVIRONMENT).map(
      ([name, text]) => `  ${name.padEnd(width)}  ${text}`
    )
  ]
  return `${lines.join('\n')}\n`
}

const TOPIC_WIDTH = 78

function wrapped(text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    if (line !== '' && line.length + 1 + word.length > width) {
      lines.push(line)
      line = word
    } else {
      line = line === '' ? word : `${line} ${word}`
    }
  }
  if (line !== '') lines.push(line)
  return lines
}

function recordsTopic() {
  const lines = [
    'What the service records:',
    '',
    ...wrapped(WHAT_IS_RECORDED, TOPIC_WIDTH)
  ]
  return `${lines.join('\n')}\n`
}

export const HELP_TOPICS: Readonly<Record<string, () => string>> = {
  'exit-codes': exitCodesTopic,
  environment: environmentTopic,
  records: recordsTopic
}
