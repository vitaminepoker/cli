import { z } from 'zod'

import {
  DECISION_ACTION_KIND,
  DECISION_NEXT,
  DECISION_PARTS,
  DECISION_POSITION_RELATIVE,
  DECISION_STREET
} from './decision-parts.ts'
import {
  HAND_BLOCK_TEXT,
  TYPED_HAND_BOARD_INPUT_PATTERN,
  TYPED_HAND_BOARD_MAX_LENGTH,
  TYPED_HAND_CARDS_MAX_LENGTH,
  TYPED_HAND_CARDS_MESSAGE,
  TYPED_HAND_CARDS_PATTERN,
  TYPED_HAND_MAX_ACTIONS,
  TYPED_HAND_POSITION,
  analyzeHandInputSchema,
  echoActionSchema,
  handBlockSchema,
  nearestSolvedSpotSchema,
  strategyRecommendedPlaySchema,
  typedHandActionSchema
} from './hand-analysis.ts'
import { count, notAnsweredTextSchema, openValue } from './query-blocks.ts'
import {
  RANGE_GROUP_KEY,
  RANGE_MAX_GROUP_BY,
  rangeShareSidesRowSchema,
  rangeValueAtFlopSchema,
  strategyRangeGroupRowSchema
} from './range-groups.ts'
import { formatVersionSchema } from './schemas.ts'

export const STRATEGY_SCENARIO_PATTERN = /^[a-z][a-z0-9_]{0,63}$/
export const STRATEGY_HAND_PATTERN =
  /^([2-9TJQKA][cdhs][2-9TJQKA][cdhs]|[2-9TJQKA]{2}[so]?)$/
export const STRATEGY_MAX_STACK_BB = 1000
export const STRATEGY_MAX_HANDS = 200

export const STRATEGY_NOT_ANSWERED_REASON = {
  spotNotCovered: 'spot_not_covered',
  lineOutsideTree: 'line_outside_tree',
  noDecisionFollows: 'no_decision_follows',
  actionOutsideTree: 'action_outside_tree',
  acrossAllIn: 'across_all_in',
  multiway: 'multiway',
  rangesNeverMeet: 'ranges_never_meet',
  nodeNotReached: 'node_not_reached',
  notAnsweredNow: 'not_answered_now'
} as const

export const STRATEGY_STREET = { flop: 'flop', turn: 'turn' } as const

export const STRATEGY_DECISION_STREET = DECISION_STREET

export const STRATEGY_ASKED_ACTION_PATTERN =
  /^(all_in|(bet|raise_to):([0-9]{1,10}(\.[0-9]{1,2})?|[0-9]{1,10}(\.[0-9]{1,6})?[%x]|all_in))$/

export const STRATEGY_POSITION_RELATIVE = DECISION_POSITION_RELATIVE

export const STRATEGY_ACTION_KIND = DECISION_ACTION_KIND

export const STRATEGY_NEXT = DECISION_NEXT

const BOARD_MESSAGE =
  'Give three, four or five cards, such as Ks7d2c, Ks7d2c5h or Ks7d2c5h9s, or no board for a decision before the flop.'
const handInput = analyzeHandInputSchema.shape
const HAND_MESSAGE =
  'A hand is two cards such as AhKd, or a hand class such as AKs, AKo or 77.'

const SCENARIO_TEXT =
  'The key of a scenario of get_catalog, such as btn_open_bb_call: a short form of players and preflopActions. It stands for the table and the play before the flop of the solved spot of that scenario nearest to effectiveStack: each raise as a multiple of the bet it faces, the call, and every other seat folding, such as btn:raise_to:2.5x, bb:raise_to:4.4x, btn:raise_to:2.5x, bb:call in a 4-bet pot. Give scenario, or players with preflopActions.'

const PREFLOP_ACTIONS_TEXT =
  "The actions before the flop, each with its position, such as btn:raise_to:2.5x and bb:call, read as in analyze_hand. A player who faces a bet and is passed over is read as folding, also when no action after the flop follows; the player's own fold and a check are never read in. Given with players."

