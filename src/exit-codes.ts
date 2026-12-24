import {
  PUBLIC_ERROR_CODE,
  PUBLIC_ERRORS,
  RESERVED_EXIT_CODE,
  type PublicErrorCode
} from '@repo/api-contract/client'

const CODE_LABELS = {
  [PUBLIC_ERROR_CODE.unauthorized]: 'no valid API key',
  [PUBLIC_ERROR_CODE.invalidInput]: 'invalid input',
  [PUBLIC_ERROR_CODE.notFound]: 'not found',
  [PUBLIC_ERROR_CODE.conflict]: 'conflict',
  [PUBLIC_ERROR_CODE.formatNotSupported]: 'format not supported',
  [PUBLIC_ERROR_CODE.limitReached]: 'limit reached',
  [PUBLIC_ERROR_CODE.payloadTooLarge]: 'request too large',
  [PUBLIC_ERROR_CODE.internal]: 'failure'
} as const satisfies Record<PublicErrorCode, string>

export const EXIT_CODE_LABELS: Readonly<Record<string, string>> =
  Object.fromEntries(
    [
      [RESERVED_EXIT_CODE.done, 'done'] as const,
      ...Object.entries(CODE_LABELS).map(
        ([code, label]) =>
          [PUBLIC_ERRORS[code as PublicErrorCode].exitCode, label] as const
      )
    ]
      .sort(([a], [b]) => a - b)
      .map(([exitCode, label]) => [String(exitCode), label])
  )

export function exitCodesLine() {
  const parts = Object.entries(EXIT_CODE_LABELS).map(
    ([exitCode, label]) => `${exitCode} ${label}`
  )
  return `Exit codes: ${parts.join(', ')}.`
}
