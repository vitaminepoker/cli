import {
  HAND_CLASSES,
  HAND_CLASS_KIND,
  type HandClassKind
} from '@repo/poker-core/combos'
import { STREET, type Street } from '@repo/poker-core/street'

import {
  CARD_CLASS,
  DEPTH_BUCKET,
  DRAW,
  FLOP_CONNECTION,
  FLOP_HIGH,
  FLOP_PAIRING,
  FLOP_SUITS,
  HAND_GROUP,
  MADE_HAND,
  PLAYERS_AT_FLOP,
  PLAYER_ROLE,
  POSITION,
  POSITION_RELATIVE,
  POT_TYPE,
  PREFLOP_RAISE_SIZE,
  PRIOR_LINE,
  SIZE_BUCKET,
  SPOT_KIND,
  STAKE,
  type CardClass,
  type DepthBucket,
  type Draw,
  type FlopConnection,
  type FlopHigh,
  type FlopPairing,
  type FlopSuits,
  type HandGroup,
  type MadeHand,
  type PlayerRole,
  type PlayersAtFlop,
  type Position,
  type PositionRelative,
  type PotType,
  type PreflopRaiseSize,
  type PriorLine,
  type SizeBucket,
  type SpotKind,
  type Stake
} from './lists.ts'
import { SOLVED_RAISE_BB } from './solved-raise-sizes.ts'

export type DimensionKey =
  | 'street'
  | 'potType'
  | 'playerPosition'
  | 'opponentPosition'
  | 'playerRole'
  | 'opponentRole'
  | 'positionRelative'
  | 'playersAtFlop'
  | 'depthBucket'
  | 'stake'
  | 'spotKind'
  | 'priorLine'
  | 'facingSizeBucket'
  | 'playerSizeBucket'
  | 'preflopRaiseSize'
  | 'handClass'
  | 'handGroup'
  | 'madeHand'
  | 'draw'
  | 'flopHigh'
  | 'flopPairing'
  | 'flopSuits'
  | 'flopConnection'
  | 'cardClass'

export type DimensionValue = {
  readonly value: string
  readonly meaning: string
}

export type Dimension = {
  readonly key: DimensionKey
  readonly meaning: string
  readonly emptyWhen: string | null
  readonly values: readonly DimensionValue[]
  readonly rules: readonly string[]
}

function valuesOf<Value extends string>(
  meanings: Record<Value, string>
): DimensionValue[] {
  return Object.entries<string>(meanings).map(([value, meaning]) => ({
    value,
    meaning
  }))
}

const STREET_MEANINGS = {
  [STREET.preflop]: 'Before the flop.',
  [STREET.flop]: 'Three board cards.',
  [STREET.turn]: 'Four board cards.',
  [STREET.river]: 'Five board cards.'
} as const satisfies Record<Street, string>

const POT_TYPE_MEANINGS = {
  [POT_TYPE.limped]: 'No raise before the flop.',
  [POT_TYPE.singleRaised]: 'One raise before the flop.',
  [POT_TYPE.threeBet]: 'Two raises before the flop.',
  [POT_TYPE.fourBet]: 'Three raises before the flop.',
  [POT_TYPE.fiveBetPlus]: 'Four raises or more before the flop.'
} as const satisfies Record<PotType, string>

const POSITION_MEANINGS = {
  [POSITION.sb]: 'The small blind.',
  [POSITION.bb]: 'The big blind.',
  [POSITION.ep]:
    'A seat earlier than `lj`. It exists when five players or more sit after the big blind. With a small blind and a big blind, that is seven players or more dealt in.',
  [POSITION.lj]:
    'Three seats before the button. It is the first seat after the big blind when exactly four players sit after the big blind, as at a six-player table with both blinds. There it is often called UTG.',
  [POSITION.hj]: 'Two seats before the button.',
  [POSITION.co]: 'One seat before the button.',
  [POSITION.btn]: 'The button.'
} as const satisfies Record<Position, string>

const POSITION_RULES = [
  'Seats are named over the players dealt in. Empty seats and players who sit out do not count.',
  'Going clockwise from the button: a seat before the big blind is `sb`, then comes `bb`. The other seats are named back from the last one: `btn`, `co`, `hj`, `lj`, and `ep` for every earlier seat.',
  'With two players dealt in, the player who is not the big blind is `btn`.',
  'When the button seat is empty, the last seat before the blinds is still `btn`: it acts last after the flop.'
] as const

