import { z } from 'zod'

import {
  HAND_BLOCK_TEXT,
  MONEY_BIG_BLIND_TEXT,
  analyzeHandInputSchema,
  echoActionSchema,
  handBlockSchema
} from './hand-analysis.ts'
import {
  count,
  notAnsweredTextSchema,
  openValue,
  share
} from './query-blocks.ts'
import {
  costsIfAlwaysBbSchema,
  costsIfAlwaysPctPotSchema,
  rangeValueAtFlopSchema
} from './range-groups.ts'
import { formatVersionSchema } from './schemas.ts'
import {
  STRATEGY_ACTION_KIND,
  STRATEGY_NOT_ANSWERED_REASON,
  STRATEGY_POSITION_RELATIVE,
  STRATEGY_STREET,
  getStrategyInputSchema,
  lineSolvedSpotSchema,
  preflopBlockInput,
  strategyHandObjectSchema,
  strategyScenarioSchema
} from './strategies.ts'

export const ANALYSIS_GROUP_KEY = {
  flopClass: 'flopClass',
  flopHigh: 'flopHigh',
  flopPairing: 'flopPairing',
  flopSuits: 'flopSuits',
  flopConnection: 'flopConnection',
  handGroup: 'handGroup',
  madeHand: 'madeHand',
  draw: 'draw',
  handClass: 'handClass'
} as const

export const ANALYSIS_ORDER_BY = { share: 'share', cost: 'cost' } as const

export const ANALYSIS_MAX_GROUP_BY = 2
export const ANALYSIS_MAX_RULES = 6
export const ANALYSIS_MAX_RULE_LENGTH = 300
export const ANALYSIS_MAX_LIMIT = 30
export const ANALYSIS_DEFAULT_LIMIT = 15
export const ANALYSIS_HIGHEST_COST_FLOP_CLASSES = 5

const SELECTOR_TEXT =
  'A selector is all, or terms joined by "&", each <key>:<value>, with values joined by "|": the keys of groupBy other than flopClass, with the values that get_catalog lists for them, and hand classes such as AKs for handClass.'

const blockInput = getStrategyInputSchema.shape

export const analyzeStrategyInputSchema = z.strictObject({
  scenario: preflopBlockInput.scenario,
  players: blockInput.players,
  preflopActions: preflopBlockInput.preflopActions,
  amountUnit: blockInput.amountUnit,
  bigBlind: blockInput.bigBlind.meta({
    title: 'Big blind',
    description: MONEY_BIG_BLIND_TEXT
  }),
  smallBlind: blockInput.smallBlind,
  effectiveStack: blockInput.effectiveStack,
  flopActions: analyzeHandInputSchema.shape.flopActions.meta({
    title: 'Actions on the flop',
    description:
      'The actions on the flop before the decision, in order, read as in get_strategy, such as ["check"]. Empty (the default) is the first decision on the flop. The decision asked is the one after the last action, and it is on the flop. Every flop of the solved spot is read with these actions.'
  }),
  where: z
    .string()
    .min(1)
    .max(ANALYSIS_MAX_RULE_LENGTH)
    .optional()
    .meta({
      title: 'Where',
      description: `Keeps only the flops and hands that match, for the whole answer and every rule, such as flopPairing:unpaired&madeHand:nothing. ${SELECTOR_TEXT}`
    }),
  groupBy: z
    .array(z.enum(Object.values(ANALYSIS_GROUP_KEY)))
    .max(ANALYSIS_MAX_GROUP_BY)
    .default([])
    .meta({
      title: 'Group by',
      description:
        "Up to 2 keys, each once; flopClass stands alone. Each combination of their values is one group. flopClass is one flop that stands for its class: every flop equal to it with suits renamed. Send it as the filter flopClass of analyze_decisions or list_decisions to keep the player's own hands on those flops; the filter flop would keep one exact board. The flop keys and the hand keys take the values of get_catalog; handClass is the hand class such as AKs. Without it, groups is empty."
    }),
  orderBy: z
    .enum(Object.values(ANALYSIS_ORDER_BY))
    .default(ANALYSIS_ORDER_BY.share)
    .meta({
      title: 'Order by',
      description:
        "share (the default): the largest groups first. cost: the groups where the first rule costs most first, by the group's share times its cost; it needs rules."
    }),
  limit: z
    .number()
    .int()
    .min(1)
    .max(ANALYSIS_MAX_LIMIT)
    .default(ANALYSIS_DEFAULT_LIMIT)
    .meta({
      title: 'Limit',
      description:
        'Groups to return, in order. More groups may exist; the shares of the rows returned add up to the part of the decision they cover.'
    }),
  rules: z
    .array(z.string().min(1).max(ANALYSIS_MAX_RULE_LENGTH))
    .max(ANALYSIS_MAX_RULES)
    .optional()
    .meta({
      title: 'Rules',
      description: `Simple rules to price at the decision. A rule is clauses joined by ";", each <selector>=<play>, with a selector as in where; the first clause that matches a hand on a flop decides it, and a hand no clause matches plays the solution. A play is an action of decision.actions (every matched hand always takes it), <action>@<percent>% (on each flop that share of the matched hands with values takes it, chosen where it costs least, and the rest take their cheapest other action), or solution. No comma. Examples: madeHand:set|two_pair&draw:none=raise_to:3x;draw:combo_draw=raise_to:3x and flopSuits:monotone=check;all=bet:33%@60%.`
    })
})

