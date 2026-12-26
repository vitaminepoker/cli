import { z } from 'zod'

import {
  ACTION_AT_THIS_STACK,
  openValue,
  POSTFLOP_VALUE_PRECISION_TEXT,
  PRECISION_TEXTS,
  PREFLOP_LIMIT,
  share,
  SIZE_MATCH_TEXTS
} from './query-blocks.ts'

export const ASKED_SIZE_MATCH = [
  'exact',
  'nearest_size',
  'nearest_size_far',
  'all_in'
] as const

export const DECISION_STREET = {
  preflop: 'preflop',
  flop: 'flop',
  turn: 'turn',
  river: 'river'
} as const

export const DECISION_POSITION_RELATIVE = {
  outOfPosition: 'out_of_position',
  inPosition: 'in_position'
} as const

export const DECISION_ACTION_KIND = {
  fold: 'fold',
  check: 'check',
  call: 'call',
  bet: 'bet',
  raise: 'raise',
  allIn: 'all_in'
} as const

export const DECISION_NEXT = {
  response: 'response',
  flopCards: 'flop_cards',
  turnCard: 'turn_card',
  riverCard: 'river_card',
  handEnds: 'hand_ends'
} as const

export const DECISION_TOOL = {
  getStrategy: 'get_strategy',
  analyzeRanges: 'analyze_ranges'
} as const

export type DecisionTool = (typeof DECISION_TOOL)[keyof typeof DECISION_TOOL]

type ToolTexts = Readonly<Record<DecisionTool, string>>

const inGetStrategy = (tool: DecisionTool, text: string): string =>
  tool === DECISION_TOOL.getStrategy ? ` ${text}` : ''

const nullableNumber = (title: string, description: string) =>
  z.number().nullable().meta({ title, description })

const actionKind = openValue('Kind', Object.values(DECISION_ACTION_KIND))

const showdownRowSchema = z.object({
  showdownShare: share.meta({
    title: 'Showdown share',
    description: 'A share of the pot that a call wins on average.'
  }),
  valuePctPot: z.number().meta({
    title: 'Value in % of the pot',
    description:
      'A call minus a fold at that share: the pot after the call, less its rake, times the share, minus the amount to call, in % of the pot at the decision.'
  }),
  valueBb: z.number().meta({
    title: 'Value in bb',
    description: 'The same value in big blinds.'
  })
})

const facingPlayerSchema = z.object({
  beatsShare: share.meta({
    title: 'Beats share',
    description:
      "The share of the bettor's range at the decision that the player's hand beats at a showdown: each of the bettor's hands counts by its own weight there, without the hands that hold one of the player's cards or that no hand of the player's range can be dealt beside. For a hand that beats only the bettor's bluffs, it is the bettor's bluff share."
  }),
  tiesShare: share.meta({
    title: 'Ties share',
    description: 'The share that the hand ties with.'
  }),
  losesToShare: share.meta({
    title: 'Loses to share',
    description: 'The share that the hand loses to.'
  }),
  showdownShare: share.meta({
    title: 'Showdown share',
    description:
      'beatsShare plus half of tiesShare: the share of the pot that the hand wins on average when it calls. Above callBreakEvenShowdownShare, a call is worth more than a fold against this bettor.'
  }),
  callValueVsFoldPctPot: z.number().meta({
    title: 'Call value against a fold in % of the pot',
    description:
      "The value of a call minus the value of a fold, against the bettor's range at the decision, in % of the pot at the decision."
  }),
  callValueVsFoldBb: z.number().meta({
    title: 'Call value against a fold in bb',
    description: 'The same value in big blinds.'
  })
})

const RIVER_NAME_TEXT =
  "n and m have the fewest decimals, up to 6, that give back this action's own amount, so bet:33.3% where 33% would give a hundredth less; where no such n or m gives it back, the name is the amount itself in amountUnit, such as raise_to:100000.16"

const NAME_START =
  'The name of the action: fold, check, call, bet:<n>% with n the bet over the pot before it in %, raise_to:<m>x with m the new total on the street over the bet faced, bet:all_in or raise_to:all_in. Two actions of one decision never share a name.'

const ASKED_SENT_BACK =
  "After an answer to askedAction, an action sent back without askedAction gives the game without the asked size, so the numbers after it can differ a little from that answer's."

