import { z } from 'zod'

import {
  ANALYZE_HAND_VALUE_STATUS,
  gradedRecommendedPlaySchema,
  HAND_VALUE_PRECISION_TEXT,
  TYPED_HAND_AMOUNT_UNIT,
  TYPED_HAND_POSITION,
  nearestSolvedSpotSchema as typedHandSolvedSpotSchema,
  TYPICAL_VALUE_ERROR_BB_TEXT,
  TYPICAL_VALUE_ERROR_TEXT
} from './hand-analysis.ts'
import {
  ACTION_AT_THIS_STACK,
  count,
  coverageReasonSchema,
  coverageSchemaOf,
  differenceKindSchema,
  GRADE_NUMBER_TEXTS,
  IMPORTED_AT_THIS_STACK_TEXT,
  notGradedReasonSchema,
  openValue,
  OTHER_SIZE_FREQUENCY_NULL,
  PLAYED_AT_TEXT,
  POSTFLOP_FREQUENCY_NULL,
  PRECISION_TEXTS,
  PREFLOP_FREQUENCY_NULL,
  PREFLOP_IMPORTED_LIMIT,
  PREFLOP_IMPORTED_LIMIT_BB,
  share,
  SHOWN_COVERAGE,
  SHOWN_NOT_GRADED_REASON,
  SHOWN_RAKE_MATCH,
  SHOWN_SIZE_MATCH,
  SIZE_MATCH_TEXTS,
  SOLVED_POT,
  time
} from './query-blocks.ts'
import { formatVersionSchema } from './schemas.ts'

const HAND_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const SITE_HAND_NUMBER_PATTERN = /^(?:[A-Z]{2})?[0-9]{1,30}$/
const RAKE_MATCH_TEXT =
  "Whether the solved game takes from the pot what this hand's game takes: the rake's rate, its cap and any fixed fee; it stands beside every value in bb. "

const nullableNumber = (title: string, description?: string) =>
  z
    .number()
    .nullable()
    .meta(description === undefined ? { title } : { title, description })

export const getHandInputSchema = z.strictObject({
  handId: z.string().regex(HAND_ID_PATTERN).optional().meta({
    title: 'Hand id',
    description:
      'The handId of a decision or of an earlier answer. Give exactly one of handId and siteHandNumber.'
  }),
  siteHandNumber: z.string().regex(SITE_HAND_NUMBER_PATTERN).optional().meta({
    title: 'Site hand number',
    description:
      "The site's number of the hand, as the file writes it: digits for PokerStars, two capital letters and digits for GGPoker (for example RC2000000001). It lasts across a deleted and stored-again import."
  }),
  includeNames: z.boolean().default(false).meta({
    title: 'Include names',
    description:
      'True adds the screen names of the hand. False (the default) shows seats and positions only.'
  })
})

const OTHER_SIZE_REASON = SHOWN_NOT_GRADED_REASON.filter(
  (reason) => reason !== 'grade_pending'
)

const atThisStack = openValue(
  'At this stack',
  Object.values(ACTION_AT_THIS_STACK),
  IMPORTED_AT_THIS_STACK_TEXT
)

const valuePrecisionPctPot = nullableNumber(
  'Value precision in % of the pot',
  HAND_VALUE_PRECISION_TEXT
)
const valuePrecisionBb = nullableNumber(
  'Value precision in bb',
  'The same precision in big blinds of this hand, rounded up at 4 decimals. Null with valuePrecisionPctPot.'
)

