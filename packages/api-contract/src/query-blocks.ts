import {
  CLASSIFICATION_DIMENSION_LIST,
  type DimensionKey
} from '@repo/classification/dimensions'
import { z } from 'zod'

import { IMPORT_ID_PATTERN, LIST_IMPORTS_MAX_LIMIT } from './imports.ts'

export const QUERY_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
export const FLOP_TEXT_PATTERN = /^([2-9TJQKA][cdhs]){3}$/
export const PLAYER_ID_PATTERN = /^[0-9a-f]{32}$/
export const MAX_CURSOR_LENGTH = 512
export const MAX_FLOP_BOARDS = 22_100
export const MAX_FILTER_IMPORTS = LIST_IMPORTS_MAX_LIMIT

export const QUERY_SAMPLE = {
  all: 'all',
  explore: 'explore',
  confirm: 'confirm'
} as const

export const QUERY_INTERVAL_STATUS = {
  returned: 'returned',
  tooFewHands: 'too_few_hands',
  notRequested: 'not_requested',
  noValue: 'no_value',
  noSpread: 'no_spread'
} as const

export const SHOWN_INTERVAL_STATUS = [
  QUERY_INTERVAL_STATUS.returned,
  QUERY_INTERVAL_STATUS.tooFewHands,
  QUERY_INTERVAL_STATUS.noValue,
  QUERY_INTERVAL_STATUS.noSpread
] as const

export const SHOWN_COVERAGE = [
  'graded',
  'frequency_only',
  'not_graded'
] as const

export const SHOWN_NOT_GRADED_REASON = [
  'multiway',
  'spot_not_covered',
  'hand_not_in_range',
  'line_outside_tree',
  'action_outside_tree',
  'across_all_in',
  'node_not_reached',
  'grade_pending'
] as const

export const RIVER_REASON_TEXT =
  'On the river the decision has no numbers when the solution never or almost never arrives there at all, for example after a bet that it never makes, or gives the hand no value there. When the player made a bet, a raise or a first check there, and the solution never or almost never arrives at the play after that action, or after the one with the highest value, coverage is frequency_only, or not_graded with no numbers where the solution never brings this hand to the decision. A call, a fold and a check that ends the hand keep a loss against the best action that has a value, and show none where no other action has one.'

export const NOT_GRADED_REASON_TEXT = `multiway: three or more players see the flop. spot_not_covered: no answer is available for this spot; a decision before the flop of an uploaded hand that shows it is not graded, and no loss counts it. hand_not_in_range: the solved range does not hold the player's cards. line_outside_tree: an earlier action of the hand left the tree, such as a limp before the flop, or the hand goes on where the tree ended, such as before the flop after two calls of an all-in, where the tree lets no fourth player in. action_outside_tree: the solved tree has no such action here. across_all_in: an all-in stands where the tree has a sized bet or raise, or a call that leaves chips, or the other way round. node_not_reached: the solution never arrives here with this hand, or too rarely to give it values; on the flop and the turn coverage is frequency_only, and before the flop the decision has no numbers. ${RIVER_REASON_TEXT} grade_pending: the decision has no grade yet; the analysis of its import brings it, and list_imports shows whether that analysis is under way (processing) or stopped (failed). `

export function notGradedReasonSchema(title: string, what: string) {
  return openValue(
    title,
    SHOWN_NOT_GRADED_REASON,
    `${what}${NOT_GRADED_REASON_TEXT}`
  ).nullable()
}

export const SHOWN_SIZE_MATCH = [
  'no_size',
  'exact',
  'nearest_size',
  'nearest_size_far',
  'all_in'
] as const

export const SHOWN_RAKE_MATCH = ['same_rake', 'other_rake'] as const

export const SHOWN_DIFFERENCE_KIND = [
  'bet_size_mapping',
  'bet_size_mapping_far',
  'own_bet_size_mapping',
  'raise_mapping',
  'stack_depth',
  'open_size',
  'rake',
  'pot_at_flop',
  'solver_precision'
] as const

export const DIMENSION_KEYS = CLASSIFICATION_DIMENSION_LIST.map(
  (dimension) => dimension.key
)

function knownValues(values: readonly string[]) {
  return values.map((value) => `"${value}"`).join(', ')
}