const RANGES_ACTION_NAME_TEXT = `${NAME_START} ${RIVER_NAME_TEXT.charAt(0).toUpperCase()}${RIVER_NAME_TEXT.slice(1)}. Sent back in streetActions or askedAction, the name gives this action. ${ASKED_SENT_BACK}`

const ACTION_NAME_TEXT: ToolTexts = {
  get_strategy: `${NAME_START} On the flop and the turn, n is rounded to a whole number and m at two decimals, and two actions that would share a name both show more decimals; sent back as the next action, a name reads as this action, or, where the hand's chips leave at most 15% of the pot behind after a call, as the all-in (across_all_in where the decision has none). On the river, ${RIVER_NAME_TEXT}; sent back as the next action, the name gives this action. ${ASKED_SENT_BACK} Before the flop the big blind is the bet that the first raise faces, m is the solved raise's own multiple, and the raise to the solved stack of 100 big blinds is raise_to:all_in.`,
  analyze_ranges: RANGES_ACTION_NAME_TEXT
}

const UNDEALT_TEXT: ToolTexts = {
  get_strategy:
    'Null on the river for a hand that no hand of the player who is not to act can be dealt beside: the game holds no play for it, and its weight after its own actions on the street is no reach of play. Null too for a hand of the starting range that the solution never brings to the river on this line: its weight is 0.',
  analyze_ranges:
    'Null for a hand that no hand of the player who is not to act can be dealt beside: the game holds no play for it, and its weight after its own actions on the street is no reach of play.'
}

const NEVER_BROUGHT_TEXT =
  'Null too on the flop and the turn for a hand that the solution never or almost never brings to the decision;'

const POT_AT_DECISION = 'the pot at the decision'

const RIVER_PRECISION_TEXT =
  'It is an average over the decision, not a figure for one hand; valuePrecisionsPctPot holds a figure beside each value of a hand. Rounded up at 3 decimals.'

const VALUE_PRECISION_TEXT = PRECISION_TEXTS.rangeValues(POT_AT_DECISION)

const VALUE_PRECISIONS_TEXT: ToolTexts = {
  get_strategy: `For each action, in the order of decision.actions. ${POSTFLOP_VALUE_PRECISION_TEXT(POT_AT_DECISION)} It only raises the action's value. A gap between two values of the hand reads against the decision's precision and the larger of their two figures. On the river: ${VALUE_PRECISION_TEXT.charAt(0).toLowerCase()}${VALUE_PRECISION_TEXT.slice(1)} Null where the values are null, and where no such figure exists. Absent before the flop, and, on the flop and the turn, in the rows of an answer to allHands or with more than 200 rows: name fewer hands in hands.`,
  analyze_ranges: `${VALUE_PRECISION_TEXT} Null where the values are null.`
}

const VALUE_PRECISIONS_BB_TEXT: ToolTexts = {
  get_strategy:
    'The same precisions in big blinds, rounded up at 4 decimals. Absent and null with valuePrecisionsPctPot.',
  analyze_ranges:
    'The same precisions in big blinds, rounded up at 4 decimals. Null with valuePrecisionsPctPot.'
}

const VALUES_TEXT: ToolTexts = {
  get_strategy:
    "Each action's value for the hand when both players then follow the solution, in the order of decision.actions, in % of the pot at the decision. A value counts from the start of the flop, so a fold is minus what the player put in since the flop. A hand's values are against the whole range of the player who is not to act, also when playerCards names that player. Before the flop: the expected result of the hand class in the solved game when it takes the action, follows the solution before the flop and plays its best response after it, counted from the start of the hand, so a fold is minus what the player has put in, the blind included; in % of the solved pot after a call at the decision, rounded to the nearest at 3 decimals. Null before the flop in a line with a raise read at another size (nearest_size or nearest_size_far in hand.actions).",
  analyze_ranges:
    "Each action's value for the hand when both players then follow the solution, in the order of decision.actions, in % of the pot at the decision. A value counts from the pot given, so a fold is minus what the player put in on the street. A hand's values are against the whole range of the player who is not to act."
}

