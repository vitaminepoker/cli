import { z } from 'zod'

import { actionsSchema, preflopHandsSchema } from './action-shares.ts'
import {
  count,
  COVERAGE_PART_REASON_TEXT,
  coverageSchema,
  cursorSchema,
  dateSchema,
  differenceKindSchema,
  DIMENSION_KEYS,
  estimateSchema,
  filterShape,
  GRADE_NUMBER_TEXTS,
  groupKeyPartSchema,
  NOT_GRADED_REASON_TEXT,
  notGradedReasonSchema,
  openValue,
  PLAYED_AT_TEXT,
  PLAYER_ID_PATTERN,
  PRECISION_TEXTS,
  PREFLOP_IMPORTED_LIMIT,
  PREFLOP_IMPORTED_LIMIT_BB,
  scopeSchema,
  share,
  SHOWN_COVERAGE,
  SHOWN_NOT_GRADED_REASON,
  SHOWN_SIZE_MATCH,
  SINGLE_LOSSES_AND_SUMS,
  SIZE_MATCH_TEXTS,
  SOLVED_ACTIONS_AT_THIS_STACK,
  SOLVED_POT,
  solveInputsSchema,
  time,
  valueOnlySchema
} from './query-blocks.ts'
import { formatVersionSchema } from './schemas.ts'

export const ANALYZE_DEFAULT_LIMIT = 10
export const ANALYZE_MAX_LIMIT = 15
export const MAX_GROUP_BY = 3
export const MAX_PLAYER_IDS = 200

export const DECISIONS_OF = {
  accountPlayer: 'account_player',
  otherPlayers: 'other_players'
} as const

export type DecisionsOf = (typeof DECISIONS_OF)[keyof typeof DECISIONS_OF]

export const PLAYER_GROUP = 'player'

export const PLAYER_ID_REFUSAL =
  'An id comes from get_hand or from a call grouped by player. A screen name is not an id.'
export const LIST_DEFAULT_LIMIT = 20
export const LIST_MAX_LIMIT = 80

export const ANALYZE_ORDER = {
  lossBb100LowJoint: 'lossBb100LowJoint',
  lossBb100: 'lossBb100',
  lossPctPotPerDecision: 'lossPctPotPerDecision',
  decisions: 'decisions',
  qValue: 'qValue',
  actionGap: 'actionGap'
} as const

export type AnalyzeOrder = (typeof ANALYZE_ORDER)[keyof typeof ANALYZE_ORDER]

export const LIST_ORDER = {
  lossBb: 'lossBb',
  playedAt: 'playedAt',
  random: 'random'
} as const

export type ListOrder = (typeof LIST_ORDER)[keyof typeof LIST_ORDER]

export const Q_STATUS_TEXT =
  "The counts below are over the player's graded decisions of the period (of the sample, with sample explore or confirm). returned: the q-value is given. no_graded_decision: the group has no graded decision. street_share_too_large: on a street of the group, the group holds more than 80% of the player's graded decisions of that street. too_few_other_decisions: on a street of the group, fewer than 2 graded decisions lie outside it. too_few_hands: fewer than 2 hands to compare, in the group or outside it on one of its streets. chosen_by_own_action: a filter or the groups go by the player's own action (playerSizeBucket) and the group has graded decisions before the flop, so no test against the solution's own play holds; the loss stays, and with street in the groups or the filter the groups after the flop keep their q-value. no_spread: on each street of the group, the losses show no spread, so no test can be drawn. "

export const SHOWN_Q_STATUS = [
  'returned',
  'no_graded_decision',
  'street_share_too_large',
  'too_few_other_decisions',
  'too_few_hands',
  'chosen_by_own_action',
  'no_spread'
] as const

const [firstDimension, ...otherDimensions] = DIMENSION_KEYS
if (firstDimension === undefined) throw new Error('No dimension')

