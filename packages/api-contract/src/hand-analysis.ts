import { z } from 'zod'

import {
  ACTION_AT_THIS_STACK,
  count,
  COVERAGE_PART_REASON_TEXT,
  coverageSchemaOf,
  differenceKindSchema,
  GRADE_NUMBER_TEXTS,
  openValue,
  OTHER_SIZE_FREQUENCY_NULL,
  POSTFLOP_FREQUENCY_NULL,
  POSTFLOP_LOSS_TEXT,
  POSTFLOP_VALUE_PRECISION_READING,
  POSTFLOP_VALUE_PRECISION_TEXT,
  PRECISION_TEXTS,
  PREFLOP_FREQUENCY_NULL,
  PREFLOP_LIMIT,
  PREFLOP_LOSS_ABOVE,
  PREFLOP_LOSS_OF_ZERO,
  PREFLOP_LOSS_WITHOUT_PLAY,
  RIVER_REASON_TEXT,
  share,
  SHOWN_SIZE_MATCH,
  SIZE_MATCH_TEXTS,
  SOLVED_POT
} from './query-blocks.ts'
import { formatVersionSchema } from './schemas.ts'

export const TYPED_HAND_POSITION = {
  sb: 'sb',
  bb: 'bb',
  lj: 'lj',
  hj: 'hj',
  co: 'co',
  btn: 'btn'
} as const

export const TYPED_HAND_AMOUNT_UNIT = {
  bigBlinds: 'big_blinds',
  money: 'money'
} as const

export const TYPED_HAND_MIN_PLAYERS = 2
export const TYPED_HAND_MAX_PLAYERS = 6
export const TYPED_HAND_MAX_ACTIONS = 24
export const TYPED_HAND_MAX_STACK_BB = 1000
export const TYPED_HAND_MAX_BIG_BLIND = 1_000_000

export const TYPED_HAND_CARDS_MAX_LENGTH = 20
export const TYPED_HAND_BOARD_MAX_LENGTH = 40

export const TYPED_HAND_CARDS_PATTERN =
  /^[ ,]*((10|[2-9TJQKAtjqka])[cdhsCDHS][ ,]*){2}$/
export const TYPED_HAND_BOARD_PATTERN = /^(([2-9TJQKA][cdhs]){3,5})?$/
export const TYPED_HAND_BOARD_INPUT_PATTERN =
  /^[ ,]*(((10|[2-9TJQKAtjqka])[cdhsCDHS][ ,]*){3,5})?$/
export const TYPED_HAND_ACTION_PATTERN =
  /^((sb|bb|lj|hj|co|btn|utg|mp|button):)?(fold|check|call|all_in|(bet|raise_to):([0-9]{1,10}(\.[0-9]{1,2})?|[0-9]{1,10}(\.[0-9]{1,6})?[%x]|all_in))$/

export const ANALYZE_HAND_STREET = {
  preflop: 'preflop',
  flop: 'flop',
  turn: 'turn',
  river: 'river'
} as const

export const ANALYZE_HAND_ACTION_KIND = {
  fold: 'fold',
  check: 'check',
  call: 'call',
  bet: 'bet',
  raise: 'raise'
} as const

export const ANALYZE_HAND_SOLVED_ACTION_KIND = {
  fold: 'fold',
  check: 'check',
  call: 'call',
  bet: 'bet',
  raise: 'raise',
  allIn: 'all_in'
} as const

export const ANALYZE_HAND_NOT_GRADED_REASON = {
  multiway: 'multiway',
  spotNotCovered: 'spot_not_covered',
  handNotInRange: 'hand_not_in_range',
  lineOutsideTree: 'line_outside_tree',
  actionOutsideTree: 'action_outside_tree',
  acrossAllIn: 'across_all_in',
  nodeNotReached: 'node_not_reached',
  notAnsweredNow: 'not_answered_now'
} as const

export const ANALYZE_HAND_COVERAGE = {
  graded: 'graded',
  frequencyOnly: 'frequency_only',
  notGraded: 'not_graded',
  open: 'open'
} as const

export const ANALYZE_HAND_VALUE_STATUS = {
  given: 'given',
  mappedLine: 'mapped_line',
  noValue: 'no_value'
} as const

const POSITION_VALUES = Object.values(TYPED_HAND_POSITION)

export const TYPED_HAND_CARDS_MESSAGE = 'Give two cards, such as AhKd.'
export const MONEY_BIG_BLIND_TEXT = `The big blind in money, above 0 and at most ${TYPED_HAND_MAX_BIG_BLIND.toLocaleString('en-US')}, with at most two decimals, such as 0.05. Required with money; not allowed with big_blinds.`

const BOARD_MESSAGE =
  'Give no card, or three, four or five cards, such as Ks7d2c or Ks7d2c5h9s.'
const ACTION_MESSAGE =
  'An action is [position:]fold, check, call, bet:<amount> or raise_to:<amount>, such as btn:raise_to:2.5x, bb:call, bb:bet:33% or btn:raise_to:9. An amount is a number in amountUnit with at most two decimals, a share of the pot before the bet such as 33%, a multiple of the bet faced such as 3x, or all_in.'

export const typedHandActionSchema = z
  .string()
  .regex(TYPED_HAND_ACTION_PATTERN, { error: ACTION_MESSAGE })

const actionList = (title: string, description: string) =>
  z
    .array(typedHandActionSchema)
    .max(TYPED_HAND_MAX_ACTIONS)
    .default([])
    .meta({ title, description })

