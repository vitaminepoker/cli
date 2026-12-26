import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  chmodSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync
} from 'node:fs'
import type * as files from 'node:fs/promises'
import path from 'node:path'

import {
  afterAll,
  afterEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi
} from 'vitest'
import { z } from 'zod'

import {
  IMPORT_UPLOAD_LIMIT_BYTES,
  PUBLIC_ERRORS,
  publicErrorSchema,
  uploadImportOutputSchema
} from '@repo/api-contract/client'
import { packZip } from '@repo/hand-history/pack-zip'
import { MAX_MEMBER_BYTES, zipMembers } from '@repo/hand-history/zip'

import { loadLocalFile } from '../commands/import-file.ts'
import {
  IMPORT_ID,
  importView,
  jsonResponse,
  newApiKey,
  runVitamine,
  tempFolder,
  UNKNOWN_FORM_LINE
} from './fake-io.ts'

type BeforeOpen = (file: string, time: number) => void

type Files = {
  before?: BeforeOpen | undefined
  after?: BeforeOpen | undefined
  beforeReadAll?: ((file: string) => void) | undefined
  times: Map<string, number>
  open: number
  composed: boolean
  otherDrive: boolean
}

const opens = vi.hoisted<Files>(() => ({
  times: new Map(),
  open: 0,
  composed: false,
  otherDrive: false
}))

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof files>()
  return {
    ...actual,
    stat: async (file: string) => {
      const found = await actual.stat(file)
      return opens.otherDrive
        ? Object.assign(found, { dev: found.dev + 1 })
        : found
    },
    realpath: async (file: string) => {
      const real = await actual.realpath(file)
      return opens.composed ? real.normalize('NFC') : real
    },
    open: async (...args: Parameters<typeof actual.open>) => {
      const file = String(args[0])
      const time = (opens.times.get(file) ?? 0) + 1
      opens.times.set(file, time)
      opens.before?.(file, time)
      const handle = await actual.open(...args)
      opens.after?.(file, time)
      opens.open += 1
      const close = handle.close.bind(handle)
      const readFile = handle.readFile.bind(handle)
      return Object.assign(handle, {
        close: () => {
          opens.open -= 1
          return close()
        },
        readFile: () => {
          opens.beforeReadAll?.(file)
          return readFile()
        }
      })
    }
  }
})

const IS_ROOT = process.getuid?.() === 0
const folder = tempFolder()

afterEach(() => {
  opens.before = undefined
  opens.after = undefined
  opens.beforeReadAll = undefined
  opens.composed = false
  opens.otherDrive = false
  opens.times.clear()
  opens.open = 0
})

afterAll(() => rmSync(folder, { recursive: true, force: true }))

const POKERSTARS_HAND = [
  "PokerStars Hand #200000000001:  Hold'em No Limit ($0.05/$0.10 USD) - 2026/07/01 14:05:09 CET [2026/07/01 8:05:09 ET]",
  "Table 'Invented I' 6-max Seat #1 is the button",
  'Seat 1: secret_seat_name ($10 in chips)',
  'Dealt to secret_seat_name [Ah Kd]'
].join('\n')
const GGPOKER_HAND =
  "Poker Hand #HD123456: Hold'em No Limit ($0.05/$0.10) - 2026/07/01 14:05:09\n"
const WINAMAX_HAND =
  'Winamax Poker - CashGame - HandId: #1234-5-1700000000 - Holdem no limit (0.05€/0.10€) - 2026/07/01 14:05:09 UTC\n'

function written(name: string, text: string | Uint8Array) {
  const file = path.join(folder, name)
  writeFileSync(file, text)
  return file
}

function sha256(bytes: Uint8Array | string) {
  return createHash('sha256').update(bytes).digest('hex')
}

type Seen = {
  method: string
  path: string
  body: Uint8Array
  authorization: string | null
}

function server(
  createdStatus = 'pending',
  createStatus = 200,
  createBody?: unknown
) {
  const seen: Seen[] = []
  return {
    seen,
    fetch: async (request: Request) => {
      const url = new URL(request.url)
      seen.push({
        method: request.method,
        path: url.pathname,
        body: new Uint8Array(await request.clone().arrayBuffer()),
        authorization: request.headers.get('authorization')
      })
      if (url.pathname === '/v1/imports' && request.method === 'POST') {
        return jsonResponse(
          createBody ?? {
            formatVersion: 1,
            created: createdStatus === 'pending',
            uploadPath: `/v1/imports/${IMPORT_ID}/file`,
            import: importView(createdStatus)
          },
          createStatus
        )
      }
      if (
        url.pathname === `/v1/imports/${IMPORT_ID}/file` &&
        request.method === 'PUT'
      ) {
        return jsonResponse({
          formatVersion: 1,
          import: importView('pending', {
            receivedAt: '2026-11-17T10:00:01.000Z'
          })
        })
      }
      return jsonResponse(
        { code: 'not_found', message: 'No.', retryable: false },
        404
      )
    }
  }
}

function createInput(seen: Seen[]) {
  const first = seen[0]
  if (first === undefined) throw new Error('no request')
  return z
    .record(z.string(), z.unknown())
    .parse(JSON.parse(new TextDecoder().decode(first.body)))
}

