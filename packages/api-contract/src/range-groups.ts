import { z } from 'zod'

import { openValue, share } from './query-blocks.ts'

export const RANGE_GROUP_KEY = {
  handClass: 'handClass',
  madeHand: 'madeHand',
  draw: 'draw',
  handGroup: 'handGroup'
} as const

export const RANGE_MAX_GROUP_BY = 2

export const rangeGroupKeySchema = z
  .array(
    z.object({
      dimension: openValue('Dimension', Object.values(RANGE_GROUP_KEY)),
      value: z.string().meta({
        title: 'Value',
        description: 'A value of the dimension, as in get_catalog.'
      })
    })
  )
  .meta({
    title: 'Key',
    description: 'The group: one value for each key of groupBy, in its order.'
  })

export const costsIfAlwaysPctPotSchema = z.array(z.number().nullable()).meta({
  title: 'Costs if always in % of the pot',
  description:
    "For each action, what the group gives up per time at the decision if all its hands always take it, against the solution's own play, with the best play of each hand afterwards; in % of the pot, over the group's weight. 0 for an action the group already always takes. It can fall below 0, further than the decision's cost. Null when the group has no hand with values."
})

export const costsIfAlwaysBbSchema = z.array(z.number().nullable()).meta({
  title: 'Costs if always in bb',
  description: 'The same in big blinds.'
})

export const rangeShareRowSchema = z.object({
  key: rangeGroupKeySchema,
  rangeShare: share.meta({
    title: 'Range share',
    description:
      "The group's share of the range at this decision, each hand counted by how often it is here with the other player's hands. Rounded at 6 decimals; a share above 0 shows at least 0.000001. The rows of a range add up to 1, within their rounding."
  })
})

export const rangeShareSidesRowSchema = rangeShareRowSchema.extend({
  playerBeatsShare: share.nullable().meta({
    title: 'Player beats share',
    description:
      "With playerCards of the player to act: the part of rangeShare that the player's hand beats at a showdown. Rounded at 6 decimals, as rangeShare. Null without playerCards."
  }),
  playerTiesShare: share.nullable().meta({
    title: 'Player ties share',
    description: 'The part that it ties with. Null with playerBeatsShare.'
  }),
  playerLosesToShare: share.nullable().meta({
    title: 'Player loses to share',
    description: 'The part that it loses to. Null with playerBeatsShare.'
  })
})

const RANGE_GROUP_ROW_TEXTS = {
  frequencies:
    "The group's frequency of each action, in the order of decision.actions, each hand counted as in rangeShare. It lies between lowestFrequencies and highestFrequencies.",
  lowestFrequencies:
    "For each action, the lowest frequency among the group's hands that are at the decision. Two actions may take it from two different hands.",
  highestFrequencies:
    "For each action, the highest frequency among the same hands. Where it differs from lowestFrequencies, the group's hands play differently; send them in hands to see how."
} as const

export const rangeGroupRowSchema = rangeShareRowSchema.extend({
  frequencies: z.array(share).meta({
    title: 'Frequencies',
    description: RANGE_GROUP_ROW_TEXTS.frequencies
  }),
  lowestFrequencies: z.array(share).meta({
    title: 'Lowest frequencies',
    description: RANGE_GROUP_ROW_TEXTS.lowestFrequencies
  }),
  highestFrequencies: z.array(share).meta({
    title: 'Highest frequencies',
    description: RANGE_GROUP_ROW_TEXTS.highestFrequencies
  }),
  costsIfAlwaysPctPot: costsIfAlwaysPctPotSchema,
  costsIfAlwaysBb: costsIfAlwaysBbSchema
})

export const strategyRangeGroupRowSchema = rangeGroupRowSchema.extend({
  frequencies: z
    .array(share)
    .nullable()
    .meta({
      title: 'Frequencies',
      description: `${RANGE_GROUP_ROW_TEXTS.frequencies} A null means that the solution never or almost never brings any hand of the group to the decision.`
    }),
  lowestFrequencies: z
    .array(share)
    .nullable()
    .meta({
      title: 'Lowest frequencies',
      description: `${RANGE_GROUP_ROW_TEXTS.lowestFrequencies} Null with frequencies.`
    }),
  highestFrequencies: z
    .array(share)
    .nullable()
    .meta({
      title: 'Highest frequencies',
      description: `${RANGE_GROUP_ROW_TEXTS.highestFrequencies} Null with frequencies.`
    })
})

export const rangeValueAtFlopSchema = z.object({
  position: z.string().meta({
    title: 'Position',
    description: 'The seat, as decision.position names it.'
  }),
  valuePctPotAtFlop: z.number().meta({
    title: 'Value in % of the pot at the flop',
    description:
      "What this seat's range is worth at the start of the flop when both players follow the solution, each hand counted by how often it is dealt with the other range's hands; in % of the pot at the start of the flop, not of the pot at the decision. The two seats' values add up to at most 100%; the rest is the rake."
  }),
  valueBb: z.number().meta({
    title: 'Value in bb',
    description:
      "The same value in big blinds, with this hand's pot at the start of the flop. On the flop and the turn, read it against precisionBb."
  })
})
