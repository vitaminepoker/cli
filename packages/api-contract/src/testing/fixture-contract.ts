import { z } from 'zod'

import { baseTool, contract } from '../contract.ts'
import { TOOL_KIND } from '../tools.ts'

export const STREETS = ['flop', 'turn', 'river'] as const

export const sampleInputSchema = z.strictObject({
  scenario: z.string().meta({
    title: 'Scenario',
    description: 'The scenario id, for example "btn_open_bb_call".'
  }),
  stackDepth: z.number().int().positive().default(100).meta({
    title: 'Stack depth',
    description: 'The effective stack in big blinds.'
  }),
  dryRun: z.boolean().meta({
    title: 'Dry run',
    description: 'True to check the input only.'
  }),
  street: z.enum(STREETS).meta({ title: 'Street' }),
  hands: z.array(z.string()).meta({
    title: 'Hands',
    description: 'Only these hands, for example AhKh,QsQd.'
  })
})

export const sampleOutputSchema = z.object({
  echo: sampleInputSchema.meta({ title: 'Echo' })
})

export const fixtureContract = {
  ...contract,
  sample: {
    analyze: baseTool
      .route({
        method: 'POST',
        path: '/sample',
        operationId: 'analyze_sample',
        summary: 'Analyze sample',
        description:
          'Returns its input unchanged. It exists only in tests. It proves that the adapters handle every input type.'
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: ['vitamine sample analyze --scenario btn_open_bb_call']
        }
      })
      .input(sampleInputSchema)
      .output(sampleOutputSchema)
  }
}
