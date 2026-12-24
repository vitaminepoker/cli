import { z } from 'zod'

import type { Tool } from './tools.ts'

export type JsonSchema = Record<string, unknown>

export type SchemaDirection = 'input' | 'output'

const EMPTY_INPUT = z.object({})

export function toJsonSchema(
  schema: z.ZodType,
  io: SchemaDirection
): JsonSchema {
  return z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io,
    override: ({ jsonSchema }) => {
      if (io === 'output' && jsonSchema.additionalProperties === false) {
        delete jsonSchema.additionalProperties
      }
    }
  })
}

export function toolJsonSchemas(
  tool: Pick<Tool, 'inputSchema' | 'outputSchema'>
) {
  return {
    input: toJsonSchema(tool.inputSchema ?? EMPTY_INPUT, 'input'),
    output: toJsonSchema(tool.outputSchema, 'output')
  }
}
