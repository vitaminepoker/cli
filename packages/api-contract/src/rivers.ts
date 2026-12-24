import { z } from 'zod'

import { DECISION_ACTION_KIND, DECISION_PARTS } from './decision-parts.ts'
import { RIVER_MAX_ACTIONS } from './hand-analysis.ts'
import { count, notAnsweredTextSchema, openValue } from './query-blocks.ts'
import {
  RANGE_GROUP_KEY,
  RANGE_MAX_GROUP_BY,
  rangeGroupRowSchema,
  rangeShareSidesRowSchema
} from './range-groups.ts'
import { formatVersionSchema } from './schemas.ts'
import {
  STRATEGY_HAND_PATTERN,
  STRATEGY_MAX_HANDS,
  STRATEGY_NOT_ANSWERED_REASON
} from './strategies.ts'

export const RANGES_BOARD_PATTERN = /^([2-9TJQKA][cdhs]){3,5}$/
export const RIVER_CARDS_PATTERN = /^([2-9TJQKA][cdhs]){2}$/
export const RIVER_ACTION_PATTERN =
  /^(check|all_in|(bet|raise_to):([0-9]{1,10}(\.[0-9]{1,2})?|[0-9]{1,10}(\.[0-9]{1,6})?[%x]|all_in))$/
export const RIVER_ASKED_ACTION_PATTERN =
  /^(all_in|(bet|raise_to):([0-9]{1,10}(\.[0-9]{1,2})?|[0-9]{1,10}(\.[0-9]{1,6})?[%x]|all_in))$/
export const RIVER_MAX_RANGE_LENGTH = 20_000
export const RIVER_MAX_BIG_BLIND = 1_000_000

export const RIVER_AMOUNT_UNIT = {
  bigBlinds: 'big_blinds',
  money: 'money'
} as const

export const RIVER_NOT_ANSWERED_REASON = {
  spotNotCovered: STRATEGY_NOT_ANSWERED_REASON.spotNotCovered,
  rangesNeverMeet: 'ranges_never_meet'
} as const

export const RIVER_ACTION_KIND = DECISION_ACTION_KIND

export const RIVER_NEXT = {
  response: 'response',
  handEnds: 'hand_ends'
} as const

const MAX_RAKE_PERCENT = 50

const AMOUNT_TEXT =
  'An amount has at most two decimals and is in amountUnit: big blinds, or money with bigBlind.'