const PLAYER_ROLE_MEANINGS = {
  [PLAYER_ROLE.raiser]:
    'A raise. After the flop: the player made the last raise.',
  [PLAYER_ROLE.caller]: 'A call of a raise.',
  [PLAYER_ROLE.limper]: 'A call with no raise before it.',
  [PLAYER_ROLE.none]:
    'The player has made no call and no raise before the flop.'
} as const satisfies Record<PlayerRole, string>

const OPPONENT_ROLE_MEANINGS = {
  [PLAYER_ROLE.raiser]:
    'A raise. After the flop: the opponent made the last raise.',
  [PLAYER_ROLE.caller]: 'A call of a raise.',
  [PLAYER_ROLE.limper]: 'A call with no raise before it.',
  [PLAYER_ROLE.none]:
    'The opponent has made no call and no raise before the flop.'
} as const satisfies Record<PlayerRole, string>

const STAKE_MEANINGS = {
  [STAKE.nl2]: 'A big blind of 0.02.',
  [STAKE.nl5]: 'A big blind of 0.05.',
  [STAKE.nl10]: 'A big blind of 0.10.',
  [STAKE.nl16]: 'A big blind of 0.16.',
  [STAKE.nl25]: 'A big blind of 0.25.',
  [STAKE.nl50]: 'A big blind of 0.50.',
  [STAKE.nl100]: 'A big blind of 1.',
  [STAKE.nl200]: 'A big blind of 2.',
  [STAKE.nl400]: 'A big blind of 4.',
  [STAKE.nl500]: 'A big blind of 5.',
  [STAKE.nl600]: 'A big blind of 6.',
  [STAKE.nl1000]: 'A big blind of 10.',
  [STAKE.nl2000]: 'A big blind of 20.',
  [STAKE.nl5000]: 'A big blind of 50.',
  [STAKE.other]: 'Any other big blind.'
} as const satisfies Record<Stake, string>

const POSITION_RELATIVE_MEANINGS = {
  [POSITION_RELATIVE.inPosition]:
    'Two players are left, and the player acts last after the flop.',
  [POSITION_RELATIVE.outOfPosition]:
    'Two players are left, and the player acts first after the flop.',
  [POSITION_RELATIVE.notTwoPlayer]:
    'Three or more players are still in the hand at the decision.'
} as const satisfies Record<PositionRelative, string>

const PLAYERS_AT_FLOP_MEANINGS = {
  [PLAYERS_AT_FLOP.two]: 'Two players see the flop.',
  [PLAYERS_AT_FLOP.three]: 'Three players see the flop.',
  [PLAYERS_AT_FLOP.fourOrMore]: 'Four or more players see the flop.'
} as const satisfies Record<PlayersAtFlop, string>

const DEPTH_BUCKET_MEANINGS = {
  [DEPTH_BUCKET.under30]: 'Below 30 bb.',
  [DEPTH_BUCKET.from30To60]: '30 bb or more, below 60 bb.',
  [DEPTH_BUCKET.from60To80]: '60 bb or more, below 80 bb.',
  [DEPTH_BUCKET.from80To120]: '80 bb or more, below 120 bb.',
  [DEPTH_BUCKET.from120To175]: '120 bb or more, below 175 bb.',
  [DEPTH_BUCKET.over175]: '175 bb or more.'
} as const satisfies Record<DepthBucket, string>

const SPOT_KIND_MEANINGS = {
  [SPOT_KIND.firstIn]:
    'Before the flop. No raise and no call yet, and the player must put chips in to continue.',
  [SPOT_KIND.vsLimp]:
    'Before the flop. No raise yet, one or more other players have called, and the player must put chips in to continue.',
  [SPOT_KIND.vsOpen]:
    'Before the flop. The player faces the first raise, and nobody has called it.',
  [SPOT_KIND.vsOpenAndCall]:
    'Before the flop. The player faces the first raise, and one or more other players have called it.',
  [SPOT_KIND.vs3bet]:
    'Before the flop. The player made the first raise and faces the second raise. Nobody called between the two.',
  [SPOT_KIND.vs3betCold]:
    'Before the flop. The player faces the second raise and neither made nor called the first raise.',
  [SPOT_KIND.vsSqueeze]:
    'Before the flop. The second raise came after a raise and a call. The player made the first raise or called it.',
  [SPOT_KIND.vs4bet]: 'Before the flop. The player faces the third raise.',
  [SPOT_KIND.bbOption]: 'Before the flop. No raise, and the player may check.',
  [SPOT_KIND.other]:
    'Before the flop. The player faces the fourth raise or a later one, or the hand has a straddle.',
  [SPOT_KIND.firstToAct]:
    'After the flop. No action on this street before the player.',
  [SPOT_KIND.checkedTo]:
    'After the flop. Every action on this street before the player is a check.',
  [SPOT_KIND.facingBet]:
    'After the flop. One bet on this street, and no raise.',
  [SPOT_KIND.facingRaise]:
    'After the flop. A bet and one raise or more on this street.'
} as const satisfies Record<SpotKind, string>