export const preflopBlockInput = {
  scenario: z.string().regex(STRATEGY_SCENARIO_PATTERN).optional().meta({
    title: 'Scenario',
    description: SCENARIO_TEXT
  }),
  preflopActions: handInput.preflopActions.optional().meta({
    title: 'Actions before the flop',
    description: PREFLOP_ACTIONS_TEXT
  })
}

export const getStrategyInputSchema = z.strictObject({
  scenario: preflopBlockInput.scenario.meta({
    title: 'Scenario',
    description: `${SCENARIO_TEXT} Needs a board.`
  }),
  players: handInput.players.optional(),
  preflopActions: z
    .array(typedHandActionSchema)
    .max(TYPED_HAND_MAX_ACTIONS)
    .optional()
    .meta({
      title: 'Actions before the flop',
      description: `${PREFLOP_ACTIONS_TEXT} With no board it may be empty or left out when nobody has acted, and the actions stop before the decision asked.`
    }),
  playerPosition: z
    .enum(Object.values(TYPED_HAND_POSITION))
    .nullable()
    .optional()
    .meta({
      title: 'Player position',
      description:
        "The position of the player whose cards playerCards are. The decision is always the one of the seat to act. With it, that seat's fold before the flop is never read in. Before the flop, with no board: the decision asked is this player's next decision, and the seats that act before it are read as folding; leave it out to ask another seat's decision."
    }),
  playerCards: z
    .string()
    .max(TYPED_HAND_CARDS_MAX_LENGTH)
    .regex(TYPED_HAND_CARDS_PATTERN, { error: TYPED_HAND_CARDS_MESSAGE })
    .nullable()
    .optional()
    .meta({
      title: 'Player cards',
      description:
        "The two cards of the player of playerPosition, such as AhKd. Requires playerPosition. When that player is one of the two players at the flop, the hands that hold one of these cards are left out of the other player's range, in every number about that range; on the river, when that player is the seat to act, each hand of the other range also counts by its own weight there, and the hands that no hand of the acting range can be dealt beside are left out too. When that player is the seat to act, the answer adds player: the solution for these cards. When the other player is to act, the acting range's values and costs are null: leave playerCards out to see them. Before the flop they are read as their hand class, and change no number of another seat."
    }),
  board: z
    .string()
    .max(TYPED_HAND_BOARD_MAX_LENGTH)
    .regex(TYPED_HAND_BOARD_INPUT_PATTERN, { error: BOARD_MESSAGE })
    .default('')
    .meta({
      title: 'Board',
      description:
        'The flop, the turn card and the river card, such as Ks7d2c, Ks7d2c5h or Ks7d2c5h9s. The decision asked is the one after the last action given: the first decision on the flop when no action after the flop is given. A card of a later street with a decision on an earlier one changes no number of the answer. Like any board card, it cannot be one of playerCards. A decision on the turn needs the turn card, and a decision on the river the river card. Leave it out to ask a decision before the flop.'
    }),
  amountUnit: handInput.amountUnit,
  bigBlind: handInput.bigBlind,
  smallBlind: handInput.smallBlind,
  effectiveStack: handInput.effectiveStack,
  flopActions: handInput.flopActions,
  turnActions: handInput.turnActions,
  riverActions: handInput.riverActions,
  askedAction: z
    .string()
    .regex(STRATEGY_ASKED_ACTION_PATTERN, {
      error:
        'The asked action is bet:<amount> or raise_to:<amount>, such as bet:4.7, bet:33% or raise_to:3x, or all_in.'
    })
    .optional()
    .meta({
      title: 'Asked action',
      description:
        "One bet or raise the player asks about at the decision asked: bet:<amount> or raise_to:<amount>, with an amount in amountUnit, a % of the pot such as bet:150%, a multiple of the bet faced such as raise_to:3x, or all_in. On the river it is answered at its own amount, which can replace another of its sizes. Before the river it reads as the nearest solved size, as an action of flopActions or preflopActions does. The answer's askedAction names the action of decision.actions that holds its numbers. It never moves the decision asked."
    }),
  hands: z
    .array(z.string().regex(STRATEGY_HAND_PATTERN, { error: HAND_MESSAGE }))
    .min(1)
    .max(STRATEGY_MAX_HANDS)
    .optional()
    .meta({
      title: 'Hands',
      description:
        'The hands to give rows for: exact hands such as AhKd, or hand classes such as AKs, AKo or 77. A class selects its exact hands, and each row is one exact hand, with its weight, its frequencies and its values in % of the pot and in bb. Hands that hold a card of the board are left out of a class; an exact hand that holds one is an input error. Give hands or allHands, not both. Before the flop each row is one hand class; an exact hand selects its class.'
    }),
  allHands: z.boolean().default(false).meta({
    title: 'All hands',
    description:
      "True gives one row for every hand of the acting player's range. False (the default) gives rows only for hands. With neither, the answer holds the decision and the frequencies of the whole range, and no row in hands. With playerCards of the player who is not to act, the hands that hold one of those cards are left out."
  }),
  groupBy: z
    .array(z.enum(Object.values(RANGE_GROUP_KEY)))
    .max(RANGE_MAX_GROUP_BY)
    .default([])
    .meta({
      title: 'Group by',
      description:
        "Up to 2 keys of get_catalog, each once; handClass stands alone. Each combination of their values gives one row in rangeGroups for the acting player's range (its share, its frequency of each action with the lowest and the highest among its hands, and its costs) and one in nonActingRangeGroups for the range of the player who is not to act (its share). madeHand and draw read the board of the decision's street. The rows always cover the whole ranges, whatever hands asks; with playerCards, the hands that hold one of those cards are left out of the other player's range. Without it, both lists are empty. Before the flop only handClass and handGroup."
    })
})