export const ACTION_AT_THIS_STACK = {
  possible: 'possible',
  notPossible: 'not_possible',
  notJudged: 'not_judged'
} as const

export const IMPORTED_AT_THIS_STACK_TEXT =
  "Whether the hand's own game has this action at its solved size, as a share of the hand's real pot or of the real bet faced, with the chips the hand has put in before it. possible: it has; fold, check, call and all_in always are. not_possible: a bet or a raise that, in the hand, would put in all the chips the player has left, at any stack, or, when the hand's stack at the start of the flop is below the solved spot's, would leave behind at most 15% of the pot after a call while at the solved spot's stack it would not; the hand's game does not have it, its frequency and value are those of the solved spot's game, and the loss, the gaps and the close-call gap leave it out, unless it is the action the player took. not_judged: this decision's actions have no mark. "

export const SOLVED_ACTIONS_AT_THIS_STACK = {
  allPossible: 'all_possible',
  someNotPossible: 'some_not_possible',
  notJudged: 'not_judged'
} as const

export function openValue(title: string, values: readonly string[], what = '') {
  return z.string().meta({
    title,
    description: `${what}One of ${knownValues(values)}. A later version may add values; read an unknown value as plain text.`
  })
}

export const count = z.number().int().nonnegative()
export const time = z.iso.datetime()
export const PLAYED_AT_TEXT =
  'When the hand was played, in UTC. For a GGPoker hand it is the time written in the file, which states no time zone.'
export const share = z.number().min(0).max(1)

export const dateSchema = z.string().regex(QUERY_DATE_PATTERN)

export const cursorSchema = z.string().min(1).max(MAX_CURSOR_LENGTH).meta({
  title: 'Cursor',
  description:
    'The nextCursor of the previous page of the same call. A cursor belongs to one call and one state of the data.'
})

function dimensionValuesOf(key: DimensionKey) {
  const dimension = CLASSIFICATION_DIMENSION_LIST.find(
    (each) => each.key === key
  )
  if (dimension === undefined) throw new Error(`No dimension ${key}`)
  return dimension
}

function dimensionFilter(key: DimensionKey) {
  const dimension = dimensionValuesOf(key)
  const [first, ...rest] = dimension.values.map(({ value }) => value)
  if (first === undefined) throw new Error(`The dimension ${key} has no value`)
  const most = dimension.values.length
  return z
    .array(z.enum([first, ...rest]))
    .min(1)
    .max(most)
    .optional()
    .meta({
      title: key,
      description: `Keep the decisions whose ${key} is one of these values, up to ${most}. ${dimension.meaning} The values and their meanings are in get_catalog.`
    })
}

export const dimensionFilterShape = {
  street: dimensionFilter('street'),
  potType: dimensionFilter('potType'),
  playerPosition: dimensionFilter('playerPosition'),
  opponentPosition: dimensionFilter('opponentPosition'),
  playerRole: dimensionFilter('playerRole'),
  opponentRole: dimensionFilter('opponentRole'),
  positionRelative: dimensionFilter('positionRelative'),
  playersAtFlop: dimensionFilter('playersAtFlop'),
  depthBucket: dimensionFilter('depthBucket'),
  stake: dimensionFilter('stake'),
  spotKind: dimensionFilter('spotKind'),
  priorLine: dimensionFilter('priorLine'),
  facingSizeBucket: dimensionFilter('facingSizeBucket'),
  playerSizeBucket: dimensionFilter('playerSizeBucket'),
  preflopRaiseSize: dimensionFilter('preflopRaiseSize'),
  handClass: dimensionFilter('handClass'),
  handGroup: dimensionFilter('handGroup'),
  madeHand: dimensionFilter('madeHand'),
  draw: dimensionFilter('draw'),
  flopHigh: dimensionFilter('flopHigh'),
  flopPairing: dimensionFilter('flopPairing'),
  flopSuits: dimensionFilter('flopSuits'),
  flopConnection: dimensionFilter('flopConnection'),
  cardClass: dimensionFilter('cardClass')
} satisfies Record<DimensionKey, ReturnType<typeof dimensionFilter>>