const PRIOR_LINE_MEANINGS = {
  [PRIOR_LINE.none]: 'A flop decision: no street after the flop came before.',
  [PRIOR_LINE.playerBetCalled]:
    'The street before had one bet and no raise. The player made the bet.',
  [PRIOR_LINE.playerCalledBet]:
    'The street before had one bet and no raise. Another player made the bet, and the player called.',
  [PRIOR_LINE.checkedThrough]: 'The street before had no bet.',
  [PRIOR_LINE.raiseBefore]: 'The street before had a bet and a raise.'
} as const satisfies Record<PriorLine, string>

const SIZE_BUCKET_MEANINGS = {
  [SIZE_BUCKET.under25]: 'Below 25% of the pot.',
  [SIZE_BUCKET.from25To40]: '25% of the pot or more, below 40%.',
  [SIZE_BUCKET.from40To60]: '40% of the pot or more, below 60%.',
  [SIZE_BUCKET.from60To90]: '60% of the pot or more, below 90%.',
  [SIZE_BUCKET.from90To130]: '90% of the pot or more, below 130%.',
  [SIZE_BUCKET.over130]: '130% of the pot or more.',
  [SIZE_BUCKET.allIn]: 'An all-in, whatever its share of the pot.'
} as const satisfies Record<SizeBucket, string>

const SIZE_RULE =
  'The size is the chips beyond the call, divided by the pot after the call. A bet has no call, so it is the bet over the pot. A raise to 150 over a bet of 50 into 100 is 100 over 200: 50% of the pot.'

const PREFLOP_RAISE_SIZE_MEANINGS = {
  [PREFLOP_RAISE_SIZE.solvedSize]:
    'The raise is within one tenth of the solved size: 2.25 bb to 2.75 bb for a solved open of 2.5 bb.',
  [PREFLOP_RAISE_SIZE.smaller]:
    'The raise is below that: under 2.25 bb for a solved open of 2.5 bb.',
  [PREFLOP_RAISE_SIZE.larger]:
    'The raise is above that: over 2.75 bb for a solved open of 2.5 bb.'
} as const satisfies Record<PreflopRaiseSize, string>

const HAND_GROUP_MEANINGS = {
  [HAND_GROUP.pairHigh]: 'AA, KK, QQ.',
  [HAND_GROUP.pairMiddle]: 'JJ to 88.',
  [HAND_GROUP.pairLow]: '77 to 22.',
  [HAND_GROUP.suitedAceHigh]: 'AKs to ATs.',
  [HAND_GROUP.suitedAceLow]: 'A9s to A2s.',
  [HAND_GROUP.suitedBroadway]: 'KQs, KJs, KTs, QJs, QTs, JTs.',
  [HAND_GROUP.suitedConnector]: 'T9s to 54s, and the one-gap hands J9s to 64s.',
  [HAND_GROUP.suitedOther]: 'Every other suited hand.',
  [HAND_GROUP.offsuitAceHigh]: 'AKo, AQo.',
  [HAND_GROUP.offsuitBroadway]: 'AJo, ATo, KQo, KJo, KTo, QJo, QTo, JTo.',
  [HAND_GROUP.offsuitAceLow]: 'A9o to A2o.',
  [HAND_GROUP.offsuitOther]: 'Every other offsuit hand.'
} as const satisfies Record<HandGroup, string>