function askedActionOf(tool: DecisionTool) {
  const texts = {
    solvedAction: {
      get_strategy:
        'The name of the action of decision.actions that holds the numbers of askedAction. Null before the river when the decision holds no action askedAction can be read as, such as a raise where the solved game allows none: the decision is then shown without it.',
      analyze_ranges:
        'The name of the action of decision.actions that holds the numbers of askedAction.'
    },
    sizeMatch: {
      get_strategy: `How askedAction was read. exact: before the river, the asked size is a solved size, within one hundredth of the amount unit or within 5% of it; on the river every asked size other than the all-in is exact. Before the river: ${SIZE_MATCH_TEXTS.nearest} all_in: the asked action is the all-in, or a size that puts in every chip the player has left. Before the flop a raise is compared by its total in big blinds with the solved total. Null with solvedAction. `,
      analyze_ranges:
        'How askedAction was read. exact: the asked size is an action of the decision at its own amount. all_in: the asked action is the all-in, or a size that puts in every chip the player has left. '
    },
    sizeRatio: {
      get_strategy:
        'The asked size over the size of solvedAction, rounded at 3 decimals: 1 for a size answered at its own amount. Null for the all-in.',
      analyze_ranges:
        'The asked size over the size of solvedAction: 1, as every asked size is answered at its own amount. Null for the all-in.'
    },
    otherSolvedAction: {
      get_strategy:
        'The solved size on the other side of the asked size, when the asked size lies between two solved sizes. Null otherwise, and always where the asked size is answered at its own amount.',
      analyze_ranges:
        'Always null in this tool: the asked size stands in the decision at its own amount.'
    }
  } as const satisfies Record<string, ToolTexts>
  const sizeMatchValues: readonly string[] =
    tool === DECISION_TOOL.getStrategy
      ? ASKED_SIZE_MATCH
      : ASKED_SIZE_MATCH.filter(
          (match) => match === 'exact' || match === 'all_in'
        )
  return z.object({
    solvedAction: z.string().nullable().meta({
      title: 'Solved action',
      description: texts.solvedAction[tool]
    }),
    sizeMatch: openValue(
      'Size match',
      sizeMatchValues,
      texts.sizeMatch[tool]
    ).nullable(),
    sizeRatio: z.number().nullable().meta({
      title: 'Size ratio',
      description: texts.sizeRatio[tool]
    }),
    otherSolvedAction: z.string().nullable().meta({
      title: 'Other solved action',
      description: texts.otherSolvedAction[tool]
    }),
    otherSizeRatio: z.number().nullable().meta({
      title: 'Other size ratio',
      description: 'Null with otherSolvedAction.'
    })
  })
}

function facingBetOf(tool: DecisionTool) {
  const player: ToolTexts = {
    get_strategy:
      "With playerCards of the player to act: the hand against the bettor's range. Null without them, with playerCards of the player who is not to act, and when no hand of the bettor's range that counts in beatsShare reaches the decision.",
    analyze_ranges:
      "With playerCards: the hand against the bettor's range. Null without playerCards, and when no hand of the bettor's range that counts in beatsShare reaches the decision."
  }
  return z.object({
    betBb: z.number().meta({
      title: 'Bet in bb',
      description:
        "The bettor's total on the street: the last bet or raise that the acting player faces, in big blinds."
    }),
    potIfCalledBb: z.number().meta({
      title: 'Pot if called in bb',
      description: 'The pot after a call, in big blinds.'
    }),
    rakeIfCalledBb: z.number().meta({
      title: 'Rake if called in bb',
      description:
        'The rake of that pot, in big blinds, at 4 decimals: the exact rake that the solution takes, which can be a fraction of a cent.'
    }),
    callBreakEvenShowdownShare: share.meta({
      title: 'Call break-even showdown share',
      description:
        'The showdown share at which a call is worth the same as a fold: the amount to call over the pot after the call less its rake.'
    }),
    player: facingPlayerSchema.nullable().meta({
      title: 'Player',
      description: player[tool]
    }),
    callValueVsFoldAtShowdownShares: z.array(showdownRowSchema).meta({
      title: 'Call value against a fold at showdown shares',
      description:
        "Eleven rows, for the showdown shares 0, 0.1 and so on to 1: what a call is worth against a fold if the bettor's range lets the hand win that share. They need no hand."
    })
  })
}

export function positionRelativeOf(tool: DecisionTool) {
  const texts: ToolTexts = {
    get_strategy:
      'out_of_position: the player who acts first on each street after the flop. in_position: the other player. ',
    analyze_ranges:
      'out_of_position: the player who acts first on the street. in_position: the other player. '
  }
  return openValue(
    'Position relative',
    Object.values(DECISION_POSITION_RELATIVE),
    texts[tool]
  )
}