const mappedActionSchema = z.object({
  kind: openValue('Kind', ['fold', 'check', 'call', 'bet', 'raise', 'all_in']),
  amountBb: nullableNumber('Amount in bb', GRADE_NUMBER_TEXTS.solvedAmount),
  atThisStack,
  frequency: share.nullable().meta({
    title: 'Frequency',
    description: `How often the solution takes this action with the player's hand at the other size. ${OTHER_SIZE_FREQUENCY_NULL}`
  }),
  gapToBestPctPot: nullableNumber(
    'Gap to the best action, % of the pot',
    "The best action's value minus this action's value, in % of the solved pot at the decision, rounded toward 0 at 3 decimals. The best action leaves out every action whose atThisStack is not_possible, unless it is the action the player took. Null where the solution gives no value, and for an action whose atThisStack is not_possible, unless it is the action the player took."
  ),
  gapToBestBb: nullableNumber(
    'Gap to the best action, in bb',
    'The same gap in big blinds, converted with the real pot, rounded toward 0 at 4 decimals.'
  ),
  valuePrecisionPctPot,
  valuePrecisionBb
})

const solvedActionSchema = z.object({
  kind: openValue('Kind', ['fold', 'check', 'call', 'bet', 'raise', 'all_in']),
  amountBb: nullableNumber(
    'Amount in bb',
    `On the flop and the turn: ${GRADE_NUMBER_TEXTS.solvedAmount} On the river: the solved size in the hand's own chips, the player's total on the street after the action, in big blinds, rounded to the nearest at 6 decimals; null for a fold, a check and a call. Before the flop: the raise's total in the solved game, in big blinds, the all-in included; null for a fold and a call.`
  ),
  atThisStack,
  frequency: share.nullable().meta({
    title: 'Frequency',
    description: `How often the solution takes this action with the player's hand (before the flop, with its hand class). Null on the river where the solution never arrives at the decision with this hand, after an earlier river action of the player that the solution never takes with it; the values, the gaps and the loss stay. ${POSTFLOP_FREQUENCY_NULL} ${PREFLOP_FREQUENCY_NULL}`
  }),
  valuePctPot: nullableNumber(
    'Value in % of the pot',
    "The action's value for the player's hand, counted from the start of the flop, so a fold is negative, in % of the solved pot at the decision, rounded to the nearest at 3 decimals. It never lies outside the results the game allows: from minus the solved spot's stack at the start of the flop to its pot there plus that stack. On the river: in % of the hand's own pot at the decision, counted from the start of the flop, never outside the same two ends of the hand's own flop. Before the flop: the expected result of the player's hand class in the solved game, counted from the start of the hand, so a fold is minus what the player has put in, in % of the solved pot after a call at the decision. Null in a mapped line and where the solution gives no value."
  ),
  valueBb: nullableNumber(
    'Value in bb',
    'The same value in big blinds: the chips over the solved pot at the decision, times the real pot, over the big blind, rounded to the nearest at 4 decimals, inside the same two ends. Before the flop: in big blinds of the solved game. Read it beside rakeMatch.'
  ),
  gapToBestPctPot: nullableNumber(
    'Gap to the best action, % of the pot',
    "The best action's value minus this action's value, in % of the solved pot at the decision (on the river, of the hand's own pot at the decision), rounded toward 0 at 3 decimals. The best action leaves out every action whose atThisStack is not_possible, unless it is the action the player took. Before the flop: in the solved game, in % of its pot after a call at the decision. Given in a mapped line too; null where the solution gives no value, and for an action whose atThisStack is not_possible, unless it is the action the player took."
  ),
  gapToBestBb: nullableNumber(
    'Gap to the best action, in bb',
    'The same gap in big blinds, converted with the real pot, rounded toward 0 at 4 decimals. Before the flop: in big blinds of the solved game.'
  ),
  typicalValueErrorPctPot: nullableNumber(
    'Typical value error in % of the pot',
    TYPICAL_VALUE_ERROR_TEXT
  ),
  typicalValueErrorBb: nullableNumber(
    'Typical value error in bb',
    TYPICAL_VALUE_ERROR_BB_TEXT
  ),
  valuePrecisionPctPot,
  valuePrecisionBb
})

const PRECISION_TEXT = `${PRECISION_TEXTS.meaning(SOLVED_POT)} ${PRECISION_TEXTS.nullRule} Null before the flop. ${PRECISION_TEXTS.river} There it is in % of the hand's own pot at the decision, rounded up at 3 decimals, and valuePrecisionPctPot holds a figure beside each value of the hand.`