const MADE_HAND_MEANINGS = {
  [MADE_HAND.straightFlushOrQuads]:
    'A straight flush, or four of a kind with an own card among the four.',
  [MADE_HAND.fullHouse]: 'A full house.',
  [MADE_HAND.flush]: 'A flush.',
  [MADE_HAND.straight]: 'A straight.',
  [MADE_HAND.set]: 'Three of a kind: a pocket pair with one board card.',
  [MADE_HAND.trips]: 'Three of a kind: one own card with a pair on the board.',
  [MADE_HAND.twoPair]:
    'Each own card pairs a different board card, and both pairs play.',
  [MADE_HAND.overpair]: 'A pocket pair above every board card.',
  [MADE_HAND.topPairGoodKicker]:
    'One own card pairs the highest board rank. The other own card is a jack or higher.',
  [MADE_HAND.topPairWeakKicker]:
    'One own card pairs the highest board rank. The other own card is a ten or lower.',
  [MADE_HAND.middlePair]:
    'One own card pairs the second board rank. Or a pocket pair between the highest and the second board rank.',
  [MADE_HAND.weakPair]:
    'One own card pairs the third board rank or a lower one. Or a pocket pair below the second board rank.',
  [MADE_HAND.aceHigh]: 'No hand of the own cards, and an ace among them.',
  [MADE_HAND.nothing]: 'No hand of the own cards, and no ace among them.'
} as const satisfies Record<MadeHand, string>

const MADE_HAND_RULES = [
  'The first value of the list that fits is the answer.',
  "The value names what the player's own cards make with the board. A pair, three of a kind or four of a kind that lies on the board alone is not the player's. With A Q on K K 7 the value is `ace_high`.",
  'Board ranks are counted once each. On K K 7 the highest rank is the king and the second rank is the seven. So 9 9 is a `middle_pair` there, and 5 5 is a `weak_pair`.',
  'A hand with one own pair on a paired board is named by its own pair. K 2 on K 7 7 is a top pair, not `two_pair`.',
  "The kicker is the player's other card. It is good from a jack up. Whether it is the best kicker that is not on the board never changes the answer: that kicker is always a jack or higher, or it makes a straight.",
  'A straight or a flush that needs only one own card counts in full. So does a full house.',
  'On a board of five cards, a hand whose best five cards are the five board cards is `nothing`.',
  'An own pair that does not play is not counted. With 5 5 on K K 7 7 the value is `nothing`, because both board pairs are higher.',
  'The list order is exported as the order of the made hands. It lets a rule say "two pair or better". It is an order of the list, not a grade of the play.'
] as const

const DRAW_MEANINGS = {
  [DRAW.comboDraw]:
    'A flush draw together with a straight draw of four or eight outs.',
  [DRAW.nutFlushDraw]:
    'A flush draw, and the own card of that suit is the highest one that is not on the board.',
  [DRAW.flushDraw]: 'Four cards of one suit, with an own card among them.',
  [DRAW.openEnded]:
    'A straight draw with eight outs: two ranks complete it. A double gutshot counts.',
  [DRAW.gutshot]: 'A straight draw with four outs: one rank completes it.',
  [DRAW.backdoorOnly]:
    'On the flop only. None of the draws above, and three cards to a flush or to a straight that use both own cards.',
  [DRAW.none]: 'No draw. On the river the value is always `none`.'
} as const satisfies Record<Draw, string>

const DRAW_RULES = [
  'The first value of the list that fits is the answer.',
  'A draw must use an own card. Four cards of one suit on the board are not a flush draw of the player. A rank counts as a straight out only when the straight it makes is higher than the one the board makes alone with that card.',
  'A draw counts only toward a better hand. There is no flush draw with a flush or better, and no straight draw with a straight or better. Trips with an open-ended draw keep the value `open_ended`.',
  'A set on 8 7 5 4 has no draw: a six makes the same straight for the board alone.',
  'A pair on the board changes nothing: the draw keeps its name. The key `flopPairing` tells the boards apart.',
  'A flush draw with one own card counts: one own card of the suit on a flop of one suit, or with three board cards of the suit on the turn.',
  'Outs are counted in ranks that complete a straight. A card that only pairs the hand is not an out here.',
  'A backdoor flush draw is two own cards of one suit with exactly one flop card of that suit. A backdoor straight draw is two own cards of different ranks and one other flop rank, all within five consecutive ranks.',
  'A backdoor straight draw must use an own card too. It counts only when its straight is higher than the one the board makes alone with the two ranks that complete it. 6 5 on 9 6 5 has none: a seven and an eight make the same straight for the board alone.'
] as const