export const RIVER_MAX_ACTIONS = 8

const riverActionList = (title: string, description: string) =>
  z
    .array(typedHandActionSchema)
    .max(RIVER_MAX_ACTIONS, {
      error: `A river holds at most ${RIVER_MAX_ACTIONS} actions.`
    })
    .default([])
    .meta({ title, description })

const STREET_LIST_RULE =
  'Each action is [position:]action, in the order of play. The street of an action is the list it stands in.'

export const analyzeHandInputSchema = z.strictObject({
  players: z
    .number()
    .int()
    .min(TYPED_HAND_MIN_PLAYERS)
    .max(TYPED_HAND_MAX_PLAYERS)
    .meta({
      title: 'Players',
      description:
        'The number of players dealt in, from 2 to 6. It fixes the positions of the table: 2 gives btn and bb (the button posts the small blind), 3 gives btn, sb and bb, 4 adds co, 5 adds hj, 6 adds lj.'
    }),
  playerPosition: z.enum(POSITION_VALUES).meta({
    title: 'Player position',
    description:
      "The player's position. It must exist at a table of players. lj is the first seat to act at a table of six, often called UTG; hj is the next, often called MP. In an action, utg names the first seat to act at 4 to 6 players, mp names hj at 6, and button names btn."
  }),
  playerCards: z
    .string()
    .max(TYPED_HAND_CARDS_MAX_LENGTH)
    .regex(TYPED_HAND_CARDS_PATTERN, { error: TYPED_HAND_CARDS_MESSAGE })
    .meta({
      title: 'Player cards',
      description:
        "The player's two cards, such as AhKd. Spaces and commas between cards, 10 for T and any letter case are read."
    }),
  board: z
    .string()
    .max(TYPED_HAND_BOARD_MAX_LENGTH)
    .regex(TYPED_HAND_BOARD_INPUT_PATTERN, { error: BOARD_MESSAGE })
    .default('')
    .meta({
      title: 'Board',
      description:
        'The board: no card, or the flop, the turn and the river in order, such as Ks7d2c5h9s. It must hold the cards of every street that has an action. Cards beyond the last street with actions are shown and change no grade.'
    }),
  amountUnit: z
    .enum([TYPED_HAND_AMOUNT_UNIT.bigBlinds, TYPED_HAND_AMOUNT_UNIT.money])
    .meta({
      title: 'Amount unit',
      description:
        'The unit of every amount of the call. big_blinds: every amount is in big blinds. money: every amount is in the currency of the table, and bigBlind and smallBlind are required. Send the amounts as the player told them; do not convert them.'
    }),
  bigBlind: z
    .number()
    .optional()
    .meta({
      title: 'Big blind',
      description: `${MONEY_BIG_BLIND_TEXT} A hand with a decision on the river takes a big blind of at most 10,000: write a larger game in big blinds.`
    }),
  smallBlind: z.number().optional().meta({
    title: 'Small blind',
    description:
      'The small blind, above 0 and at most the big blind, with at most two decimals. Required with money. With big_blinds it is in big blinds and may be left out: the default is 0.5.'
  }),
  effectiveStack: z.number().meta({
    title: 'Effective stack',
    description: `The smaller of two stacks at the start of the hand, before the blinds: the player's and the main opponent's, in amountUnit. At least one big blind and at most ${TYPED_HAND_MAX_STACK_BB.toLocaleString('en-US')} big blinds, with at most two decimals. Every player of the hand is given this stack.`
  }),
  preflopActions: z
    .array(typedHandActionSchema)
    .min(1)
    .max(TYPED_HAND_MAX_ACTIONS)
    .meta({
      title: 'Actions before the flop',
      description: `The actions before the flop. ${STREET_LIST_RULE} Every action here names its position. The blinds are posted by the tool and are not actions. The big blind is the bet, so the first raise is raise_to, such as btn:raise_to:2.5 or btn:raise_to:2.5x, and bet is not allowed here. raise_to takes the player's total on the street after the raise, not the chips added. A player who faces a bet and is passed over is read as folding, so folds before the flop may be left out; the player's own fold and a check are never read in.`
    }),
  flopActions: actionList(
    'Actions on the flop',
    `The actions on the flop. ${STREET_LIST_RULE} The first bet of a street is bet:<amount>; a raise is raise_to:<total on the street>. With two players left the position may be left out: they act in turn. Nothing is read in after the flop. A name of a solved action, such as bet:33% or raise_to:3x, reads as that action, at the hand's own pot or bet faced. Empty by default.`
  ),
  turnActions: actionList(
    'Actions on the turn',
    `The actions on the turn. ${STREET_LIST_RULE} Empty by default.`
  ),
  riverActions: riverActionList(
    'Actions on the river',
    `The actions on the river. ${STREET_LIST_RULE} Empty by default.`
  )
})

const nullableNumber = (title: string, description: string) =>
  z.number().nullable().meta({ title, description })

const REAL_POT_SCALE =
  'converted with the real pot of this hand before the action: the % figure over 100, times the real pot, over the big blind'