export const analyzeRangesInputSchema = z.strictObject({
  board: z
    .string()
    .regex(RANGES_BOARD_PATTERN, {
      error:
        'Give three to five cards: the flop, then the turn, then the river, such as 8h8d3cAhKh.'
    })
    .meta({
      title: 'Board',
      description:
        'The cards of the board, such as 8h8d3cAhKh: the flop in any order, then the turn, then the river. Five cards are answered. With three or four, notAnsweredReason is spot_not_covered.'
    }),
  amountUnit: z
    .enum([RIVER_AMOUNT_UNIT.bigBlinds, RIVER_AMOUNT_UNIT.money])
    .meta({
      title: 'Amount unit',
      description:
        'The unit of pot, stackBehind, rakeCap and every amount of streetActions and askedAction. big_blinds: in big blinds. money: in the currency of the table, and bigBlind is required. Send the amounts as the player told them.'
    }),
  bigBlind: z.number().optional().meta({
    title: 'Big blind',
    description:
      'The big blind in money, such as 0.05. Required with amountUnit money; leave it out with big_blinds.'
  }),
  pot: z.number().meta({
    title: 'Pot',
    description: `The pot at the start of the last street of board, with every chip put in before it, above 0. ${AMOUNT_TEXT}`
  }),
  stackBehind: z.number().meta({
    title: 'Stack behind',
    description: `The smaller of the two players' chips behind at the start of the last street of board. 0 is valid: then nobody can bet. ${AMOUNT_TEXT}`
  }),
  streetActions: z
    .array(
      z.string().regex(RIVER_ACTION_PATTERN, {
        error:
          'An action is check, bet:<amount> or raise_to:<amount>, such as bet:4.7, bet:33% or raise_to:3x, or all_in.'
      })
    )
    .max(RIVER_MAX_ACTIONS)
    .default([])
    .meta({
      title: 'Street actions',
      description: `The actions made on the last street of board so far, in order, at most ${RIVER_MAX_ACTIONS}: check, bet:<amount> or raise_to:<amount>, with no position. The player out of position makes the first action, and the players alternate. bet takes the bet; raise_to takes the player's total on the street after the raise. An amount is a number in amountUnit, a share of the pot before the bet such as bet:33%, a multiple of the bet faced such as raise_to:3x, or all_in. A share or a multiple becomes an amount, rounded to the hundredth of amountUnit, a half up; an action name of an answer, sent back, gives that action's own amount. An amount above the stack is the all-in. Leave out the action that ended the street: the answer is the decision after the last action given. Empty (the default) is the first decision of the street.`
    }),
  askedAction: z
    .string()
    .regex(RIVER_ASKED_ACTION_PATTERN, {
      error:
        'The asked action is bet:<amount> or raise_to:<amount>, such as bet:4.7, bet:33% or raise_to:3x, or all_in.'
    })
    .optional()
    .meta({
      title: 'Asked action',
      description:
        'One size the player asks about at the decision, answered at its own size up to the all-in, which can replace another size of the decision: bet:<amount> or raise_to:<amount>, with an amount as in streetActions, or all_in. The answer names it in askedAction.'
    }),
  playerCards: z
    .string()
    .regex(RIVER_CARDS_PATTERN, { error: 'Give two cards, such as AdKc.' })
    .optional()
    .meta({
      title: 'Player cards',
      description:
        "The two cards of the player who has the decision, such as AdKc. They need not be in that player's range. With them, the answer adds the hand's own numbers in player; every number about the range of the player who is not to act counts each of its hands by its own weight there, and leaves out the hands that hold one of these cards or that no hand of the player's range can be dealt beside; and, when the player faces a bet, the hand's shares against that range."
    }),
  outOfPositionRange: z.string().max(RIVER_MAX_RANGE_LENGTH).meta({
    title: 'Out of position range',
    description:
      'The range of the player out of position, as one line of items separated by commas, each with an optional weight :<w> from 0 to 1 with at most six decimals. An item is a hand form such as 77, AKs, AQo, 22+, A2s+, JJ-88 or KQs-K9s, or one exact hand such as AhKh. No hand may stand in two items. A hand that holds a card of the board is left out, and the answer counts it.'
  }),
  inPositionRange: z.string().max(RIVER_MAX_RANGE_LENGTH).meta({
    title: 'In position range',
    description:
      'The range of the player in position, in the same form as outOfPositionRange.'
  }),
  rakePercent: z.number().min(0).max(MAX_RAKE_PERCENT).optional().meta({
    title: 'Rake in %',
    description:
      "The rake of the player's game, from 0 to 50, with at most four decimals. Give rakePercent and rakeCap together, both 0 or both above 0. Without them: no rake."
  }),
  rakeCap: z
    .number()
    .min(0)
    .optional()
    .meta({
      title: 'Rake cap',
      description: `The largest rake of one pot. ${AMOUNT_TEXT}`
    }),
  hands: z
    .array(z.string().regex(STRATEGY_HAND_PATTERN))
    .min(1)
    .max(STRATEGY_MAX_HANDS)
    .optional()
    .meta({
      title: 'Hands',
      description:
        "Rows to give for the acting player's range at the decision: exact hands such as AhKd, or hand classes such as AKs, AKo or 77. Give hands or allHands, not both."
    }),
  allHands: z.boolean().default(false).meta({
    title: 'All hands',
    description:
      "True gives one row for every hand of the acting player's range at the decision. False (the default) gives rows only for hands."
  }),
  groupBy: z
    .array(z.enum(Object.values(RANGE_GROUP_KEY)))
    .max(RANGE_MAX_GROUP_BY)
    .default([])
    .meta({
      title: 'Group by',
      description:
        "Up to 2 keys of get_catalog, each once; handClass stands alone. Each combination of their values gives one row in rangeGroups for the acting player's range (its share and frequencies) and one in nonActingRangeGroups for the range of the player who is not to act (its share, and with playerCards the parts that the player's hand beats, ties and loses to). The rows always cover the whole ranges, whatever hands asks. Without it, both lists are empty."
    }),
  includeRangeHands: z.boolean().default(false).meta({
    title: 'Include range hands',
    description:
      'True adds every hand of the two ranges as used, with its weight, in ranges. False (the default) leaves those lists empty.'
  })
})