export const analyzeDecisionsInputSchema = z.strictObject({
  decisionsOf: z
    .enum([DECISIONS_OF.accountPlayer, DECISIONS_OF.otherPlayers])
    .default(DECISIONS_OF.accountPlayer)
    .meta({
      title: 'Decisions of',
      description:
        "account_player: the player the hands were dealt to. other_players: anyone else in the account's hands, whose losses are null, one player at a time: give one id in playerIds, or group by player alone."
    }),
  playerIds: z
    .array(z.string().regex(PLAYER_ID_PATTERN, PLAYER_ID_REFUSAL))
    .min(1)
    .max(MAX_PLAYER_IDS)
    .optional()
    .meta({
      title: 'Player ids',
      description:
        'With other_players: the ids to measure, from get_hand or from a call grouped by player. At PokerStars an id holds one screen name; at GGPoker, one opponent code on one day.'
    }),
  includeNames: z.boolean().default(false).meta({
    title: 'Include names',
    description:
      'With other_players: true adds the screen name, to the key of each group by player, or to scope.player with one id.'
  }),
  ...filterShape,
  groupBy: z
    .array(z.enum([firstDimension, ...otherDimensions, PLAYER_GROUP]))
    .max(MAX_GROUP_BY)
    .default([])
    .meta({
      title: 'Group by',
      description: `Up to ${MAX_GROUP_BY} dimensions, without repeats. Each combination of their values in the matched decisions is one group. Without it the call returns one group that holds every matched decision. player (alone, with other_players) gives one group per player, most matched decisions first.`
    }),
  orderBy: z
    .enum([
      ANALYZE_ORDER.lossBb100LowJoint,
      ANALYZE_ORDER.lossBb100,
      ANALYZE_ORDER.lossPctPotPerDecision,
      ANALYZE_ORDER.decisions,
      ANALYZE_ORDER.qValue,
      ANALYZE_ORDER.actionGap
    ])
    .optional()
    .meta({
      title: 'Order by',
      description:
        'Without it: lossBb100LowJoint, or decisions with other_players. lossBb100LowJoint, lossBb100, lossPctPotPerDecision and decisions put the largest first, qValue the smallest. actionGap puts first the group with an action farthest from the solver: the largest distance from 0 to the joint interval of a gap. A group without the number goes last. Ties go by the group key; in lossBb100LowJoint first by the larger lossAboveSolvedPlayBb100 (lossBb100 where null).'
    }),
  compareDateFrom: dateSchema.optional().meta({
    title: 'Compare from date',
    description:
      'The first day of a second period to compare with, as YYYY-MM-DD in UTC, included. Give it with compareDateTo. The two periods must not share a day.'
  }),
  compareDateTo: dateSchema.optional().meta({
    title: 'Compare to date',
    description:
      'The last day of the second period, as YYYY-MM-DD in UTC, included.'
  }),
  limit: z
    .number()
    .int()
    .min(1)
    .max(ANALYZE_MAX_LIMIT)
    .default(ANALYZE_DEFAULT_LIMIT)
    .meta({ title: 'Limit', description: 'Groups per page.' }),
  cursor: cursorSchema.optional()
})

export const listDecisionsInputSchema = z.strictObject({
  ...filterShape,
  orderBy: z
    .enum([LIST_ORDER.lossBb, LIST_ORDER.playedAt, LIST_ORDER.random])
    .default(LIST_ORDER.lossBb)
    .meta({
      title: 'Order by',
      description:
        'lossBb (the default): the largest loss first; decisions without a loss last. The order uses the loss as computed at scope.dataVersion, before it is shown, so two rows can stand in another order than their shown numbers. playedAt: the newest first. random: a fixed shuffle set by seed. Ties go by the hand, then by the place in the hand.'
    }),
  seed: z.number().int().min(0).default(0).meta({
    title: 'Seed',
    description:
      'The shuffle of orderBy random. The same seed gives the same order.'
  }),
  limit: z
    .number()
    .int()
    .min(1)
    .max(LIST_MAX_LIMIT)
    .default(LIST_DEFAULT_LIMIT)
    .meta({ title: 'Limit', description: 'Decisions per page.' }),
  cursor: cursorSchema.optional()
})

const nullableNumber = (title: string, description?: string) =>
  z
    .number()
    .nullable()
    .meta(description === undefined ? { title } : { title, description })

const LOSS_AT_THIS_STACK = `Every graded decision of the group counts, at any distance from its solved spot; byInputs.otherInputs holds the part of the decisions that differ from their solved spot. After the flop each decision's loss is the loss list_decisions shows; before the flop it is the whole loss, with the solution's own loss not taken off. Where the decision's actions are marked, it leaves out every solved action the hand's own stack cannot make at its solved size, unless it is the action the player took; where solvedActionsAtThisStack is not_judged, every action is compared. ${SINGLE_LOSSES_AND_SUMS}`