function atThisStackOf(tool: DecisionTool, of: 'action' | 'response') {
  if (tool === DECISION_TOOL.analyzeRanges)
    return openValue(
      'At this stack',
      [ACTION_AT_THIS_STACK.possible],
      'Always possible in this tool: the game has every action at its amount. '
    )
  const river =
    'On the river every action is possible: the game is the one of these chips. '
  return openValue(
    'At this stack',
    Object.values(ACTION_AT_THIS_STACK),
    of === 'action'
      ? `Whether the hand's own game has this action at amountBb, with the chips the hand has put in. possible: it has; fold, check, call and all_in always are. not_possible: a bet or a raise that would put in all the chips the player has left, or, when the hand's stack at the start of the flop is below the solved spot's, would leave behind at most 15% of the pot after a call while at the solved spot's stack it would not; its frequency and values are those of the solved spot's game. not_judged: this action has no mark, as every action before the flop. ${river}`
      : `Whether the hand's own game has this response, judged as atThisStack of the player's actions, with the hand's chips after the player's action at the total its name reads as when sent back. Every response of an action marked not_possible is not_possible too, folds and calls included. ${river}`
  )
}

function decisionActionOf(tool: DecisionTool) {
  const texts = {
    responseFrequency: {
      get_strategy:
        "How often the whole range of the player who is not to act takes this action at the decision after the action, each of its hands counted by how often it is there with the hands of the player to act. With playerCards of the player to act, the hands that hold one of those cards are left out; on the river each hand then counts by its own weight there, and the hands that no hand of the player's range can be dealt beside are left out too.",
      analyze_ranges:
        "How often the whole range of the player who is not to act takes this action at the decision after the action, each of its hands counted by how often it is there with the hands of the player to act. With playerCards, each hand counts by its own weight there, and the hands that hold one of those cards, or that no hand of the player's range can be dealt beside, are left out."
    },
    amountBb: {
      get_strategy:
        "The player's total on the street after the action, in big blinds of this hand. On the flop and the turn: a bet's solved share of the hand's pot, or a raise's solved multiple of the bet the hand faces, rounded at 2 decimals; for all_in, the hand's all-in total; a solved bet or raise larger than the chips the player has left shows that all-in total, keeps its solved sizePctPot or raiseMultiple, and is never marked possible; in money, the name sent back reads as the solved share rounded to the hundredth of amountUnit, which can differ from amountBb by up to half that hundredth. On the river: the action's own amount, rounded to the nearest at 6 decimals. Before the flop: the raise's total in the solved game, in its big blinds, the all-in included. Null for a fold, a check and a call.",
      analyze_ranges:
        "The player's total on the street after the action, in big blinds: the action's own amount, rounded to the nearest at 6 decimals. Null for a fold, a check and a call."
    },
    sizePctPot: {
      get_strategy:
        'A bet: the bet over the pot before it, in % of the pot. An all-in with no bet faced: amountBb over potBb, in %. Rounded at 2 decimals on the river. Null otherwise, and always before the flop.',
      analyze_ranges:
        'A bet: the bet over the pot before it, in % of the pot. An all-in with no bet faced: amountBb over potBb, in %. Rounded at 2 decimals. Null otherwise.'
    },
    raiseMultiple: {
      get_strategy:
        'A raise: the new total on the street over the bet faced. An all-in that faces a bet: amountBb over the bet faced. Rounded at 2 decimals on the river. Before the flop: amountBb over the bet faced in the solved game, at 2 decimals. Null otherwise.',
      analyze_ranges:
        'A raise: the new total on the street over the bet faced. An all-in that faces a bet: amountBb over the bet faced. Rounded at 2 decimals. Null otherwise.'
    },
    costIfAlwaysPctPot: {
      get_strategy:
        "What the acting range gives up per time at the decision if every hand always takes this action, against the solution's own play, with the best play of each hand afterwards, against the player who is not to act playing the solution; in % of the pot at the decision. 0 for an action the range already always takes. Best play afterwards can find more than the solution's own play, so a cost can fall below 0: to about minus twice precisionPctPot, and further where few hands reach this decision. Null with playerCards of the player who is not to act, when no hand has values here, before the flop, and on the river.",
      analyze_ranges: 'Always null in this tool.'
    },
    costIfAlwaysBb: {
      get_strategy:
        "The same cost in big blinds, with this hand's pot at the decision. Null with costIfAlwaysPctPot.",
      analyze_ranges: 'Always null in this tool.'
    },
    next: {
      get_strategy:
        "What follows the action. response: the player who is not to act acts next on this street; responses lists that player's actions, and can be empty. flop_cards: the play before the flop ends; add a flop to board to go on. turn_card: the flop ends; add a turn card to board to go on. river_card: the turn ends; add a river card to board to go on. hand_ends: a fold, a called all-in, or a showdown on the river. Before the flop, response means that another seat acts next: add the action to preflopActions and ask again, without playerPosition and playerCards for that seat's decision. ",
      analyze_ranges:
        "What follows the action. response: the player who is not to act acts next on this street; responses lists that player's actions, and can be empty. hand_ends: a fold, or a showdown. "
    },
    responses: {
      get_strategy:
        "When the player who is not to act acts next: each of that player's actions there, with how often that player's whole range takes it. Empty when that player does not act next, or when no hand of that player's range reaches that decision. Always empty before the flop, where several seats can act next.",
      analyze_ranges:
        "When the player who is not to act acts next: each of that player's actions there, with how often that player's whole range takes it. Empty when that player does not act next, or when no hand of that player's range reaches that decision."
    }
  } as const satisfies Record<string, ToolTexts>
  const nextValues: readonly string[] =
    tool === DECISION_TOOL.getStrategy
      ? Object.values(DECISION_NEXT)
      : [DECISION_NEXT.response, DECISION_NEXT.handEnds]
  const response = z.object({
    action: z.string().meta({
      title: 'Action',
      description:
        'The name of the action of the player who is not to act, as in actions.'
    }),
    kind: actionKind,
    atThisStack: atThisStackOf(tool, 'response'),
    rangeFrequency: share.meta({
      title: 'Range frequency',
      description: texts.responseFrequency[tool]
    })
  })
  return z.object({
    action: z
      .string()
      .meta({ title: 'Action', description: ACTION_NAME_TEXT[tool] }),
    kind:
      tool === DECISION_TOOL.getStrategy
        ? openValue(
            'Kind',
            Object.values(DECISION_ACTION_KIND),
            'After the flop an all-in is the kind all_in. Before the flop every raise is the kind raise, the raise to 100 big blinds included. '
          )
        : actionKind,
    amountBb: nullableNumber('Amount in bb', texts.amountBb[tool]),
    sizePctPot: nullableNumber('Size in % of the pot', texts.sizePctPot[tool]),
    raiseMultiple: nullableNumber('Raise multiple', texts.raiseMultiple[tool]),
    atThisStack: atThisStackOf(tool, 'action'),
    rangeFrequency: share.nullable().meta({
      title: 'Range frequency',
      description: `How often the acting player's whole range takes this action here, each hand counted by how often it is at the decision with the hands of the player who is not to act: its weight times the weight of that player's hands that can be dealt beside it. Null when no pair of hands reaches the decision.${inGetStrategy(tool, "Before the flop each hand class of the player to act counts by its number of hands, times its weight, times how often the other seats' play of the line can be dealt beside it.")}`
    }),
    costIfAlwaysPctPot: nullableNumber(
      'Cost if always in % of the pot',
      texts.costIfAlwaysPctPot[tool]
    ),
    costIfAlwaysBb: nullableNumber(
      'Cost if always in bb',
      texts.costIfAlwaysBb[tool]
    ),
    next: openValue('Next', nextValues, texts.next[tool]),
    responses: z.array(response).meta({
      title: 'Responses',
      description: texts.responses[tool]
    })
  })
}