const nullableNumber = (title: string, description: string) =>
  z.number().nullable().meta({ title, description })

const costPair = (what: string) => ({
  pctPot: nullableNumber(
    `${what} in % of the pot`,
    `${what}, in % of the pot at the decision, per time at the decision. Null when no hand with values is kept.`
  ),
  bb: nullableNumber(`${what} in bb`, 'The same in big blinds of this hand.')
})

const decisionActionSchema = z.object({
  action: z.string().meta({
    title: 'Action',
    description:
      "The action's name, as get_strategy names it; a rule's play names it."
  }),
  kind: openValue('Kind', Object.values(STRATEGY_ACTION_KIND)),
  amountBb: z.number().nullable().meta({
    title: 'Amount in bb',
    description:
      "The player's total on the street after the action, in big blinds of this hand, as get_strategy shows it. Null for a fold, a check and a call."
  }),
  sizePctPot: z.number().nullable().meta({
    title: 'Size in % of the pot',
    description:
      'A bet: the solved bet over the pot before it, in % of the pot. An all-in with no bet faced: amountBb over potBb, in %. Null otherwise.'
  }),
  raiseMultiple: z.number().nullable().meta({
    title: 'Raise multiple',
    description:
      'A raise: the solved total over the bet faced. An all-in that faces a bet: amountBb over the bet faced. Null otherwise.'
  }),
  frequency: share.nullable().meta({
    title: 'Frequency',
    description:
      "How often the acting player takes the action when at the decision, over every kept flop and hand, each hand counted by how often it is at the decision with the opponent's hands. Without a hand key in where, it is the whole range's frequency; with a hand key, it is the kept hands' frequency. Null when nothing kept reaches the decision."
  })
})

const limit = costPair('The largest possible loss')

const analysisDecisionSchema = z.object({
  position: z.string().meta({
    title: 'Position',
    description: 'The seat of the player to act, as get_catalog names it.'
  }),
  positionRelative: openValue(
    'Position relative',
    Object.values(STRATEGY_POSITION_RELATIVE)
  ),
  street: openValue(
    'Street',
    Object.values(STRATEGY_STREET),
    'Always flop: this tool answers a decision on the flop. '
  ),
  potBb: z.number().meta({
    title: 'Pot in bb',
    description:
      'The pot of this hand at the decision, with every bet made so far, in big blinds; the same on every flop.'
  }),
  toCallBb: z.number().meta({
    title: 'To call in bb',
    description:
      'The amount the player to act must add to call, in big blinds of this hand. 0 when no bet is faced.'
  }),
  reachedShare: share.nullable().meta({
    title: 'Reached share',
    description:
      'How often the actions reach the decision when both players play the solution, over every flop of the scenario, each counted by how often it comes with both ranges. Without where, multiply a cost by it for the cost per flop played. Null when the decision is not answered.'
  }),
  actions: z.array(decisionActionSchema).meta({
    title: 'Actions',
    description:
      'Every action of the decision, in order; every array of the answer follows this order.'
  }),
  precisionPctPot: nullableNumber(
    'Precision in % of the pot',
    "The precision of the decision over the flops, each flop counted by how often it reaches the decision: what best play could still gain against the solution there. Read a cost against it. Null when the effective stack, a raise before the flop, or the smaller stack or the pot at the start of the flop, is not exactly the solved spot's, or when nothing kept reaches the decision. In a 4-bet pot whose 3-bet alone differs from the solved one, every distance of nearestSolvedSpots is 0 and it is null; a call with scenario shows the solved raises in hand.preflopActions."
  ),
  precisionBb: nullableNumber(
    'Precision in bb',
    'The same in big blinds. Null with precisionPctPot.'
  ),
  largestPossibleLossPctPot: limit.pctPot.meta({
    title: 'Largest possible loss in % of the pot',
    description:
      'An upper limit, by the rules of the game: no play at this decision can cost more than this, and no value shown here is farther than this from its true value. Per time at the decision. Rounded up. Null only where the stack at the start of the flop is not known.'
  }),
  largestPossibleLossBb: limit.bb.meta({
    title: 'Largest possible loss in bb',
    description:
      'The same limit in big blinds. Null with largestPossibleLossPctPot.'
  })
})

