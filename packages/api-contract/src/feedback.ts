import { z } from 'zod'

import { formatVersionSchema, PUBLIC_ERROR_CODE_PATTERN } from './schemas.ts'

export const FEEDBACK_TOOL = 'create_feedback'

export const FEEDBACK_KIND = {
  missingCoverage: 'missing_coverage',
  missingFeature: 'missing_feature',
  unclearOrWrongAnswer: 'unclear_or_wrong_answer',
  hitALimit: 'hit_a_limit',
  other: 'other'
} as const

export type FeedbackKindWire =
  (typeof FEEDBACK_KIND)[keyof typeof FEEDBACK_KIND]

export const FEEDBACK_CONTACT = {
  none: 'none',
  accountEmail: 'account_email'
} as const

export type FeedbackContactWire =
  (typeof FEEDBACK_CONTACT)[keyof typeof FEEDBACK_CONTACT]

export const FEEDBACK_STATE = { received: 'received' } as const

export const FEEDBACK_LIMITS = {
  textMaxLength: 1000,
  siteNameMaxLength: 40,
  refusalsMax: 10,
  perDay: 5,
  perMonth: 20
} as const

const FEEDBACK_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ALLOWED_CONTROL = new Set(['\t', '\n', '\r'])
const LAST_C0_CODE = 0x1f
const FIRST_DELETE_OR_C1_CODE = 0x7f
const LAST_C1_CODE = 0x9f

function hasOnlyAllowedControl(text: string) {
  return Array.from(text).every((character) => {
    if (ALLOWED_CONTROL.has(character)) return true
    const code = character.charCodeAt(0)
    return (
      code > LAST_C0_CODE &&
      (code < FIRST_DELETE_OR_C1_CODE || code > LAST_C1_CODE)
    )
  })
}

function feedbackText(maxLength: number) {
  return z
    .string()
    .min(1)
    .max(maxLength)
    .refine((text) => /\S/.test(text), {
      message: 'The text holds at least one character that is not a space.'
    })
    .refine(hasOnlyAllowedControl, {
      message:
        'The text holds no control character other than a line break or a tab.'
    })
    .refine((text) => text.isWellFormed(), {
      message: 'The text is not well-formed Unicode.'
    })
}

const SHOWN_KEY_NAME = /^[A-Za-z0-9_]{1,32}$/

export function isShownKeyName(key: string): boolean {
  return SHOWN_KEY_NAME.test(key)
}

function unknownKeysMessage(keys: readonly string[]): string {
  const names = keys.map((key) =>
    isShownKeyName(key) ? `"${key}"` : 'a name that is not a field name'
  )
  return `Unrecognized key${keys.length > 1 ? 's' : ''}: ${names.join(', ')}`
}

function hasNoRepeat(values: readonly string[]) {
  return new Set(values).size === values.length
}

export function createFeedbackInputSchema(toolNames: readonly string[]) {
  const [firstTool, ...otherTools] = toolNames
  if (firstTool === undefined) throw new Error('The feedback needs tool names')
  return z.strictObject(
    {
      kind: z
        .enum([
          FEEDBACK_KIND.missingCoverage,
          FEEDBACK_KIND.missingFeature,
          FEEDBACK_KIND.unclearOrWrongAnswer,
          FEEDBACK_KIND.hitALimit,
          FEEDBACK_KIND.other
        ])
        .meta({
          title: 'Kind',
          description: 'What the message is about.'
        }),
      problem: feedbackText(FEEDBACK_LIMITS.textMaxLength).meta({
        title: 'Problem',
        description: `The problem the player is trying to solve, up to ${FEEDBACK_LIMITS.textMaxLength} characters.`
      }),
      tried: feedbackText(FEEDBACK_LIMITS.textMaxLength).meta({
        title: 'Tried',
        description: `What was tried, with the inputs and the answers, up to ${FEEDBACK_LIMITS.textMaxLength} characters.`
      }),
      tools: z
        .array(z.enum([firstTool, ...otherTools]))
        .max(toolNames.length)
        .refine(hasNoRepeat, { message: 'Each tool is named once.' })
        .default([])
        .meta({
          title: 'Tools',
          description: 'The tools that were called, each once.'
        }),
      refusals: z
        .array(z.string().regex(PUBLIC_ERROR_CODE_PATTERN))
        .max(FEEDBACK_LIMITS.refusalsMax)
        .default([])
        .meta({
          title: 'Refusals',
          description: `The codes that came back, such as limit_reached or spot_not_covered, up to ${FEEDBACK_LIMITS.refusalsMax}.`
        }),
      siteName: feedbackText(FEEDBACK_LIMITS.siteNameMaxLength)
        .optional()
        .meta({
          title: 'Site name',
          description:
            'The poker site of the hands or the file the message is about.'
        }),
      contact: z
        .enum([FEEDBACK_CONTACT.none, FEEDBACK_CONTACT.accountEmail])
        .default(FEEDBACK_CONTACT.none)
        .meta({
          title: 'Contact',
          description:
            "account_email: the player agrees to an answer at the account's e-mail."
        }),
      playerConfirmed: z.boolean().meta({
        title: 'Player confirmed',
        description:
          'true: the player saw this exact message and agreed to send it.'
      })
    },
    {
      error: (issue) =>
        issue.code === 'unrecognized_keys'
          ? unknownKeysMessage(issue.keys)
          : undefined
    }
  )
}

export type CreateFeedbackInput = z.output<
  ReturnType<typeof createFeedbackInputSchema>
>

export const createFeedbackOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  feedbackId: z.string().regex(FEEDBACK_ID_PATTERN).meta({
    title: 'Feedback id',
    description: 'The id of the message.'
  }),
  state: z.string().meta({
    title: 'State',
    description: `"${FEEDBACK_STATE.received}": the message arrived. A later version may add values; an unknown value reads as plain text.`
  }),
  receivedAt: z.iso.datetime().meta({
    title: 'Received at',
    description:
      'When the message arrived, in UTC. A repeat of an earlier message gives the time of the first.'
  })
})

export type CreateFeedbackOutput = z.output<typeof createFeedbackOutputSchema>