const FLOP_HIGH_MEANINGS = {
  [FLOP_HIGH.ace]: 'The highest flop card is an ace.',
  [FLOP_HIGH.kingOrQueen]: 'The highest flop card is a king or a queen.',
  [FLOP_HIGH.jackOrTen]: 'The highest flop card is a jack or a ten.',
  [FLOP_HIGH.nineOrLower]: 'The highest flop card is a nine or lower.'
} as const satisfies Record<FlopHigh, string>

const FLOP_PAIRING_MEANINGS = {
  [FLOP_PAIRING.unpaired]: 'Three different ranks.',
  [FLOP_PAIRING.paired]: 'Two cards of one rank.',
  [FLOP_PAIRING.threeOfAKind]: 'Three cards of one rank.'
} as const satisfies Record<FlopPairing, string>

const FLOP_SUITS_MEANINGS = {
  [FLOP_SUITS.rainbow]: 'Three suits.',
  [FLOP_SUITS.twoTone]: 'Two suits.',
  [FLOP_SUITS.monotone]: 'One suit.'
} as const satisfies Record<FlopSuits, string>

const FLOP_CONNECTION_MEANINGS = {
  [FLOP_CONNECTION.connected]:
    'Some two hole cards make a straight with the flop: the three ranks differ and lie within five consecutive ranks.',
  [FLOP_CONNECTION.semiConnected]:
    'No straight is possible yet, but some two hole cards have a straight draw with eight outs.',
  [FLOP_CONNECTION.dry]: 'Neither of the two.'
} as const satisfies Record<FlopConnection, string>

const FLOP_CONNECTION_RULES = [
  'The ace counts high and low.',
  'A flop with a pair is never `connected`: five different ranks need three from the flop.',
  'A K 5 is `dry`. With Q J the draw has four outs, not eight.',
  '9 7 3 is `semi_connected`. With 6 5 the draw has eight outs: a four and an eight.'
] as const

const CARD_CLASS_MEANINGS = {
  [CARD_CLASS.pairsBoard]: 'The card has the rank of an earlier board card.',
  [CARD_CLASS.completesFlush]:
    'The card is the third, fourth or fifth board card of its suit.',
  [CARD_CLASS.completesStraight]:
    'Some two hole cards make a straight that needs the card. Without the card they make no straight that high.',
  [CARD_CLASS.overcard]: 'The card is higher than every earlier board card.',
  [CARD_CLASS.brick]: 'None of the values above.'
} as const satisfies Record<CardClass, string>

const HAND_CLASS_KIND_MEANINGS = {
  [HAND_CLASS_KIND.pair]: 'A pair.',
  [HAND_CLASS_KIND.suited]: 'Two cards of one suit.',
  [HAND_CLASS_KIND.offsuit]: 'Two cards of different suits.'
} as const satisfies Record<HandClassKind, string>

const EMPTY_BEFORE_FLOP = 'Empty before the flop.'
const EMPTY_WITHOUT_CARDS =
  "Empty when the hand does not hold the player's cards."