const PRECISION_BB_TEXT =
  "The same precision in big blinds, converted with the real pot: the % figure over 100, times the real pot, over the big blind, rounded up at 4 decimals. Null with precisionPctPot, and when the decision has no real pot. On the river: the decision's own figure in big blinds of this hand, rounded up at 4 decimals from the figure before its rounding, so it can differ in the last decimal from the shown % figure converted."

const largestPossibleLossPctPot = nullableNumber(
  'Largest possible loss in % of the pot',
  `An upper limit, by the rules of the game: no play at this decision can cost more than this, and no value shown here is farther than this from its true value. In % of the solved pot at the decision (on the river, of the hand's own pot at the decision). On the flop and the turn: where the hand's pot and smaller stack at the start of the flop are the solved spot's, in big blinds, and the real pot equals the solved pot at the decision, it is the solved spot's pot at the start of the flop plus twice its stack there, over the solved pot at the decision. In any other hand it is that number or a wider one: it covers the results of the hand's own game, and the solved spot's results as this answer converts them. Rounded up at 2 decimals. ${PREFLOP_IMPORTED_LIMIT} The loss is never above it, and it is usually far below it. ${GRADE_NUMBER_TEXTS.limitNull}`
)
const largestPossibleLossBb = nullableNumber(
  'Largest possible loss in bb',
  `The same limit in big blinds of the hand, on the scale of lossBb. It can differ from one decision of a hand to the next. Rounded up at 2 decimals. ${PREFLOP_IMPORTED_LIMIT_BB} ${GRADE_NUMBER_TEXTS.limitBbNull}`
)

const otherSizeAnswerSchema = z.object({
  actions: z.array(mappedActionSchema).meta({
    title: 'Solved actions',
    description:
      'A bet between two solved sizes makes a mapped line, so only the gaps between actions are given.'
  }),
  chosenIndex: count.nullable().meta({
    title: 'Chosen action',
    description: 'The place in actions of the action the player took.'
  }),
  lossBb: nullableNumber('Loss in bb', GRADE_NUMBER_TEXTS.lossBb),
  lossPctPot: nullableNumber('Loss in % of the pot', GRADE_NUMBER_TEXTS.loss),
  closeCallGapPctPot: nullableNumber(
    'Close-call gap in % of the pot',
    GRADE_NUMBER_TEXTS.closeCallGap
  ),
  largestPossibleLossPctPot,
  largestPossibleLossBb
})

const differenceSchema = z.object({
  kind: differenceKindSchema,
  distanceUnit: z.string().nullable().meta({
    title: 'Distance unit',
    description:
      "lineMaxRatio, sizeRatio, stackDistanceBb, openSizeDistanceBb or potAtFlopDistanceBb. sizeRatio is the player's own action size over the solved size, not folded, so it can be under 1; lineMaxRatio is the largest ratio of the line, folded so that 1 is the solved size. Null for rake, which has no distance: rakeMatch says whether the rake differs."
  }),
  distance: nullableNumber(
    'Distance',
    'How far this decision is from the solved spot for this kind, in distanceUnit (a stack, open size or pot distance as its size).'
  )
})

const solvedSpotInputs = typedHandSolvedSpotSchema.shape