function decisionOf(tool: DecisionTool) {
  const texts = {
    name: {
      get_strategy:
        'The decision in plain words: the street, the board, the actions with their players, and the player to act. Before the flop it says the actions of every seat, the folds included.',
      analyze_ranges:
        'The decision in plain words: the street, the player to act and the pot.'
    },
    potBb: {
      get_strategy:
        'The pot at the decision, with every bet made so far, in big blinds. A number in % of the pot at the decision is in % of this pot. On the river every amount of the street in bb is rounded to the nearest at 6 decimals, so an amount above 0 never shows 0; rakeIfCalledBb shows 4 decimals. Before the flop the blinds are in it, and a number in % of the pot is in % of another pot: the solved pot after a call at the decision, which is potBb plus toCallBb where the blinds and the raises of the hand are the solved ones.',
      analyze_ranges:
        'The pot at the decision, with every bet of the street made so far, in big blinds. A number in % of the pot at the decision is in % of this pot. Every amount of the street in bb is rounded to the nearest at 6 decimals, so an amount above 0 never shows 0; rakeIfCalledBb shows 4 decimals.'
    },
    rangeReachShare: {
      get_strategy:
        "The share of the starting range of the player to act that arrives at this decision: the sum of the hands' weights here over the sum of their starting weights, without the hands that hold a card of the board, or of playerCards when they are those of the player who is not to act. On the river, the hands that no hand of the player who is not to act can be dealt beside leave both sums. The starting range is the range at the start of the flop. Before the flop: the share of all the hands that can be dealt to the player to act that this player's own earlier actions bring here, each hand class counted by its number of hands times its weight; 1 when the player has not acted yet.",
      analyze_ranges:
        "The share of the range given for the player to act that arrives at this decision: the sum of the hands' weights here over the sum of their weights as given, both without the hands that hold a card of the board or that no hand of the player who is not to act can be dealt beside. 1 until the player acts on the street."
    },
    nonActingRangeReachShare: {
      get_strategy:
        'The same share for the range of the player who is not to act, without the hands that hold a card of playerCards when they are those of the player to act. Near 0, the solution almost never takes this line. Before the flop: how often the other seats take their actions of the line, the folds included, counted beside the hands of the player to act; 0 too where rangeReachShare is 0. Rounded at 4 decimals, so a rare line can show 0; a line that another player never takes in the solution answers node_not_reached. rangeReachShare times it, both before the rounding, is how often the solution arrives here, as the player to act sees it. Another seat sees the same line another way, so never multiply or compare the shares of two decisions with different players to act.',
      analyze_ranges:
        'The same share for the range of the player who is not to act, without the hands that hold a card of playerCards. Near 0, the solution almost never takes this line.'
    },
    rangeValuePctPot: {
      get_strategy:
        "What the acting range is worth at this decision when both players then follow the solution: the mean of its hands' values, each hand counted as in rangeFrequency, in % of the pot at the decision. It counts as the values of hands do. Read it against precisionPctPot, on every street. Null with playerCards of the player who is not to act: leave them out to see it. Null when no hand has values here, and before the flop.",
      analyze_ranges:
        "What the acting range is worth at this decision when both players then follow the solution: the mean of its hands' values, each hand counted as in rangeFrequency, in % of the pot at the decision. It counts as the values of hands do. Read it against precisionPctPot. Null when no hand has values here."
    },
    precisionPctPot: {
      get_strategy: `${PRECISION_TEXTS.meaning(POT_AT_DECISION)} ${PRECISION_TEXTS.rounded} ${PRECISION_TEXTS.nullRule} In a 4-bet pot whose 3-bet alone differs from the solved one, every distance is 0; a call with scenario shows the solved raises in hand.preflopActions. ${PRECISION_TEXTS.river} ${RIVER_PRECISION_TEXT} Null before the flop, where typicalValueErrorsPctPot stands beside each hand's values.`,
      analyze_ranges: `${PRECISION_TEXTS.riverOnly(POT_AT_DECISION)} ${RIVER_PRECISION_TEXT}`
    },
    precisionBb: {
      get_strategy:
        "The same precision in big blinds, with this hand's pot at the decision; on the river rounded up at 4 decimals. Null with precisionPctPot.",
      analyze_ranges:
        'The same precision in big blinds, rounded up at 4 decimals.'
    },
    largestPossibleLossPctPot: {
      get_strategy: `An upper limit, by the rules of the game: no play at this decision can cost more than this, and no value shown here is farther than this from its true value. In % of the pot at the decision. After the flop it is never below the hand's pot at the start of the flop plus twice its smaller stack there, over the pot at the decision; it is exactly that number where the hand's pot and smaller stack at the start of the flop are the solved spot's and the pot at the decision is not above the solved spot's pot at the same decision, and always on the river. Elsewhere it can be wider: for example, in the solved spot's game, where an action read at a smaller solved size makes the pot at the decision larger than the solved spot's, it is that sum over the solved spot's pot at the decision. Rounded up at 2 decimals. ${PREFLOP_LIMIT} Null only where the limit cannot be set, and with node_not_reached.`,
      analyze_ranges:
        'An upper limit, by the rules of the game: no play at this decision can cost more than this, and no value shown here is farther than this from its true value. The pot at the start of the street plus both stacks behind, in % of the pot at the decision. Rounded up at 2 decimals.'
    },
    largestPossibleLossBb: {
      get_strategy:
        'The same limit in big blinds, rounded up at 2 decimals. Before the flop: in big blinds, each of the two games in its own, rounded up at 4 decimals. Null with largestPossibleLossPctPot.',
      analyze_ranges: 'The same limit in big blinds, rounded up at 2 decimals.'
    }
  } as const satisfies Record<string, ToolTexts>
  const streets: readonly string[] =
    tool === DECISION_TOOL.getStrategy
      ? Object.values(DECISION_STREET)
      : [DECISION_STREET.river]
  return z.object({
    name: z.string().meta({ title: 'Name', description: texts.name[tool] }),
    street: openValue('Street', streets),
    positionRelative: positionRelativeOf(tool),
    potBb: z.number().meta({
      title: 'Pot in bb',
      description: texts.potBb[tool]
    }),
    toCallBb: z.number().meta({
      title: 'To call in bb',
      description:
        'The amount the player to act must add to call, in big blinds. 0 when no bet is faced.'
    }),
    actingStackBehindBb: z.number().meta({
      title: 'Acting stack behind in bb',
      description:
        'The chips the player to act has left at this decision, before the action, in big blinds. When no bet is faced, actingStackBehindBb over potBb is the stack-to-pot ratio. An all_in puts in exactly this amount. Rounded at 6 decimals; a stack above 0 shows at least 0.000001.'
    }),
    rangeReachShare: share.meta({
      title: 'Range reach share',
      description: texts.rangeReachShare[tool]
    }),
    nonActingRangeReachShare: share.meta({
      title: 'Non-acting range reach share',
      description: texts.nonActingRangeReachShare[tool]
    }),
    rangeValuePctPot: nullableNumber(
      'Range value in % of the pot',
      texts.rangeValuePctPot[tool]
    ),
    rangeValueBb: nullableNumber(
      'Range value in bb',
      'The same value in big blinds. Null with rangeValuePctPot.'
    ),
    precisionPctPot: nullableNumber(
      'Precision in % of the pot',
      texts.precisionPctPot[tool]
    ),
    precisionBb: nullableNumber('Precision in bb', texts.precisionBb[tool]),
    largestPossibleLossPctPot: nullableNumber(
      'Largest possible loss in % of the pot',
      texts.largestPossibleLossPctPot[tool]
    ),
    largestPossibleLossBb: nullableNumber(
      'Largest possible loss in bb',
      texts.largestPossibleLossBb[tool]
    ),
    actions: z.array(decisionActionOf(tool)).meta({
      title: 'Actions',
      description:
        'Every action of the decision, in the order of the solution: fold, check, call, then the bets, raises and all-in by size.'
    })
  })
}