const rangesParts = DECISION_PARTS.analyze_ranges

const nullableNumber = (title: string, description: string) =>
  z.number().nullable().meta({ title, description })

const actionKind = openValue('Kind', Object.values(RIVER_ACTION_KIND))

const ACTION_NAME_TEXT =
  "The name of the action: fold, check, call, bet:<n>% with n the bet over the pot before it in %, raise_to:<m>x with m the new total on the street over the bet faced, bet:all_in or raise_to:all_in. n and m have the fewest decimals, up to 6, that give back this action's own amount, so bet:33.3% where 33% would give a hundredth less. Where no such n or m gives it back, the name is the amount itself in amountUnit, such as raise_to:100000.16. Sent back in streetActions or askedAction, the name gives this action. After an answer to askedAction, an action sent back without askedAction gives the game without the asked size, so the numbers after it can differ a little from that answer's."
const AMOUNT_DESCRIPTION =
  "The player's total on the street after the action, in big blinds. Null for a fold, a check and a call."
const SIZE_DESCRIPTION =
  'A bet, or an all-in with no bet faced: the amount over the pot before it, in % of the pot, rounded at 2 decimals. Null otherwise.'
const MULTIPLE_DESCRIPTION =
  'A raise, or an all-in that faces a bet: the new total on the street over the bet faced, rounded at 2 decimals. Null otherwise.'

const gameSchema = z.object({
  board: z.string().meta({
    title: 'Board',
    description: 'The cards of the board, in the suits given.'
  }),
  potAtStreetStartBb: z.number().meta({
    title: 'Pot at the street start in bb',
    description: 'The pot at the start of the street, in big blinds.'
  }),
  stackBehindBb: z.number().meta({
    title: 'Stack behind in bb',
    description:
      "The smaller of the two players' chips behind at the start of the street, in big blinds."
  }),
  bigBlind: z.number().nullable().meta({
    title: 'Big blind',
    description:
      'With amountUnit money: the big blind in money; every number in bb is the amount over it. Null with big_blinds.'
  }),
  rakePercent: z.number().meta({
    title: 'Rake in %',
    description: 'The rake that the solution takes from a pot that is won.'
  }),
  rakeCapBb: z.number().meta({
    title: 'Rake cap in bb',
    description: 'The largest rake of one pot, in big blinds.'
  }),
  betSizesPctPot: z.array(z.number()).meta({
    title: 'Bet sizes in % of the pot',
    description:
      'The bet sizes of the solved street, in % of the pot, for both players. A size below one big blind grows to one big blind. A size made in streetActions, and askedAction, enter the decision where they are made: an amount at or above the all-in is the all-in, which replaces no size; an amount equal to a size of the decision is that size; any other amount takes the place of the nearest bet or raise that is not the all-in, or is added when there is none.'
  }),
  raiseMultiple: z.number().meta({
    title: 'Raise multiple',
    description: 'The raise of the solved street: the bet faced times this.'
  }),
  allIn: z.boolean().meta({
    title: 'All-in',
    description:
      'Whether the all-in is one more size beside the bets and the raise, at every decision where the solved game bets or raises. Facing an all-in, a player can only fold or call. After three bets and raises on the street, the solved game offers only fold and call; a legal raise sent there in streetActions or askedAction is added to them, with no other size.'
  })
})

const rangeHandSchema = z.object({
  hand: z.string().meta({
    title: 'Hand',
    description: 'The two cards, the higher card first, in the suits of board.'
  }),
  startingWeight: z.number().min(0).max(1).meta({
    title: 'Starting weight',
    description: "The hand's weight in the range as given."
  })
})