describe('vitamine import <path>', () => {
  it('describes a text file with create_import, uploads it with the key, and prints the import as JSON', async () => {
    const file = written('hands.txt', `${POKERSTARS_HAND}\n`)
    const key = newApiKey()
    const fake = server()

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: key },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(0)
    expect(
      fake.seen.map((request) => `${request.method} ${request.path}`)
    ).toEqual(['POST /v1/imports', `PUT /v1/imports/${IMPORT_ID}/file`])
    expect(createInput(fake.seen)).toEqual({
      fileName: 'hands.txt',
      sizeBytes: Buffer.byteLength(`${POKERSTARS_HAND}\n`),
      sha256: sha256(`${POKERSTARS_HAND}\n`),
      site: 'pokerstars'
    })
    expect(new TextDecoder().decode(fake.seen[1]?.body)).toBe(
      `${POKERSTARS_HAND}\n`
    )
    expect(fake.seen[1]?.authorization).toBe(`Bearer ${key}`)
    const printed = uploadImportOutputSchema
      .extend({ uploaded: z.boolean(), leftOut: z.number() })
      .parse(JSON.parse(result.stdout))
    expect(printed).toMatchObject({
      formatVersion: 1,
      uploaded: true,
      leftOut: 0,
      import: { status: 'pending' }
    })
    expect(`${result.stdout}${result.stderr}`).not.toContain('secret_seat_name')
  })

  it('uploads nothing when the file has arrived before', async () => {
    const file = written('again.txt', `${POKERSTARS_HAND}\n`)
    const fake = server('completed')

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(0)
    expect(fake.seen.map((request) => request.method)).toEqual(['POST'])
    expect(JSON.parse(result.stdout)).toMatchObject({
      uploaded: false,
      import: { status: 'completed' }
    })
  })

  it('prints a short summary at a terminal', async () => {
    const file = written('terminal.txt', `${POKERSTARS_HAND}\n`)

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: server().fetch,
      stdoutTTY: true
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout.split('\n')).toEqual([
      `Import ${IMPORT_ID}: pending (uploaded now)`,
      'File: hands.txt (10 bytes)',
      'Hands: counted when the reading of the file ends',
      `Next: vitamine import get --import-id ${IMPORT_ID}`,
      ''
    ])
  })

  it('prints the counts of a file it already holds once a parse has ended', async () => {
    const file = written('held.txt', `${POKERSTARS_HAND}\n`)

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: server('completed', 200, {
        formatVersion: 1,
        created: false,
        uploadPath: `/v1/imports/${IMPORT_ID}/file`,
        import: importView('completed', {
          hands: {
            found: 5,
            stored: 3,
            repeated: 1,
            rejected: 0,
            unreadable: 1,
            toAnalyze: 3,
            analyzed: 3
          }
        })
      }).fetch,
      stdoutTTY: true
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout.split('\n')).toEqual([
      `Import ${IMPORT_ID}: completed`,
      'File: hands.txt (10 bytes)',
      'Hands: 5 found, 3 stored, 1 repeated, 0 rejected, 1 unreadable',
      'Analysed: 3 of 3 hands',
      `Next: vitamine import get --import-id ${IMPORT_ID}`,
      ''
    ])
  })

  it('uploads the file for an import whose file never arrived, whatever its status says, and nothing for one whose file arrived and waits', async () => {
    const file = written('pending.txt', `${POKERSTARS_HAND}\n`)
    const neverArrived = server('pending', 200, {
      formatVersion: 1,
      created: false,
      uploadPath: `/v1/imports/${IMPORT_ID}/file`,
      import: importView('pending')
    })
    const arrived = server('pending', 200, {
      formatVersion: 1,
      created: false,
      uploadPath: `/v1/imports/${IMPORT_ID}/file`,
      import: importView('pending', {
        receivedAt: '2026-11-17T10:00:01.000Z'
      })
    })

    const laterServer = server('a_later_status', 200, {
      formatVersion: 1,
      created: false,
      uploadPath: `/v1/imports/${IMPORT_ID}/file`,
      import: importView('a_later_status', { receivedAt: null })
    })

    for (const fake of [neverArrived, arrived, laterServer]) {
      const result = await runVitamine(['import', file], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: fake.fetch
      })
      expect(result.exitCode).toBe(0)
    }

    expect(neverArrived.seen.map((request) => request.method)).toEqual([
      'POST',
      'PUT'
    ])
    expect(arrived.seen.map((request) => request.method)).toEqual(['POST'])
    expect(laterServer.seen.map((request) => request.method)).toEqual([
      'POST',
      'PUT'
    ])
  })

  it('prints the counts of a file still being processed once its reading has counted hands, and of a failed one', async () => {
    const file = written('counted.txt', `${POKERSTARS_HAND}\n`)
    const hands = {
      found: 2,
      stored: 2,
      repeated: 0,
      rejected: 0,
      unreadable: 0,
      toAnalyze: 2,
      analyzed: 1
    }
    const lines: string[][] = []
    for (const status of ['processing', 'failed']) {
      const result = await runVitamine(['import', file], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: server(status, 200, {
          formatVersion: 1,
          created: false,
          uploadPath: `/v1/imports/${IMPORT_ID}/file`,
          import: importView(status, {
            receivedAt: '2026-11-17T10:00:01.000Z',
            hands
          })
        }).fetch,
        stdoutTTY: true
      })
      lines.push(result.stdout.split('\n').slice(2, 4))
    }

    expect(lines).toEqual([
      [
        'Hands: 2 found, 2 stored, 0 repeated, 0 rejected, 0 unreadable',
        'Analysed: 1 of 2 hands'
      ],
      [
        'Hands: 2 found, 2 stored, 0 repeated, 0 rejected, 0 unreadable',
        'Analysed: 1 of 2 hands'
      ]
    ])
  })

  it('prints no count line for a status it does not know, from a later version of the service', async () => {
    const file = written('older.txt', `${POKERSTARS_HAND}\n`)
    const printed: string[] = []
    for (const status of ['a_later_status', 'another_status']) {
      const result = await runVitamine(['import', file], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: server(status).fetch,
        stdoutTTY: true
      })
      printed.push(...result.stdout.split('\n'))
    }

    expect(printed.filter((line) => line.startsWith('Hands:'))).toEqual([])
  })

  it('prints the zero counts of a completed file, and a wait line while a file is processed before its reading has counted a hand', async () => {
    const file = written('zero.txt', `${POKERSTARS_HAND}\n`)
    const handsLines: string[][] = []
    for (const status of ['completed', 'processing']) {
      const result = await runVitamine(['import', file], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: server(status).fetch,
        stdoutTTY: true
      })
      handsLines.push(
        result.stdout.split('\n').filter((line) => line.startsWith('Hands:'))
      )
    }

    expect(handsLines).toEqual([
      ['Hands: 0 found, 0 stored, 0 repeated, 0 rejected, 0 unreadable'],
      ['Hands: counted when the reading of the file ends']
    ])
  })

  it('prints no count line for a file it already holds that failed before any reading ended', async () => {
    const file = written('broken.txt', `${POKERSTARS_HAND}\n`)

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: server('failed', 200, {
        formatVersion: 1,
        created: false,
        uploadPath: `/v1/imports/${IMPORT_ID}/file`,
        import: importView('failed', {
          failure: { code: 'zip_bad_data', text: 'The zip file is damaged.' }
        })
      }).fetch,
      stdoutTTY: true
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout.split('\n')).toEqual([
      `Import ${IMPORT_ID}: failed`,
      'File: hands.txt (10 bytes)',
      'Failure: The zip file is damaged.',
      `Next: vitamine import get --import-id ${IMPORT_ID}`,
      ''
    ])
  })

  it('follows a symbolic link the player names, to a file or to a folder', async () => {
    const target = written('linked-target.txt', `${POKERSTARS_HAND}\n`)
    const fileLink = path.join(folder, 'file-link.txt')
    symlinkSync(target, fileLink)
    const hands = path.join(folder, 'linked-session')
    mkdirSync(hands, { recursive: true })
    writeFileSync(path.join(hands, 'day-1.txt'), `${POKERSTARS_HAND}\n`)
    const folderLink = path.join(folder, 'folder-link')
    symlinkSync(hands, folderLink)

    const toFile = server()
    const fileResult = await runVitamine(['import', fileLink], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: toFile.fetch
    })
    const toFolder = server()
    const folderResult = await runVitamine(['import', folderLink], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: toFolder.fetch
    })

    expect(fileResult.exitCode).toBe(0)
    expect(createInput(toFile.seen)).toMatchObject({
      fileName: 'file-link.txt',
      site: 'pokerstars'
    })
    expect(folderResult.exitCode).toBe(0)
    expect(createInput(toFolder.seen)).toMatchObject({
      fileName: 'folder-link.zip',
      site: 'pokerstars'
    })
  })

  it('names the site of another format, uploads nothing, and exits with the code of format_not_supported', async () => {
    const file = written('wina.txt', WINAMAX_HAND)
    const refusal = {
      code: 'format_not_supported',
      message:
        'We read hand histories of PokerStars and GGPoker only, so this file was not imported.',
      retryable: false
    }
    const fake = server('pending', 422, refusal)

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(7)
    expect(createInput(fake.seen)).toMatchObject({ site: 'winamax' })
    expect(fake.seen).toHaveLength(1)
    expect(publicErrorSchema.parse(JSON.parse(result.stderr)).code).toBe(
      'format_not_supported'
    )
  })

  it('reads the first member of a zip file to find the site', async () => {
    const zip = packZip([
      { name: 'one.txt', content: new TextEncoder().encode(GGPOKER_HAND) }
    ])
    const file = written('hands.zip', zip)
    const fake = server('pending', 422, {
      code: 'format_not_supported',
      message: 'No.',
      retryable: false
    })

    await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(createInput(fake.seen)).toMatchObject({
      fileName: 'hands.zip',
      sizeBytes: zip.byteLength,
      sha256: sha256(zip),
      site: 'ggpoker'
    })
  })

  it('finds the site of a folder past a note that sorts first, and packs files larger in all than the upload limit when the zip fits', async () => {
    const hands = path.join(folder, 'with-note')
    mkdirSync(hands, { recursive: true })
    writeFileSync(path.join(hands, '0-notes.txt'), 'My session notes.\n')
    writeFileSync(path.join(hands, 'b-hands.txt'), `${POKERSTARS_HAND}\n`)
    const blank = path.join(hands, 'c-blank.txt')
    writeFileSync(blank, '')
    truncateSync(blank, IMPORT_UPLOAD_LIMIT_BYTES + 1)
    const fake = server()

    const result = await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(0)
    expect(createInput(fake.seen)).toMatchObject({ site: 'pokerstars' })
    expect(Number(createInput(fake.seen).sizeBytes)).toBeLessThan(
      IMPORT_UPLOAD_LIMIT_BYTES
    )
    expect(
      zipMembers(fake.seen[1]?.body ?? new Uint8Array()).map(
        (member) => member.name
      )
    ).toEqual(['b-hands.txt'])
    expect(JSON.parse(result.stdout)).toMatchObject({ leftOut: 2 })
  })

  it('packs only the hand histories of the site it found, and leaves out other sites, notes and links', async () => {
    const hands = path.join(folder, 'mixed-sites')
    mkdirSync(hands, { recursive: true })
    writeFileSync(path.join(hands, 'a-hands.txt'), `${POKERSTARS_HAND}\n`)
    writeFileSync(path.join(hands, 'b-gg.txt'), GGPOKER_HAND)
    writeFileSync(path.join(hands, 'c-photo.txt'), 'not a hand')
    const outside = written('outside-hands.txt', `${POKERSTARS_HAND}\n`)
    symlinkSync(outside, path.join(hands, 'd-link.txt'))
    const fake = server()

    const result = await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch,
      stdoutTTY: true
    })

    expect(result.exitCode).toBe(0)
    expect(
      zipMembers(fake.seen[1]?.body ?? new Uint8Array()).map(
        (member) => member.name
      )
    ).toEqual(['a-hands.txt'])
    expect(result.stderr).toContain(
      'Left out 2 files of the folder that are not hand histories of the same site.'
    )
  })

  it('gives the count of files left out in JSON, and keeps standard error to the JSON error', async () => {
    const hands = path.join(folder, 'json-folder')
    mkdirSync(hands, { recursive: true })
    writeFileSync(path.join(hands, 'a-hands.txt'), `${POKERSTARS_HAND}\n`)
    writeFileSync(path.join(hands, 'b-notes.txt'), 'notes')
    const refused = server('pending', 429, {
      code: 'limit_reached',
      message: 'Too many calls.',
      retryable: true
    })

    const ok = await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: server().fetch
    })
    const failed = await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: refused.fetch
    })

    expect(ok.exitCode).toBe(0)
    expect(JSON.parse(ok.stdout)).toMatchObject({ leftOut: 1, uploaded: true })
    expect(ok.stderr).not.toContain('Left out')
    expect(failed.exitCode).not.toBe(0)
    expect(publicErrorSchema.parse(JSON.parse(failed.stderr)).code).toBe(
      'limit_reached'
    )
  })

  it('takes the site it reads over another site that sorts first, and leaves out a large file that is no hand history', async () => {
    const hands = path.join(folder, 'other-site-first')
    mkdirSync(hands, { recursive: true })
    writeFileSync(path.join(hands, 'a-wina.txt'), WINAMAX_HAND)
    writeFileSync(path.join(hands, 'b-hands.txt'), `${POKERSTARS_HAND}\n`)
    writeFileSync(path.join(hands, 'c-hands.txt'), `${POKERSTARS_HAND}\n`)
    const large = path.join(hands, 'd-video.txt')
    writeFileSync(large, '')
    truncateSync(large, MAX_MEMBER_BYTES + 1)
    const fake = server()

    const result = await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(0)
    expect(createInput(fake.seen)).toMatchObject({ site: 'pokerstars' })
    expect(
      zipMembers(fake.seen[1]?.body ?? new Uint8Array()).map(
        (member) => member.name
      )
    ).toEqual(['b-hands.txt', 'c-hands.txt'])
    expect(JSON.parse(result.stdout)).toMatchObject({ leftOut: 2 })
  })

  it('packs a folder of GGPoker files as one GGPoker import, and leaves out the PokerStars files that sort after them', async () => {
    const hands = path.join(folder, 'gg-session')
    mkdirSync(hands, { recursive: true })
    writeFileSync(path.join(hands, 'a-gg.txt'), GGPOKER_HAND)
    writeFileSync(path.join(hands, 'b-gg.txt'), GGPOKER_HAND)
    writeFileSync(path.join(hands, 'c-hands.txt'), `${POKERSTARS_HAND}\n`)
    const fake = server()

    const result = await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(0)
    expect(createInput(fake.seen)).toMatchObject({
      fileName: 'gg-session.zip',
      site: 'ggpoker'
    })
    expect(
      zipMembers(fake.seen[1]?.body ?? new Uint8Array()).map(
        (member) => member.name
      )
    ).toEqual(['a-gg.txt', 'b-gg.txt'])
    expect(JSON.parse(result.stdout)).toMatchObject({ leftOut: 1 })
  })

  it('exits with the code of the error the server gives for a refused upload', async () => {
    const file = written('refused-upload.txt', `${POKERSTARS_HAND}\n`)
    const fake = server()

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: async (request) =>
        request.method === 'PUT'
          ? jsonResponse(
              {
                code: 'conflict',
                message: 'The file of this import has arrived before.',
                retryable: false
              },
              409
            )
          : fake.fetch(request)
    })

    expect(result.exitCode).toBe(PUBLIC_ERRORS.conflict.exitCode)
    expect(publicErrorSchema.parse(JSON.parse(result.stderr)).code).toBe(
      'conflict'
    )
  })

  it.each([
    ['id', { id: undefined }, '"import.id"'],
    ['id of another type', { id: 7 }, '"import.id"'],
    ['time of arrival', { receivedAt: undefined }, '"import.receivedAt"'],
    ['time of another type', { receivedAt: false }, '"import.receivedAt"'],
    ['time, but an empty text,', { receivedAt: '' }, '"import.receivedAt"'],
    ['time, but a word,', { receivedAt: 'later' }, '"import.receivedAt"'],
    [
      'id and no time of arrival',
      { id: undefined, receivedAt: undefined },
      '"import.id" and "import.receivedAt"'
    ],
    ['import at all', undefined, '"import"']
  ])(
    'sends no file when the create_import answer has no %s that it can read, and names the field',
    async (_label, change, field) => {
      const file = written('odd-create.txt', `${POKERSTARS_HAND}\n`)
      const fake = server('pending', 200, {
        formatVersion: 1,
        ...(change === undefined
          ? {}
          : { import: { ...importView('pending'), ...change } })
      })

      const result = await runVitamine(['import', file], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: fake.fetch
      })

      expect(result.exitCode).toBe(1)
      expect(result.stdout).toBe('')
      expect(JSON.parse(result.stderr)).toEqual({
        code: 'internal',
        message: `vitamine cannot read ${field} in the API answer, so it did not send the file.`,
        hint: 'Check that VITAMINE_API_URL names the Vitamine API, and that vitamine is up to date.',
        retryable: false
      })
      expect(fake.seen.map((request) => request.method)).toEqual(['POST'])
    }
  )

  it.each([
    ['lacks the id', { import: { id: undefined } }],
    ['holds an id of another type', { import: { id: 7 } }],
    ['holds no import', {}]
  ])('refuses an upload answer that %s', async (_label, answer) => {
    const file = written('odd-upload.txt', `${POKERSTARS_HAND}\n`)
    const fake = server()

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: (request) =>
        request.method === 'PUT' ? jsonResponse(answer) : fake.fetch(request)
    })

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe('')
    expect(JSON.parse(result.stderr)).toEqual({
      code: 'internal',
      message:
        'vitamine sent the file, but cannot read "import.id" in the answer.',
      hint: 'Check that VITAMINE_API_URL names the Vitamine API, and that vitamine is up to date. Then start the same vitamine import again: it sends the file only when it has not arrived.',
      retryable: true
    })
  })

  it('names the address alone when the upload fails with a page that is no answer of the API', async () => {
    const file = written('bad-gateway.txt', `${POKERSTARS_HAND}\n`)
    const fake = server()

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: (request) =>
        request.method === 'PUT'
          ? new Response('<html></html>', { status: 502 })
          : fake.fetch(request)
    })

    expect(result.exitCode).toBe(1)
    expect(JSON.parse(result.stderr)).toMatchObject({
      message:
        'The upload answered with status 502 in a form vitamine does not understand.',
      hint: 'Check that VITAMINE_API_URL names the Vitamine API.'
    })
  })

  it('prints an added field of the import as JSON, with no line on the form', async () => {
    const file = written('added-field.txt', `${POKERSTARS_HAND}\n`)
    const fake = server()

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: (request) =>
        request.method === 'PUT'
          ? jsonResponse({
              formatVersion: 1,
              import: { ...importView('processing'), later: 7 }
            })
          : fake.fetch(request)
    })

    expect(result.exitCode).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ import: { later: 7 } })
    expect(result.stderr).toBe('')
  })

  it.each([
    ['in a pipe', {}, undefined],
    ['at a terminal', { stdoutTTY: true }, 2]
  ])(
    'sends the file and prints the upload answer as JSON with one line when that answer lacks a field it does not use, %s',
    async (_label, format, indent) => {
      const file = written('short-upload.txt', `${POKERSTARS_HAND}\n`)
      const short = { id: IMPORT_ID, status: 'pending', later: [{ a: 1 }] }
      const fake = server('pending', 200, {
        import: { ...short, receivedAt: null }
      })
      let puts = 0

      const result = await runVitamine(['import', file], {
        ...format,
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: (request) => {
          if (request.method !== 'PUT') return fake.fetch(request)
          puts += 1
          return jsonResponse({ import: short, more: 1 })
        }
      })

      expect(puts).toBe(1)
      expect(result.exitCode).toBe(0)
      expect(result.stdout).toBe(
        `${JSON.stringify({ import: short, more: 1, uploaded: true, leftOut: 0 }, null, indent)}\n`
      )
      expect(result.stderr).toBe(UNKNOWN_FORM_LINE)
    }
  )

  it('prints the create_import answer as JSON with one line for a file that arrived before, and sends nothing more', async () => {
    const file = written('short-again.txt', `${POKERSTARS_HAND}\n`)
    const answer = {
      import: { id: IMPORT_ID, receivedAt: '2026-11-17T10:00:01.000Z' },
      formatVersion: 1
    }
    const fake = server('completed', 200, answer)

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(0)
    expect(fake.seen.map((request) => request.method)).toEqual(['POST'])
    expect(JSON.parse(result.stdout)).toEqual({
      ...answer,
      uploaded: false,
      leftOut: 0
    })
    expect(result.stderr).toBe(UNKNOWN_FORM_LINE)
  })

  it('prints its summary, and no line on the form, when only the create_import answer lacks fields', async () => {
    const file = written('short-create.txt', `${POKERSTARS_HAND}\n`)
    const fake = server('pending', 200, {
      import: { id: IMPORT_ID, receivedAt: null }
    })

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch,
      stdoutTTY: true
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(
      `Import ${IMPORT_ID}: pending (uploaded now)\n`
    )
    expect(result.stderr).toBe('')
  })

  it.each([
    [
      'a folder with no hand history',
      () => {
        const papers = path.join(folder, 'private-papers')
        mkdirSync(papers, { recursive: true })
        writeFileSync(path.join(papers, 'diary.txt'), 'Dear diary\n')
        writeFileSync(path.join(papers, 'empty.txt'), '')
        return papers
      },
      'in this folder'
    ],
    [
      'a folder with only empty files',
      () => {
        const empties = path.join(folder, 'only-empty')
        mkdirSync(empties, { recursive: true })
        writeFileSync(path.join(empties, 'a.txt'), '')
        return empties
      },
      'in this folder'
    ],
    [
      'a file that is no hand history',
      () => written('diary.txt', 'Dear diary\n'),
      'in this file'
    ],
    [
      'a zip file with no hand history',
      () =>
        written(
          'papers.zip',
          packZip([
            {
              name: 'diary.txt',
              content: new TextEncoder().encode('Dear diary\n')
            }
          ])
        ),
      'in this file'
    ],
    [
      'a zip file with no file in it',
      () => written('nothing.zip', packZip([])),
      'in this file'
    ]
  ])(
    'refuses %s before any request, with its name nowhere on the network',
    async (_label, target, place) => {
      const fake = server()

      const result = await runVitamine(['import', target()], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: fake.fetch
      })

      expect(result.requests).toEqual([])
      expect(result.exitCode).toBe(PUBLIC_ERRORS.format_not_supported.exitCode)
      expect(JSON.parse(result.stderr)).toEqual({
        code: 'format_not_supported',
        message: `vitamine recognises no hand history ${place}. vitamine sent nothing.`,
        hint: 'Give hand histories of PokerStars or GGPoker, as the site saved them.',
        retryable: false
      })
      expect(result.stdout).toBe('')
    }
  )

  it('keeps the file of a site it does not read at home, even when the server would take it', async () => {
    const file = written('winamax-taken.txt', WINAMAX_HAND)
    const fake = server()

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(fake.seen.map((request) => request.method)).toEqual(['POST'])
    expect(result.exitCode).toBe(PUBLIC_ERRORS.format_not_supported.exitCode)
    expect(JSON.parse(result.stderr)).toEqual({
      code: 'format_not_supported',
      message:
        'This version of vitamine does not send the files of Winamax, so the file was not sent.',
      hint: 'Give hand histories of PokerStars or GGPoker, or update vitamine.',
      retryable: false
    })
  })

  it('refuses a path that is neither a file nor a folder', async () => {
    const fake = server()

    const result = await runVitamine(['import', '/dev/null'], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(2)
    expect(fake.seen).toHaveLength(0)
    expect(result.stderr).toContain('is not a plain file or a folder')
  })

  it.skipIf(IS_ROOT).each([
    ['a file', path.join('day', 'locked.txt')],
    ['a subfolder', 'locked']
  ])(
    'names %s of the folder that it cannot read, not the folder',
    async (what, name) => {
      const hands = path.join(folder, `unreadable ${what}`)
      const locked = path.join(hands, name)
      mkdirSync(path.dirname(locked), { recursive: true })
      writeFileSync(path.join(hands, 'a.txt'), `${POKERSTARS_HAND}\n`)
      if (what === 'a file') writeFileSync(locked, `${POKERSTARS_HAND}\n`)
      else mkdirSync(locked)
      chmodSync(locked, 0o000)
      onTestFinished(() => chmodSync(locked, 0o700))
      const fake = server()

      const result = await runVitamine(['import', hands], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: fake.fetch
      })

      expect(result.exitCode).toBe(2)
      expect(JSON.parse(result.stderr)).toEqual({
        code: 'invalid_input',
        message: `vitamine cannot read ${locked} (EACCES).`,
        hint: 'Make it and the folders around it readable, or move it out of the folder. Then start the same vitamine import again.',
        retryable: false
      })
      expect(fake.seen).toEqual([])
      expect(opens.open).toBe(0)
    }
  )

  it.skipIf(IS_ROOT)(
    'names the folder when it cannot list the folder itself',
    async () => {
      const locked = path.join(folder, 'locked-folder')
      mkdirSync(locked)
      chmodSync(locked, 0o000)
      onTestFinished(() => chmodSync(locked, 0o700))

      const result = await runVitamine(['import', locked], {
        env: { VITAMINE_API_KEY: newApiKey() }
      })

      expect(result.exitCode).toBe(2)
      expect(JSON.parse(result.stderr)).toMatchObject({
        message: `vitamine cannot read ${locked} (EACCES).`,
        hint: 'Give the path of a hand-history file, a zip file or a folder.'
      })
    }
  )

  it.skipIf(IS_ROOT)(
    'names the file of a folder that turns unreadable between the two reads',
    async () => {
      const hands = path.join(folder, 'locked-later')
      mkdirSync(hands)
      const file = path.join(realpathSync(hands), 'a.txt')
      writeFileSync(file, `${POKERSTARS_HAND}\n`)
      opens.before = (opened, count) => {
        if (opened === file && count === 2) chmodSync(file, 0o000)
      }

      const result = await runVitamine(['import', hands], {
        env: { VITAMINE_API_KEY: newApiKey() }
      })

      expect(JSON.parse(result.stderr)).toMatchObject({
        message: `vitamine cannot read ${path.join(hands, 'a.txt')} (EACCES).`
      })
      expect(result.requests).toEqual([])
    }
  )

  it('names the file of a folder that is too large', async () => {
    const hands = path.join(folder, 'one-large')
    mkdirSync(path.join(hands, 'day'), { recursive: true })
    writeFileSync(path.join(hands, 'a.txt'), `${POKERSTARS_HAND}\n`)
    writeFileSync(
      path.join(hands, 'day', 'big.txt'),
      `${POKERSTARS_HAND}\n`.repeat(2)
    )
    const size = `${POKERSTARS_HAND}\n`.length

    const result = await loadLocalFile(hands, { file: size, folder: size * 9 })

    expect(result).toMatchObject({ ok: false })
    if (result.ok) return
    expect(result.error.message).toMatch(/^day\/big\.txt in the folder holds/)
  })

  it.skipIf(IS_ROOT)(
    'writes the way to an unreadable file as the player wrote the folder',
    async () => {
      const real = path.join(folder, 'real', 'inner')
      mkdirSync(path.join(real, '..', 'hands'), { recursive: true })
      mkdirSync(real)
      const locked = path.join(real, '..', 'hands', 'locked.txt')
      writeFileSync(locked, `${POKERSTARS_HAND}\n`)
      chmodSync(locked, 0o000)
      onTestFinished(() => chmodSync(locked, 0o700))
      symlinkSync(real, path.join(folder, 'way'))
      const typed = `${folder}/way/../hands`

      for (const given of [typed, `${typed}/`]) {
        const result = await loadLocalFile(given)

        expect(result).toMatchObject({
          ok: false,
          error: {
            message: `vitamine cannot read ${typed}/locked.txt (EACCES).`
          }
        })
      }
    }
  )

  it('names the file that has the form of a zip file in a folder', async () => {
    const hands = path.join(folder, 'notes-beside')
    mkdirSync(path.join(hands, 'day'), { recursive: true })
    writeFileSync(path.join(hands, 'a.txt'), `${POKERSTARS_HAND}\n`)
    writeFileSync(
      path.join(hands, 'day', 'notes.docx'),
      packZip([{ name: 'word.xml', content: new Uint8Array([1]) }])
    )
    const fake = server()

    const result = await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(2)
    expect(JSON.parse(result.stderr)).toMatchObject({
      message:
        'day/notes.docx in the folder has the form of a zip file, and vitamine sends only text files from a folder.',
      hint: 'Move it out of the folder. If it holds hands, import it on its own with vitamine import <file>.'
    })
    expect(fake.seen).toEqual([])
  })

  it('refuses an empty folder and sends nothing', async () => {
    const empty = path.join(folder, 'empty-folder')
    mkdirSync(empty, { recursive: true })
    const fake = server()

    const result = await runVitamine(['import', empty], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(2)
    expect(fake.seen).toHaveLength(0)
    expect(result.stderr).toContain('The folder holds no file.')
  })

  it('names the upload without control characters and within 255 characters', async () => {
    const control = path.join(folder, 'tab\u0001name')
    mkdirSync(control, { recursive: true })
    writeFileSync(path.join(control, 'h.txt'), `${POKERSTARS_HAND}\n`)
    const long = path.join(folder, 'n'.repeat(254))
    mkdirSync(long, { recursive: true })
    writeFileSync(path.join(long, 'h.txt'), `${POKERSTARS_HAND}\n`)
    const first = server()
    const second = server()

    await runVitamine(['import', control], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: first.fetch
    })
    await runVitamine(['import', long], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: second.fetch
    })

    expect(createInput(first.seen).fileName).toBe('tab_name.zip')
    expect(createInput(second.seen).fileName).toBe(`${'n'.repeat(254)}.`)
    expect(String(createInput(second.seen).fileName)).toHaveLength(255)
  })

  it('looks past twenty metadata members of a zip file to find the site', async () => {
    const zip = packZip([
      ...Array.from({ length: 20 }, (_unused, index) => ({
        name: `__MACOSX/._${index}.txt`,
        content: new Uint8Array([0, 5, 22, 7, index])
      })),
      {
        name: 'hands.txt',
        content: new TextEncoder().encode(`${POKERSTARS_HAND}\n`)
      }
    ])
    const file = written('many-meta.zip', zip)
    const fake = server()

    await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(createInput(fake.seen)).toMatchObject({ site: 'pokerstars' })
  })

  it('looks past metadata members of a zip file to find the site', async () => {
    const zip = packZip([
      { name: '__MACOSX/._one.txt', content: new Uint8Array([0, 5, 22, 7, 1]) },
      { name: 'README.txt', content: new TextEncoder().encode('My hands.\n') },
      { name: 'one.txt', content: new TextEncoder().encode(GGPOKER_HAND) }
    ])
    const file = written('mac.zip', zip)
    const fake = server('pending', 422, {
      code: 'format_not_supported',
      message: 'No.',
      retryable: false
    })

    await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(createInput(fake.seen)).toMatchObject({ site: 'ggpoker' })
  })

  it('packs a folder of text files into one zip file, named after the folder', async () => {
    const hands = path.join(folder, 'session')
    mkdirSync(path.join(hands, 'day-2'), { recursive: true })
    writeFileSync(path.join(hands, 'day-1.txt'), `${POKERSTARS_HAND}\n`)
    writeFileSync(
      path.join(hands, 'day-2', 'table.txt'),
      `${POKERSTARS_HAND}\n`
    )
    writeFileSync(path.join(hands, '.hidden'), 'not sent')
    const fake = server()

    const result = await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(result.exitCode).toBe(0)
    expect(createInput(fake.seen)).toMatchObject({
      fileName: 'session.zip',
      site: 'pokerstars'
    })
    const uploaded = fake.seen[1]?.body ?? new Uint8Array()
    const members = zipMembers(uploaded)
    expect(members.map((member) => member.name)).toEqual([
      'day-1.txt',
      'day-2/table.txt'
    ])
    expect(new TextDecoder().decode(members[1]?.read())).toBe(
      `${POKERSTARS_HAND}\n`
    )
    expect(createInput(fake.seen)).toMatchObject({ sha256: sha256(uploaded) })
  })

  it.each([
    ['a missing path', () => path.join(folder, 'missing.txt'), 2],
    ['an empty file', () => written('empty.txt', ''), 2],
    [
      'a folder that holds a zip file',
      () => {
        const mixed = path.join(folder, 'mixed')
        mkdirSync(mixed, { recursive: true })
        writeFileSync(
          path.join(mixed, 'a.zip'),
          packZip([{ name: 'x.txt', content: new Uint8Array([1]) }])
        )
        return mixed
      },
      2
    ],
    [
      'a folder with a hand file larger than 512 MiB',
      () => {
        const huge = path.join(folder, 'huge-member')
        mkdirSync(huge, { recursive: true })
        writeFileSync(path.join(huge, 'a.txt'), `${POKERSTARS_HAND}\n`)
        truncateSync(path.join(huge, 'a.txt'), MAX_MEMBER_BYTES + 1)
        return huge
      },
      6
    ],
    [
      'a folder whose files hold more than 1 GiB in all',
      () => {
        const wide = path.join(folder, 'wide')
        mkdirSync(wide, { recursive: true })
        for (const name of ['a.txt', 'b.txt', 'c.txt']) {
          writeFileSync(path.join(wide, name), `${POKERSTARS_HAND}\n`)
          truncateSync(path.join(wide, name), 400 * 1024 * 1024)
        }
        return wide
      },
      6
    ],
    [
      'a file over the upload limit',
      () => {
        const big = written('big.txt', '')
        truncateSync(big, IMPORT_UPLOAD_LIMIT_BYTES + 1)
        return big
      },
      6
    ],
    [
      'a zip file that cannot be read',
      () =>
        written(
          'broken.zip',
          new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])
        ),
      2
    ]
  ])(
    'refuses %s on this computer and sends nothing',
    async (_label, target, exitCode) => {
      const fake = server()

      const result = await runVitamine(['import', target()], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: fake.fetch
      })

      expect(result.exitCode).toBe(exitCode)
      expect(fake.seen).toEqual([])
    }
  )

  it('sends the upload to the host of VITAMINE_API_URL when its path starts with two slashes', async () => {
    const file = written('doubled.txt', `${POKERSTARS_HAND}\n`)
    const fake = server()
    const hosts: string[] = []

    const result = await runVitamine(['import', file], {
      env: {
        VITAMINE_API_KEY: newApiKey(),
        VITAMINE_API_URL: 'http://127.0.0.1:3999//other-host.example'
      },
      fetch: async (request) => {
        const url = new URL(request.url)
        hosts.push(`${request.method} ${url.host} ${url.pathname}`)
        return fake.fetch(
          new Request(
            new URL(
              url.pathname.replace(/^\/\/other-host\.example/, ''),
              url.origin
            ),
            request
          )
        )
      }
    })

    expect(result.exitCode).toBe(0)
    expect(hosts).toEqual([
      'POST 127.0.0.1:3999 //other-host.example/v1/imports',
      `PUT 127.0.0.1:3999 //other-host.example/v1/imports/${IMPORT_ID}/file`
    ])
  })

  it('keeps the path prefix of VITAMINE_API_URL for the upload', async () => {
    const file = written('prefixed.txt', `${POKERSTARS_HAND}\n`)
    const fake = server()

    const result = await runVitamine(['import', file], {
      env: {
        VITAMINE_API_KEY: newApiKey(),
        VITAMINE_API_URL: 'http://127.0.0.1:3999/base/'
      },
      fetch: async (request) => {
        const url = new URL(request.url)
        const unprefixed = new Request(
          new URL(url.pathname.replace(/^\/base/, ''), url.origin),
          request
        )
        const answer = await fake.fetch(unprefixed)
        fake.seen[fake.seen.length - 1] = {
          ...(fake.seen.at(-1) ?? {
            body: new Uint8Array(),
            authorization: null,
            method: ''
          }),
          path: url.pathname
        }
        return answer
      }
    })

    expect(result.exitCode).toBe(0)
    expect(fake.seen.map((request) => request.path)).toEqual([
      '/base/v1/imports',
      `/base/v1/imports/${IMPORT_ID}/file`
    ])
  })

  it('sends the file to its own API address, whatever upload path the answer names', async () => {
    const file = written('elsewhere.txt', `${POKERSTARS_HAND}\n`)
    const fake = server('pending', 200, {
      formatVersion: 1,
      created: true,
      uploadPath: '//elsewhere.example/steal',
      import: importView('pending')
    })
    const hosts: string[] = []

    await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: (request) => {
        hosts.push(new URL(request.url).host)
        return fake.fetch(request)
      }
    })

    expect(hosts).toEqual(['vitaminepoker.com', 'vitaminepoker.com'])
    expect(fake.seen.map((request) => request.path)).toEqual([
      '/v1/imports',
      `/v1/imports/${IMPORT_ID}/file`
    ])
  })

  it.each([
    '../account',
    '..%2faccount',
    `${IMPORT_ID}/../../other`,
    `${IMPORT_ID}?x=1`,
    IMPORT_ID.toUpperCase(),
    '',
    '7; rm x'
  ])(
    'sends no file and names no next command for an answer whose import id is "%s"',
    async (id) => {
      const file = written('crafted.txt', `${POKERSTARS_HAND}\n`)
      for (const receivedAt of [null, '2026-11-17T10:00:01.000Z']) {
        const fake = server('pending', 200, {
          formatVersion: 1,
          created: true,
          uploadPath: `/v1/imports/${IMPORT_ID}/file`,
          import: importView('pending', { id, receivedAt })
        })

        const result = await runVitamine(['import', file], {
          env: { VITAMINE_API_KEY: newApiKey() },
          fetch: fake.fetch
        })

        expect(result.exitCode).toBe(1)
        expect(result.stdout).toBe('')
        expect(JSON.parse(result.stderr)).toEqual({
          code: 'internal',
          message:
            'The API answered with an import id of the wrong form, so vitamine does not send the file.',
          hint: 'Check that VITAMINE_API_URL names the Vitamine API.',
          retryable: true
        })
        expect(fake.seen.map((request) => request.method)).toEqual(['POST'])
      }
    }
  )

  it.each(['7; rm x', '019a0000-0000-7000-8000-0000000000bb'])(
    'refuses an upload answer that names another import, %s',
    async (id) => {
      const file = written('other-import.txt', `${POKERSTARS_HAND}\n`)
      const fake = server()

      const result = await runVitamine(['import', file], {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: (request) =>
          request.method === 'PUT'
            ? jsonResponse({
                formatVersion: 1,
                import: importView('pending', { id })
              })
            : fake.fetch(request)
      })

      expect(result.exitCode).toBe(1)
      expect(result.stdout).toBe('')
      expect(JSON.parse(result.stderr)).toMatchObject({
        message:
          'The upload answered with status 200 in a form vitamine does not understand.'
      })
    }
  )

  it('does not follow a redirect with the hand file', async () => {
    const file = written('redirected.txt', `${POKERSTARS_HAND}\n`)
    const fake = server()
    let puts = 0

    const result = await runVitamine(['import', file], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: async (request) => {
        if (request.method === 'PUT') {
          puts += 1
          expect(request.redirect).toBe('manual')
          return new Response(null, {
            status: 307,
            headers: { location: 'https://elsewhere.example/upload' }
          })
        }
        return fake.fetch(request)
      }
    })

    expect(result.exitCode).toBe(1)
    expect(puts).toBe(1)
    expect(result.stderr).toContain('redirect')
  })

  it('finds the site of a folder from its first file that is not empty', async () => {
    const hands = path.join(folder, 'with-empty')
    mkdirSync(hands, { recursive: true })
    writeFileSync(path.join(hands, 'a-empty.txt'), '')
    writeFileSync(path.join(hands, 'b-hands.txt'), `${POKERSTARS_HAND}\n`)
    const fake = server()

    await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(createInput(fake.seen)).toMatchObject({ site: 'pokerstars' })
  })

  it('still gives the flags of the import tools to their own commands', async () => {
    const fake = server()

    await runVitamine(['import', 'get', '--import-id', IMPORT_ID, '--json'], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })

    expect(
      fake.seen.map((request) => `${request.method} ${request.path}`)
    ).toEqual(['POST /v1/imports/get'])
    expect(createInput(fake.seen)).toEqual({ importId: IMPORT_ID })
  })

  it.each([
    [
      'list',
      ['import', 'list'],
      { formatVersion: 1, imports: [], nextCursor: null }
    ],
    [
      'get',
      ['import', 'get', '--import-id', IMPORT_ID],
      { formatVersion: 1, import: importView('completed') }
    ]
  ])(
    'gives --format and --json to import %s, not to import itself',
    async (_label, args, answer) => {
      const options = {
        env: { VITAMINE_API_KEY: newApiKey(), NO_COLOR: '1' },
        fetch: () => jsonResponse(answer)
      }
      const table = await runVitamine([...args, '--format', 'table'], options)
      const json = await runVitamine([...args, '--json'], {
        ...options,
        stdoutTTY: true
      })
      const atTerminal = await runVitamine(args, {
        ...options,
        stdoutTTY: true
      })

      expect(table.exitCode).toBe(0)
      expect(table.stdout).toBe(atTerminal.stdout)
      expect(table.stdout).not.toBe(json.stdout)
      expect(JSON.parse(json.stdout)).toEqual(answer)
      expect(json.stdout.trimEnd()).not.toContain('\n')
    }
  )

  it.each([
    [['import', '--json', 'list'], true],
    [['import', '--format', 'table', 'list'], false],
    [['import', '--json', 'list', '--format', 'table'], false],
    [['import', '--format', 'table', 'list', '--json'], true]
  ])(
    'reads the output flags of %j, the last ones first',
    async (argv, json) => {
      const answer = { formatVersion: 1, imports: [], nextCursor: null }
      const result = await runVitamine(argv, {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: () => jsonResponse(answer),
        stdoutTTY: json
      })

      expect(result.exitCode).toBe(0)
      if (json) expect(JSON.parse(result.stdout)).toEqual(answer)
      else expect(result.stdout).toMatch(/^Format version +1\n/)
    }
  )

  it('has one noun for the import commands: import list calls list_imports, and imports is no command', async () => {
    const list = await runVitamine(['import', 'list', '--limit', '5'], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: () => jsonResponse({}, 500)
    })
    const old = await runVitamine(['imports', 'list'], {
      env: { VITAMINE_API_KEY: newApiKey() }
    })

    expect(list.requests.map((request) => request.url)).toEqual([
      'https://vitaminepoker.com/v1/imports/list'
    ])
    expect(old.exitCode).toBe(2)
    expect(old.requests).toEqual([])
  })

  it('has no command that deletes an import, and sends nothing', async () => {
    const fake = server()

    const result = await runVitamine(
      ['import', 'delete', '--import-id', IMPORT_ID],
      {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: fake.fetch
      }
    )

    expect(result.exitCode).not.toBe(0)
    expect(fake.seen).toHaveLength(0)
    expect(result.stderr).toContain('--import-id')
  })
})