export const filterShape = {
  ...dimensionFilterShape,
  dateFrom: dateSchema.optional().meta({
    title: 'From date',
    description:
      'The first day of the period, as YYYY-MM-DD, a calendar day in UTC, included. Without it the period starts at the first hand.'
  }),
  dateTo: dateSchema.optional().meta({
    title: 'To date',
    description:
      'The last day of the period, as YYYY-MM-DD, a calendar day in UTC, included. Without it the period ends at the last hand.'
  }),
  sample: z
    .enum([QUERY_SAMPLE.all, QUERY_SAMPLE.explore, QUERY_SAMPLE.confirm])
    .default(QUERY_SAMPLE.all)
    .meta({
      title: 'Sample',
      description:
        'all: every hand. explore or confirm: only the hands of that fixed half of the account. Each hand belongs to one half, drawn once when it is stored, so a pattern found in one half can be checked in the other.'
    }),
  importId: z
    .array(z.string().regex(IMPORT_ID_PATTERN))
    .min(1)
    .max(MAX_FILTER_IMPORTS)
    .optional()
    .meta({
      title: 'Import id',
      description: `Keep only the hands of these imports, up to ${MAX_FILTER_IMPORTS}, that the account's player played and that have been analysed. Each period then holds only these hands in its dates: scope.handsPlayed counts them and the loss in bb per 100 hands divides by them (by scope.handsInSample with sample explore or confirm). The other filters choose among their decisions. A hand that another import stored stays in that import only; hands.repeated of get_import counts such hands, and also a hand repeated within its own file. scope.imports gives each id's hands in the period, null for an id that is not this account's.`
    }),
  flop: z
    .array(z.string().regex(FLOP_TEXT_PATTERN))
    .min(1)
    .max(MAX_FLOP_BOARDS)
    .optional()
    .meta({
      title: 'Flop',
      description: `Keep the decisions after the flop whose flop is exactly one of these boards, up to 22,100 (every board once), written as six characters such as Kh7d2c. The cards may come in any order: Kh7d2c and 2c7dKh are one board. Ks7h2d is another board, though it plays the same; use flopClass to keep both. Decisions before the flop have no flop and are left out by this filter.`
    }),
  flopClass: z
    .array(z.string().regex(FLOP_TEXT_PATTERN))
    .min(1)
    .max(MAX_FLOP_BOARDS)
    .optional()
    .meta({
      title: 'Flop class',
      description: `Keep the decisions after the flop whose flop is in the class of one of these flops, up to 22,100 (every board once), written as six characters such as Kh7d2c. A class holds every board that is the same flop up to a change of suits: Kh7d2c, 2c7dKh and Ks7h2d are one class. With flop as well, a decision must pass both filters. Decisions before the flop have no flop and are left out by this filter.`
    })
}

export const groupKeyPartSchema = z.object({
  dimension: z.string().meta({ title: 'Dimension' }),
  value: z.string().nullable().meta({
    title: 'Value',
    description: 'The value of the dimension, or null when it is empty.'
  })
})

export const solveInputsSchema = z
  .array(
    z.object({
      scenario: z.string().meta({ title: 'Scenario' }),
      depthBb: z.number().meta({ title: 'Stack depth in bb' }),
      openSizeBb: z.number().meta({ title: 'Open size in bb' }),
      rakePercent: z.number().meta({ title: 'Rake in %' }),
      rakeCapBb: z.number().meta({ title: 'Rake cap in bb' }),
      missingOutOfPositionFlopBet: z.boolean().meta({
        title: 'Missing out-of-position flop bet',
        description:
          'True when the tree gives the out-of-position player no bet on the flop, so that line is outside the tree.'
      })
    })
  )
  .meta({
    title: 'Solve inputs',
    description:
      "The inputs of the solved spots that the account's graded and frequency-only decisions use, one entry for each distinct set of inputs. Empty when no decision uses a solved spot. The list is that of scope.dataVersion."
  })

export const dimensionsVersionSchema = count.meta({
  title: 'Dimensions version',
  description:
    'The version of the dimensions of get_catalog and their values. When it changes, read get_catalog again.'
})