export const echoActionSchema = z.object({
  actionIndex: count.meta({
    title: 'Action index',
    description: 'The place of the action in this list, from 0.'
  }),
  street: openValue('Street', Object.values(ANALYZE_HAND_STREET)),
  position: openValue('Position', POSITION_VALUES),
  kind: openValue('Kind', Object.values(ANALYZE_HAND_ACTION_KIND)),
  streetTotalBb: z.number().meta({
    title: 'Street total in bb',
    description:
      "The player's total on the street after the action, in big blinds, the blind included before the flop."
  }),
  addedBb: z.number().meta({
    title: 'Added in bb',
    description: 'The chips the action adds, in big blinds.'
  }),
  allIn: z.boolean().meta({
    title: 'All-in',
    description: 'True when the action puts in the rest of the stack.'
  }),
  potAfterBb: z.number().meta({
    title: 'Pot after in bb',
    description: 'The pot after the action, with the blinds, in big blinds.'
  }),
  readAsFold: z.boolean().meta({
    title: 'Read as fold',
    description:
      'True for a fold before the flop that the input left out: the player faced a bet and was passed over.'
  }),
  solvedAction: z.string().nullable().meta({
    title: 'Solved action',
    description:
      'The name of the solved action this action was read as. Null before the flop for an action that is not graded, and for every action there from the first one that was not read as a solved action. Null on the flop and the turn for every action from the first one on those streets that was not read as a solved action. Null for an action on a river that is not answered.'
  }),
  sizeMatch: openValue(
    'Size match',
    SHOWN_SIZE_MATCH,
    `How the action was read as its solved action. ${SIZE_MATCH_TEXTS.typed} Before the flop a raise is compared by its total after the raise in big blinds with the solved total in big blinds, with the same widths. Null with solvedAction. `
  ).nullable(),
  sizeRatio: nullableNumber(
    'Size ratio',
    'For a bet or a raise read as a sized solved action: the real size over the solved size in this pot, rounded at 3 decimals. A bet is taken as its share of the pot, a raise as its multiple of the bet faced. Before the flop: the real total after the raise over the solved total, both in big blinds. Given for an exact match too. Null otherwise, and for an all-in read as the solved all-in.'
  ),
  otherSolvedAction: z.string().nullable().meta({
    title: 'Other solved action',
    description:
      'The solved size on the other side of the real size, when the real size lies between two solved sizes. Null otherwise.'
  }),
  otherSizeRatio: nullableNumber(
    'Other size ratio',
    'The real size over the other solved size, rounded at 3 decimals. Null when otherSolvedAction is null.'
  )
})

const AS_READ = 'As read, in the input field of the same name.'
const ACTIONS_AS_READ =
  'As read: each action with its position, each amount in amountUnit, the folds read in left out.'

export const handBlockSchema = z.object({
  players: count.meta({ title: 'Players' }),
  playerPosition: openValue('Player position', POSITION_VALUES),
  playerCards: z.string().meta({ title: 'Player cards' }),
  board: z.string().meta({ title: 'Board' }),
  amountUnit: openValue(
    'Amount unit',
    Object.values(TYPED_HAND_AMOUNT_UNIT),
    `${AS_READ} `
  ),
  bigBlind: z
    .number()
    .optional()
    .meta({ title: 'Big blind', description: `${AS_READ} Money only.` }),
  smallBlind: z.number().meta({ title: 'Small blind', description: AS_READ }),
  effectiveStack: z
    .number()
    .meta({ title: 'Effective stack', description: AS_READ }),
  preflopActions: z
    .array(z.string())
    .meta({ title: 'Actions before the flop', description: ACTIONS_AS_READ }),
  flopActions: z
    .array(z.string())
    .meta({ title: 'Actions on the flop', description: ACTIONS_AS_READ }),
  turnActions: z
    .array(z.string())
    .meta({ title: 'Actions on the turn', description: ACTIONS_AS_READ }),
  riverActions: z
    .array(z.string())
    .meta({ title: 'Actions on the river', description: ACTIONS_AS_READ }),
  effectiveStackBb: z.number().meta({
    title: 'Effective stack in bb',
    description: 'The effective stack at the start of the hand, in big blinds.'
  }),
  positionsAtFlop: z.array(openValue('Position', POSITION_VALUES)).meta({
    title: 'Positions at the flop',
    description:
      'The positions that see the flop, in the order they act after the flop. Empty when the hand ends before the flop.'
  }),
  potAtFlopBb: nullableNumber(
    'Pot at the flop in bb',
    'The pot at the start of the flop, in big blinds. Null when the hand ends before the flop.'
  ),
  stackToPotRatioAtFlop: nullableNumber(
    'Stack-to-pot ratio at the flop',
    'The smaller stack at the start of the flop over the pot at the start of the flop, rounded at 3 decimals. Null when the hand ends before the flop.'
  ),
  actions: z.array(echoActionSchema).meta({
    title: 'Actions',
    description:
      'Every action of the hand as the server read it, in order, the folds read in included. The blinds are not actions.'
  })
})

export const HAND_BLOCK_TEXT =
  'The hand as the server read it. Check it against what the player told: who acted, what each amount became in big blinds, what the pot became, and which solved action each action was read as.'

const handSchema = handBlockSchema.meta({
  title: 'Hand',
  description: `${HAND_BLOCK_TEXT} Its fields from players to riverActions are an input of this tool: send them back, whole or with actions cut, to read the hand again. To see the whole range at a decision, send the fields from players to riverActions to get_strategy, with the actions from that decision on removed and the board cards up to its street, or no board for a decision before the flop. After the flop, its playerCards leave the hands that hold one of those cards out of the other player's range; leave playerPosition and playerCards out to read both whole ranges. Before the flop, keep playerPosition: it names the decision asked, because the folds read in are left out of preflopActions.`
})