function handRowOf(tool: DecisionTool) {
  const texts = {
    weight: {
      get_strategy:
        "The hand's weight at the decision: its weight in the starting range times the frequencies of the player's own actions on the line. 0 when the solution never takes the line with this hand. Before the flop every hand class starts at 1.",
      analyze_ranges:
        "The hand's weight at the decision: its weight as given times the frequencies of the player's own actions on the street. 0 when the solution never takes the line with this hand."
    },
    valuesBb: {
      get_strategy:
        "The same values in big blinds, with this hand's pot at the decision. Before the flop: in big blinds of the solved game, at 4 decimals; they are this hand's own numbers only where the effective stack is 100 big blinds and the hand's raises are the solved ones. Null with valuesPctPot.",
      analyze_ranges: 'The same values in big blinds. Null with valuesPctPot.'
    }
  } as const satisfies Record<string, ToolTexts>
  const row = z.object({
    hand: z.string().meta({
      title: 'Hand',
      description: `The two cards, the higher card first, in the suits of board.${inGetStrategy(tool, 'Before the flop: the hand class, such as AKs, AKo or 77.')}`
    }),
    weight: z.number().min(0).max(1).meta({
      title: 'Weight',
      description: texts.weight[tool]
    }),
    rangeShare: share.meta({
      title: 'Range share',
      description: `The hand's share of the range at this decision, counted as in rangeFrequency. Over every hand, rangeShare times frequencies adds up to rangeFrequency.${inGetStrategy(tool, 'On the flop and the turn rangeFrequency also counts a hand whose frequencies are null.')} Rounded at 6 decimals; a share above 0 shows at least 0.000001; 0 when no hand of the player who is not to act can be dealt beside it here.${inGetStrategy(tool, 'Before the flop it is the share of the whole hand class.')}`
    }),
    frequencies: z
      .array(share)
      .nullable()
      .meta({
        title: 'Frequencies',
        description: `The hand's frequency of each action, in the order of decision.actions. Rounded frequencies may add up to 0.9999 or 1.0001. ${UNDEALT_TEXT[tool]}${inGetStrategy(tool, `${NEVER_BROUGHT_TEXT} its values stay.`)}${inGetStrategy(tool, "Before the flop a hand class that the player's own earlier actions never bring here has weight 0 and null frequencies.")}`
      }),
    valuesPctPot: z
      .array(z.number())
      .nullable()
      .meta({
        title: 'Values in % of the pot',
        description: `${VALUES_TEXT[tool]} Null where the solution gives the hand no value here.`
      }),
    valuesBb: z.array(z.number()).nullable().meta({
      title: 'Values in bb',
      description: texts.valuesBb[tool]
    }),
    valuePrecisionsPctPot: z.array(z.number()).nullable().optional().meta({
      title: 'Value precisions in % of the pot',
      description: VALUE_PRECISIONS_TEXT[tool]
    }),
    valuePrecisionsBb: z.array(z.number()).nullable().optional().meta({
      title: 'Value precisions in bb',
      description: VALUE_PRECISIONS_BB_TEXT[tool]
    })
  })
  return row
}