const lossBb100Schema = estimateSchema
  .extend({
    lowJoint: nullableNumber(
      'Joint low end',
      "The low end, moved down so that the low ends of every group of the call can be read together. Before the flop it is the low end of what the player loses beyond the solution's own play: each decision's loss minus its part of solvedPlayLossBb100. Never below 0. Null where solvedPlayLossBb100 is null for chosen_by_own_action."
    )
  })
  .meta({
    title: 'Loss in bb per 100 hands',
    description: LOSS_AT_THIS_STACK
  })

const solvedPlayLossBb100 = nullableNumber(
  "The solution's own play, loss in bb per 100 hands",
  "What the solution's own play of the same hands gives up at the graded decisions before the flop, counted as lossBb100 is. Each such decision adds, over its solved actions, the frequency of the action times its gap to the best action, and nothing where the solution never arrives with the player's hand class. A player who takes each action as often as the solution does reads this much in lossBb100. Decisions after the flop add nothing to it: their reference is the precision. Null without a graded decision before the flop, and null where a filter or the groups go by the player's own action (playerSizeBucket): the solution's play covers every action, and such a part holds only some."
)

const lossAboveSolvedPlayBb100 = estimateSchema.nullable().meta({
  title: "Loss above the solution's own play, in bb per 100 hands",
  description:
    "Before the flop: what the player loses above the solution's own play of the same hands, in bb per 100 hands: lossBb100 minus solvedPlayLossBb100, with its own interval over the player's hands. It is the first number of a habit before the flop, and in a group lossBb100.lowJoint is its joint low end. It is below 0 where the player's decisions are charged less than the solution's own play of the same hands would be. In a group that also holds decisions after the flop, their whole loss is inside it. Null where solvedPlayLossBb100 is null: without a graded decision before the flop, where lossBb100 is the number, and in a group or under a filter by playerSizeBucket. With playerSizeBucket in groupBy only, the total keeps it."
})

const sizePartSchema = z.object({
  graded: count.meta({ title: 'Graded decisions' }),
  gradedHands: count.meta({ title: 'Graded hands' }),
  lossPctPotPerDecision: valueOnlySchema
})

const inputsPartSchema = z.object({
  graded: count.meta({ title: 'Graded decisions' }),
  lossBb100: nullableNumber('Loss in bb per 100 hands'),
  lossPctPotPerDecision: nullableNumber('Loss in % of the pot per decision')
})

const differenceItemSchema = z.object({
  kind: differenceKindSchema,
  decisionsAffected: count.meta({ title: 'Decisions affected' }),
  decisionsAffectedShare: share.nullable().meta({
    title: 'Share of decisions affected',
    description:
      'Over the graded decisions of the group; with other_players, over actions.chancesBesideSolver.'
  }),
  distanceUnit: z.string().nullable().meta({
    title: 'Distance unit',
    description:
      "lineMaxRatio, sizeRatioFolded, stackDistanceBb, openSizeDistanceBb, potAtFlopDistanceBb or precisionPctPot. Null where the kind has no distance. The distance of solver_precision is the precision, over the decisions that closeCallGap.precisionDecisions counts only: those where list_decisions shows a precisionPctPot: the hand has the solved spot's effective stack and raises before the flop, and its stack and pot at the start of the flop; on the river, every graded decision. sizeRatioFolded is the larger of the player's own action size over the solved size and its inverse, so 1 is the solved size and the direction is lost, as in lineMaxRatio; it is taken from the decisions whose own action carries the factor."
  }),
  distanceMedian: nullableNumber(
    'Distance, median',
    'The median distance of the decisions affected, in distanceUnit; distanceUnit says which decisions give a distance. Null where the kind has no distance, and where no decision gives one.'
  ),
  distanceLargest: nullableNumber(
    'Distance, largest',
    'The largest distance of the same decisions, in distanceUnit. Null with distanceMedian.'
  )
})