export const scopeSchema = z
  .object({
    dateFrom: dateSchema.nullable().meta({ title: 'From date' }),
    dateTo: dateSchema.nullable().meta({ title: 'To date' }),
    sample: openValue('Sample', Object.values(QUERY_SAMPLE)),
    imports: z
      .array(
        z.object({
          importId: z.string().meta({ title: 'Import id' }),
          handsPlayed: count.nullable().meta({
            title: 'Hands played',
            description:
              "The hands of the period from this import that the account's player played and that have been analysed. 0 when the import holds none in the dates, for example when its file is not read yet, when its analysis stopped before any of them, or when each of its hands was stored by another import. get_import tells these cases apart. Null when the id is not an import of this account at the time of the call. An item can turn from 0 to null between two calls with the same dataVersion, when an import that stored no hand is deleted. The handsPlayed of the items add up to scope.handsPlayed."
          })
        })
      )
      .nullable()
      .meta({
        title: 'Imports',
        description:
          'One item for each id of importId, each id once, in sorted order. Null without importId.'
      }),
    handsPlayed: count.meta({
      title: 'Hands played',
      description:
        "The hands of the period that the account's player played and that have been analysed. While jobsInProgress is above 0, more of the player's hands can join them, and the loss after the flop can read low. A hand counts here from its first analysis on, so it can be counted before hands.analyzed of get_import counts it."
    }),
    handsInSample: count.meta({
      title: 'Hands in the sample',
      description:
        'The hands of handsPlayed inside the chosen sample. The loss in bb per 100 hands divides by them.'
    }),
    decisionsInPeriod: count.meta({
      title: 'Decisions in the period',
      description: 'Every decision of the hands of handsPlayed.'
    }),
    decisionsMatched: count.meta({
      title: 'Decisions matched',
      description:
        'The decisions of the sample that pass every filter of the call.'
    }),
    dataVersion: count.meta({
      title: 'Data version',
      description:
        "The version of the account's data that this answer rests on. Two answers with the same data version rest on the same hands and decisions. While jobsInProgress is above 0 it can be lower than the dataVersion of get_account: the newest hands and grades are then not in the totals yet, and a listed decision shows its newest numbers and dimension values."
    }),
    jobsInProgress: count.meta({
      title: 'Jobs in progress',
      description:
        "The pieces of work on the account's hands, such as reading a file or analysing its hands, that have not ended. While it is above 0, the numbers may still change."
    }),
    dimensionsVersion: dimensionsVersionSchema
  })
  .meta({ title: 'Scope' })

export const notAnsweredTextSchema = z.string().nullable().meta({
  title: 'Not answered text',
  description:
    'The reason in words: why there is no answer, and what still answers. Null with notAnsweredReason.'
})

export const COVERAGE_PART_REASON_TEXT =
  'Why the decisions of this part have no grade. Null for the graded and the frequency-only parts. '

const coveragePartOf = (notGradedReason: z.ZodNullable<z.ZodString>) =>
  z.object({
    coverage: openValue('Coverage', SHOWN_COVERAGE),
    notGradedReason,
    text: z.string().nullable().meta({
      title: 'Text',
      description:
        'The same in words: why the decisions of this part have no grade, and what still answers them. Null for the graded part, and for a part with no decision.'
    }),
    decisions: count.meta({ title: 'Decisions' }),
    shareByDecisions: share.nullable().meta({
      title: 'Share by decisions',
      description: 'Null when the block holds no decision.'
    }),
    moneyBb: z.number().meta({
      title: 'Money in bb',
      description:
        'The chips the player put in with these actions, in big blinds: 0 for a fold or a check, the amount paid for a call, the whole amount added for a bet or a raise. Shown at 6 decimals.'
    }),
    shareByMoney: share.nullable().meta({
      title: 'Share by money',
      description: 'Null when the decisions of the block put in no money.'
    })
  })

export const coverageSchemaOf = (
  description: string,
  notGradedReason: z.ZodNullable<z.ZodString>
) =>
  z
    .object({
      decisions: count.meta({ title: 'Decisions' }),
      moneyBb: z.number().meta({
        title: 'Money in bb',
        description:
          'The chips the player put in with every decision of the block, in big blinds, shown at 6 decimals.'
      }),
      parts: z.array(coveragePartOf(notGradedReason)).meta({
        title: 'Parts',
        description:
          'One part for the graded decisions, one for the frequency-only decisions, and one per reason of the decisions without a grade. The shares of each kind add up to 1.'
      })
    })
    .meta({
      title: 'Coverage',
      description
    })

export const coverageReasonSchema = notGradedReasonSchema(
  'Reason',
  COVERAGE_PART_REASON_TEXT
)