const nullableNumber = (title: string, description?: string) =>
  z
    .number()
    .nullable()
    .meta(description === undefined ? { title } : { title, description })

const strategyParts = DECISION_PARTS.get_strategy

const {
  name: decisionName,
  street: decisionStreet,
  ...decisionRest
} = strategyParts.decision.shape

const strategyDecisionSchema = z.object({
  name: decisionName,
  street: decisionStreet,
  position: z.string().meta({
    title: 'Position',
    description:
      'The seat of the player to act, as get_catalog names it in the scenario: the value of outOfPosition or of inPosition. Before the flop: its position at the table, such as co.'
  }),
  ...decisionRest,
  positionRelative: decisionRest.positionRelative.nullable().meta({
    title: 'Position relative',
    description:
      'out_of_position: the player who acts first on each street after the flop. in_position: the other player. Null before the flop, where the two players who see the flop are not settled.'
  })
})

const typicalValueErrors = {
  typicalValueErrorsPctPot: z.array(z.number()).nullable().optional().meta({
    title: 'Typical value errors in % of the pot',
    description:
      'Before the flop only; absent after it. The typical size of the error of each value of valuesPctPot, in the order of decision.actions, in % of the solved pot after a call at the decision, rounded up at 3 decimals. It is a figure of the values, not of the frequencies, and not a limit: decision.largestPossibleLossPctPot is. Null where the values are null, and where no such figure exists.'
  }),
  typicalValueErrorsBb: z.array(z.number()).nullable().optional().meta({
    title: 'Typical value errors in bb',
    description:
      'The same typical errors in big blinds of the solved game, rounded up at 4 decimals. Absent and null with typicalValueErrorsPctPot.'
  })
}