const analysisValueAtFlopSchema = rangeValueAtFlopSchema.extend({
  valueBb: z.number().meta({
    title: 'Value in bb',
    description:
      "The same value in big blinds, with this hand's pot at the start of the flop. Read both against the precision of a call with no flopActions, an average over every flop of the scenario; get_strategy on one flop shows that flop's own."
  })
})

const groupKeyPartSchema = z.object({
  dimension: openValue('Dimension', Object.values(ANALYSIS_GROUP_KEY)),
  value: z.string().meta({
    title: 'Value',
    description:
      'The value of the key: a flop, a value of get_catalog, or a hand class.'
  })
})

const groupSchema = z.object({
  key: z.array(groupKeyPartSchema).meta({
    title: 'Key',
    description: 'One part per key of groupBy, in its order.'
  }),
  share: share.meta({
    title: 'Share',
    description:
      'The share of the kept hands at the decision that the group holds, counted as frequency counts them.'
  }),
  frequencies: z.array(share).meta({
    title: 'Frequencies',
    description: "The group's frequency of each action."
  }),
  costsIfAlwaysPctPot: costsIfAlwaysPctPotSchema,
  costsIfAlwaysBb: costsIfAlwaysBbSchema,
  rangeValuesAtFlop: z.array(analysisValueAtFlopSchema).meta({
    title: 'Range values at the flop',
    description:
      "As the answer's rangeValuesAtFlop, over the group's flops. Empty when groupBy or where names a hand key."
  }),
  ruleCostsPctPot: z.array(z.number().nullable()).meta({
    title: 'Rule costs in % of the pot',
    description:
      "Each rule's cost inside the group, in the order of rules, over the group's weight. Empty without rules."
  }),
  ruleCostsBb: z.array(z.number().nullable()).meta({
    title: 'Rule costs in bb',
    description: 'The same in big blinds.'
  })
})

const flopClassCostSchema = z.object({
  flopClass: z.string().meta({
    title: 'Flop class',
    description:
      'The flop class: one flop that stands for every flop equal to it with suits renamed.'
  }),
  share: share.meta({
    title: 'Share',
    description:
      'The share of the kept hands at the decision that this flop and the flops it stands for hold.'
  }),
  costPctPot: z.number().meta({
    title: 'Cost in % of the pot',
    description:
      "The rule's cost on this flop alone, with the best play afterwards."
  }),
  costBb: z
    .number()
    .meta({ title: 'Cost in bb', description: 'The same in big blinds.' })
})

const cost = costPair('The cost')
const laterCost = costPair("The cost with the solution's later play")

const ruleSchema = z.object({
  rule: z.string().meta({
    title: 'Rule',
    description:
      'The rule as read, with keys, values and actions in their usual spelling; sent back, it gives the same answer.'
  }),
  coveredShare: share.nullable().meta({
    title: 'Covered share',
    description:
      'The share of the kept hands at the decision that a clause decides; the rest play the solution and cost 0. 0 means the rule matched nothing. Null when nothing kept reaches the decision.'
  }),
  costPctPot: cost.pctPot.meta({
    title: 'Cost in % of the pot',
    description:
      "What the rule gives up per time at the decision, against the solution's own play, with the opponent playing the solution and the best play of each hand afterwards, in % of the pot at the decision. It can be below 0, because the solution itself can be beaten a little: read it against precisionPctPot. Null when no hand with values is kept."
  }),
  costBb: cost.bb,
  costWithSolutionLaterPlayPctPot: laterCost.pctPot.meta({
    title: "Cost with the solution's later play in % of the pot",
    description:
      "The same cost when each hand then follows the solution's own later play, for the same choice of hands. Close to costPctPot, the price is firm; far from it, it rests on the play after this decision. Not a graded loss."
  }),
  costWithSolutionLaterPlayBb: laterCost.bb,
  frequencies: z.array(share).nullable().meta({
    title: 'Frequencies',
    description:
      'How often the player takes each action under the rule. Null when nothing kept reaches the decision.'
  }),
  highestCostFlopClasses: z.array(flopClassCostSchema).meta({
    title: 'Highest cost flop classes',
    description: `Up to ${ANALYSIS_HIGHEST_COST_FLOP_CLASSES} flop classes where the rule costs most, by share times cost. A class's cost can be below 0.`
  })
})