export const coverageSchema = coverageSchemaOf(
  'How the decisions of the block divide between graded, frequency-only and not graded, by count and by the money put in.',
  coverageReasonSchema
)

export const estimateSchema = z
  .object({
    value: z.number().nullable().meta({ title: 'Value' }),
    low: z.number().nullable().meta({ title: 'Low end' }),
    high: z.number().nullable().meta({ title: 'High end' }),
    intervalHoldsTrueValueShare: share.nullable().meta({
      title: 'Share of intervals that hold the true value',
      description:
        'How often an interval from this many graded hands holds the true value, as a share from 0 to 1: the lowest share known for a group of this size. Null without an interval, and where the loss counts a graded decision before the flop.'
    }),
    intervalStatus: openValue(
      'Interval status',
      SHOWN_INTERVAL_STATUS,
      'returned: low and high are given. too_few_hands: too few graded hands for an interval. no_value: no value exists. no_spread: the hands show no spread, so no interval can be drawn. '
    )
  })
  .meta({ title: 'Estimate' })

export const differenceKindSchema = openValue(
  'Kind',
  SHOWN_DIFFERENCE_KIND,
  "stack_depth: the hand's effective stack is not the solved depth; before the flop the solved depth is 100 big blinds. open_size: the hand's open is not the solved open; before the flop, at the open and after it. pot_at_flop: the hand's pot at the start of the flop is not the solved one, or in a 3-bet or 4-bet pot its 3-bet or 4-bet is not the solved one; its distance can then be 0. rake: what the hand's game takes from the pot, its rake's rate, its cap or a fixed fee, is not what the solved game takes. bet_size_mapping: a bet of the line is read as a solved bet size that is within a ratio of 25/16 of it, with a solved bet size on each side of it; an all-in does not count as a bet size. bet_size_mapping_far: a bet of the line is read as a solved bet size that is farther than a ratio of 25/16 from it, or that has a solved bet size on one side only. own_bet_size_mapping: the player's own bet was read as a solved size and not exactly. raise_mapping: a raise of the line, the player's own included, was read as a solved size and not exactly. solver_precision: the precision of the solved spot itself; analyze_decisions shows it, and the other tools show the precision in its own fields. "
)

export const valueOnlySchema = z
  .object({ value: z.number().nullable().meta({ title: 'Value' }) })
  .meta({ title: 'Value' })

const RIVER_PRECISION_BODY =
  'an upper limit on what best play from this decision on could still gain against the solution, on average over both players and over the hands that each brings here. In chips it grows as the decision is reached less often, and it is never above largestPossibleLossPctPot.'

const VALUE_PRECISION_BODY =
  "it is the larger of two figures of what best play after the action could still gain against the solution: this hand's own, and an upper limit on the average over both players at the decision that follows the action. For an action that ends the hand, it is the precision of this decision: a figure of the whole decision, not a figure for this hand. It is not a limit on the distance of the value from its true value: largestPossibleLossPctPot is."

export const POSTFLOP_VALUE_PRECISION_TEXT = (pot: string) =>
  `On the flop and the turn: what the hand's best play after this action could still gain against the solution's own later play of the hand, in % of ${pot}. 0 for a fold. Rounded up at 3 decimals.`

export const POSTFLOP_VALUE_PRECISION_READING =
  "It only raises the action's value. Read a gap between two actions against the decision's precision and the larger of their two figures. The decision's precision is an average over every hand; this figure is the hand's own, for one action. A loss has the chosen action's figure taken off already, and what is left still reads against the decision's precision."

