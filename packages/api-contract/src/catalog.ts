import { z } from 'zod'

import { statSchema } from './action-shares.ts'
import { count, dimensionsVersionSchema, share } from './query-blocks.ts'
import { formatVersionSchema } from './schemas.ts'

const dimensionSchema = z.object({
  key: z.string().meta({ title: 'Key' }),
  meaning: z.string().meta({ title: 'Meaning' }),
  emptyWhen: z.string().nullable().meta({
    title: 'Empty when',
    description:
      'When the dimension has no value, or null when it always has one.'
  }),
  values: z
    .array(
      z.object({
        value: z.string().meta({ title: 'Value' }),
        meaning: z.string().meta({ title: 'Meaning' })
      })
    )
    .meta({ title: 'Values' }),
  rules: z.array(z.string()).meta({ title: 'Rules' })
})

const measureSchema = z.object({
  name: z.string().meta({ title: 'Name' }),
  unit: z.string().meta({ title: 'Unit' }),
  definition: z.string().meta({ title: 'Definition' })
})

const percentList = z.array(z.number())

const streetSizesSchema = (street: string) =>
  z
    .object({
      outOfPositionBetSizesPctPot: percentList.meta({
        title: 'Out-of-position bet sizes in % of the pot',
        description: `The bet sizes of the player out of position on the ${street}, in % of the pot. Empty when that player has no bet there.`
      }),
      inPositionBetSizesPctPot: percentList.meta({
        title: 'In-position bet sizes in % of the pot',
        description: `The bet sizes of the player in position on the ${street}, in % of the pot. Empty when that player has no bet there.`
      }),
      allInBet: z.boolean().meta({
        title: 'All-in bet',
        description: `True when the all-in is one more bet size on the ${street}, beside the bet sizes.`
      }),
      allInRaise: z.boolean().meta({
        title: 'All-in raise',
        description: `True when the all-in is one more raise size on the ${street}, beside the raise to raiseMultiple times the bet faced.`
      })
    })
    .meta({ title: `${street.charAt(0).toUpperCase()}${street.slice(1)}` })

const betSizesSchema = z
  .object({
    flop: streetSizesSchema('flop'),
    turn: streetSizesSchema('turn'),
    river: streetSizesSchema('river'),
    raiseMultiple: z.number().meta({
      title: 'Raise multiple',
      description: 'A raise is to this many times the bet faced.'
    }),
    betsAndRaisesPerStreetAtMost: count.meta({
      title: 'Bets and raises per street at most',
      description:
        'After this many bets and raises on a street, the solved game offers only fold and call. On the river a legal raise past it, sent among the actions or asked in askedAction, is added to fold and call.'
    }),
    allInWhenStackBehindAtMostPctPot: z.number().meta({
      title: 'All-in when the stack behind is at most, in % of the pot',
      description:
        'A solved bet or raise that would leave at most this share of the pot behind after a call is all-in.'
    })
  })
  .meta({
    title: 'Bet sizes',
    description:
      'The bets and raises of the solved game on each street after the flop. On the flop and the turn, a name of a solved action in a question, such as bet:33% or raise_to:3x, names one of these sizes. On the river a legal amount sent or askedAction is answered at its own size, up to the all-in. An amount at or above the all-in is the all-in, added when the decision has none. Any other amount that is not already an action of the decision replaces its nearest bet or raise that is not the all-in. When there is no such bet or raise, the amount is added.'
  })

const scenarioSchema = z.object({
  key: z.string().meta({ title: 'Key' }),
  name: z.string().meta({ title: 'Name' }),
  potType: z.string().meta({ title: 'Pot type' }),
  outOfPosition: z.string().meta({ title: 'Out of position' }),
  inPosition: z.string().meta({ title: 'In position' }),
  solveInputs: z
    .array(
      z.object({
        depthBb: z.number().meta({ title: 'Stack depth in bb' }),
        openSizeBb: z.number().meta({ title: 'Open size in bb' }),
        rakePercent: z.number().meta({ title: 'Rake in %' }),
        rakeCapBb: z.number().meta({ title: 'Rake cap in bb' }),
        precisionTargetPctPot: z.number().meta({
          title: 'Precision target in % of the pot',
          description:
            "The precision that the solved spots of these inputs are solved to, as a target, in % of the pot. A decision's own precisionPctPot is the figure of that decision."
        }),
        betSizes: betSizesSchema
      })
    )
    .meta({
      title: 'Solve inputs',
      description:
        'The inputs the scenario is solved with: one entry for each set of inputs, so at least one for each solved stack depth. A question at another stack is answered from the nearest solved depth that holds its flop, by the ratio of the stacks: the larger of the asked stack and depthBb over the smaller. At an equal ratio, the deeper one answers. In an answer that lists nearestSolvedSpots, the first entry is the solved spot that answered.'
    })
})

const coverageRowSchema = z.object({
  groupHands: count.meta({
    title: 'Hands in the group',
    description:
      'The row covers groups from this many graded hands up to the next row.'
  }),
  forLossBb100: share.meta({
    title: 'For the loss in bb per 100 hands',
    description:
      'How often an interval of lossBb100 holds the true value, as a share from 0 to 1.'
  }),
  forLossPctPotPerDecision: share.meta({
    title: 'For the loss in % of the pot per decision',
    description:
      'How often an interval of lossPctPotPerDecision holds the true value, as a share from 0 to 1.'
  })
})

export const getCatalogOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  dimensionsVersion: dimensionsVersionSchema,
  dimensions: z.array(dimensionSchema).meta({
    title: 'Dimensions',
    description:
      'Every dimension a decision is classified by, with its values. analyze_decisions and list_decisions filter and group by them; analyze_strategy selects and groups by the flop and hand ones.'
  }),
  measures: z.array(measureSchema).meta({ title: 'Measures' }),
  stats: z.array(statSchema).meta({
    title: 'Stats',
    description:
      "The players' words for a habit, such as VPIP, 3-bet or continuation bet: the filters of analyze_decisions that select its chances, and the number to read in each group."
  }),
  scenarios: z.array(scenarioSchema).meta({
    title: 'Scenarios',
    description:
      'The scenarios that have solved spots, with the inputs of those spots.'
  }),
  reference: z
    .object({
      intervalHoldsTrueValueShareBySize: z.array(coverageRowSchema).meta({
        title: 'Share of intervals that hold the true value, by group size',
        description:
          'How often an interval of losses after the flop holds the true value, by the graded hands of the group. Each row covers groups from its size up to the next row. The interval of an action share carries its own number.'
      })
    })
    .meta({ title: 'Reference' })
})