export const groupStatsSchema = z.object({
  decisions: count.meta({ title: 'Decisions' }),
  hands: count.meta({ title: 'Hands' }),
  graded: count.meta({ title: 'Graded decisions' }),
  gradedHands: count.meta({ title: 'Graded hands' }),
  lossAboveSolvedPlayBb100,
  lossBb100: lossBb100Schema,
  solvedPlayLossBb100,
  lossPctPotPerDecision: estimateSchema.meta({
    title: 'Loss in % of the pot per decision',
    description: `${LOSS_AT_THIS_STACK} Before the flop the pot is that of the solved game after a call, and after the flop the solved pot at the decision (on the river, the hand's own), so a group that mixes streets averages two kinds of pot.`
  }),
  streetBaseline: z
    .object({
      lossPctPotPerDecision: nullableNumber(
        "The player's other decisions, loss in % of the pot per decision",
        "The loss per decision, in % of the pot, of the player's graded decisions of the period (of the sample, with sample explore or confirm) outside this group, on the streets where the group has graded decisions: each street's mean loss, weighted by the group's own graded decisions on that street. The q-value compares the group's loss per decision with it. Before the flop both sides count each loss minus what the solution's own play gives up at that decision (solvedPlayLossBb100), so the number there can be below 0. It does not compare there with the group's own lossPctPotPerDecision, which keeps the whole loss: read lossAboveSolvedPlayBb100 and the q-value. Null when qStatus is not returned."
      ),
      decisions: count.nullable().meta({
        title: 'Other decisions',
        description:
          'How many graded decisions outside this group that loss counts, over the streets where the group has graded decisions. Null when qStatus is not returned.'
      }),
      qValue: nullableNumber(
        'q-value',
        'Does this group lose more per decision than the other decisions of the same street? A small q-value says the difference is unlikely to be chance, over every group of the call. Among the groups with a q-value at or below a level, at most about that share differ by chance alone, on average over many calls, as far as the assumptions of the test hold.'
      ),
      qStatus: openValue('q-value status', SHOWN_Q_STATUS, Q_STATUS_TEXT)
    })
    .meta({ title: 'Street baseline' }),
  bySizeMatch: z
    .object({
      exactSize: sizePartSchema.meta({
        title: 'Exact size',
        description:
          'The graded decisions with no bet or raise of their line read as the nearest solved size and not exactly: the line after the flop, or, for a decision before the flop, the raises up to it.'
      }),
      mappedSize: sizePartSchema
        .extend({
          otherSizeDecisions: count.meta({
            title: 'Decisions at both sizes',
            description:
              'The decisions of mappedSize that also have a loss at the other solved size of a bet between two sizes.'
          }),
          otherSizeLossPctPotPerDecision: nullableNumber(
            'Loss at the other size, in % of the pot per decision',
            'The mean loss at the other size over the decisions of otherSizeDecisions, each in % of the solved pot of the decision that the other size reaches. Null when otherSizeDecisions is 0.'
          ),
          sizesAnswerDifferently: count.meta({
            title: 'Sizes answer differently',
            description:
              "Decisions where the best action at the two solved sizes differs in kind or in amount. Each best action leaves out the solved actions the hand's own stack cannot make, unless it is the action the player took."
          })
        })
        .meta({
          title: 'Mapped size',
          description:
            'The graded decisions with at least one bet or raise of their line read as the nearest solved size and not exactly: the line after the flop, or, for a decision before the flop, the raises up to it. valueStatus is mapped_line there.'
        })
    })
    .meta({ title: 'By size match' }),
  byInputs: z
    .object({
      exactInputs: inputsPartSchema.meta({
        title: 'Exact inputs',
        description:
          'The graded decisions that match their solved spot in every input, within the widths of an exact match.'
      }),
      otherInputs: inputsPartSchema.meta({
        title: 'Other inputs',
        description:
          'The graded decisions that differ from their solved spot in at least one input beyond the widths of an exact match.'
      })
    })
    .meta({ title: 'By inputs' }),
  differencesFromSolvedSpot: z.array(differenceItemSchema).meta({
    title: 'Differences from the solved spot',
    description:
      "With other_players, before the flop: the hand's stack, its open and its rake only, and not the size of the player's own raise at the decision."
  }),
  actions: actionsSchema,
  preflopHands: preflopHandsSchema.nullable(),
  closeCallGap: z
    .object({
      pctPotP25: nullableNumber('25th percentile in % of the pot'),
      pctPotP50: nullableNumber('Median in % of the pot'),
      pctPotP75: nullableNumber('75th percentile in % of the pot'),
      precisionPctPotP50: nullableNumber(
        'Solve precision, median, in % of the pot',
        "The median of the decisions' precision, over the decisions that precisionDecisions counts. Each precision is an average over its decision. Null when precisionDecisions is 0."
      ),
      precisionDecisions: count.meta({
        title: 'Decisions in the precision figures',
        description:
          "The graded decisions of the group whose precision enters precisionPctPotP50 and the distanceMedian and distanceLargest of solver_precision: those with a precision where list_decisions shows one: the hand has the solved spot's effective stack and raises before the flop, and its stack and pot at the start of the flop; on the river, every graded decision. When it equals the decisionsAffected of solver_precision, every decision with a precision enters these three figures."
      })
    })
    .meta({
      title: 'Close-call gap',
      description:
        'The gap between the two best actions, over the graded decisions of the group.'
    }),
  reach: z
    .object({
      handReachShareP50: nullableNumber(
        'Hand reach share, median',
        'The median of handReachShare, as list_decisions shows it, over the graded decisions of the group. Null when no graded decision of the group is after the flop.'
      ),
      opponentReachShareP50: nullableNumber(
        'Opponent reach share, median',
        'The median of opponentReachShare, as list_decisions shows it, over the graded decisions of the group. Null when no graded decision of the group is after the flop.'
      ),
      opponentReachShareMin: nullableNumber(
        'Opponent reach share, lowest',
        'The lowest opponentReachShare over the graded decisions of the group. Null when no graded decision of the group is after the flop.'
      )
    })
    .meta({ title: 'Reach' }),
  resultBb: z
    .object({
      value: z.number().nullable().meta({
        title: 'Value',
        description:
          "What the player won or lost in the group's hands, each hand once, added up in big blinds. It is money won at the table, not a loss against the solution. Null when the group has no hand, and with other_players."
      })
    })
    .meta({
      title: 'Result in bb',
      description: "The player's real result over the group's hands."
    })
})

