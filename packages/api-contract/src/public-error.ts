export const PUBLIC_ERROR_CODE = {
  unauthorized: 'unauthorized',
  invalidInput: 'invalid_input',
  notFound: 'not_found',
  conflict: 'conflict',
  formatNotSupported: 'format_not_supported',
  limitReached: 'limit_reached',
  payloadTooLarge: 'payload_too_large',
  internal: 'internal'
} as const

export type PublicErrorCode =
  (typeof PUBLIC_ERROR_CODE)[keyof typeof PUBLIC_ERROR_CODE]

type PublicErrorRule = {
  status: number
  exitCode: number
  retryable: boolean
  meaning: string
}

export const PUBLIC_ERRORS = {
  [PUBLIC_ERROR_CODE.unauthorized]: {
    status: 401,
    exitCode: 3,
    retryable: false,
    meaning: 'No valid API key'
  },
  [PUBLIC_ERROR_CODE.invalidInput]: {
    status: 400,
    exitCode: 2,
    retryable: false,
    meaning: "The input does not match the tool's schema"
  },
  [PUBLIC_ERROR_CODE.notFound]: {
    status: 404,
    exitCode: 5,
    retryable: false,
    meaning: 'No such endpoint, or nothing with this id in the account'
  },
  [PUBLIC_ERROR_CODE.conflict]: {
    status: 409,
    exitCode: 8,
    retryable: false,
    meaning: 'The call does not fit the current state of the object'
  },
  [PUBLIC_ERROR_CODE.formatNotSupported]: {
    status: 422,
    exitCode: 7,
    retryable: false,
    meaning: 'The service does not read this file format'
  },
  [PUBLIC_ERROR_CODE.limitReached]: {
    status: 429,
    exitCode: 4,
    retryable: true,
    meaning:
      'A limit of the key, the chat app connection, the account or the address is reached, or the call cannot be answered now. Wait retryAfterSeconds when it is given; otherwise call again later.'
  },
  [PUBLIC_ERROR_CODE.payloadTooLarge]: {
    status: 413,
    exitCode: 6,
    retryable: false,
    meaning: 'The request body is too large'
  },
  [PUBLIC_ERROR_CODE.internal]: {
    status: 500,
    exitCode: 1,
    retryable: true,
    meaning: 'The server failed'
  }
} as const satisfies Record<PublicErrorCode, PublicErrorRule>

export const RESERVED_EXIT_CODE = {
  done: 0
} as const