describe('a folder that changes while vitamine reads it', () => {
  const OTHER_HAND = `${POKERSTARS_HAND.replace('200000000001', '200000000002')}\n`

  function changingFolder(name: string) {
    const hands = path.join(realpathSync(folder), name)
    mkdirSync(path.join(hands, 'day'), { recursive: true })
    const file = path.join(hands, 'day', 'a.txt')
    writeFileSync(file, `${POKERSTARS_HAND}\n`)
    return { hands, file }
  }

  async function importWhile(hands: string, before: BeforeOpen) {
    opens.before = before
    const fake = server()
    const result = await runVitamine(['import', hands], {
      env: { VITAMINE_API_KEY: newApiKey() },
      fetch: fake.fetch
    })
    return { result, seen: fake.seen }
  }

  const SWAPS: Readonly<Record<string, (file: string) => void>> = {
    'a link to a file outside the folder': (file) => {
      const outside = written('outside-swap.txt', `${POKERSTARS_HAND}\n`)
      rmSync(file)
      symlinkSync(outside, file)
    },
    'no longer there': (file) => {
      rmSync(file)
    },
    'in a folder that is now a file': (file) => {
      rmSync(path.dirname(file), { recursive: true })
      writeFileSync(path.dirname(file), 'notes')
    },
    'a pipe that nobody writes to': (file) => {
      rmSync(file)
      expect(spawnSync('mkfifo', [file]).status).toBe(0)
    },
    'a folder': (file) => {
      rmSync(file)
      mkdirSync(file)
    }
  }

  it.each(
    Object.entries(SWAPS).flatMap(([what, swap]) =>
      [1, 2].map((time) => ({ what, swap, time }))
    )
  )(
    'sends nothing when a file is $what at read $time',
    async ({ what, swap, time }) => {
      const { hands, file } = changingFolder(`${what} ${time}`)

      const { result, seen } = await importWhile(hands, (opened, count) => {
        if (opened === file && count === time) swap(file)
      })

      expect(opens.times.get(file)).toBe(time)
      expect(seen).toEqual([])
      expect(result.exitCode).toBe(1)
      expect(JSON.parse(result.stderr)).toEqual({
        code: 'internal',
        message:
          'day/a.txt in the folder changed while vitamine read it. vitamine sent nothing.',
        hint: 'Start the same vitamine import again, or zip the folder and import the zip file.',
        retryable: true
      })
    }
  )

  it.each([1, 2])(
    'sends nothing when the folder of a file becomes a link to the same hands elsewhere at read %i',
    async (time) => {
      const { hands, file } = changingFolder(`linked-day-${time}`)
      const outside = path.join(folder, `outside-day-${time}`)
      mkdirSync(outside)
      writeFileSync(path.join(outside, 'a.txt'), `${POKERSTARS_HAND}\n`)

      const { result, seen } = await importWhile(hands, (opened, count) => {
        if (opened !== file || count !== time) return
        renameSync(path.dirname(file), path.join(hands, 'moved'))
        symlinkSync(outside, path.dirname(file))
      })

      expect(opens.times.get(file)).toBe(time)
      expect(seen).toEqual([])
      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain('changed while vitamine read it')
    }
  )

  it.each([1, 2])(
    'sends nothing when the folder of a file is a link only while read %i opens it',
    async (time) => {
      const { hands, file } = changingFolder(`blink-${time}`)
      const day = path.dirname(file)
      const moved = path.join(hands, 'moved')
      const outside = path.join(folder, `outside-blink-${time}`)
      mkdirSync(outside)
      writeFileSync(path.join(outside, 'a.txt'), `${POKERSTARS_HAND}\n`)
      opens.after = (opened, count) => {
        if (opened !== file || count !== time) return
        rmSync(day)
        renameSync(moved, day)
      }

      const { result, seen } = await importWhile(hands, (opened, count) => {
        if (opened !== file || count !== time) return
        renameSync(day, moved)
        symlinkSync(outside, day)
      })

      expect(opens.times.get(file)).toBe(time)
      expect(seen).toEqual([])
      expect(result.exitCode).toBe(1)
    }
  )

  it('sends nothing when a file grows past the largest size while it is read', async () => {
    const { hands, file } = changingFolder('too-large-late')
    const large = path.join(hands, 'large.txt')
    const other = path.join(hands, 'other.txt')
    const hand = `${POKERSTARS_HAND}\n`
    writeFileSync(large, hand)
    truncateSync(large, MAX_MEMBER_BYTES)
    writeFileSync(other, hand)
    truncateSync(other, MAX_MEMBER_BYTES - hand.length)
    opens.beforeReadAll = (opened) => {
      if (opened === file) appendFileSync(file, OTHER_HAND)
    }

    const { result, seen } = await importWhile(hands, () => undefined)

    expect(opens.times.get(large)).toBe(1)
    expect(seen).toEqual([])
    expect(result.exitCode).toBe(1)
  })

  it('sends nothing when a file holds other hands at the second read', async () => {
    const { hands, file } = changingFolder('other-hands')

    const { result, seen } = await importWhile(hands, (opened, count) => {
      if (opened === file && count === 2) writeFileSync(file, OTHER_HAND)
    })

    expect(seen).toEqual([])
    expect(result.exitCode).toBe(1)
  })

  it('sends nothing when a file grows past the largest size between the two reads', async () => {
    const { hands, file } = changingFolder('too-large')
    const readWhole: string[] = []
    opens.beforeReadAll = (opened) => readWhole.push(opened)

    const { result, seen } = await importWhile(hands, (opened, count) => {
      if (opened === file && count === 2) {
        truncateSync(file, MAX_MEMBER_BYTES + 1)
      }
    })

    expect(readWhole).toEqual([])
    expect(seen).toEqual([])
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('changed while vitamine read it')
  })

  it('reads a quiet folder that fills most of its largest size, and closes every file', async () => {
    const { hands } = changingFolder('nearly-full')
    const hand = `${POKERSTARS_HAND}\n`
    for (const name of ['b.txt', 'c.txt', 'd.txt'])
      writeFileSync(path.join(hands, name), hand)
    const all = 4 * hand.length

    const exact = await loadLocalFile(hands, { file: all, folder: all })
    const short = await loadLocalFile(hands, { file: all, folder: all - 1 })
    const small = await loadLocalFile(hands, {
      file: hand.length - 1,
      folder: all
    })
    opens.times.clear()
    opens.before = (opened, count) => {
      if (count === 2) appendFileSync(opened, OTHER_HAND)
    }
    const grown = await loadLocalFile(hands, {
      file: all + OTHER_HAND.length,
      folder: all
    })

    expect(exact).toMatchObject({ ok: true, file: { leftOut: 0 } })
    for (const refused of [short, small]) {
      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'payload_too_large' }
      })
    }
    expect(grown).toMatchObject({ ok: false, error: { code: 'internal' } })
    expect(opens.open).toBe(0)
  })

  it('sends nothing when the folder of a file becomes a link to a folder whose name starts the same', async () => {
    const { hands, file } = changingFolder('names-start-alike')
    const beside = path.join(`${hands}-other`, 'day')
    mkdirSync(beside, { recursive: true })
    writeFileSync(path.join(beside, 'a.txt'), `${POKERSTARS_HAND}\n`)

    const { result, seen } = await importWhile(hands, (opened, count) => {
      if (opened !== file || count !== 1) return
      renameSync(path.dirname(file), path.join(hands, 'moved'))
      symlinkSync(beside, path.dirname(file))
    })

    expect(opens.times.get(file)).toBe(1)
    expect(seen).toEqual([])
    expect(result.exitCode).toBe(1)
  })

  it('sends nothing when a file becomes a link to a hidden file beside it', async () => {
    const { hands, file } = changingFolder('hidden-beside')
    const hidden = path.join(path.dirname(file), '.hidden.txt')
    writeFileSync(hidden, `${POKERSTARS_HAND}\n`)

    const { result, seen } = await importWhile(hands, (opened, count) => {
      if (opened !== file || count !== 1) return
      rmSync(file)
      symlinkSync(hidden, file)
    })

    expect(opens.times.get(file)).toBe(1)
    expect(seen).toEqual([])
    expect(result.exitCode).toBe(1)
    expect(opens.open).toBe(0)
  })

  it('counts what each file grows by, and sends nothing once the folder passes its largest size', async () => {
    const { hands, file } = changingFolder('too-large-together')
    const second = path.join(hands, 'day', 'b.txt')
    const hand = `${POKERSTARS_HAND}\n`
    writeFileSync(second, hand)
    const large = [
      [path.join(hands, 'large-0.txt'), MAX_MEMBER_BYTES],
      [
        path.join(hands, 'large-1.txt'),
        MAX_MEMBER_BYTES - 2 * hand.length - OTHER_HAND.length
      ]
    ] as const
    for (const [name, size] of large) {
      writeFileSync(name, hand)
      truncateSync(name, size)
    }

    const { result, seen } = await importWhile(hands, (opened, count) => {
      if (count === 2) appendFileSync(opened, OTHER_HAND)
    })

    expect(Object.fromEntries(opens.times)).toEqual({
      [file]: 2,
      [second]: 2,
      ...Object.fromEntries(large.map(([name]) => [name, 1]))
    })
    expect(seen).toEqual([])
    expect(result.exitCode).toBe(1)
  })

  it('sends a file whole when hands are added to it between the two reads', async () => {
    const { hands, file } = changingFolder('growing')

    const { result, seen } = await importWhile(hands, (opened, count) => {
      if (opened === file && count === 2) appendFileSync(file, OTHER_HAND)
    })

    expect(result.exitCode).toBe(0)
    expect(
      zipMembers(seen[1]?.body ?? new Uint8Array()).map((member) =>
        new TextDecoder().decode(member.read())
      )
    ).toEqual([`${POKERSTARS_HAND}\n${OTHER_HAND}`])
  })

  it('sends a folder from a drive that lists an accent in two characters and resolves it in one', async () => {
    const { hands, file } = changingFolder('accents')
    const day = 'Août 2026'.normalize('NFD')
    const accented = path.join(hands, day, 'Café.txt'.normalize('NFD'))
    mkdirSync(path.dirname(accented))
    renameSync(file, accented)
    opens.composed = true

    const { result, seen } = await importWhile(hands, () => undefined)

    expect(result.stderr).toBe('')
    expect(result.exitCode).toBe(0)
    expect(seen).toHaveLength(2)
  })

  it('sends a folder where the system names the drive of an open file in another way', async () => {
    const { hands } = changingFolder('other-drive-number')
    opens.otherDrive = true

    const { result, seen } = await importWhile(hands, () => undefined)

    expect(result.exitCode).toBe(0)
    expect(seen).toHaveLength(2)
  })

  it('follows a link that the player names, to a file and to a folder', async () => {
    const { hands, file } = changingFolder('named')
    const links = [
      [file, path.join(folder, 'named-link.txt')],
      [hands, path.join(folder, 'named-link')]
    ] as const
    for (const [target, link] of links) {
      symlinkSync(target, link)
      const { result, seen } = await importWhile(link, () => undefined)
      expect(result.exitCode).toBe(0)
      expect(seen).toHaveLength(2)
    }
  })
})