const nearestSolvedSpotSchema = z.object({
  board: z.string().meta({
    title: 'Solved board',
    description:
      "The flop of the solved spot: the hand's flop, or the same flop with its suits renamed, which plays the same."
  }),
  depthBb: solvedSpotInputs.depthBb,
  openSizeBb: solvedSpotInputs.openSizeBb,
  rakePercent: solvedSpotInputs.rakePercent,
  rakeCapBb: solvedSpotInputs.rakeCapBb,
  stackDistanceBb: nullableNumber('Stack distance in bb'),
  openSizeDistanceBb: nullableNumber('Open size distance in bb'),
  potAtFlopDistanceBb: nullableNumber('Pot at the flop distance in bb'),
  stackToPotRatioAtFlop: nullableNumber(
    'Stack-to-pot ratio at the flop',
    "This hand's own smaller stack at the start of the flop over its own pot at the start of the flop, not the solved spot's."
  ),
  solvedStackToPotRatio: nullableNumber(
    'Solved stack-to-pot ratio',
    "This solved spot's stack at the start of the flop over its pot at the start of the flop."
  ),
  rakeMatch: openValue(
    'Rake match',
    SHOWN_RAKE_MATCH,
    RAKE_MATCH_TEXT
  ).nullable()
})

const handDecisionSchema = z.object({
  actionIndex: count.meta({ title: 'Action index' }),
  street: z.string().meta({ title: 'Street' }),
  potBb: z.number().meta({
    title: 'Pot in bb',
    description: GRADE_NUMBER_TEXTS.potBb
  }),
  chosen: z
    .object({
      kind: z.string().meta({ title: 'Kind' }),
      streetTotalBb: z.number().meta({
        title: 'Street total in bb',
        description:
          "The player's total on the street after the action, in big blinds, the blind included before the flop. The solved actions' amountBb are totals on the street too."
      }),
      addedBb: z.number().meta({
        title: 'Added in bb',
        description:
          'The chips the action adds, in big blinds: the amount really paid for a call, the whole addition for a bet or a raise, 0 for a fold or a check.'
      }),
      allIn: z.boolean().meta({ title: 'All-in' })
    })
    .meta({
      title: 'Chosen action',
      description: "The player's action, as in hand.actions."
    }),
  coverage: openValue('Coverage', SHOWN_COVERAGE),
  notGradedReason: notGradedReasonSchema('Reason', ''),
  actions: z.array(solvedActionSchema).meta({ title: 'Solved actions' }),
  chosenIndex: count.nullable().meta({
    title: 'Chosen action',
    description: 'The place in actions of the action the player took.'
  }),
  recommendedPlay: gradedRecommendedPlaySchema,
  lossPctPot: nullableNumber('Loss in % of the pot', GRADE_NUMBER_TEXTS.loss),
  lossBb: nullableNumber('Loss in bb', GRADE_NUMBER_TEXTS.lossBb),
  largestPossibleLossPctPot,
  largestPossibleLossBb,
  closeCallGapPctPot: nullableNumber(
    'Close-call gap in % of the pot',
    GRADE_NUMBER_TEXTS.closeCallGap
  ),
  closeCallGapBb: nullableNumber(
    'Close-call gap in bb',
    GRADE_NUMBER_TEXTS.closeCallGapBb
  ),
  valueStatus: openValue(
    'Value status',
    Object.values(ANALYZE_HAND_VALUE_STATUS),
    'given: each action carries its own value, but on the river one that the solution almost never arrives after can have none. mapped_line: the line was mapped to a solved size, so only the gaps between actions are given (before the flop, a raise up to the decision). no_value: the solution gives no value here. '
  ),
  precisionPctPot: nullableNumber('Precision in % of the pot', PRECISION_TEXT),
  precisionBb: nullableNumber('Precision in bb', PRECISION_BB_TEXT),
  handReachShare: nullableNumber(
    'Hand reach share',
    "How often the solution arrives at this decision with the player's exact hand: the hand's reach here over its starting weight, from 0 to 1, rounded at 4 decimals on the river. Null before the flop, and when coverage is not_graded."
  ),
  opponentReachShare: nullableNumber(
    'Opponent reach share',
    "The share of the opponent's starting range that arrives at this decision, over the opponent's hands that hold no card of the board and no card of the player's hand, from 0 to 1, rounded at 4 decimals on the river. Null before the flop, and when coverage is not_graded."
  ),
  sizeMatch: openValue(
    'Size match',
    SHOWN_SIZE_MATCH,
    SIZE_MATCH_TEXTS.imported
  ).nullable(),
  rakeMatch: openValue(
    'Rake match',
    SHOWN_RAKE_MATCH,
    RAKE_MATCH_TEXT
  ).nullable(),
  betBetweenSizes: z
    .object({
      betActionIndex: count.meta({
        title: 'Bet action index',
        description:
          'The place in the hand of the bet between two solved sizes. It is often an earlier bet, for example the opponent bet this decision answers.'
      }),
      gradedAtSize: openValue(
        'Graded at size',
        ['nearest', 'other'],
        'Which of the two sizes the decision is graded at. nearest: the size nearer to the real bet on a ratio scale (the real bet squared against the product of the two sizes), not by difference. Null where the size is not known. '
      ).nullable(),
      sizeRatio: nullableNumber(
        'Ratio to the graded size',
        'The real bet over the graded size. Null when the bet is an earlier action, the usual case for a player who answers a bet.'
      ),
      otherSizeRatio: nullableNumber(
        'Ratio to the other size',
        'The real bet over the other size.'
      ),
      otherSize: otherSizeAnswerSchema.nullable().meta({ title: 'Other size' }),
      otherSizeNotAnsweredReason: openValue(
        'Other size not answered reason',
        OTHER_SIZE_REASON,
        'Why the other size has no answer, when it has none. spot_not_covered: no answer is available for this spot. '
      ).nullable()
    })
    .nullable()
    .meta({
      title: 'Bet between two sizes',
      description:
        'For a bet between two solved sizes: the answer at the other size beside the graded one.'
    }),
  differencesFromSolvedSpot: z.array(differenceSchema).meta({
    title: 'Differences from the solved spot',
    description:
      'One entry for each way the graded decision differs from the solved spot beyond the widths of an exact match. pot_at_flop is also shown in a 3-bet or 4-bet pot whose 3-bet or 4-bet is not the solved one; its distance can then be 0. get_strategy with scenario shows the solved raises in hand.preflopActions. Empty when no solved spot answers the decision.'
  }),
  nearestSolvedSpots: z.array(nearestSolvedSpotSchema).meta({
    title: 'Nearest solved spots',
    description:
      "One entry: the solved spot that this decision's grade uses. After the flop each graded decision comes from the solved depth nearest to the hand's effective stack, by the ratio of the stacks (the larger of the two over the smaller), among the solved spots of its flop that its grade could use. Empty before the flop, where the solved game is always the one of six players at 100 big blinds, and when no solved spot answers the decision."
  })
})