const analyzedKeyPartSchema = groupKeyPartSchema.extend({
  dimension: z.string().meta({
    title: 'Dimension',
    description: 'A dimension of get_catalog, or player.'
  }),
  value: z.string().nullable().meta({
    title: 'Value',
    description:
      'The value of the dimension, or null when it is empty. For player: the id to send in playerIds.'
  }),
  name: z.string().nullable().meta({
    title: 'Screen name',
    description:
      'The screen name of the player, with includeNames true. Null otherwise, and for every other dimension.'
  })
})

const groupSchema = groupStatsSchema.extend({
  key: z.array(analyzedKeyPartSchema).meta({ title: 'Key' }),
  compare: groupStatsSchema.nullable().meta({
    title: 'Second period',
    description: 'The same numbers for the second period of a comparison.'
  })
})

const totalSchema = z
  .object({
    decisions: count.meta({ title: 'Decisions' }),
    hands: count.meta({ title: 'Hands' }),
    graded: count.meta({
      title: 'Graded decisions',
      description:
        'How many of the decisions counted in decisions are graded: the only ones that lossBb100 and lossPctPotPerDecision count. The decisions before the flop count too where they are graded.'
    }),
    gradedHands: count.meta({ title: 'Graded hands' }),
    lossAboveSolvedPlayBb100,
    lossBb100: estimateSchema,
    solvedPlayLossBb100,
    lossPctPotPerDecision: estimateSchema
  })
  .meta({ title: 'Total' })

const familySchema = z
  .object({
    groupsCompared: count.meta({
      title: 'Groups compared',
      description:
        'Every group of the call. The q-values and the joint ends cover them all. With player in groupBy: the groups of this page only, and scope.players counts every player.'
    }),
    groupsReturned: count.meta({
      title: 'Groups returned',
      description: 'The groups of this page.'
    })
  })
  .meta({
    title: 'Family',
    description:
      'The groups of this call, read together: how many the q-values and the joint low ends compare, and how many this page returns. A call with no groupBy has one group.'
  })

export const OTHER_PLAYER_REASON = 'other_player'

const nullableMoney = z.number().nullable()

const analyzedCoverageSchema = coverageSchema.extend({
  moneyBb: nullableMoney.meta({
    title: 'Money in bb',
    description: `${coverageSchema.shape.moneyBb.meta()?.description ?? ''} Null with other_players.`
  }),
  parts: z
    .array(
      coverageSchema.shape.parts.element.extend({
        notGradedReason: openValue(
          'Reason',
          [...SHOWN_NOT_GRADED_REASON, OTHER_PLAYER_REASON],
          `${COVERAGE_PART_REASON_TEXT}${NOT_GRADED_REASON_TEXT} other_player: only the decisions of the account's player get a grade; what the solver does at the others stands in besideSolver. `
        ).nullable(),
        moneyBb: nullableMoney.meta({
          title: 'Money in bb',
          description: `${coverageSchema.shape.parts.element.shape.moneyBb.meta()?.description ?? ''} Null with other_players.`
        })
      })
    )
    .meta(coverageSchema.shape.parts.meta() ?? {})
})

