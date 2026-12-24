import { z } from 'zod'

import { PUBLIC_ERROR_CODE, type PublicErrorCode } from './public-error.ts'

export const PUBLIC_API_PATH = '/v1'
export const API_KEY_PATTERN = /^vit_[A-Za-z0-9_-]{43}$/
export const API_KEY_PREFIX_PATTERN = /^vit_[A-Za-z0-9_-]{8}$/
export const CLI_USER_AGENT_PREFIX = 'vitamine-cli/'
export const PUBLIC_ERROR_CODE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/

export const FORMAT_VERSION = 1

export const formatVersionSchema = z.literal(FORMAT_VERSION).meta({
  title: 'Format version',
  description:
    'The version of the format of this answer. A change that is not only an added field, an added value, a number field that may now be null where no figure exists, a null that becomes a number where a figure now exists, or a figure that changes only where an added field of the same answer marks why, raises it.'
})

const callCount = z.number().int().nonnegative()

export const ACCOUNT_DATA_VERSION_TEXT =
  'A number that rises whenever a hand, a decision or a grade of the account changes. Compare it with scope.dataVersion of analyze_decisions or list_decisions: an equal number means that the answer holds every change.'

export const ACCOUNT_JOBS_IN_PROGRESS_TEXT =
  "The pieces of work on the account's hands, such as reading a file or analysing its hands, that have not ended. While it is above 0, the numbers may still change."

export const accountSchema = z.object({
  formatVersion: formatVersionSchema,
  id: z.string().meta({ title: 'Account id' }),
  email: z.string().meta({ title: 'E-mail' }),
  name: z.string().meta({ title: 'Name' }),
  apiKey: z
    .object({
      prefix: z.string().regex(API_KEY_PREFIX_PATTERN).meta({
        title: 'API key',
        description: 'The first 12 characters of the API key of this call.'
      })
    })
    .optional()
    .meta({
      title: 'API key of this call',
      description:
        'Present when the call uses an API key. A call from a connected chat app has no such field.'
    }),
  usage: z
    .object({
      callsToday: callCount.meta({
        title: 'Calls today',
        description: 'Tool calls since 00:00 UTC today, before this call.'
      }),
      callsThisMonth: callCount.meta({
        title: 'Calls this month',
        description:
          'Tool calls since the first day of this month, 00:00 UTC, before this call.'
      }),
      callsTotal: callCount.meta({
        title: 'Calls in total',
        description: 'All tool calls of this account, before this call.'
      })
    })
    .meta({ title: 'Usage' }),
  handsPlayed: callCount.meta({
    title: 'Hands played',
    description: "The stored hands that the account's player played."
  }),
  handsWatched: callCount.meta({
    title: 'Hands watched',
    description: "The stored hands where the account's player was not dealt in."
  }),
  firstPlayedAt: z.iso.datetime().nullable().meta({
    title: 'First hand',
    description:
      'When the earliest stored hand was played. Null without a stored hand.'
  }),
  lastPlayedAt: z.iso.datetime().nullable().meta({
    title: 'Last hand',
    description:
      'When the latest stored hand was played. Null without a stored hand.'
  }),
  imports: callCount.meta({
    title: 'Imports',
    description: 'The imports of the account.'
  }),
  jobsInProgress: callCount.meta({
    title: 'Jobs in progress',
    description: ACCOUNT_JOBS_IN_PROGRESS_TEXT
  }),
  dataVersion: callCount.meta({
    title: 'Data version',
    description: ACCOUNT_DATA_VERSION_TEXT
  })
})

export type Account = z.infer<typeof accountSchema>

export const publicErrorIssueSchema = z.object({
  path: z.string().meta({
    title: 'Path',
    description: 'The field of the input, with dots between levels, as "a.b".'
  }),
  message: z.string().meta({ title: 'Message' })
})

export const publicErrorSchema = z.object({
  code: z
    .string()
    .regex(PUBLIC_ERROR_CODE_PATTERN)
    .meta({
      title: 'Code',
      description: `One of ${Object.values(PUBLIC_ERROR_CODE).join(', ')}. A later version may add codes; a client that does not know a code reads retryable.`
    }),
  message: z.string().meta({ title: 'Message' }),
  hint: z
    .string()
    .optional()
    .meta({ title: 'Hint', description: 'What to do next.' }),
  retryable: z.boolean().meta({
    title: 'Retryable',
    description: 'True when the same call may succeed later.'
  }),
  retryAfterSeconds: z.number().int().min(1).optional().meta({
    title: 'Retry after seconds',
    description:
      'The seconds to wait before the same call is worth sending again. Present only when the wait is known.'
  }),
  issues: z
    .array(publicErrorIssueSchema)
    .optional()
    .meta({ title: 'Issues', description: 'One entry per invalid field.' }),
  requestId: z.string().optional().meta({
    title: 'Request id',
    description:
      'The id of this request on the server, also in the X-Request-Id header. Quote it when you report a problem.'
  })
})

export type PublicError = Omit<z.infer<typeof publicErrorSchema>, 'code'> & {
  code: PublicErrorCode
}