const analysisHandSchema = strategyHandObjectSchema
  .omit({
    board: true,
    playerPosition: true,
    playerCards: true,
    turnActions: true,
    riverActions: true
  })
  .extend({
    actions: z
      .array(
        echoActionSchema.extend({
          solvedAction: echoActionSchema.shape.solvedAction.meta({
            title: 'Solved action',
            description:
              'The name of the solved action this action was read as. Null when the action was not read in a solved tree: an action before the flop that is not graded, or every action from the first one after the flop that was not read as a solved action.'
          })
        })
      )
      .meta(handBlockSchema.shape.actions.meta() ?? {})
  })
  .nullable()
  .meta({
    title: 'Hand',
    description: `${HAND_BLOCK_TEXT} With scenario, players and preflopActions show the table and the play before the flop that it stands for. Its fields from players to flopActions are an input of this tool: send them back, whole or with actions cut, to read the hand again. Null when no solved spot answers, and with not_answered_now.`
  })

export const ANALYZE_STRATEGY_NOT_ANSWERED_REASONS = Object.values(
  STRATEGY_NOT_ANSWERED_REASON
).filter(
  (reason) =>
    reason !== STRATEGY_NOT_ANSWERED_REASON.rangesNeverMeet &&
    reason !== STRATEGY_NOT_ANSWERED_REASON.nodeNotReached
)

export const analyzeStrategyOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  notAnsweredReason: openValue(
    'Not answered reason',
    ANALYZE_STRATEGY_NOT_ANSWERED_REASONS,
    "Null when the decision is answered. spot_not_covered: this tool does not answer the scenario; get_strategy may answer it on one flop; scenario is null when no stack of the scenario is solved; decision is null and every list is empty. multiway: three or more players see the flop. not_answered_now: no answer is available now for this stack. Call again later, or ask a stack of nearestSolvedSpots: set effectiveStack to its depthBb (in money, times bigBlind); the decision's actions, which rules name, can differ there. When nearestSolvedSpots is empty, get_strategy may answer the scenario on one flop. decision is null and every other list is empty. line_outside_tree, no_decision_follows, action_outside_tree: as in get_strategy; decision is the last decision the actions reached, with no frequency, cost or group. across_all_in: the stack cannot pay the play before the flop, or an action or an action of the decision is an all-in where the solved spot has a sized bet or raise; decision is null in the first case and holds no frequency, cost or group in the others; effectiveStack at the depthBb of nearestSolvedSpots (in money, times bigBlind) reads at the solved spot's stack. "
  ).nullable(),
  notAnsweredText: notAnsweredTextSchema,
  failedActionIndex: count.nullable().meta({
    title: 'Failed action index',
    description:
      'The actionIndex in hand.actions of the first action that the solved game cannot take. Null when every action was taken.'
  }),
  hand: analysisHandSchema,
  scenario: strategyScenarioSchema.nullable().meta({
    title: 'Scenario',
    description:
      'The scenario as get_catalog shows it. Null when no stack of the scenario is solved.'
  }),
  nearestSolvedSpots: z.array(lineSolvedSpotSchema).meta({
    title: 'Nearest solved spots',
    description:
      "The solved stacks of the scenario, nearest first, by the ratio of the stacks. Every number comes from the first, counted in this hand's chips. With not_answered_now, only the other stacks this tool answers."
  }),
  rangeValuesAtFlop: z.array(analysisValueAtFlopSchema).meta({
    title: 'Range values at the flop',
    description:
      'One entry per seat at the flop, the seat out of position first: what each range is worth at the start of the flop over the kept flops, each flop counted by how often it comes with both ranges, whatever the decision asked. Empty when where or groupBy names a hand key (a value belongs to a whole range), when where keeps no flop, and when the decision is not answered.'
  }),
  decision: analysisDecisionSchema.nullable().meta({
    title: 'Decision',
    description:
      'The decision after the last action given, over every flop. Null when not covered, with not_answered_now, and when the stack cannot pay the play before the flop.'
  }),
  groups: z.array(groupSchema).meta({
    title: 'Groups',
    description:
      'With groupBy: one row per group, in the order of orderBy, at most limit. A group with no weight has no row.'
  }),
  rules: z.array(ruleSchema).meta({
    title: 'Rules',
    description: 'One row per rule, in the order sent.'
  })
})