const scenarioSchema = z
  .object({
    key: z.string().meta({ title: 'Key' }),
    name: z.string().meta({ title: 'Name' }),
    potType: z.string().meta({ title: 'Pot type' }),
    outOfPosition: z.string().meta({ title: 'Out of position' }),
    inPosition: z.string().meta({ title: 'In position' })
  })
  .nullable()
  .meta({
    title: 'Scenario',
    description:
      'The scenario of the solved spot that answers, as get_catalog shows it. Null when no solved spot answers this hand.'
  })

export const nearestSolvedSpotSchema = z.object({
  depthBb: z.number().meta({
    title: 'Stack depth in bb',
    description: 'The effective stack of this solved spot.'
  }),
  openSizeBb: z.number().meta({
    title: 'Open size in bb',
    description: "The first raise's total in this solved spot."
  }),
  rakePercent: z.number().meta({ title: 'Rake in %' }),
  rakeCapBb: z.number().meta({ title: 'Rake cap in bb' }),
  stackDistanceBb: z.number().meta({
    title: 'Stack distance in bb',
    description:
      "The hand's effective stack minus the depth of this solved spot."
  }),
  openSizeDistanceBb: z.number().meta({
    title: 'Open size distance in bb',
    description: "The hand's first raise minus this solved spot's open size."
  }),
  potAtFlopDistanceBb: z.number().meta({
    title: 'Pot at the flop distance in bb',
    description:
      "The hand's pot at the start of the flop minus this solved spot's."
  }),
  solvedStackToPotRatio: z.number().meta({
    title: 'Solved stack-to-pot ratio',
    description:
      "This solved spot's stack at the start of the flop over its pot at the start of the flop, rounded at 3 decimals."
  })
})

const BEST_AT_STACK =
  "On the flop and the turn, the best action is one that the hand's game has: an action whose atThisStack is not_possible is left out, unless it is the solved action the player's action was read as."

export const HAND_VALUE_PRECISION_TEXT = `${POSTFLOP_VALUE_PRECISION_TEXT(SOLVED_POT)} ${POSTFLOP_VALUE_PRECISION_READING} ${PRECISION_TEXTS.handValue('the pot at the decision')} Null before the flop, where the gap is null, and where no such figure exists.`

export const TYPICAL_VALUE_ERROR_TEXT =
  "Before the flop: the typical size of the error of this action's value. It is not a limit: largestPossibleLossPctPot is. In % of the solved pot after a call at the decision, rounded up at 3 decimals. Null where no such figure exists, where valuePctPot is null, and on the flop and the turn."

export const TYPICAL_VALUE_ERROR_BB_TEXT =
  'The same typical error in big blinds of the solved game, rounded up at 4 decimals. Null with typicalValueErrorPctPot.'

export const RECOMMENDED_PLAY_KIND = {
  fold: ANALYZE_HAND_SOLVED_ACTION_KIND.fold,
  call: ANALYZE_HAND_SOLVED_ACTION_KIND.call,
  raise: ANALYZE_HAND_SOLVED_ACTION_KIND.raise
} as const

const RECOMMENDED_PLACE = {
  kind: openValue('Kind', Object.values(RECOMMENDED_PLAY_KIND)),
  index: count.meta({
    title: 'Place',
    description:
      "The action's place in the decision's actions, from 0, with its frequency and its value."
  })
}

const RECOMMENDED_PLAY_NULL =
  'where the solution never arrives at the decision with the hand class, where two players have called the last raise and the solved game lets no third one call, and where the action so named is a raise worth less than the fold by more than the error of the two values.'

const recommendedPlayShape = z.object({
  ...RECOMMENDED_PLACE,
  second: z
    .object({
      ...RECOMMENDED_PLACE,
      valueBelowBb: z.number().meta({
        title: 'Value below in bb',
        description:
          'How much less this action is worth than the first one, in big blinds of the solved game, rounded toward 0 at 4 decimals.'
      }),
      errorBb: nullableNumber(
        'Error in bb',
        'The error of that difference: the square root of the sum of the squares of the two typical value errors, in big blinds of the solved game, rounded up at 4 decimals. Null in a mapped line, where no typical value error is shown.'
      )
    })
    .nullable()
    .meta({
      title: 'Second',
      description:
        'A second action that cannot be told apart from the first: also taken at least one time in four, and worth less by no more than errorBb. Null where there is none.'
    })
})

const RECOMMENDED_PLAY_TEXT =
  "Before the flop, for the player's hand class: the action to take at this decision. Of the actions that the solution takes with the hand at least one time in four, it is the one with the highest value. Where that is a call worth less than the fold by more than the error of the two values (the square root of the sum of the squares of their typical value errors), it is the fold, however often the solution calls. It is decided before the numbers are rounded, so a shown frequency of 0.25, or a gap equal to its error, can stand on either side. It is one hand at one decision, never a plan for a whole range. Neither this action nor second has a loss. It is the play of the solved spot, also where the hand has another stack or another raise size."

export const gradedRecommendedPlaySchema = recommendedPlayShape
  .nullable()
  .meta({
    title: 'Recommended play',
    description: `${RECOMMENDED_PLAY_TEXT} Read it with differencesFromSolvedSpot. Null after the flop, where the decision is not graded, ${RECOMMENDED_PLAY_NULL}`
  })

export const strategyRecommendedPlaySchema = recommendedPlayShape
  .nullable()
  .optional()
  .meta({
    title: 'Recommended play',
    description: `${RECOMMENDED_PLAY_TEXT} Read it with the distances of nearestSolvedSpots and each sizeRatio of hand.actions. Absent after the flop. Null ${RECOMMENDED_PLAY_NULL}`
  })