const otherPlayersHands =
  'With other_players: the hands of the period that hold a decision of the players asked for'

const analyzedScopeSchema = scopeSchema.extend({
  decisionsOf: openValue('Decisions of', Object.values(DECISIONS_OF)),
  handsPlayed: count.meta({
    title: 'Hands played',
    description: `${scopeSchema.shape.handsPlayed.meta()?.description ?? ''} ${otherPlayersHands} and that the account's player played too, analysed or not.`
  }),
  handsInSample: count.meta({
    title: 'Hands in the sample',
    description: `${scopeSchema.shape.handsInSample.meta()?.description ?? ''} With other_players: of handsPlayed and handsWatched.`
  }),
  decisionsInPeriod: count.meta({
    title: 'Decisions in the period',
    description: `${scopeSchema.shape.decisionsInPeriod.meta()?.description ?? ''} With other_players: every decision of the players asked for in the hands of handsPlayed and handsWatched.`
  }),
  handsWatched: count.nullable().meta({
    title: 'Hands watched',
    description: `${otherPlayersHands} and that the account's player only watched. Null with account_player, who has no decision in such a hand.`
  }),
  player: z
    .object({
      id: z.string().meta({ title: 'Player id' }),
      name: z.string().nullable().meta({
        title: 'Screen name',
        description:
          'The screen name, with includeNames true. Null otherwise, and where no other player of the account has this id.'
      })
    })
    .nullable()
    .meta({
      title: 'Player',
      description:
        'With one id in playerIds and no player in groupBy: the player whose decisions the whole answer measures. Null otherwise.'
    }),
  players: count.nullable().meta({
    title: 'Players',
    description:
      'With other_players: how many players have a matched decision in this period. Grouped by player, the pages hold them all, and with a second period also the players matched only there. Null with account_player.'
  })
})

const analyzedSolveInputsSchema = solveInputsSchema.meta({
  title: 'Solve inputs',
  description: `${solveInputsSchema.meta()?.description ?? ''} Always empty with other_players.`
})

export const analyzeDecisionsOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  solveInputs: analyzedSolveInputsSchema,
  scope: analyzedScopeSchema,
  coverage: analyzedCoverageSchema,
  family: familySchema,
  total: totalSchema,
  groups: z.array(groupSchema).meta({ title: 'Groups' }),
  nextCursor: z.string().nullable().meta({ title: 'Next cursor' }),
  compare: z
    .object({
      scope: analyzedScopeSchema,
      coverage: analyzedCoverageSchema,
      family: familySchema,
      total: totalSchema
    })
    .nullable()
    .meta({ title: 'Second period' })
})