const gapsWithoutValues = {
  gapsToBestPctPot: z.array(z.number()).nullable().optional().meta({
    title: 'Gaps to the best action in % of the pot',
    description:
      "Only before the flop, in a line with a raise read at another size (nearest_size or nearest_size_far in hand.actions), where valuesPctPot is null; absent elsewhere, because the values hold the gaps. For each action of decision.actions, in the same order: the best action's value minus this action's value in the solved game, so the best action has 0, in % of the solved pot after a call at the decision, rounded toward 0 at 3 decimals. They are the numbers of gapToBestPctPot in analyze_hand at the same decision. Null where the solution gives the hand no value here."
  }),
  gapsToBestBb: z.array(z.number()).nullable().optional().meta({
    title: 'Gaps to the best action in bb',
    description:
      'The same gaps in big blinds of the solved game, rounded toward 0 at 4 decimals. Absent and null with gapsToBestPctPot.'
  })
}

const strategyHandRowSchema = strategyParts.handRow.extend({
  ...typicalValueErrors,
  ...gapsWithoutValues
})

const strategyPlayerSchema = strategyParts.player.extend({
  ...typicalValueErrors,
  ...gapsWithoutValues,
  recommendedPlay: strategyRecommendedPlaySchema,
  madeHand: strategyParts.player.shape.madeHand.nullable().meta({
    title: 'Made hand',
    description:
      "What the cards make with the board of the decision's street, as madeHand of get_catalog. With madeHand alone in groupBy, it is the key of the player's row in rangeGroups. Null before the flop."
  }),
  draw: strategyParts.player.shape.draw.nullable().meta({
    title: 'Draw',
    description:
      'The draw of the cards on the same board, as draw of get_catalog: none with five cards. Null before the flop.'
  })
})

const strategySolvedSpotSchema = nearestSolvedSpotSchema.extend({
  openSizeBb: nullableNumber(
    'Open size in bb',
    "The first raise's total in this solved spot. Null before the flop when no raise was read as a solved action."
  ),
  openSizeDistanceBb: nullableNumber(
    'Open size distance in bb',
    "The hand's first raise minus this solved spot's open size. Null with openSizeBb."
  ),
  potAtFlopDistanceBb: nullableNumber(
    'Pot at the flop distance in bb',
    "The hand's pot at the start of the flop minus this solved spot's. Null for a decision before the flop."
  ),
  solvedStackToPotRatio: nullableNumber(
    'Solved stack-to-pot ratio',
    "This solved spot's stack at the start of the flop over its pot at the start of the flop, rounded at 3 decimals. Null for a decision before the flop."
  )
})

export const lineSolvedSpotSchema = z.object({
  depthBb: z.number().meta({ title: 'Stack depth in bb' }),
  openSizeBb: z.number().meta({ title: 'Open size in bb' }),
  rakePercent: z.number().meta({ title: 'Rake in %' }),
  rakeCapBb: z.number().meta({ title: 'Rake cap in bb' }),
  stackDistanceBb: z.number().meta({
    title: 'Stack distance in bb',
    description: 'The asked stack minus the depth of this solved spot.'
  }),
  potAtFlopDistanceBb: z.number().nullable().meta({
    title: 'Pot at the flop distance in bb',
    description:
      "The hand's pot at the start of the flop minus this solved spot's, as in get_strategy. Null when no hand was read: with scenario, when this tool does not answer the scenario at this stack."
  })
})

export const strategyScenarioSchema = z.object({
  key: z.string().meta({ title: 'Key' }),
  name: z.string().meta({ title: 'Name' }),
  potType: z.string().meta({ title: 'Pot type' }),
  outOfPosition: z.string().meta({ title: 'Out of position' }),
  inPosition: z.string().meta({ title: 'In position' })
})

export const strategyHandObjectSchema = handBlockSchema.extend({
  playerPosition: handBlockSchema.shape.playerPosition.nullable(),
  playerCards: handBlockSchema.shape.playerCards.nullable(),
  potAtFlopBb: z.number().meta({
    title: 'Pot at the flop in bb',
    description: 'The pot at the start of the flop, in big blinds.'
  }),
  stackToPotRatioAtFlop: z.number().meta({
    title: 'Stack-to-pot ratio at the flop',
    description:
      'The smaller stack at the start of the flop over the pot at the start of the flop, rounded at 3 decimals.'
  })
})