export const PRECISION_TEXTS = {
  meaning: (pot: string) =>
    `The precision of the decision, in % of ${pot}: an average of what best play could still gain against the solution. It is this decision's own average. Where the whole solved game's percentage is larger, or where few hands reach this decision, it is the game's percentage instead. The game's percentage is in % of the pot at the start of the flop. Read against this field's pot, in chips it is never below the game's average. It is an average, not a figure for one hand: on the flop and the turn, read a loss or a gap against it, and a gap also against the larger of the two actions' value precisions.`,
  rounded: 'Rounded up at 3 decimals.',
  nullRule:
    "Null when the hand's effective stack, a raise before the flop, or its smaller stack or pot at the start of the flop is not exactly the solved spot's, even where a distance shows 0 after its rounding: the figure is the solved spot's, and none exists for this hand's game. A bet or a raise read at another solved size keeps the figure. Null never means 0; largestPossibleLossPctPot still holds.",
  river: `On the river: ${RIVER_PRECISION_BODY} It is a number at every answered decision, at any stack.`,
  riverOnly: (pot: string) =>
    `The precision of the decision, in % of ${pot}: ${RIVER_PRECISION_BODY}`,
  handValue: (pot: string) =>
    `On the river: the precision of this action's value for the hand, in % of ${pot}. For an action that the other player answers, ${VALUE_PRECISION_BODY} A loss, or a gap between two actions, reads against the larger of the two actions' figures. Rounded up at 3 decimals, never above largestPossibleLossPctPot.`,
  rangeValues: (pot: string) =>
    `The precision of each action's value for this hand, in the order of decision.actions, in % of ${pot}. For an action that the player who is not to act answers, ${VALUE_PRECISION_BODY} A gap between two values of the hand reads against the larger of their two figures. Rounded up at 3 decimals, never above largestPossibleLossPctPot.`
} as const

export const PREFLOP_LIMIT =
  "Before the flop it covers two games at once: the solved game of six players with 100 big blinds each, and the hand's own game as typed, where every player starts with effectiveStack. In each game every result of the player lies between minus the player's stack at the start of the hand and a top end: the pot minus the player's own chips in it, plus the stack behind of every other player still in the hand. The limit is the larger of the two top ends minus the lower of the two bottom ends, each game in its own big blinds, nothing converted, in % of the solved pot after a call at the decision, rounded up at 3 decimals. In a hand that is the solved game itself it is the pot plus the stack behind of every player still in the hand."

export const PREFLOP_IMPORTED_LIMIT =
  "Before the flop it covers two games at once: the solved game of six players with 100 big blinds each, and the hand's own game, where every player starts with the stack that seats shows in get_hand. In each game every result of the player lies between minus the player's stack at the start of the hand and a top end: the pot minus the player's own chips in it, plus the stack behind of every other player still in the hand. The limit is the larger of the two top ends minus the lower of the two bottom ends, each game in its own big blinds, nothing converted, in % of the solved pot after a call at the decision, rounded up at 3 decimals."

export const PREFLOP_IMPORTED_LIMIT_BB =
  'Before the flop: in big blinds, each of the two games in its own, rounded up at 4 decimals.'

export const SOLVED_POT = 'the solved pot at the decision'

const NEAREST_SIZE_TEXT =
  'nearest_size: read as the nearest solved size, not more than 1.5 times larger or smaller. A bet above the largest solved size is nearest_size only when it is also at most the pot. nearest_size_far: read as the nearest solved size, beyond that.'

const RIVER_SIZE_TEXT =
  "On the river a bet or a raise that puts in every chip of the smaller stack is all_in. Any other bet or raise there is exact. The river is answered at the player's own amount, up to the smaller stack."

export const SIZE_MATCH_TEXTS = {
  typed: `no_size: a fold, a check or a call. exact: the size is a solved size, within one hundredth of the amount unit or within 5% of the solved size. ${NEAREST_SIZE_TEXT} all_in: an all-in read as the solved all-in. ${RIVER_SIZE_TEXT}`,
  imported: `How the player's action was read as its solved action. no_size: a fold, a check or a call. exact: the size is a solved size, as a share of the hand's pot or a multiple of the bet it faces, less than one cent from it; before the flop, its total is within 5% of the solved total or less than one cent from it. ${NEAREST_SIZE_TEXT} all_in: an all-in read as the solved all-in. ${RIVER_SIZE_TEXT} Null when the action was not read as a solved action. `,
  nearest: NEAREST_SIZE_TEXT
} as const

export const PREFLOP_LOSS_ABOVE =
  "Before the flop a decision's loss counts only what is above the loss of the solution's own play of the hand there: the gap of the action taken, minus the sum over the solved actions of frequency times gap, with each frequency before its rounding, never below 0. Where the gap of the recommended play, or of its second, is larger than that sum, it is taken off in its place: neither has a loss."

export const PREFLOP_LOSS_OF_ZERO =
  'A loss of 0 there says neither that the action has the highest value, which its gap to the best action says, nor that it is the recommended play: an action worth more than that play has no loss either.'