const listedDecisionSchema = z.object({
  handId: z.string().meta({
    title: 'Hand id',
    description:
      'The id of the hand in this account. It changes when the import is deleted and stored again; siteHandNumber with actionIndex lasts.'
  }),
  siteHandNumber: z.string().meta({ title: 'Site hand number' }),
  actionIndex: count.meta({ title: 'Action index' }),
  playedAt: time.meta({ title: 'Played at', description: PLAYED_AT_TEXT }),
  street: z.string().meta({ title: 'Street' }),
  playerCards: z.string().nullable().meta({ title: 'Player cards' }),
  board: z.string().meta({
    title: 'Board up to the street',
    description:
      "The board up to this decision's street: three cards on the flop, four on the turn, five on the river, none before the flop. get_hand's hand.board holds the whole board."
  }),
  chosen: z
    .object({
      kind: z.string().meta({ title: 'Kind' }),
      addedBb: z.number().meta({
        title: 'Added in bb',
        description:
          'The chips the action adds, in big blinds: the amount really paid for a call, the whole addition for a bet or a raise, 0 for a fold or a check.'
      }),
      allIn: z.boolean().meta({ title: 'All-in' })
    })
    .meta({ title: 'Chosen action', description: "The player's action." }),
  potBb: z.number().meta({
    title: 'Pot in bb',
    description: GRADE_NUMBER_TEXTS.potBb
  }),
  dimensions: z.array(groupKeyPartSchema).meta({ title: 'Dimensions' }),
  coverage: openValue('Coverage', SHOWN_COVERAGE),
  notGradedReason: notGradedReasonSchema('Reason', ''),
  lossBb: nullableNumber('Loss in bb', GRADE_NUMBER_TEXTS.lossBb),
  lossPctPot: nullableNumber('Loss in % of the pot', GRADE_NUMBER_TEXTS.loss),
  largestPossibleLossPctPot: nullableNumber(
    'Largest possible loss in % of the pot',
    `An upper limit, by the rules of the game: no play at this decision can cost more than this, and no value shown here is farther than this from its true value. In % of the solved pot at the decision (on the river, of the hand's own pot at the decision). On the flop and the turn: where the hand's pot and smaller stack at the start of the flop are the solved spot's, in big blinds, and the real pot equals the solved pot at the decision, it is the solved spot's pot at the start of the flop plus twice its stack there, over the solved pot at the decision. In any other hand it is that number or a wider one: it covers the results of the hand's own game, and the solved spot's results as this answer converts them. Rounded up at 2 decimals. ${PREFLOP_IMPORTED_LIMIT} The loss is never above it, and it is usually far below it. ${GRADE_NUMBER_TEXTS.limitNull}`
  ),
  largestPossibleLossBb: nullableNumber(
    'Largest possible loss in bb',
    `The same limit in big blinds of the hand, on the scale of lossBb. It can differ from one decision of a hand to the next. Rounded up at 2 decimals. ${PREFLOP_IMPORTED_LIMIT_BB} ${GRADE_NUMBER_TEXTS.limitBbNull}`
  ),
  closeCallGapPctPot: nullableNumber(
    'Close-call gap in % of the pot',
    GRADE_NUMBER_TEXTS.closeCallGap
  ),
  solvedActionsAtThisStack: openValue(
    'Solved actions at this stack',
    Object.values(SOLVED_ACTIONS_AT_THIS_STACK),
    "Whether the hand's own stack can make every solved action of the decision at its solved size. all_possible: it can. some_not_possible: at least one solved bet or raise it cannot make; lossBb, lossPctPot and closeCallGapPctPot leave those actions out, unless one is the action the player took, and get_hand shows which in atThisStack. not_judged: where get_hand shows not_judged, and for a decision with no solved actions. "
  ),
  precisionPctPot: nullableNumber(
    'Precision in % of the pot',
    `${PRECISION_TEXTS.meaning(SOLVED_POT)} get_hand shows the actions with their gaps and value precisions. ${PRECISION_TEXTS.nullRule} Null before the flop. ${PRECISION_TEXTS.river} There it is in % of the hand's own pot at the decision, and a loss reads against the larger of two actions' value precisions, the chosen action's and the best action's, which get_hand shows.`
  ),
  sizeMatch: openValue(
    'Size match',
    SHOWN_SIZE_MATCH,
    SIZE_MATCH_TEXTS.imported
  ).nullable(),
  otherSizeLossPctPot: nullableNumber(
    'Loss at the other size, % of the pot',
    "The loss at the other size, in % of the solved pot of the decision that the other size reaches, formed as lossPctPot is, rounded toward 0 at 3 decimals. It leaves out the other size's solved actions the hand's own stack cannot make; get_hand shows which."
  ),
  otherSizeLargestPossibleLossPctPot: nullableNumber(
    'Largest possible loss at the other size, % of the pot',
    `The same limit for the loss at the other size, in % of the solved pot of the decision that the other size reaches. Null when the other size has no answer. ${GRADE_NUMBER_TEXTS.limitNull}`
  ),
  handReachShare: nullableNumber(
    'Hand reach share',
    "How often the solution arrives at this decision with the player's exact hand: the hand's reach here over its starting weight, from 0 to 1, rounded at 4 decimals on the river. Null before the flop, and when coverage is not_graded."
  ),
  opponentReachShare: nullableNumber(
    'Opponent reach share',
    "The share of the opponent's starting range that arrives at this decision, over the opponent's hands that hold no card of the board and no card of the player's hand, from 0 to 1, rounded at 4 decimals on the river. Null before the flop, and when coverage is not_graded."
  )
})

export const listDecisionsOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  solveInputs: solveInputsSchema,
  scope: scopeSchema,
  coverage: coverageSchema,
  decisions: z.array(listedDecisionSchema).meta({ title: 'Decisions' }),
  nextCursor: z.string().nullable().meta({ title: 'Next cursor' })
})