const rangeSchema = z.object({
  positionRelative: rangesParts.positionRelative,
  handCount: count.meta({
    title: 'Hand count',
    description:
      'The number of hands of the range as used: weight above 0 and no card of the board.'
  }),
  handsDroppedForBoard: count.meta({
    title: 'Hands dropped for the board',
    description:
      'The number of hands of the text, with a weight above 0, that hold a card of the board and so are left out.'
  }),
  totalWeight: z.number().meta({
    title: 'Total weight',
    description:
      'The sum of the weights of the hands as used, rounded to 4 decimals.'
  }),
  text: z.string().meta({
    title: 'Text',
    description:
      'The range as used, in the syntax of the input, so that it can be sent again.'
  }),
  rangeHands: z.array(rangeHandSchema).meta({
    title: 'Range hands',
    description:
      'With includeRangeHands: every hand of the range as used, with its weight, in the order of the cards. Empty otherwise.'
  })
})

const streetActionSchema = z.object({
  positionRelative: rangesParts.positionRelative,
  action: z.string().meta({
    title: 'Action',
    description: `${ACTION_NAME_TEXT} A name is unique within one decision.`
  }),
  kind: actionKind,
  amountBb: nullableNumber('Amount in bb', AMOUNT_DESCRIPTION),
  sizePctPot: nullableNumber('Size in % of the pot', SIZE_DESCRIPTION),
  raiseMultiple: nullableNumber('Raise multiple', MULTIPLE_DESCRIPTION),
  potAfterBb: z.number().meta({
    title: 'Pot after in bb',
    description: 'The pot after the action, in big blinds.'
  })
})

export const analyzeRangesOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  notAnsweredReason: openValue(
    'Not answered reason',
    Object.values(RIVER_NOT_ANSWERED_REASON),
    'Null when the decision is answered. spot_not_covered: the board has three or four cards; this tool answers a board of five; game, decision and every list are empty or null. ranges_never_meet: no hand of one range and hand of the other can be dealt together on this board, so the street has no game; game and ranges are filled and decision is null. '
  ).nullable(),
  notAnsweredText: notAnsweredTextSchema,
  game: gameSchema.nullable().meta({
    title: 'Game',
    description: 'The game that was solved. Null when not answered.'
  }),
  ranges: z.array(rangeSchema).meta({
    title: 'Ranges',
    description:
      'The two ranges as used, out_of_position then in_position. Empty with spot_not_covered.'
  }),
  streetActions: z.array(streetActionSchema).meta({
    title: 'Street actions',
    description: 'Each action of streetActions, as solved.'
  }),
  askedAction: rangesParts.askedAction.nullable().meta({
    title: 'Asked action',
    description:
      'With askedAction: the action of decision.actions that answers it. Null otherwise.'
  }),
  decision: rangesParts.decision.nullable().meta({
    title: 'Decision',
    description:
      'The decision after the last action of streetActions. Null when not answered.'
  }),
  player: rangesParts.player.nullable().meta({
    title: 'Player',
    description: 'The hand of playerCards. Null without playerCards.'
  }),
  facingBet: rangesParts.facingBet.nullable().meta({
    title: 'Facing bet',
    description:
      'When the acting player faces a bet or a raise: the four numbers of a call. Null otherwise.'
  }),
  hands: z.array(rangesParts.handRow).meta({
    title: 'Hands',
    description:
      "One row for each asked hand of the acting player's range at the decision, in the order of the cards. Empty without hands or allHands."
  }),
  rangeGroups: z.array(rangeGroupRowSchema).meta({
    title: 'Range groups',
    description:
      "With groupBy: one row for each group of the acting player's range that is at the decision, in the order of get_catalog's values, by the first key and then the second. Its costs are always null in this tool. Empty without groupBy, and when the decision is not answered."
  }),
  nonActingRangeGroups: z.array(rangeShareSidesRowSchema).meta({
    title: 'Non-acting range groups',
    description:
      "With groupBy: the same groups for the range of the player who is not to act at the decision, in the same order. With playerCards, the hands that hold one of those cards, or that no hand of the player's range can be dealt beside, are left out, each hand counts by its own weight there, and each row shows the parts that the player's hand beats, ties and loses to. Empty without groupBy, and when the decision is not answered."
  }),
  handsNotInRange: z.array(z.string()).meta({
    title: 'Hands not in range',
    description:
      "The entries of hands that gave no row: a hand outside the acting player's range as used."
  })
})