export const SINGLE_LOSSES_AND_SUMS =
  "Single losses before the flop do not add up to a group's loss in analyze_decisions: a group counts each whole loss and shows the solution's own loss beside it, and a single decision takes that loss off first, or the gap of a recommended play where that is larger. Because a single loss never goes below 0, such losses do not add up to lossAboveSolvedPlayBb100 either."

export const PREFLOP_LOSS_WITHOUT_PLAY =
  "Where the solution never arrives at a decision before the flop with the player's hand class, the loss is the whole gap of the action taken where that gap, in big blinds, is larger than the typical errors of the two actions taken together (the square root of the sum of their squares), and 0 otherwise, also in a mapped line, where the answer shows no typical error."

export const POSTFLOP_LOSS_TEXT =
  "On the flop and the turn the loss is the chosen action's gap to the best action less that action's valuePrecision, never below 0: it counts the player's best play after the action, so a later mistake has its loss at its own decision."

export const POSTFLOP_FREQUENCY_NULL =
  'Null too on the flop and the turn where the solution never or almost never arrives at the decision with this hand; the values, the gaps and the loss stay.'

export const OTHER_SIZE_FREQUENCY_NULL =
  'A null means that the solution never or almost never arrives at the decision at the other size with this hand; the gaps and the loss stay.'

export const PREFLOP_FREQUENCY_NULL =
  "Null too before the flop where the solution never arrives at the decision with the player's hand class; the values, the gaps and the loss stay."

export const GRADE_NUMBER_TEXTS = {
  limitNull:
    'Null when coverage is not_graded and, after the flop, when the hand is not one of two players at the flop.',
  limitBbNull: 'Null with largestPossibleLossPctPot.',
  potBb:
    'The chips in the pot before the action, in big blinds, with every blind, straddle, ante and dead blind. It counts the whole of a bet larger than the chips the player has left. After the flop, each loss, gap and precision in big blinds is converted with the real pot. On the river, the numbers in % of the pot are over it too. The real pot counts only the part of such a bet that the player can match, so it can be below potBb.',
  loss: `The best action's value minus the value of the action the player took, in % of the solved pot at the decision (on the river, of the hand's own pot at the decision), rounded toward 0 at 3 decimals. ${PREFLOP_LOSS_ABOVE} It is in % of the solved game's pot after a call at the decision, rounded toward 0 at 3 decimals, and 0 where lossBb is 0. ${PREFLOP_LOSS_OF_ZERO} ${PREFLOP_LOSS_WITHOUT_PLAY} After the flop the best action leaves out every solved action the hand's own stack cannot make at its solved size (atThisStack not_possible in get_hand), unless it is the action the player took. ${POSTFLOP_LOSS_TEXT} On the river a loss reads against the larger of two actions' valuePrecisionPctPot in get_hand: the best action's and the player's. The hand's own pot at a river decision is the pot of its river game: after a bet that the other player's stack cannot match in full, the part both players can still win, which can be below potBb.`,
  lossBb:
    'The same loss as lossPctPot, in big blinds: converted with the real pot before either is rounded, then rounded toward 0 at 4 decimals. Before the flop: in big blinds of the solved game, not converted with the pot of the hand.',
  closeCallGap:
    "The best action's value minus the second best action's value, in % of the solved pot at the decision (on the river, of the hand's own pot at the decision), rounded toward 0 at 3 decimals. It leaves out the same actions as the loss; with one action left it is 0. Before the flop: in the solved game, in % of its pot after a call at the decision.",
  closeCallGapBb:
    'The same gap in big blinds, converted with the real pot, rounded toward 0 at 4 decimals. Before the flop: in big blinds of the solved game.',
  solvedAmount:
    "For a bet: the size the solved bet means in this hand's pot, its solved amount over the solved pot, times the real pot before the action. For a raise: the size the solved raise means against the bet this hand faces, its solved amount over the bet faced in the solved spot, times the bet faced in this hand; the hand's own raise is matched on that same scale. Both are the player's total on the street after the action, not the chips added. Neither is ever above the all-in amount: a larger size is all-in in this hand, so it shows the all-in amount. For all_in: the all-in amount, the player's total on the street when all-in in this hand, the smaller of the two players' chips for the street. In big blinds, rounded at 2 decimals. Null for a fold, a check and a call."
} as const