const seatSchema = z.object({
  seat: count.meta({ title: 'Seat' }),
  position: z.string().meta({ title: 'Position' }),
  stackBb: z.number().meta({ title: 'Stack in bb' }),
  isPlayer: z.boolean().meta({ title: 'The player' }),
  playerId: z.string().nullable().meta({
    title: 'Player id',
    description:
      "The id to send in playerIds of analyze_decisions, with decisionsOf other_players, to measure this player. At PokerStars an id holds one screen name; at GGPoker, one opponent code on one day. Null for the seat of the account's player. In a watched hand the account's own name has an id too, which matches no decision."
  }),
  name: z.string().nullable().meta({
    title: 'Screen name',
    description: 'Null unless includeNames is true.'
  })
})

const handActionSchema = z.object({
  actionIndex: count.meta({ title: 'Action index' }),
  street: z.string().meta({ title: 'Street' }),
  seat: count.meta({
    title: 'Seat',
    description:
      'The seat number of the player who acted, as written in the hand history and in seats. Several seats can share a position at tables of eight or more players.'
  }),
  position: z.string().meta({
    title: 'Position',
    description: 'The position of the player who acted, as seats names it.'
  }),
  kind: z.string().meta({ title: 'Kind' }),
  streetTotalBb: z.number().meta({
    title: 'Street total in bb',
    description:
      "The seat's total on the street after the action, in big blinds, the blind included before the flop."
  }),
  addedBb: z.number().meta({
    title: 'Added in bb',
    description: 'The chips the action adds, in big blinds.'
  }),
  allIn: z.boolean().meta({
    title: 'All-in',
    description:
      'True when the action puts in the last chips of the stack that seats shows for the player.'
  })
})

