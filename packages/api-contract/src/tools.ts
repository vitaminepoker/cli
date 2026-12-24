import {
  isContractProcedure,
  type AnyContractRouter,
  type Route
} from '@orpc/contract'
import { z } from 'zod'

export const TOOL_VERBS = [
  'get',
  'list',
  'create',
  'update',
  'delete',
  'analyze',
  'cancel'
] as const

export const TOOL_KIND = { read: 'read', write: 'write' } as const

export type ToolKind = (typeof TOOL_KIND)[keyof typeof TOOL_KIND]

export type ToolMeta = {
  kind?: ToolKind
  idempotent?: true
  cli?: {
    noun?: string
    aliases?: string[]
    examples?: string[]
    showKeySource?: boolean
  }
}

export type ToolMethod = 'GET' | 'POST'

export type Tool = {
  path: readonly string[]
  name: string
  method: ToolMethod
  httpPath: string
  summary: string
  description: string
  meta: ToolMeta
  inputSchema: z.ZodType | undefined
  outputSchema: z.ZodType
}

type CollectedTool = {
  path: readonly string[]
  name: unknown
  method: unknown
  httpPath: unknown
  summary: unknown
  description: unknown
  meta: ToolMeta
  inputSchema: unknown
  outputSchema: unknown
}

const TOOL_NAME_PATTERN = /^[a-z][a-z0-9_]{0,63}$/
const NOUN_PATTERN = /^[a-z][a-zA-Z0-9]*$/
const FIELD_PATTERN = /^[a-z][a-zA-Z0-9]*$/
const SENTENCE_END = /[.!?](?=\s|$)/g
const MIN_DESCRIPTION_SENTENCES = 3
const TOOL_KINDS: readonly unknown[] = Object.values(TOOL_KIND)
const VERBS: readonly string[] = TOOL_VERBS

function collectTools(
  router: AnyContractRouter,
  prefix: readonly string[] = []
): CollectedTool[] {
  const tools: CollectedTool[] = []
  for (const [key, entry] of Object.entries(router)) {
    const path = [...prefix, key]
    if (isContractProcedure(entry)) {
      const { route, meta, inputSchema, outputSchema } = entry['~orpc'] as {
        route: Route
        meta: ToolMeta
        inputSchema: unknown
        outputSchema: unknown
      }
      tools.push({
        path,
        name: route.operationId,
        method: route.method,
        httpPath: route.path,
        summary: route.summary,
        description: route.description,
        meta,
        inputSchema,
        outputSchema
      })
    } else if (typeof entry === 'object' && entry !== null) {
      tools.push(...collectTools(entry as AnyContractRouter, path))
    }
  }
  return tools
}

function snakeCase(noun: string) {
  return noun.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
}

function sentenceCount(text: string) {
  return text.match(SENTENCE_END)?.length ?? 0
}

function isObjectSchema(schema: unknown) {
  return schema instanceof z.ZodObject
}

function isStrictObjectSchema(schema: unknown) {
  return (
    schema instanceof z.ZodObject && schema.def.catchall instanceof z.ZodNever
  )
}

type NestedObject = { at: string; schema: z.ZodObject }

function nestedObjects(schema: unknown, at = ''): NestedObject[] {
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault
  ) {
    return nestedObjects(schema.def.innerType, at)
  }
  if (schema instanceof z.ZodArray) return nestedObjects(schema.element, at)
  if (!(schema instanceof z.ZodObject)) return []
  return [
    { at, schema },
    ...Object.entries(schema.shape).flatMap(([key, field]) =>
      nestedObjects(field, at === '' ? key : `${at}.${key}`)
    )
  ]
}

function fieldNameProblems(where: string, schema: unknown): string[] {
  return nestedObjects(schema).flatMap(({ at, schema: object }) =>
    Object.keys(object.shape)
      .filter((key) => !FIELD_PATTERN.test(key))
      .map((key) => {
        const field = at === '' ? key : `${at}.${key}`
        return `${where}: the field ${field} must be camelCase, matching ${FIELD_PATTERN}`
      })
  )
}

const INPUT_LEAF_TYPES = [
  z.ZodString,
  z.ZodNumber,
  z.ZodBoolean,
  z.ZodEnum,
  z.ZodLiteral
]

function unknownInputTypes(schema: unknown, at = ''): string[] {
  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault
  ) {
    return unknownInputTypes(schema.def.innerType, at)
  }
  if (schema instanceof z.ZodArray) return unknownInputTypes(schema.element, at)
  if (schema instanceof z.ZodObject) {
    return Object.entries(schema.shape).flatMap(([key, field]) =>
      unknownInputTypes(field, at === '' ? key : `${at}.${key}`)
    )
  }
  if (schema instanceof z.ZodLiteral) {
    const plain = schema.def.values.every((value) =>
      ['string', 'number', 'boolean'].includes(typeof value)
    )
    return plain ? [] : [at]
  }
  const coerces = (schema as { def?: { coerce?: boolean } }).def?.coerce
  if (INPUT_LEAF_TYPES.some((type) => schema instanceof type) && !coerces) {
    return []
  }
  return [at]
}

function unknownInputTypeProblems(where: string, schema: unknown): string[] {
  return unknownInputTypes(schema).map(
    (at) =>
      `${where}: the input field ${at} has a zod type the rules do not check; use a string, number, boolean, enum, literal, list or strict object`
  )
}