const LOSS_TEXT =
  "The best action's value minus the value of the solved action the player's action was read as, in % of the solved pot at the decision (on the river, of the hand's own pot at the decision), rounded toward 0 at 3 decimals. The best is the largest value, not the value of the mixed strategy. " +
  BEST_AT_STACK +
  ` ${POSTFLOP_LOSS_TEXT} ${PREFLOP_LOSS_ABOVE} It is in % of the solved pot after a call at the decision, rounded toward 0 at 3 decimals, and 0 where lossBb is 0. ${PREFLOP_LOSS_OF_ZERO} ${PREFLOP_LOSS_WITHOUT_PLAY}`

const preflopBb = (rounding: string) =>
  `Before the flop: the same number in the solved game, in big blinds. ${rounding} The solved game has its own stacks and raise sizes, so it is this hand's number only where the effective stack is 100 big blinds and the hand's raises are the solved ones. differencesFromSolvedSpot names the stack when it is not 100 big blinds, and the open whenever it differs. It also names a later raise more than 5% from its solved total, and at least one hundredth of the amount unit. An all-in raise is not named.`

const PREFLOP_ENDS =
  "The solved game's two ends at a decision before the flop are minus the solved stack of 100 big blinds, and the solved pot minus the player's own chips in it plus the stack behind of every other player still in the hand. Where the nearest step lies outside an end, the value shows the step next inside."

const LIMIT_NULL =
  'Null when coverage is not_graded, and where the limit cannot be set.'

const FREQUENCY_TEXT =
  "How often the solution takes this action with the player's exact hand, rounded at 4 decimals."

const solvedActionSchema = z.object({
  action: z.string().meta({
    title: 'Action',
    description:
      "The name of the solved action: fold, check, call, bet:<n>% with n the bet over the pot before it in % rounded to a whole number, raise_to:<m>x with m the total on the street after the raise over the bet faced rounded to two decimals, bet:all_in or raise_to:all_in. Two actions that would share a name both show more decimals. On the river a bet or a raise shows the fewest decimals, up to six, whose share or multiple reads back as its own chips in this hand. Before the flop the big blind is the bet faced by the first raise, and the raise to the solved stack of 100 big blinds is raise_to:all_in. Sent back as an action, a name reads as this action, or, where the hand's chips leave at most 15% of the pot behind after a call, as the all-in (across_all_in where the decision has none)."
  }),
  kind: openValue(
    'Kind',
    Object.values(ANALYZE_HAND_SOLVED_ACTION_KIND),
    'After the flop, an all-in is the kind all_in. Before the flop every raise is the kind raise, the raise to 100 big blinds included. '
  ),
  amountBb: nullableNumber(
    'Amount in bb',
    `On the flop and the turn: ${GRADE_NUMBER_TEXTS.solvedAmount} Before the flop: for a raise, the all-in included, the raise's total in the solved game, in big blinds. For a raise other than the all-in, sizeRatio in hand.actions compares the hand's raise with it. Null for a fold and a call.`
  ),
  atThisStack: openValue(
    'At this stack',
    Object.values(ACTION_AT_THIS_STACK),
    "Whether the hand's own game has this action at its solved size, as a share of the hand's real pot or of the real bet faced, with the chips the hand has put in before it. possible: it has; fold, check, call and all_in always are. not_possible: a bet or a raise that, in the hand, would put in all the chips the player has left, at any stack, or, when the hand's stack at the start of the flop is below the solved spot's, would leave behind at most 15% of the pot after a call while at the solved spot's stack it would not; the hand's game does not have it, its frequency and value are those of the solved spot's game, and the loss, the gaps and the close-call gap leave it out. not_judged: before the flop, and where the mark cannot be set. "
  ),
  frequency: share.nullable().meta({
    title: 'Frequency',
    description: `${FREQUENCY_TEXT} Null on the river where the solution never arrives at the decision with this hand, after an earlier river action of the player that the solution never takes with it; the values, the gaps and the loss stay. ${POSTFLOP_FREQUENCY_NULL} ${PREFLOP_FREQUENCY_NULL}`
  }),
  valuePctPot: nullableNumber(
    'Value in % of the pot',
    `The action's value for the player's exact hand when both players then follow the solution, counted from the start of the solved spot's first street, so a fold is negative, in % of the solved pot at the decision, rounded to the nearest at 3 decimals. It never lies outside the results the game allows: from minus the solved spot's stack at the start of the flop to its pot there plus that stack. On the river: in % of the hand's own pot at the decision, never outside the same two ends of the hand's own flop. Before the flop: the expected result of the player's hand class in the solved game when it takes this action, follows the solution before the flop and plays its best response after it, counted from the start of the hand, so a fold is minus what the player has put in, the blind included; in % of the solved pot after a call at the decision, rounded to the nearest at 3 decimals, inside the solved game's two ends. ${PREFLOP_ENDS} Null in a mapped line and where the solution gives no value.`
  ),
  valueBb: nullableNumber(
    'Value in bb',
    `The same value in big blinds, ${REAL_POT_SCALE}, rounded to the nearest at 4 decimals, inside the same two ends. ${preflopBb('Rounded to the nearest at 4 decimals, inside the same two ends.')}`
  ),
  gapToBestPctPot: nullableNumber(
    'Gap to the best action in % of the pot',
    "The best action's value minus this action's value, in % of the solved pot at the decision (on the river, of the hand's own pot at the decision), rounded toward 0 at 3 decimals. Before the flop: the same difference of the two values of the solved game, each inside the solved game's two ends at the decision, in % of the solved pot after a call at the decision, rounded toward 0 at 3 decimals. Given in a mapped line too; null where the solution gives no value, and for an action whose atThisStack is not_possible, unless it is the action the player's action was read as. " +
      BEST_AT_STACK
  ),
  gapToBestBb: nullableNumber(
    'Gap to the best action in bb',
    `The same gap in big blinds, ${REAL_POT_SCALE}, rounded toward 0 at 4 decimals. ${preflopBb('Rounded toward 0 at 4 decimals.')}`
  ),
  typicalValueErrorPctPot: nullableNumber(
    'Typical value error in % of the pot',
    TYPICAL_VALUE_ERROR_TEXT
  ),
  typicalValueErrorBb: nullableNumber(
    'Typical value error in bb',
    TYPICAL_VALUE_ERROR_BB_TEXT
  ),
  valuePrecisionPctPot: nullableNumber(
    'Value precision in % of the pot',
    HAND_VALUE_PRECISION_TEXT
  ),
  valuePrecisionBb: nullableNumber(
    'Value precision in bb',
    'The same precision in big blinds of this hand, rounded up at 4 decimals. Null with valuePrecisionPctPot.'
  )
})