const getStrategyHandObjectSchema = strategyHandObjectSchema.extend({
  positionsAtFlop: strategyHandObjectSchema.shape.positionsAtFlop.meta({
    title: 'Positions at the flop',
    description:
      'The positions that see the flop, in the order they act after the flop. Empty with no board.'
  }),
  potAtFlopBb: nullableNumber(
    'Pot at the flop in bb',
    'The pot at the start of the flop, in big blinds. Null with no board.'
  ),
  stackToPotRatioAtFlop: nullableNumber(
    'Stack-to-pot ratio at the flop',
    'The smaller stack at the start of the flop over the pot at the start of the flop, rounded at 3 decimals. Null with no board.'
  ),
  actions: z
    .array(
      echoActionSchema.extend({
        readAsFold: echoActionSchema.shape.readAsFold.meta({
          title: 'Read as fold',
          description:
            'True for a fold before the flop that the input left out: the player faced a bet and was passed over or, with no board, acts before the decision of playerPosition.'
        }),
        solvedAction: echoActionSchema.shape.solvedAction.meta({
          title: 'Solved action',
          description:
            'The name of the solved action this action was read as. With no board: null from the first action that was not read as a solved action. With a board: null for every action before the flop, null on the flop and the turn from the first one on those streets that was not read as a solved action, and null for an action on a river that is not answered.'
        })
      })
    )
    .meta({
      title: 'Actions',
      description:
        'Every action of the hand as the server read it, in order, the folds read in included. The blinds are not actions.'
    })
})

export const strategyHandSchema = getStrategyHandObjectSchema.nullable().meta({
  title: 'Hand',
  description: `${HAND_BLOCK_TEXT} With scenario, players and preflopActions show the table and the play before the flop that it stands for. Its fields from players to riverActions are an input of this tool and, once the player has an action, of analyze_hand: send them back, whole or with actions cut, to read the hand again. Null when no solved spot answers a call with scenario.`
})

