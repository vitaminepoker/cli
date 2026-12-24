import { z } from 'zod'

import { TYPED_HAND_BOARD_PATTERN } from './hand-analysis.ts'
import {
  count,
  notAnsweredTextSchema,
  openValue,
  share
} from './query-blocks.ts'
import { formatVersionSchema } from './schemas.ts'

export const EQUITY_DEAD_CARDS_PATTERN = /^([2-9TJQKA][cdhs]){0,20}$/
export const EQUITY_RANGES_PATTERN = /^[0-9A-Za-z+:,.\- _]*$/
export const EQUITY_MAX_RANGES_LENGTH = 12_000
export const EQUITY_MAX_PLAYERS = 9
export const EQUITY_MAX_DEAD_CARDS = 20
export const EQUITY_MAX_GROUP_BY = 2

export const EQUITY_GROUP_BY = {
  madeHand: 'madeHand',
  draw: 'draw',
  handClass: 'handClass'
} as const

export const EQUITY_NOT_ANSWERED_REASON = {
  rangesNeverMeet: 'ranges_never_meet'
} as const

export const EQUITY_TOOL_LIMITS = {
  longPerMinute: 30
} as const

export const getEquityInputSchema = z.strictObject({
  ranges: z
    .string()
    .min(1)
    .max(EQUITY_MAX_RANGES_LENGTH)
    .regex(EQUITY_RANGES_PATTERN, {
      error:
        'Write ranges with letters, digits, spaces and the signs + - : , . _ only, such as "AhKh vs QQ+, AKs:0.5".'
    })
    .meta({
      title: 'Ranges',
      description: `The players, 2 to ${EQUITY_MAX_PLAYERS}, separated by vs with a space on each side, such as "AhKh vs QQ+, AKs, AKo:0.5 vs any_two_cards". Each is a range as one line of items separated by commas, each with an optional weight :<w> from 0 to 1 with at most six decimals. An item is a hand form such as 77, AKs, AQo, 22+, A2s+, JJ-88 or KQs-K9s, or one exact hand such as AhKh. No hand may stand in two items of one range. any_two_cards alone is every hand. At most ${EQUITY_MAX_RANGES_LENGTH.toLocaleString('en-US')} characters. A hand that holds a card of board or deadCards is left out, and the answer counts it.`
    }),
  board: z
    .string()
    .regex(TYPED_HAND_BOARD_PATTERN, {
      error:
        'Give no card, or three, four or five cards, such as Ks7d2c or Ks7d2c5h9s.'
    })
    .default('')
    .meta({
      title: 'Board',
      description:
        'The board: no card, or the flop, the turn and the river in order, such as Ks7d2c5h.'
    }),
  deadCards: z
    .string()
    .regex(EQUITY_DEAD_CARDS_PATTERN, {
      error: `Give up to ${EQUITY_MAX_DEAD_CARDS} cards, such as 9c9d, or none.`
    })
    .default('')
    .meta({
      title: 'Dead cards',
      description: `Cards that are out of play and can come neither on the board nor in a hand, such as a folded hand that was shown: 9c9d. Up to ${EQUITY_MAX_DEAD_CARDS} cards.`
    }),
  groupBy: z
    .array(
      z.enum([
        EQUITY_GROUP_BY.madeHand,
        EQUITY_GROUP_BY.draw,
        EQUITY_GROUP_BY.handClass
      ])
    )
    .max(EQUITY_MAX_GROUP_BY)
    .default([])
    .meta({
      title: 'Group by',
      description: `Up to ${EQUITY_MAX_GROUP_BY} dimensions of get_catalog, without repeats. Each combination of their values in a player's range is one group. madeHand and draw need a board of 3 cards or more; draw is always none on 5 cards. handClass stands alone. Without it no group is returned.`
    })
})

const groupSchema = z.object({
  key: z
    .array(
      z.object({
        dimension: z.string().meta({ title: 'Dimension' }),
        value: z.string().meta({
          title: 'Value',
          description: 'A value of the dimension, as in get_catalog.'
        })
      })
    )
    .meta({
      title: 'Key',
      description: 'The group: one value for each dimension of groupBy.'
    }),
  rangeShare: share.meta({
    title: 'Range share',
    description:
      "The share of the player's range that is in this group, counted over the hands the player can hold together with the other players' hands. The groups of a player sum to 1."
  }),
  equity: share.meta({
    title: 'Equity',
    description:
      "The player's equity when the player holds a hand of this group."
  }),
  equityMargin: share.meta({
    title: 'Equity margin',
    description:
      'As margin, for the equity of this group alone: 0 when the numbers are exact, and wider for a group that is a small part of the range.'
  })
})

const playerSchema = z.object({
  handCount: count.meta({
    title: 'Hand count',
    description:
      'The number of hands of the range that can be dealt: weight above 0 and no card of board or deadCards.'
  }),
  handsDroppedForKnownCards: count.meta({
    title: 'Hands dropped for known cards',
    description:
      'The number of hands of the text, with a weight above 0, that hold a card of board or deadCards and so are left out.'
  }),
  equity: share.nullable().meta({
    title: 'Equity',
    description:
      'The share of the pot the player wins on average when every board card still to come is dealt: a pot won alone counts 1, and a pot split between k players counts 1/k. With two players it is winsShare plus half of tiesShare. Null when not answered.'
  }),
  winsShare: share.nullable().meta({
    title: 'Wins share',
    description:
      'The share of the deals in which the player alone has the best hand. Null when not answered.'
  }),
  tiesShare: share.nullable().meta({
    title: 'Ties share',
    description:
      'The share of the deals in which the player has the best hand together with one or more other players, and the pot is split. Null when not answered.'
  }),
  groups: z.array(groupSchema).meta({
    title: 'Groups',
    description:
      "The player's range in the groups of groupBy, in the order of the values in get_catalog. Empty without groupBy and when not answered."
  })
})

export const getEquityOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  notAnsweredReason: openValue(
    'Not answered reason',
    Object.values(EQUITY_NOT_ANSWERED_REASON),
    'Null when the question is answered. ranges_never_meet: the ranges cannot be dealt together, or almost never, because their hands share cards; change the ranges. '
  ).nullable(),
  notAnsweredText: notAnsweredTextSchema,
  board: z
    .string()
    .meta({ title: 'Board', description: 'The board, as read.' }),
  deadCards: z
    .string()
    .meta({ title: 'Dead cards', description: 'The dead cards, as read.' }),
  margin: share.nullable().meta({
    title: 'Margin',
    description:
      "How far each player's equity, winsShare and tiesShare and each group's rangeShare can be from its exact value: 0 when the numbers are exact, which is always so for two players on a board and for players who each hold one exact hand; otherwise each of these numbers is within margin of its exact value in at least 99 of 100 answers. A group's equity has its own equityMargin. Null when not answered."
  }),
  players: z.array(playerSchema).meta({
    title: 'Players',
    description: 'One entry for each player, in the order of ranges.'
  })
})
