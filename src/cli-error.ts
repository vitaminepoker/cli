import {
  PUBLIC_ERROR_CODE,
  PUBLIC_ERRORS,
  type PublicError
} from '@repo/api-contract/client'

import type { Io } from './io.ts'
import {
  jsonLine,
  OUTPUT_FORMAT,
  paint,
  plainText,
  type Printer
} from './output.ts'

export const FAILURE_EXIT_CODE = 1

type ShownError = {
  code: string
  message: string
  hint?: string | undefined
  retryable: boolean
  retryAfterSeconds?: number | undefined
  issues?: { path: string; message: string }[] | undefined
  requestId?: string | undefined
}

export type CliFailure = { error: ShownError; body?: unknown }

export function exitCodeOf(code: string): number {
  return Object.hasOwn(PUBLIC_ERRORS, code)
    ? PUBLIC_ERRORS[code as keyof typeof PUBLIC_ERRORS].exitCode
    : FAILURE_EXIT_CODE
}

export function internalError(message: string, hint?: string): PublicError {
  return {
    code: PUBLIC_ERROR_CODE.internal,
    message,
    ...(hint === undefined ? {} : { hint }),
    retryable: PUBLIC_ERRORS.internal.retryable
  }
}

export function localFailure(message: string, hint?: string): PublicError {
  return {
    code: PUBLIC_ERROR_CODE.internal,
    message,
    ...(hint === undefined ? {} : { hint }),
    retryable: false
  }
}

export function invalidUsage(message: string, hint?: string): PublicError {
  return {
    code: PUBLIC_ERROR_CODE.invalidInput,
    message,
    ...(hint === undefined ? {} : { hint }),
    retryable: PUBLIC_ERRORS.invalid_input.retryable
  }
}

export function printFailure(
  io: Io,
  printer: Printer,
  failure: CliFailure
): number {
  const { error } = failure
  if (printer.format === OUTPUT_FORMAT.json) {
    printer.err(`${jsonLine(failure.body ?? error)}\n`)
  } else {
    const label = paint(io.stderr, io, 'red', 'Error:')
    const lines = [
      `${label} ${plainText(error.message)} [${plainText(error.code)}]`,
      ...(error.issues ?? []).map(
        (issue) =>
          `  ${plainText(issue.path === '' ? '(input)' : issue.path)}: ${plainText(issue.message)}`
      ),
      ...(error.hint === undefined ? [] : [`Hint: ${plainText(error.hint)}`]),
      ...(error.retryAfterSeconds === undefined
        ? []
        : [`Retry after: ${String(error.retryAfterSeconds)} seconds`]),
      ...(error.requestId === undefined
        ? []
        : [`Request id: ${plainText(error.requestId)}`])
    ]
    printer.err(`${lines.join('\n')}\n`)
  }
  return exitCodeOf(error.code)
}