const mappedActionSchema = z.object({
  action: solvedActionSchema.shape.action,
  kind: solvedActionSchema.shape.kind,
  amountBb: nullableNumber('Amount in bb', GRADE_NUMBER_TEXTS.solvedAmount),
  atThisStack: solvedActionSchema.shape.atThisStack,
  frequency: share.nullable().meta({
    title: 'Frequency',
    description: `${FREQUENCY_TEXT} ${OTHER_SIZE_FREQUENCY_NULL}`
  }),
  gapToBestPctPot: solvedActionSchema.shape.gapToBestPctPot,
  gapToBestBb: solvedActionSchema.shape.gapToBestBb,
  valuePrecisionPctPot: solvedActionSchema.shape.valuePrecisionPctPot,
  valuePrecisionBb: solvedActionSchema.shape.valuePrecisionBb
})

const largestPossibleLossPctPot = nullableNumber(
  'Largest possible loss in % of the pot',
  `An upper limit, by the rules of the game: no play at this decision can cost more than this, and no value shown here is farther than this from its true value. In % of the solved pot at the decision (on the river, of the hand's own pot at the decision). On the flop and the turn: where the hand's pot and smaller stack at the start of the flop are the solved spot's, in big blinds, and the real pot equals the solved pot, it is the solved spot's pot at the start of the flop plus twice its stack there, over the solved pot. In any other hand it is that number or a wider one: it covers the results of the hand's own game, and the solved spot's results as this answer converts them. Rounded up at 2 decimals. ${PREFLOP_LIMIT} The loss is never above it, and it is usually far below it. ${LIMIT_NULL}`
)
const largestPossibleLossBb = nullableNumber(
  'Largest possible loss in bb',
  'The same limit in big blinds of the hand, on the scale of lossBb. It can differ from one decision of a hand to the next. Rounded up at 2 decimals. Before the flop: in big blinds, each of the two games in its own, rounded up at 4 decimals. Null with largestPossibleLossPctPot.'
)

const otherSizeSchema = z.object({
  actions: z.array(mappedActionSchema).meta({
    title: 'Solved actions',
    description:
      'The solved actions at the other size. A bet between two solved sizes makes a mapped line, so only the gaps between actions are given.'
  }),
  chosenIndex: count.nullable().meta({
    title: 'Chosen action',
    description:
      "The place in actions of the solved action the player's action was read as at the other size. Null at the open decision, with lossPctPot and lossBb."
  }),
  lossPctPot: nullableNumber(
    'Loss in % of the pot',
    "The best action's value minus the value of the solved action the player's action was read as, at the other size, in % of the solved pot of the decision that the other size reaches, rounded toward 0 at 3 decimals. The best action is one that the hand's game has, and the chosen action's valuePrecision at the other size is taken off, never below 0, as for the loss of the decision."
  ),
  lossBb: nullableNumber(
    'Loss in bb',
    `The same loss in big blinds, ${REAL_POT_SCALE}, rounded toward 0 at 4 decimals.`
  ),
  closeCallGapPctPot: nullableNumber(
    'Close-call gap in % of the pot',
    "The best action's value minus the second best action's value at the other size, in % of the solved pot of the decision that the other size reaches, rounded toward 0 at 3 decimals. Both are taken among the actions that the hand's game has, as for the loss of the decision."
  ),
  largestPossibleLossPctPot: nullableNumber(
    'Largest possible loss in % of the pot',
    `The largest possible loss of the decision at the other size, in % of the solved pot of the decision that the other size reaches, rounded up at 2 decimals. ${LIMIT_NULL}`
  ),
  largestPossibleLossBb: nullableNumber(
    'Largest possible loss in bb',
    'The same limit in big blinds of the hand, on the scale of lossBb, with the solved pot of the decision that the other size reaches. Rounded up at 2 decimals. Null with largestPossibleLossPctPot.'
  )
})