function playerOf(tool: DecisionTool) {
  const madeHand: ToolTexts = {
    get_strategy:
      "What the cards make with the board of the decision's street, as madeHand of get_catalog. With madeHand alone in groupBy, it is the key of the player's row in rangeGroups.",
    analyze_ranges:
      "What the cards make with the board, as madeHand of get_catalog. With madeHand alone in groupBy, it is the key of the player's row in rangeGroups."
  }
  const player = z.object({
    cards: z.string().meta({
      title: 'Cards',
      description: 'The cards of playerCards.'
    }),
    inRange: z.boolean().meta({
      title: 'In range',
      description:
        'Whether the cards are a hand of the range of the player to act with a weight above 0 at this decision.'
    }),
    weight: z.number().nullable().meta({
      title: 'Weight',
      description:
        'The weight of the hand at the decision, as in a row of hands. Null when not in range.'
    }),
    frequencies: z
      .array(share)
      .nullable()
      .meta({
        title: 'Frequencies',
        description: `The hand's frequency of each action, in the order of decision.actions. Null when not in range. ${UNDEALT_TEXT[tool]}${inGetStrategy(tool, `${NEVER_BROUGHT_TEXT} its values stay while it is in range.`)}`
      }),
    valuesPctPot: z
      .array(z.number())
      .nullable()
      .meta({
        title: 'Values in % of the pot',
        description: `${VALUES_TEXT[tool]} Null when not in range, or where the solution gives the hand no value.${inGetStrategy(tool, 'Before the flop they can be given also when not in range.')}`
      }),
    valuesBb: z
      .array(z.number())
      .nullable()
      .meta({
        title: 'Values in bb',
        description: `The same values in big blinds.${inGetStrategy(tool, 'Before the flop: in big blinds of the solved game, as in a row of hands.')}`
      }),
    valuePrecisionsPctPot: z
      .array(z.number())
      .nullable()
      .optional()
      .meta({
        title: 'Value precisions in % of the pot',
        description: `${VALUE_PRECISIONS_TEXT[tool]} Null when not in range.`
      }),
    valuePrecisionsBb: z.array(z.number()).nullable().optional().meta({
      title: 'Value precisions in bb',
      description: VALUE_PRECISIONS_BB_TEXT[tool]
    }),
    madeHand: z.string().meta({
      title: 'Made hand',
      description: madeHand[tool]
    }),
    draw: z.string().meta({
      title: 'Draw',
      description:
        'The draw of the cards on the same board, as draw of get_catalog: none with five cards.'
    })
  })
  return player
}

function decisionPartsOf(tool: DecisionTool) {
  return {
    askedAction: askedActionOf(tool),
    facingBet: facingBetOf(tool),
    decision: decisionOf(tool),
    handRow: handRowOf(tool),
    player: playerOf(tool),
    positionRelative: positionRelativeOf(tool)
  }
}

export type DecisionParts = ReturnType<typeof decisionPartsOf>

export const DECISION_PARTS: Readonly<Record<DecisionTool, DecisionParts>> = {
  get_strategy: decisionPartsOf(DECISION_TOOL.getStrategy),
  analyze_ranges: decisionPartsOf(DECISION_TOOL.analyzeRanges)
}