const OPPONENT_CARDS_TEXT =
  "The two cards of each opponent whose cards the hand history states, one entry per seat: cards shown, and mucked cards that the file still writes. The player's own cards are in hand.playerCards, never here. A seat with no entry: the file does not state its two cards (a fold or a muck without them, or one card shown), so what it held is unknown. An empty list: the file states no opponent's cards. In a hand that the player only watched, every seat is an opponent. The list is never null."

const SECOND_BOARD_TEXT =
  'The five cards of the second board, when the players were all-in and the cards to come were dealt twice; hand.board is then the first board, and the cards dealt before the all-in stand in both. Empty when the cards were dealt once. It is never null.'

const opponentCardsSchema = z.object({
  seat: count.meta({
    title: 'Seat',
    description: 'The seat number, as in hand.seats.'
  }),
  cards: z.string().meta({
    title: 'Cards',
    description: 'The two cards, such as KdQd.'
  })
})

const QUESTION_LIST_TEXT =
  "Each action as position:action, in the order of play, every fold written, each amount in money; a bet or a raise that brings the player's chips in the hand to effectiveStack or above is all_in."

const questionList = (title: string) =>
  z
    .array(z.string())
    .nullable()
    .meta({ title, description: QUESTION_LIST_TEXT })

const HAND_QUESTION_FIELDS_TEXT =
  "The hand as it was imported. Its fields from players to riverActions hold the same hand as get_strategy and analyze_hand take it, in money. The four lists hold the actions of hand.actions in the same order, street by street; a decision's actionIndex counts those actions from 0 across every street. To read the whole range at a decision, send the fields to get_strategy without the action at that actionIndex and every later one: in the list of the decision's street keep only the actions before it, and leave the lists of later streets empty. For a decision on the flop or the turn, keep only the board cards up to that street: three for the flop, four for the turn. For a decision before the flop, leave the board out. get_strategy names the solved spot it answers from in the first entry of its own nearestSolvedSpots: compare that entry's four inputs (depthBb, openSizeBb, rakePercent and rakeCapBb) with those of the decision's one entry. When they differ, the two answers come from different solved spots: tell the player both, since the decision's own numbers, its loss among them when it has one, come from its entry and get_strategy's frequencies from the other. When either list is empty, no solved spot answers there. get_strategy's answer is that decision only when notAnsweredReason is null, decision.position is hand.playerPosition and decision.street is the decision's street. On the flop and the turn, both answers give a value or a gap in % of the pot over the solved spot's pot at the decision, and in bb as that share of this hand's own pot, which get_strategy shows as potBb; read the largest possible loss from its own fields. Send the fields whole to analyze_hand to grade the hand as typed, with its decisions before the flop at a table of three or more players. The ten fields from players to riverActions, without playerCards and board, are null together when the hand cannot be asked this way: more than six players were dealt in; the chips posted before the cards were not exactly one small blind and one big blind (for example a straddle, an ante, a dead blind or a second big blind was posted, or no small blind was posted); the hand was only watched; the hand ended before the flop, or the player is not one of exactly two players at the flop; or the hand is outside the limits of those tools' inputs."

