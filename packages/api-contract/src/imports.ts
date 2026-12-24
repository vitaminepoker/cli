import { z } from 'zod'

import { formatVersionSchema, PUBLIC_API_PATH } from './schemas.ts'

const MIB = 1024 * 1024

export const IMPORT_UPLOAD_LIMIT_BYTES = 95 * MIB
const LIST_IMPORTS_DEFAULT_LIMIT = 20
export const LIST_IMPORTS_MAX_LIMIT = 50
const SHA256_PATTERN = /^[0-9a-f]{64}$/
export const MAX_FILE_NAME_LENGTH = 255
const LAST_CONTROL_CODE = 0x1f
const DELETE_CODE = 0x7f

function hasNoControlCharacter(text: string) {
  return Array.from(text).every((character) => {
    const code = character.charCodeAt(0)
    return code > LAST_CONTROL_CODE && code !== DELETE_CODE
  })
}
export const IMPORT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const DETECTED_SITE = {
  pokerstars: 'pokerstars',
  ggpoker: 'ggpoker',
  winamax: 'winamax',
  partypoker: 'partypoker',
  pacific888: '888poker',
  ipoker: 'ipoker',
  wpn: 'wpn',
  fullTilt: 'full_tilt',
  unknown: 'unknown'
} as const

export type DetectedSite = (typeof DETECTED_SITE)[keyof typeof DETECTED_SITE]

export const READ_SITES: readonly DetectedSite[] = [
  DETECTED_SITE.pokerstars,
  DETECTED_SITE.ggpoker
]

const SITE_DISPLAY_NAME = {
  pokerstars: 'PokerStars',
  ggpoker: 'GGPoker',
  winamax: 'Winamax',
  partypoker: 'partypoker',
  '888poker': '888poker',
  ipoker: 'iPoker',
  wpn: 'WPN',
  full_tilt: 'Full Tilt',
  unknown: 'Unknown'
} as const satisfies Record<DetectedSite, string>

export function siteDisplayName(site: DetectedSite): string {
  return SITE_DISPLAY_NAME[site]
}

