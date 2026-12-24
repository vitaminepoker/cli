import { z } from 'zod'

import { count, share } from './query-blocks.ts'
import { formatVersionSchema } from './schemas.ts'

export const ICM_MIN_STACKS = 2
export const ICM_MAX_STACKS = 18
export const ICM_MAX_PAYOUTS = 40
export const ICM_MAX_PRIZE = 1_000_000_000_000_000
export const ICM_STACK_SPREAD = {
  any: 1_000_000_000_000,
  riskPremium: 1_000_000
} as const

export const ICM_TOOL_LIMITS = {
  longPerMinute: 30
} as const

export const getIcmInputSchema = z.strictObject({
  stacks: z
    .array(z.number().positive())
    .min(ICM_MIN_STACKS)
    .max(ICM_MAX_STACKS)
    .meta({
      title: 'Stacks',
      description: `The stack of each player still in the tournament, ${ICM_MIN_STACKS} to ${ICM_MAX_STACKS} players, in chips or in big blinds, each above 0. The answer keeps this order. The largest stack is at most ${ICM_STACK_SPREAD.any.toLocaleString('en-US')} times the smallest, and at most ${ICM_STACK_SPREAD.riskPremium.toLocaleString('en-US')} times with riskPremiumPlayerIndex.`
    }),
  payouts: z
    .array(z.number().min(0).max(ICM_MAX_PRIZE))
    .min(1)
    .max(ICM_MAX_PAYOUTS)
    .meta({
      title: 'Payouts',
      description: `The prizes still to be paid, first place first, in any one unit (money, buy-ins or % of the prize pool), up to ${ICM_MAX_PAYOUTS} prizes. No prize may be larger than the one before it, and the first is above 0. Places without a prize may be left out. A prize beyond the number of stacks is left out: it was paid to a player who is out.`
    }),
  riskPremiumPlayerIndex: z
    .number()
    .int()
    .min(0)
    .max(ICM_MAX_STACKS - 1)
    .optional()
    .meta({
      title: 'Risk premium player index',
      description:
        'The place in stacks, from 0, of the player whose risk premiums against each other player are asked. Without it riskPremiums is empty.'
    })
})

const prizeAmount = z.number()

const sideSchema = z.object({
  prizeEquityIfWin: prizeAmount.meta({
    title: 'Prize equity if win',
    description:
      "This player's prizeEquity after winning the all-in, in the unit of payouts."
  }),
  prizeEquityIfLose: prizeAmount.meta({
    title: 'Prize equity if lose',
    description:
      "This player's prizeEquity after losing the all-in, in the unit of payouts. A player left with no chips takes the prize of the last place among the stacks given."
  }),
  bubbleFactor: z.number().nullable().meta({
    title: 'Bubble factor',
    description:
      'The prize equity a loss costs over the prize equity a win adds. 1 when prize money follows the chips. Null when every prize still to be paid to these players is the same.'
  }),
  riskPremium: z.number().nullable().meta({
    title: 'Risk premium',
    description:
      'How far above 0.5 the chance to win the all-in must be for it to be worth the same prize money as not playing it: bubbleFactor / (1 + bubbleFactor) - 0.5. 0 when prize money follows the chips. Null when every prize still to be paid to these players is the same.'
  })
})

export const getIcmOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  prizePool: prizeAmount.meta({
    title: 'Prize pool',
    description:
      'The sum of the prizes used: the first prizes of payouts, one for each stack.'
  }),
  players: z
    .array(
      z.object({
        stack: z
          .number()
          .meta({ title: 'Stack', description: 'The stack, as given.' }),
        chipShare: share.meta({
          title: 'Chip share',
          description: 'The stack over the sum of the stacks.'
        }),
        prizeEquity: prizeAmount.meta({
          title: 'Prize equity',
          description:
            'What the stack is worth in prize money: the average prize, in the unit of payouts.'
        }),
        prizeShare: share.meta({
          title: 'Prize share',
          description: 'prizeEquity over prizePool.'
        })
      })
    )
    .meta({
      title: 'Players',
      description: 'One entry for each stack, in the order of stacks.'
    }),
  riskPremiums: z
    .array(
      z.object({
        opponentIndex: count.meta({
          title: 'Opponent index',
          description: 'The place in stacks, from 0, of the other player.'
        }),
        effectiveStack: z.number().meta({
          title: 'Effective stack',
          description:
            'The chips at stake in the all-in: the smaller of the two stacks.'
        }),
        player: sideSchema.meta({
          title: 'Player',
          description: 'The numbers of the player of riskPremiumPlayerIndex.'
        }),
        opponent: sideSchema.meta({
          title: 'Opponent',
          description: 'The numbers of the other player, in the same all-in.'
        })
      })
    )
    .meta({
      title: 'Risk premiums',
      description:
        'One row for each other player, in the order of stacks: an all-in between the player of riskPremiumPlayerIndex and that player for the smaller of their two stacks, with nothing else in the pot. Empty without riskPremiumPlayerIndex.'
    })
})
