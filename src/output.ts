import { styleText } from 'node:util'

import type { JsonSchema } from '@repo/api-contract/client'

import type { Io, OutputStream } from './io.ts'
import { withoutKey, withoutKeyShapes } from './redact.ts'

export const OUTPUT_FORMAT = { json: 'json', table: 'table' } as const

export type OutputFormat = (typeof OUTPUT_FORMAT)[keyof typeof OUTPUT_FORMAT]

export const FORMAT_VALUES: readonly string[] = Object.values(OUTPUT_FORMAT)

type Style = Parameters<typeof styleText>[0]

const NOT_PRINTED = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu
const NOT_PRINTED_IN_JSON = /[\u007f-\u009f\p{Cf}\p{Zl}\p{Zp}]/gu
const LABEL_GAP = 2

export function chooseFormat(
  options: { json?: boolean | undefined; format?: OutputFormat | undefined },
  stdout: OutputStream
): OutputFormat {
  if (options.json === true) return OUTPUT_FORMAT.json
  if (options.format !== undefined) return options.format
  return stdout.isTTY ? OUTPUT_FORMAT.table : OUTPUT_FORMAT.json
}

function hasColour(stream: OutputStream, io: Pick<Io, 'env'>) {
  const noColour = io.env.NO_COLOR
  return stream.isTTY && (noColour === undefined || noColour === '')
}

export function paint(
  stream: OutputStream,
  io: Pick<Io, 'env'>,
  style: Style,
  text: string
) {
  return hasColour(stream, io)
    ? styleText(style, text, { validateStream: false })
    : text
}

export function plainText(text: string) {
  return text.replace(NOT_PRINTED, '?')
}

function escapeNotPrinted(json: string) {
  return json.replace(NOT_PRINTED_IN_JSON, (character) =>
    character
      .split('')
      .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
      .join('')
  )
}

export function jsonLine(value: unknown) {
  return escapeNotPrinted(JSON.stringify(value))
}

function indentedJson(value: unknown) {
  return escapeNotPrinted(JSON.stringify(value, null, 2))
}

type Row = [label: string, value: string]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function scalarText(value: unknown): string | undefined {
  if (value === null) return '-'
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  return undefined
}

function cellText(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    const items = value.map(scalarText)
    return items.every((item) => item !== undefined)
      ? items.join(', ')
      : undefined
  }
  return scalarText(value)
}

function propertiesOf(schema: JsonSchema | undefined) {
  const properties = schema?.properties
  return isRecord(properties)
    ? (properties as Record<string, JsonSchema>)
    : undefined
}

function tableRows(
  schema: JsonSchema | undefined,
  value: Record<string, unknown>
): Row[] | undefined {
  const properties = propertiesOf(schema) ?? {}
  const keys = [
    ...Object.keys(properties).filter((key) => Object.hasOwn(value, key)),
    ...Object.keys(value).filter((key) => !Object.hasOwn(properties, key))
  ]
  const rows: Row[] = []
  for (const key of keys) {
    const fieldSchema = Object.hasOwn(properties, key)
      ? properties[key]
      : undefined
    const field = value[key]
    if (field === undefined) continue
    if (isRecord(field)) {
      const nested = tableRows(fieldSchema, field)
      if (nested === undefined) return undefined
      rows.push(...nested)
      continue
    }
    const text = cellText(field)
    if (text === undefined) return undefined
    const title = fieldSchema?.title
    rows.push([typeof title === 'string' ? title : key, text])
  }
  return rows
}

export function renderTable(
  schema: JsonSchema,
  value: unknown,
  stream: OutputStream,
  io: Pick<Io, 'env'>
): string {
  const rows = isRecord(value) ? tableRows(schema, value) : undefined
  if (rows === undefined || rows.length === 0) {
    return `${indentedJson(value)}\n`
  }
  const width =
    Math.max(...rows.map(([label]) => plainText(label).length)) + LABEL_GAP
  return rows
    .map(([label, text]) => {
      const padded = plainText(label).padEnd(width)
      return `${paint(stream, io, 'bold', padded)}${plainText(text)}\n`
    })
    .join('')
}

const UNKNOWN_FORM =
  'This version of vitamine does not know the form of this answer: a field is missing or has changed. vitamine printed the whole answer as JSON. If VITAMINE_API_URL is set, check it. To update vitamine: npm install -g @vitaminepoker/cli'

export type Printer = {
  format: OutputFormat
  out: (text: string) => void
  err: (text: string) => void
}

export function createPrinter(
  io: Io,
  format: OutputFormat,
  key: string | undefined
): Printer {
  return {
    format,
    out: (text) => io.stdout.write(withoutKey(text, key)),
    err: (text) => io.stderr.write(withoutKeyShapes(text, key))
  }
}

export function printUnknownForm(printer: Printer, answer: unknown) {
  const json =
    printer.format === OUTPUT_FORMAT.json
      ? jsonLine(answer)
      : indentedJson(answer)
  printer.out(`${withoutKeyShapes(json, undefined)}\n`)
  printer.err(`${UNKNOWN_FORM}\n`)
}