function plainList(names: readonly string[], word: 'and' | 'or') {
  const last = names.at(-1)
  return names.length < 2 || last === undefined
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} ${word} ${last}`
}

export function readSiteChoice(sites: readonly DetectedSite[] = READ_SITES) {
  return plainList(sites.map(siteDisplayName), 'or')
}

export const PUBLIC_IMPORT_STATUS = {
  pending: 'pending',
  processing: 'processing',
  completed: 'completed',
  failed: 'failed'
} as const

export type PublicImportStatus =
  (typeof PUBLIC_IMPORT_STATUS)[keyof typeof PUBLIC_IMPORT_STATUS]

export const IMPORT_JOB_ERROR = {
  internalError: 'internal_error',
  importMissing: 'import_missing',
  importNotReceived: 'import_not_received',
  importFileUnreadable: 'import_file_unreadable'
} as const

function knownValues(values: Record<string, string>) {
  return Object.values(values)
    .map((value) => `"${value}"`)
    .join(', ')
}

function openEnum(title: string, values: Record<string, string>, what = '') {
  return z.string().meta({
    title,
    description: `${what}One of ${knownValues(values)}. A later version may add values; read an unknown value as plain text.`
  })
}

const PUBLIC_SOURCE_TEXT =
  'The way that made the import: "api_upload" through this API, "web_upload" from the upload page, or another value for an import made another way. The value stays the same when the file arrives another way. Read an unknown value as plain text.'

export function importUploadPath(importId: string) {
  return `${PUBLIC_API_PATH}/imports/${importId}/file`
}

const count = z.number().int().nonnegative()
const time = z.iso.datetime()

const importIdSchema = z.string().regex(IMPORT_ID_PATTERN).meta({
  title: 'Import id',
  description: 'The id that create_import answered.'
})

export const createImportInputSchema = z.strictObject({
  fileName: z
    .string()
    .min(1)
    .max(MAX_FILE_NAME_LENGTH)
    .refine(hasNoControlCharacter, {
      message: 'A file name holds no control character.'
    })
    .meta({
      title: 'File name',
      description:
        'The name of the file on your computer, without its folder. No other account sees it.'
    }),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .meta({
      title: 'Size in bytes',
      description: `The exact size of the file. A file larger than ${IMPORT_UPLOAD_LIMIT_BYTES / MIB} MiB is refused.`
    }),
  sha256: z.string().regex(SHA256_PATTERN).meta({
    title: 'SHA-256',
    description:
      'The SHA-256 of the whole file, as 64 lower-case hex digits. The upload must match it.'
  }),
  site: z.enum(DETECTED_SITE).meta({
    title: 'Site',
    description: `The poker site that wrote the file, or "unknown" when you cannot tell. The sites read: ${plainList(
      READ_SITES.map((site) => `"${site}" (${siteDisplayName(site)})`),
      'and'
    )}.`
  })
})

export const importIdInputSchema = z.strictObject({
  importId: importIdSchema
})

export const listImportsInputSchema = z.strictObject({
  limit: z
    .number()
    .int()
    .min(1)
    .max(LIST_IMPORTS_MAX_LIMIT)
    .default(LIST_IMPORTS_DEFAULT_LIMIT)
    .meta({
      title: 'Limit',
      description: `The most imports to return, 1 to ${LIST_IMPORTS_MAX_LIMIT}.`
    }),
  cursor: z.string().min(1).max(200).optional().meta({
    title: 'Cursor',
    description:
      'The nextCursor of the previous page. Leave it out for the first page.'
  })
})

const codeCountSchema = z.object({
  code: z.string().meta({ title: 'Code' }),
  count: count.meta({ title: 'Hands' }),
  text: z.string().optional().meta({
    title: 'Why',
    description:
      'What these hands have in common, in plain words. Every answer of this version holds it.'
  })
})

const publicImportSchema = z.object({
  id: z.string().meta({
    title: 'Import id',
    description:
      'Give it in importId of analyze_decisions or list_decisions, alone or with the ids of other imports, to measure or list the decisions of their hands.'
  }),
  fileName: z.string().meta({ title: 'File name' }),
  source: z.string().meta({ title: 'Source', description: PUBLIC_SOURCE_TEXT }),
  status: openEnum(
    'Status',
    PUBLIC_IMPORT_STATUS,
    'The state of the import as a whole. pending: The import exists and the reading of its file has not started. receivedAt is empty until the file arrives: send it to uploadPath. processing: The file is being read, or its hands are being analysed. It goes on by itself. hands.analyzed of hands.toAnalyze says how far the analysis is. completed: The file is read and every hand to analyse is analysed. A file with no hand of a game we analyse is completed too. failed: The import stopped and does not go on by itself. failure says why. Hands stored before it stopped stay in the account. '
  ),
  site: z.string().meta({
    title: 'Site',
    description: 'The site of the file, for example "pokerstars" or "ggpoker".'
  }),
  sizeBytes: count.meta({ title: 'Size in bytes' }),
  sha256: z.string().meta({ title: 'SHA-256' }),
  hands: z
    .object({
      found: count.meta({ title: 'Hands found' }),
      stored: count.meta({ title: 'Hands stored' }),
      repeated: count.meta({
        title: 'Hands repeated',
        description: 'Hands already stored from this file or another one.'
      }),
      rejected: count.meta({
        title: 'Hands rejected',
        description:
          'Hands we do not read, such as a tournament, another variant or an older format.'
      }),
      unreadable: count.meta({
        title: 'Hands unreadable',
        description:
          'Hands of the file that could not be read; unreadableByCode says why.'
      }),
      toAnalyze: count.nullable().meta({
        title: 'Hands to analyse',
        description:
          "The hands stored from this file that the account's player played. Hands watched and repeated hands are outside it. Empty until the analysis has counted the hands."
      }),
      analyzed: count.nullable().meta({
        title: 'Hands analysed',
        description:
          'The hands to analyse whose analysis is finished: each of their decisions has its grade, or its reason for no grade. It can go down while the same hands are analysed again. Empty until the analysis has counted the hands.'
      })
    })
    .meta({
      title: 'Hands',
      description:
        'found, stored, repeated, rejected and unreadable are the counts of the last reading of the file that ended; all zero before the first one ends. toAnalyze and analyzed are counted apart, and can differ from them while the status is processing. They can also differ when the status is failed after a new reading of the file stopped before its end.'
    }),
  rejectionsByCode: z.array(codeCountSchema).meta({
    title: 'Rejections by code',
    description:
      'The hands we do not read, by reason (another game, a tournament, play money, an older format): for example "tournament" or "not_holdem". text says the reason in plain words.'
  }),
  unreadableByCode: z.array(codeCountSchema).meta({
    title: 'Unreadable by code',
    description:
      'The hands that could not be read, by reason: for example "unknown_line" or "pot_mismatch". text says the reason in plain words.'
  }),
  failure: z
    .object({
      code: z.string().meta({
        title: 'Failure code',
        description: `When the reading or the analysis stopped, one of ${knownValues(IMPORT_JOB_ERROR)}. When the file could not be read, a code of the file, for example "zip_bad_data" or "too_many_hands". A later version may add values; read an unknown value as plain text.`
      }),
      text: z.string().meta({
        title: 'Failure',
        description: 'The same reason in plain words.'
      })
    })
    .nullable()
    .meta({
      title: 'Failure',
      description:
        'Why the import stopped: why the file could not be read, or why its reading or its analysis stopped.'
    }),
  createdAt: time.meta({ title: 'Created at' }),
  receivedAt: time.nullable().meta({ title: 'Received at' })
})

export type PublicImportView = z.infer<typeof publicImportSchema>

export const createImportOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  created: z.boolean().meta({
    title: 'Created',
    description: 'False when an import of the same file already existed.'
  }),
  uploadPath: z.string().meta({
    title: 'Upload path',
    description:
      'Send the file to this path with PUT, the same API key, and the bytes as the body, while the status is "pending" and receivedAt is empty.'
  }),
  import: publicImportSchema.meta({ title: 'Import' })
})

export const getImportOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  import: publicImportSchema.meta({ title: 'Import' })
})

export const listImportsOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  imports: z.array(publicImportSchema).meta({ title: 'Imports' }),
  nextCursor: z.string().nullable().meta({
    title: 'Next cursor',
    description: 'Pass it as cursor for the next page. Empty on the last page.'
  })
})

export const uploadImportOutputSchema = getImportOutputSchema