const betBetweenSizesSchema = z
  .object({
    betActionIndex: count.meta({
      title: 'Bet action index',
      description:
        'The place in hand.actions of the bet or raise between two solved sizes. It is often an earlier action, for example the opponent bet this decision answers.'
    }),
    gradedAtSize: openValue(
      'Graded at size',
      ['nearest', 'other'],
      'Which of the two sizes the decision is graded at. nearest: the size nearer to the real size on a ratio scale (the real size squared against the product of the two sizes), not by difference. This tool always grades at nearest. '
    ),
    sizeRatio: z.number().meta({
      title: 'Ratio to the graded size',
      description:
        'The real size over the solved size the decision is graded at, the nearer of the two on a ratio scale, rounded at 3 decimals.'
    }),
    otherSizeRatio: z.number().meta({
      title: 'Ratio to the other size',
      description: 'The real size over the other solved size.'
    }),
    otherSize: otherSizeSchema.nullable().meta({
      title: 'Other size',
      description:
        'The answer at this decision when the bet is read at the other size. Null when that line does not reach the decision.'
    }),
    otherSizeNotAnsweredReason: openValue(
      'Other size not answered reason',
      [
        ANALYZE_HAND_NOT_GRADED_REASON.actionOutsideTree,
        ANALYZE_HAND_NOT_GRADED_REASON.acrossAllIn,
        ANALYZE_HAND_NOT_GRADED_REASON.lineOutsideTree
      ],
      'Why the other size has no answer, when it has none. Null when otherSize is given. '
    ).nullable()
  })
  .nullable()
  .meta({
    title: 'Bet between two sizes',
    description:
      'For a decision after the last bet or raise of the hand that lay between two solved sizes: the answer at the other size beside the graded one. Null otherwise.'
  })

const differenceSchema = z.object({
  kind: differenceKindSchema,
  distanceUnit: z.string().nullable().meta({
    title: 'Distance unit',
    description:
      "lineMaxRatio, sizeRatio, stackDistanceBb, openSizeDistanceBb or potAtFlopDistanceBb, as get_hand names them. sizeRatio is the player's own action size over the solved size, not folded, so it can be under 1; lineMaxRatio is the largest ratio of the line, folded so that 1 is the solved size."
  }),
  distance: z.number().nullable().meta({
    title: 'Distance',
    description:
      'How far this decision is from the solved spot for this kind, in distanceUnit (a stack, open size or pot distance as its size).'
  })
})