export const getHandOutputSchema = z.object({
  formatVersion: formatVersionSchema,
  hand: z
    .object({
      handId: z.string().meta({ title: 'Hand id' }),
      siteHandNumber: z.string().meta({ title: 'Site hand number' }),
      site: z.string().meta({ title: 'Site' }),
      playedAt: time.meta({ title: 'Played at', description: PLAYED_AT_TEXT }),
      bigBlindCents: count.meta({ title: 'Big blind in cents' }),
      currency: z.string().meta({ title: 'Currency' }),
      tableSeats: count.meta({ title: 'Table seats' }),
      playerSeat: count.nullable().meta({ title: 'Player seat' }),
      players: count.nullable().meta({
        title: 'Players',
        description: 'The number of players dealt in.'
      }),
      playerPosition: openValue(
        'Player position',
        Object.values(TYPED_HAND_POSITION),
        "The player's position. "
      ).nullable(),
      playerCards: z.string().nullable().meta({ title: 'Player cards' }),
      board: z.string().meta({ title: 'Board' }),
      amountUnit: openValue(
        'Amount unit',
        [TYPED_HAND_AMOUNT_UNIT.money],
        'Always money: every amount of the fields from players to riverActions is in the currency of the table. '
      ).nullable(),
      bigBlind: nullableNumber('Big blind', 'The big blind, in money.'),
      smallBlind: nullableNumber('Small blind', 'The small blind, in money.'),
      effectiveStack: nullableNumber(
        'Effective stack',
        "The smaller of the two stacks at the start of the hand of the two players at the flop, in money. get_strategy and analyze_hand give every player this stack. So there an action that brings a player's chips in the hand to this stack is all-in. hand.actions can show allIn false for the same action, when the player's stack in seats is larger."
      ),
      preflopActions: questionList('Actions before the flop'),
      flopActions: questionList('Actions on the flop'),
      turnActions: questionList('Actions on the turn'),
      riverActions: questionList('Actions on the river'),
      resultBb: nullableNumber('Result in bb'),
      seats: z.array(seatSchema).meta({ title: 'Seats' }),
      actions: z.array(handActionSchema).meta({ title: 'Actions' })
    })
    .meta({ title: 'Hand', description: HAND_QUESTION_FIELDS_TEXT }),
  opponentCards: z.array(opponentCardsSchema).meta({
    title: 'Opponent cards',
    description: OPPONENT_CARDS_TEXT
  }),
  secondBoard: z.string().meta({
    title: 'Second board',
    description: SECOND_BOARD_TEXT
  }),
  decisions: z.array(handDecisionSchema).meta({
    title: 'Decisions',
    description: "The player's decisions, in order, each with its grade."
  }),
  handLoss: z
    .object({
      lossBb: nullableNumber(
        'Loss in bb',
        "The sum of lossBb over the decisions above that have one, added exactly, 0 or above. It adds every such loss: a loss before the flop is in big blinds of the solved game and counts only what is above the loss of the solution's own play of the hand, and a loss after it is what the player lost against the solution's best action, converted with the hand's pot. Null when no decision has a loss; null never means 0."
      ),
      decisionsCounted: count.meta({
        title: 'Decisions counted',
        description:
          'How many of the decisions above lossBb adds. Each other decision has no loss, and its notGradedReason says why.'
      }),
      precisionBb: nullableNumber(
        'Precision in bb',
        "The sum of the precision figures of the same decisions, added exactly: for each, the figure its loss reads against. On the flop and the turn it is precisionBb. On the river it is the larger of the valuePrecisionBb of the action the player took and of the best action (each action whose gapToBestBb is 0). A counted decision before the flop has no figure. No part is a limit, so the sum is not one, and it does not cover a difference between the hand's game and the solved game. Null when one of those decisions has no figure, and when no decision has a loss; null never means 0."
      ),
      largestPossibleLossBb: nullableNumber(
        'Largest possible loss in bb',
        'The sum of largestPossibleLossBb over the same decisions, added exactly. No play at those decisions costs more than this in total: the loss shown and the true loss both lie between 0 and it. Null when one of those decisions has no limit, and when no decision has a loss.'
      )
    })
    .meta({
      title: 'Hand loss',
      description:
        'The loss of the whole hand, in big blinds, formed from the decisions above.'
    }),
  coverage: coverageSchemaOf(
    'How the decisions above divide between graded, frequency-only and not graded, by count and by the money the player put in with them. handLoss counts graded decisions only. This block counts no decision while decisions is empty, as for a hand whose analysis has not started.',
    coverageReasonSchema
  )
})