export const CLASSIFICATION_DIMENSIONS = {
  street: {
    key: 'street',
    meaning: 'The street of the decision.',
    emptyWhen: null,
    values: valuesOf(STREET_MEANINGS),
    rules: []
  },
  potType: {
    key: 'potType',
    meaning: 'The number of raises before the flop.',
    emptyWhen: EMPTY_BEFORE_FLOP,
    values: valuesOf(POT_TYPE_MEANINGS),
    rules: [
      'A bet or a raise before the flop always counts as a raise, an all-in for less included.',
      'Before the flop the pot type is not settled yet. The key `spotKind` says what the player faces there.'
    ]
  },
  playerPosition: {
    key: 'playerPosition',
    meaning: 'The seat of the player who decides.',
    emptyWhen: null,
    values: valuesOf(POSITION_MEANINGS),
    rules: POSITION_RULES
  },
  opponentPosition: {
    key: 'opponentPosition',
    meaning: 'The seat of the opponent the decision is against.',
    emptyWhen:
      'Empty when the player faces no bet and two or more opponents are still in the hand.',
    values: valuesOf(POSITION_MEANINGS),
    rules: [
      'When the player faces a bet or a raise on this street, the opponent is whoever made the last one.',
      'Otherwise, when one other player is left in the hand, the opponent is that player.'
    ]
  },
  playerRole: {
    key: 'playerRole',
    meaning:
      "The player's last call or raise before the flop, among the actions before the decision.",
    emptyWhen: null,
    values: valuesOf(PLAYER_ROLE_MEANINGS),
    rules: [
      'One rule holds on every street. After the flop it gives the usual meaning: the `raiser` made the last raise before the flop.',
      'A player who opens, faces a second raise and calls it is a `caller` after the flop.',
      'A check in the big blind is no call: the value stays `none`.'
    ]
  },
  opponentRole: {
    key: 'opponentRole',
    meaning:
      "The opponent's last call or raise before the flop, among the actions before the decision.",
    emptyWhen:
      'Empty when the player faces no bet and two or more opponents are still in the hand.',
    values: valuesOf(OPPONENT_ROLE_MEANINGS),
    rules: [
      'The opponent is the one that `opponentPosition` names.',
      'With `spotKind` = `facing_bet` on the flop, the value `raiser` says that the bet comes from the player who made the last raise before the flop.'
    ]
  },
  positionRelative: {
    key: 'positionRelative',
    meaning: 'Who acts last after the flop, when two players are left.',
    emptyWhen: null,
    values: valuesOf(POSITION_RELATIVE_MEANINGS),
    rules: [
      'Players who are all-in still count as players in the hand.',
      'Before the flop the same rule holds. The button who opens is `not_two_player`, because both blinds can still play.'
    ]
  },
  playersAtFlop: {
    key: 'playersAtFlop',
    meaning:
      'The players who have not folded when the flop is dealt, all-in players included.',
    emptyWhen: EMPTY_BEFORE_FLOP,
    values: valuesOf(PLAYERS_AT_FLOP_MEANINGS),
    rules: []
  },
  depthBucket: {
    key: 'depthBucket',
    meaning: 'The effective stack at the start of the hand, in big blinds.',
    emptyWhen: null,
    values: valuesOf(DEPTH_BUCKET_MEANINGS),
    rules: [
      "The effective stack is the smaller of two stacks: the player's, and the largest among the opponents still in the hand at the decision."
    ]
  },
  stake: {
    key: 'stake',
    meaning: "The table's stake: 100 big blinds in the units of its currency.",
    emptyWhen: null,
    values: valuesOf(STAKE_MEANINGS),
    rules: ['The currency does not change the value.']
  },
  spotKind: {
    key: 'spotKind',
    meaning: 'What the player faces now.',
    emptyWhen: null,
    values: valuesOf(SPOT_KIND_MEANINGS),
    rules: [
      'A call before any raise is a limp. The small blind who completes is a limper.',
      'A player who posted a blind out of turn and checks is not a limper.',
      'A player who limped and then faces a raise has `vs_open`, with `playerRole` = `limper`.',
      'After the flop, an all-in for less than the bet is a call, not a raise.'
    ]
  },
  priorLine: {
    key: 'priorLine',
    meaning: 'What happened on the street before.',
    emptyWhen: EMPTY_BEFORE_FLOP,
    values: valuesOf(PRIOR_LINE_MEANINGS),
    rules: []
  },
  facingSizeBucket: {
    key: 'facingSizeBucket',
    meaning: 'The size of the bet or raise that the player faces.',
    emptyWhen: 'Empty when no bet or raise on this street came before.',
    values: valuesOf(SIZE_BUCKET_MEANINGS),
    rules: [
      SIZE_RULE,
      "It is `all_in` when the bettor put the last chips in, or when the bettor's wagers in the hand reach every chip the player can wager. A dead blind is no wager.",
      'Before the flop the blinds alone are no bet: the first player in has an empty value.'
    ]
  },
  playerSizeBucket: {
    key: 'playerSizeBucket',
    meaning: "The size of the player's own bet or raise at this decision.",
    emptyWhen: 'Empty when the player folds, checks or calls.',
    values: valuesOf(SIZE_BUCKET_MEANINGS),
    rules: [
      SIZE_RULE,
      "It is `all_in` when the player put the last chips in, or when the player's wagers in the hand reach every chip that each opponent still in the hand can wager. A dead blind is no wager."
    ]
  },
  preflopRaiseSize: {
    key: 'preflopRaiseSize',
    meaning:
      'The size of the raise the player faces before the flop, against the solved size of that raise from that seat.',
    emptyWhen:
      'Empty after the flop, when the player faces no raise, when the player faces a 4-bet or a later raise, when a player limped or straddled before the raise, and when only two players were dealt in.',
    values: valuesOf(PREFLOP_RAISE_SIZE_MEANINGS),
    rules: [
      'The size is the total the raiser put in on the street, in big blinds.',
      `The solved open is ${SOLVED_RAISE_BB.openFromSmallBlind} bb from the small blind and ${SOLVED_RAISE_BB.open} bb from every other seat.`,
      `The solved 3-bet is ${SOLVED_RAISE_BB.threeBetFromBigBlindAgainstSmallBlind} bb from the big blind against the small blind's open, ${SOLVED_RAISE_BB.threeBetFromBlind} bb from a blind against any other open, and ${SOLVED_RAISE_BB.threeBet} bb from every other seat. Each player who called the open before the 3-bet adds ${SOLVED_RAISE_BB.threeBetMorePerCaller} bb.`
    ]
  },
  handClass: {
    key: 'handClass',
    meaning:
      'One of the 169 hand classes: a pair, or two ranks suited or offsuit, such as AKs.',
    emptyWhen: EMPTY_WITHOUT_CARDS,
    values: HAND_CLASSES.map((handClass) => ({
      value: handClass.name,
      meaning: HAND_CLASS_KIND_MEANINGS[handClass.kind]
    })),
    rules: [
      'A hand class and a hand group only decide which rows a report adds together. Every solve and every grade keeps the exact two cards.'
    ]
  },
  handGroup: {
    key: 'handGroup',
    meaning: 'The 169 hand classes in 12 groups.',
    emptyWhen: EMPTY_WITHOUT_CARDS,
    values: valuesOf(HAND_GROUP_MEANINGS),
    rules: []
  },
  madeHand: {
    key: 'madeHand',
    meaning: "What the player's own cards make with the board.",
    emptyWhen: `${EMPTY_BEFORE_FLOP} ${EMPTY_WITHOUT_CARDS}`,
    values: valuesOf(MADE_HAND_MEANINGS),
    rules: MADE_HAND_RULES
  },
  draw: {
    key: 'draw',
    meaning: 'The draw to a straight or a flush, on the flop and on the turn.',
    emptyWhen: `${EMPTY_BEFORE_FLOP} ${EMPTY_WITHOUT_CARDS}`,
    values: valuesOf(DRAW_MEANINGS),
    rules: DRAW_RULES
  },
  flopHigh: {
    key: 'flopHigh',
    meaning: 'The highest card of the flop.',
    emptyWhen: EMPTY_BEFORE_FLOP,
    values: valuesOf(FLOP_HIGH_MEANINGS),
    rules: []
  },
  flopPairing: {
    key: 'flopPairing',
    meaning: 'The ranks that repeat on the flop.',
    emptyWhen: EMPTY_BEFORE_FLOP,
    values: valuesOf(FLOP_PAIRING_MEANINGS),
    rules: []
  },
  flopSuits: {
    key: 'flopSuits',
    meaning: 'The suits of the flop.',
    emptyWhen: EMPTY_BEFORE_FLOP,
    values: valuesOf(FLOP_SUITS_MEANINGS),
    rules: []
  },
  flopConnection: {
    key: 'flopConnection',
    meaning: 'How close the ranks of the flop are.',
    emptyWhen: EMPTY_BEFORE_FLOP,
    values: valuesOf(FLOP_CONNECTION_MEANINGS),
    rules: FLOP_CONNECTION_RULES
  },
  cardClass: {
    key: 'cardClass',
    meaning:
      'The newest board card: the turn card at a turn decision, the river card at a river decision.',
    emptyWhen: 'Empty before the turn.',
    values: valuesOf(CARD_CLASS_MEANINGS),
    rules: [
      'The first value of the list that fits is the answer.',
      "A straight needs the card when the card's rank and two other board ranks lie within five consecutive ranks.",
      'A seven after Q J 8 is a `brick`: only T 9 joins it to the board, and T 9 already had the higher straight.',
      'The ace counts high and low. An ace after K 7 4 2 is `completes_straight`: with 5 3 it makes the lowest straight.'
    ]
  }
} as const satisfies { [Key in DimensionKey]: Dimension & { key: Key } }

export const CLASSIFICATION_DIMENSION_LIST: readonly Dimension[] =
  Object.values(CLASSIFICATION_DIMENSIONS)