export const getStrategyOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  notAnsweredReason: openValue(
    'Not answered reason',
    Object.values(STRATEGY_NOT_ANSWERED_REASON),
    "Null when the decision is answered. spot_not_covered: no solved spot answers this hand and flop or, before the flop, the table has two players or no answer exists before the flop; scenario and decision are null and every list is empty. multiway: three or more players see the flop. line_outside_tree: the solved game ends before the actions do, such as after a bet read as the solved all-in and called while the hand's chips remain or, before the flop, after two calls of an all-in, where it lets no fourth player in; decision is the last decision reached. no_decision_follows: No decision follows the last action: it folds, it calls an all-in, or it ends the river. decision is the last decision reached; remove the last action to ask it. ranges_never_meet: on the river, no hand of one player's range and hand of the other's can be dealt together, so the river has no game; decision is null and every list is empty. action_outside_tree: the decision has no solved action of the action's kind. across_all_in: an all-in stands where the decision has a sized bet or raise, or a bet or a raise where it holds only an all-in, or none, or the stack cannot pay the play before the flop (then decision is null). node_not_reached: before the flop, the solution never takes an earlier action of another player on the line, as the solved game reads it, with any hand. The decision has no numbers, whatever the player's cards. failedActionIndex names the action to remove to ask an earlier decision. A line that only the own earlier actions of the player to act leave out is answered, with rangeFrequency null. not_answered_now: no answer is available before the flop now; call again later. decision is null and every list is empty. With a reason other than spot_not_covered, multiway, ranges_never_meet and not_answered_now, decision is the last decision reached, with its solved actions to choose from, hands, rangeGroups and nonActingRangeGroups are empty, and player is null. Before the flop, to ask the decision of an action of hand.actions again, whatever the reason: remove that action and every later one, send that action's own position as playerPosition, and leave playerCards out unless they are that player's. "
  ).nullable(),
  notAnsweredText: notAnsweredTextSchema,
  failedActionIndex: count.nullable().meta({
    title: 'Failed action index',
    description:
      'The actionIndex in hand.actions of the first action that the solved game cannot take or, with node_not_reached, the first action that the solution never takes, of any player. Null when every action was taken, also when the actions end where no decision follows.'
  }),
  hand: strategyHandSchema,
  scenario: strategyScenarioSchema.nullable().meta({
    title: 'Scenario',
    description:
      'The scenario of the solved spot that answers, as get_catalog shows it. Null when no solved spot answers, and before the flop.'
  }),
  nearestSolvedSpots: z.array(strategySolvedSpotSchema).meta({
    title: 'Nearest solved spots',
    description:
      "The solved spots that can answer this hand, nearest first: by the ratio of the stacks (the larger of the effective stack and depthBb over the smaller), then by open size distance, then the deeper solved stack. Every number of the answer comes from the first entry, counted in this hand's chips. Each holds the exact flop of the hand. Before the flop: one entry, the solved game of six players at 100 big blinds, and the values, the typical errors and the raise totals of the answer are that game's own. A later raise's distance is its sizeRatio in hand.actions. Empty when no solved spot answers."
  }),
  rangeValuesAtFlop: z.array(rangeValueAtFlopSchema).meta({
    title: 'Range values at the flop',
    description:
      'One entry per seat at the flop, the seat out of position first: who is ahead on this board, whatever the decision asked. Empty when decision is null, and before the flop.'
  }),
  askedAction: strategyParts.askedAction.nullable().meta({
    title: 'Asked action',
    description:
      'With askedAction: how it was read, and the action of decision.actions that holds its numbers. Null without askedAction, and when the decision is not answered.'
  }),
  decision: strategyDecisionSchema.nullable().meta({
    title: 'Decision',
    description:
      "The decision after the last action given, for the player to act. With a notAnsweredReason, it is the last decision reached, which can be the other player's: check decision.position; it is null where that reason's text says so. Null when no solved spot answers, and when no decision follows the play before the flop."
  }),
  player: strategyPlayerSchema.nullable().meta({
    title: 'Player',
    description:
      'The solution for playerCards. Null without playerCards, when the player of playerPosition is not the seat to act, and when the decision is not answered.'
  }),
  facingBet: strategyParts.facingBet.nullable().meta({
    title: 'Facing bet',
    description:
      'On the river, when the player to act faces a bet or a raise: the four numbers of a call, which end in a showdown with no card to come. Its player part needs playerCards of the player to act. Null before the river, when no bet is faced, and when the decision is not answered.'
  }),
  hands: z.array(strategyHandRowSchema).meta({
    title: 'Hands',
    description:
      'One row for each asked hand of the starting range of the player to act that holds no card of the board, in the order of the cards. Before the flop: one row for each hand class asked, also one with weight 0. Empty without hands or allHands.'
  }),
  rangeGroups: z.array(strategyRangeGroupRowSchema).meta({
    title: 'Range groups',
    description:
      "With groupBy: one row for each group of the acting player's range that is at the decision, in the order of get_catalog's values, by the first key and then the second. A row's costs are null where the decision's cost is null. Before the flop the rows count hand classes. Empty without groupBy, and when the decision is not answered."
  }),
  nonActingRangeGroups: z.array(rangeShareSidesRowSchema).meta({
    title: 'Non-acting range groups',
    description:
      "With groupBy: the same groups for the range of the player who is not to act at the decision, with their shares, in the same order. With playerCards of the acting player, the hands that hold one of those cards are left out; on the river, so are the hands that no hand of the acting range can be dealt beside, each hand counts by its own weight there, and each row shows the parts that the player's hand beats, ties and loses to (null before the river). Empty without groupBy, before the flop, where several seats are not to act, and when the decision is not answered."
  }),
  handsNotInRange: z.array(z.string()).meta({
    title: 'Hands not in range',
    description:
      'The entries of hands that gave no row: a hand outside the starting range of the player to act, or a class with no hand in that range left beside the board and, with playerCards of the player who is not to act, beside those cards. Always empty before the flop, where every hand class is dealt.'
  })
})