const decisionSchema = z.object({
  actionIndex: count.meta({
    title: 'Action index',
    description:
      "The place of the player's action in hand.actions. For the open decision, the place the next action would take: the number of entries of hand.actions."
  }),
  street: openValue('Street', Object.values(ANALYZE_HAND_STREET)),
  potBb: z.number().meta({
    title: 'Pot in bb',
    description:
      'The real pot of this hand before the action, with the blinds, in big blinds.'
  }),
  toCallBb: z.number().meta({
    title: 'To call in bb',
    description:
      'The amount the player must add to call, in big blinds of this hand. 0 when no bet is faced.'
  }),
  chosen: z
    .object({
      kind: openValue('Kind', Object.values(ANALYZE_HAND_ACTION_KIND)),
      streetTotalBb: z.number().meta({ title: 'Street total in bb' }),
      addedBb: z.number().meta({ title: 'Added in bb' }),
      allIn: z.boolean().meta({ title: 'All-in' })
    })
    .nullable()
    .meta({
      title: 'Chosen action',
      description:
        "The player's action, as in hand.actions. Null for the open decision."
    }),
  coverage: openValue(
    'Coverage',
    Object.values(ANALYZE_HAND_COVERAGE),
    'graded: the decision has a loss. frequency_only: the solution gives this hand frequencies here and no value, because it never arrives here with this hand, or too rarely to give it values; or, on the river, because it never or almost never arrives at the play after the action that the player took, or after the one with the highest value, so what that action is worth cannot be told. A call, a fold and a check that ends the hand keep a loss there while another action has a value. not_graded: see notGradedReason. open: the decision the player still faces, after the last action of the hand; it is the last entry, on the flop, the turn or the river, and has no chosen action and no loss. Where the solution gives no grade there, that last entry keeps frequency_only or not_graded, with chosen null and actionIndex equal to the number of entries of hand.actions. '
  ),
  notGradedReason: openValue(
    'Not graded reason',
    Object.values(ANALYZE_HAND_NOT_GRADED_REASON),
    `Null when the decision is graded or open. multiway: three or more players see the flop. spot_not_covered: no solved spot answers this hand; before the flop, no answer exists before the flop, or the table has two players. hand_not_in_range: the solved range does not hold the player's cards. action_outside_tree: the solved tree has no such action here, such as a call before the flop where the tree allows none. across_all_in: an all-in stands where the tree has a sized bet or raise, or a call that leaves chips, or the other way round. line_outside_tree: an earlier action of the hand left the tree, or the tree before the flop ended there, such as after two calls of an all-in, where it lets no fourth player in. node_not_reached: the solution never arrives here with this hand, or too rarely to give it values. Before the flop: either the solution plays another player's earlier actions, as the solved game reads them, with no hand, so it never arrives at this decision, whatever the player's cards and own actions; or it never arrives here with the player's hand class, after an earlier action of the player that it never takes with it, and gives no numbers for it. The decision has no numbers, and calling again gives the same answer. On the flop and the turn coverage is frequency_only. ${RIVER_REASON_TEXT} not_answered_now: no answer is available before the flop now; call again later. The decisions on the flop, the turn and the river are graded as usual. `
  ).nullable(),
  actions: z.array(solvedActionSchema).meta({
    title: 'Solved actions',
    description:
      "Every solved action of the decision, for the player's exact hand, in the order of the solution. Before the flop, for the player's hand class, in the order fold, call, raise. Empty when the decision is not graded."
  }),
  chosenIndex: count.nullable().meta({
    title: 'Chosen action',
    description:
      "The place in actions of the solved action the player's action was read as. Null when actions is empty, and for the open decision."
  }),
  recommendedPlay: gradedRecommendedPlaySchema,
  lossPctPot: nullableNumber('Loss in % of the pot', LOSS_TEXT),
  lossBb: nullableNumber(
    'Loss in bb',
    `The same loss in big blinds, ${REAL_POT_SCALE}, rounded toward 0 at 4 decimals. ${preflopBb('Rounded toward 0 at 4 decimals.')}`
  ),
  largestPossibleLossPctPot,
  largestPossibleLossBb,
  closeCallGapPctPot: nullableNumber(
    'Close-call gap in % of the pot',
    "The best action's value minus the second best action's value, in % of the solved pot at the decision (on the river, of the hand's own pot at the decision), rounded toward 0 at 3 decimals. Before the flop: the second smallest gapToBestPctPot of the actions. 0 where the decision has one action, and, on the flop and the turn, where the hand's game has one action. On the flop and the turn, both are taken among the actions that the hand's game has, as for lossPctPot."
  ),
  closeCallGapBb: nullableNumber(
    'Close-call gap in bb',
    `The same gap in big blinds, ${REAL_POT_SCALE}, rounded toward 0 at 4 decimals. Before the flop: the second smallest gapToBestBb of the actions, in big blinds of the solved game.`
  ),
  valueStatus: openValue(
    'Value status',
    Object.values(ANALYZE_HAND_VALUE_STATUS),
    "given: each action carries its own value, but on the river one that the solution almost never arrives after can have none. mapped_line: on the flop and the turn, the player's action or an earlier action after the flop was matched to a solved size and not exactly; on the river, an action of the flop or the turn was; before the flop, the player's raise or an earlier raise before the flop was; so only the gaps between actions are given. no_value: no value is given here. "
  ),
  precisionPctPot: nullableNumber(
    'Precision in % of the pot',
    `${PRECISION_TEXTS.meaning(`${SOLVED_POT} (on the river, of the hand's own pot at the decision)`)} ${PRECISION_TEXTS.rounded} Null when the decision reads no solved decision, and before the flop. ${PRECISION_TEXTS.nullRule} ${PRECISION_TEXTS.river} valuePrecisionPctPot holds a figure beside each value of the hand.`
  ),
  precisionBb: nullableNumber(
    'Precision in bb',
    `The same precision in big blinds, ${REAL_POT_SCALE}, rounded up at 4 decimals. Null with precisionPctPot.`
  ),
  handReachShare: share.nullable().meta({
    title: 'Hand reach share',
    description:
      "How often the solution arrives at this decision with the player's exact hand: the hand's reach here over its starting weight, rounded at 4 decimals. Null before the flop."
  }),
  opponentReachShare: share.nullable().meta({
    title: 'Opponent reach share',
    description:
      "The share of the opponent's starting range that arrives here, over the opponent's hands that hold no card of the board and no card of the player's hand, rounded at 4 decimals. Null before the flop."
  }),
  sizeMatch: openValue(
    'Size match',
    SHOWN_SIZE_MATCH,
    "How the player's action was read as its solved action, as in hand.actions. Null when it was not read as a solved action. "
  ).nullable(),
  betBetweenSizes: betBetweenSizesSchema,
  differencesFromSolvedSpot: z.array(differenceSchema).meta({
    title: 'Differences from the solved spot',
    description:
      "One entry for each way the graded decision differs from the solved spot: the stack, the open size, the pot at the start of the flop (pot_at_flop, also in a 3-bet or 4-bet pot whose 3-bet or 4-bet is not the solved one, with a distance that can then be 0; get_strategy with scenario shows the solved raises), and each bet or raise of the line matched to a solved size and not exactly. Before the flop, at most one entry per kind, in this order: stack_depth when the effective stack is not 100 big blinds; open_size at the first raise and at every decision after it, when its total differs from the solved open of that decision; raise_mapping when a later raise up to the player's own was matched to a solved size and not exactly. Empty when the decision is not graded."
  })
})

export const analyzeHandOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  hand: handSchema,
  scenario: scenarioSchema,
  nearestSolvedSpots: z.array(nearestSolvedSpotSchema).meta({
    title: 'Nearest solved spots',
    description:
      'The solved spots that can answer this hand, nearest first: by the ratio of the stacks (the larger of the effective stack and depthBb over the smaller), then by open size distance, then the deeper solved stack. Every number of the answer comes from the first entry. Each holds the exact flop of the hand. Empty when no solved spot answers.'
  }),
  decisions: z.array(decisionSchema).meta({
    title: 'Decisions',
    description:
      "The player's decisions, in order, each graded or with the reason it is not graded."
  }),
  coverage: coverageSchemaOf(
    'How the decisions above divide between graded, frequency-only and not graded, by count and by the money the player put in with them. The decision the player still faces, whose chosen is null, is not counted.',
    openValue(
      'Reason',
      Object.values(ANALYZE_HAND_NOT_GRADED_REASON),
      `${COVERAGE_PART_REASON_TEXT}The values mean what notGradedReason of a decision says. `
    ).nullable()
  )
})