function looseNestedInputProblems(where: string, schema: unknown): string[] {
  return nestedObjects(schema)
    .filter(
      ({ at, schema: object }) => at !== '' && !isStrictObjectSchema(object)
    )
    .map(
      ({ at }) =>
        `${where}: the input object ${at} must be a strict zod object (z.strictObject)`
    )
}

function routeKey(method: unknown, httpPath: unknown) {
  const path = String(httpPath)
    .replace(/\{[^}]*\}/g, '{}')
    .replace(/(.)\/+$/, '$1')
  return `${String(method)} ${path}`
}

function pathProblems(where: string, path: readonly string[]): string[] {
  const [noun, verb] = path
  if (path.length !== 2 || noun === undefined || verb === undefined) {
    return [`${where}: the contract path must have two levels, <noun>.<verb>`]
  }
  const problems: string[] = []
  if (!NOUN_PATTERN.test(noun)) {
    problems.push(`${where}: the noun must match ${NOUN_PATTERN}`)
  }
  if (!VERBS.includes(verb)) {
    problems.push(`${where}: the verb must be one of ${TOOL_VERBS.join(', ')}`)
  }
  return problems
}

function problemsOf(tool: CollectedTool): string[] {
  const where = tool.path.join('.')
  const problems = pathProblems(where, tool.path)
  const [noun = '', verb = ''] = tool.path
  const commandNoun = tool.meta.cli?.noun
  if (commandNoun !== undefined && !NOUN_PATTERN.test(commandNoun)) {
    problems.push(
      `${where}: the noun of the command must match ${NOUN_PATTERN}`
    )
  }
  const expectedName = `${verb}_${snakeCase(noun)}`
  if (problems.length === 0 && tool.name !== expectedName) {
    problems.push(
      `${where}: the operationId must be ${expectedName}, not ${String(tool.name)}`
    )
  }
  if (typeof tool.name !== 'string' || !TOOL_NAME_PATTERN.test(tool.name)) {
    problems.push(`${where}: the operationId must match ${TOOL_NAME_PATTERN}`)
  }
  if (typeof tool.httpPath !== 'string' || !tool.httpPath.startsWith('/')) {
    problems.push(`${where}: the route needs a path that starts with /`)
  }
  if (tool.method === 'GET') {
    if (tool.inputSchema !== undefined) {
      problems.push(`${where}: a GET tool has no input; use POST`)
    }
    if (typeof tool.httpPath === 'string' && tool.httpPath.includes('{')) {
      problems.push(`${where}: a GET tool has no path parameter`)
    }
  } else if (tool.method === 'POST') {
    if (tool.inputSchema === undefined) {
      problems.push(`${where}: a POST tool needs an input schema`)
    } else if (!isStrictObjectSchema(tool.inputSchema)) {
      problems.push(
        `${where}: the input schema must be a strict zod object (z.strictObject)`
      )
    } else {
      problems.push(
        ...looseNestedInputProblems(where, tool.inputSchema),
        ...unknownInputTypeProblems(where, tool.inputSchema)
      )
    }
  } else {
    problems.push(`${where}: the method must be GET or POST`)
  }
  if (typeof tool.summary !== 'string' || tool.summary.trim() === '') {
    problems.push(`${where}: the route needs a summary`)
  }
  if (
    typeof tool.description !== 'string' ||
    sentenceCount(tool.description) < MIN_DESCRIPTION_SENTENCES
  ) {
    problems.push(
      `${where}: the description needs at least ${MIN_DESCRIPTION_SENTENCES} sentences`
    )
  }
  if (!TOOL_KINDS.includes(tool.meta.kind)) {
    problems.push(`${where}: the meta needs a kind: ${TOOL_KINDS.join(', ')}`)
  }
  if (!isObjectSchema(tool.outputSchema)) {
    problems.push(`${where}: the output schema must be a zod object`)
  }
  problems.push(
    ...fieldNameProblems(where, tool.inputSchema),
    ...fieldNameProblems(where, tool.outputSchema)
  )
  return problems
}

function sharedRouteProblems(tools: CollectedTool[]): string[] {
  const firstByRoute = new Map<string, string>()
  const problems: string[] = []
  for (const tool of tools) {
    const route = routeKey(tool.method, tool.httpPath)
    const where = tool.path.join('.')
    const first = firstByRoute.get(route)
    if (first === undefined) {
      firstByRoute.set(route, where)
    } else {
      problems.push(
        `${where}: ${String(tool.method)} ${String(tool.httpPath)} is already the route of ${first}`
      )
    }
  }
  return problems
}

export function toolProblems(router: AnyContractRouter): string[] {
  const tools = collectTools(router)
  return [...tools.flatMap(problemsOf), ...sharedRouteProblems(tools)]
}

export function toolNamesOf(router: AnyContractRouter): string[] {
  return collectTools(router).map((tool) => String(tool.name))
}

export function listTools(router: AnyContractRouter): Tool[] {
  const problems = toolProblems(router)
  if (problems.length > 0) {
    throw new Error(
      `The contract breaks the naming rules:\n${problems.join('\n')}`
    )
  }
  return collectTools(router) as Tool[]
}
