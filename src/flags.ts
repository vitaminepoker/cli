import { Option } from 'commander'

import type { JsonSchema } from '@repo/api-contract/client'

const RESERVED_FLAGS = new Set(['json', 'format', 'help', 'version'])

const NEGATION_PREFIX = 'no-'

const SCALAR_KINDS = ['string', 'number', 'integer', 'boolean'] as const

type ScalarKind = (typeof SCALAR_KINDS)[number]

type ItemKind = Exclude<ScalarKind, 'boolean'>

export type Flag = {
  field: string
  flag: string
  kind: ScalarKind | 'list'
  itemKind?: ItemKind
  required: boolean
  choices?: readonly unknown[]
  defaultValue?: unknown
  title?: string
  description?: string
}

export class UnsupportedFieldError extends Error {}

const STRICT_NUMBER = /^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function kebabCase(field: string) {
  return field.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
}

function scalarKind(schema: Record<string, unknown>): ScalarKind | undefined {
  const { type } = schema
  return SCALAR_KINDS.find((kind) => kind === type)
}

function textOf(value: unknown) {
  return typeof value === 'string' ? value : undefined
}

function withoutNull(schema: unknown, required: boolean): unknown {
  if (required || !isRecord(schema) || !Array.isArray(schema.anyOf))
    return schema
  const { anyOf, ...outer } = schema
  const others: unknown[] = anyOf.filter(
    (part) => !(isRecord(part) && part.type === 'null')
  )
  const [only] = others
  if (others.length !== 1 || others.length === anyOf.length || !isRecord(only))
    return schema
  return { ...only, ...outer }
}

function flagOf(
  where: string,
  field: string,
  given: unknown,
  required: boolean
): Flag {
  const schema = withoutNull(given, required)
  const unsupported = () =>
    new UnsupportedFieldError(
      `vitamine cannot build a flag for the input field ${field} of ${where}: its type is not a string, a number, a boolean, a list of values or one of a list of values.`
    )
  if (!isRecord(schema)) throw unsupported()
  const flag = kebabCase(field)
  if (flag.startsWith(NEGATION_PREFIX)) {
    throw new UnsupportedFieldError(
      `vitamine cannot build a flag for the input field ${field} of ${where}: a flag that starts with --${NEGATION_PREFIX} sets another flag to false.`
    )
  }
  if (RESERVED_FLAGS.has(flag)) {
    throw new UnsupportedFieldError(
      `vitamine cannot build a flag for the input field ${field} of ${where}: --${flag} is a flag of vitamine itself.`
    )
  }
  const common = {
    field,
    flag,
    required,
    ...('default' in schema ? { defaultValue: schema.default } : {}),
    ...(textOf(schema.title) === undefined
      ? {}
      : { title: textOf(schema.title) }),
    ...(textOf(schema.description) === undefined
      ? {}
      : { description: textOf(schema.description) })
  }
  const kind = scalarKind(schema)
  if (kind !== undefined) {
    return {
      ...common,
      kind,
      ...(Array.isArray(schema.enum) ? { choices: schema.enum } : {})
    }
  }
  if (schema.type === 'array' && isRecord(schema.items)) {
    const itemKind = scalarKind(schema.items)
    if (itemKind !== undefined && itemKind !== 'boolean') {
      return {
        ...common,
        kind: 'list',
        itemKind,
        ...(Array.isArray(schema.items.enum)
          ? { choices: schema.items.enum }
          : {})
      }
    }
  }
  throw unsupported()
}

export function flagsOf(where: string, inputSchema: JsonSchema): Flag[] {
  const properties = isRecord(inputSchema.properties)
    ? inputSchema.properties
    : {}
  const required = Array.isArray(inputSchema.required)
    ? inputSchema.required
    : []
  return Object.entries(properties).map(([field, schema]) =>
    flagOf(where, field, schema, required.includes(field))
  )
}

function valueName(flag: Flag) {
  if (flag.kind === 'list') return 'list'
  if (flag.choices !== undefined) return flag.field
  return flag.kind === 'string' ? 'text' : flag.kind
}

function helpText(flag: Flag) {
  const parts = [flag.title, flag.description]
    .filter((part) => part !== undefined && part !== '')
    .map((part) => (/[.!?]$/.test(part ?? '') ? part : `${part}.`))
  if (flag.choices !== undefined) {
    parts.push(`One of: ${flag.choices.map(String).join(', ')}.`)
  }
  if (flag.kind === 'list') parts.push('Separate values with commas.')
  if (flag.required) parts.push('Required.')
  if (flag.defaultValue !== undefined) {
    parts.push(`Default: ${JSON.stringify(flag.defaultValue)}.`)
  }
  return parts.join(' ')
}

export function optionsOf(flag: Flag): Option[] {
  if (flag.kind === 'boolean') {
    return [
      new Option(`--${flag.flag}`, helpText(flag)),
      new Option(`--no-${flag.flag}`, `Set ${flag.field} to false.`)
    ]
  }
  return [new Option(`--${flag.flag} <${valueName(flag)}>`, helpText(flag))]
}

function parseScalar(kind: ItemKind, text: string): unknown {
  if (kind === 'string') return text
  return STRICT_NUMBER.test(text) ? Number(text) : text
}

export function inputFromOptions(
  flags: readonly Flag[],
  options: Record<string, unknown>
): Record<string, unknown> {
  const input: Record<string, unknown> = {}
  for (const flag of flags) {
    const attribute = new Option(`--${flag.flag}`).attributeName()
    const value = options[attribute]
    if (value === undefined) continue
    if (flag.kind === 'boolean' || typeof value !== 'string') {
      input[flag.field] = value
    } else if (flag.kind === 'list') {
      const itemKind = flag.itemKind ?? 'string'
      input[flag.field] =
        value === ''
          ? []
          : value.split(',').map((item) => parseScalar(itemKind, item))
    } else {
      input[flag.field] = parseScalar(flag.kind, value)
    }
  }
  return input
}
