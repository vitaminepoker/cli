export const CLASSIFICATION_VERSION = 1

export const HAND_GROUP = {
  pairHigh: 'pair_high',
  pairMiddle: 'pair_middle',
  pairLow: 'pair_low',
  suitedAceHigh: 'suited_ace_high',
  suitedAceLow: 'suited_ace_low',
  suitedBroadway: 'suited_broadway',
  suitedConnector: 'suited_connector',
  suitedOther: 'suited_other',
  offsuitAceHigh: 'offsuit_ace_high',
  offsuitBroadway: 'offsuit_broadway',
  offsuitAceLow: 'offsuit_ace_low',
  offsuitOther: 'offsuit_other'
} as const

export type HandGroup = (typeof HAND_GROUP)[keyof typeof HAND_GROUP]

export const MADE_HAND = {
  straightFlushOrQuads: 'straight_flush_or_quads',
  fullHouse: 'full_house',
  flush: 'flush',
  straight: 'straight',
  set: 'set',
  trips: 'trips',
  twoPair: 'two_pair',
  overpair: 'overpair',
  topPairGoodKicker: 'top_pair_good_kicker',
  topPairWeakKicker: 'top_pair_weak_kicker',
  middlePair: 'middle_pair',
  weakPair: 'weak_pair',
  aceHigh: 'ace_high',
  nothing: 'nothing'
} as const

export type MadeHand = (typeof MADE_HAND)[keyof typeof MADE_HAND]

export const DRAW = {
  comboDraw: 'combo_draw',
  nutFlushDraw: 'nut_flush_draw',
  flushDraw: 'flush_draw',
  openEnded: 'open_ended',
  gutshot: 'gutshot',
  backdoorOnly: 'backdoor_only',
  none: 'none'
} as const

export type Draw = (typeof DRAW)[keyof typeof DRAW]

export const FLOP_HIGH = {
  ace: 'ace',
  kingOrQueen: 'king_or_queen',
  jackOrTen: 'jack_or_ten',
  nineOrLower: 'nine_or_lower'
} as const

export type FlopHigh = (typeof FLOP_HIGH)[keyof typeof FLOP_HIGH]

export const FLOP_PAIRING = {
  unpaired: 'unpaired',
  paired: 'paired',
  threeOfAKind: 'three_of_a_kind'
} as const

export type FlopPairing = (typeof FLOP_PAIRING)[keyof typeof FLOP_PAIRING]

export const FLOP_SUITS = {
  rainbow: 'rainbow',
  twoTone: 'two_tone',
  monotone: 'monotone'
} as const

export type FlopSuits = (typeof FLOP_SUITS)[keyof typeof FLOP_SUITS]

export const FLOP_CONNECTION = {
  connected: 'connected',
  semiConnected: 'semi_connected',
  dry: 'dry'
} as const

export type FlopConnection =
  (typeof FLOP_CONNECTION)[keyof typeof FLOP_CONNECTION]

export const CARD_CLASS = {
  pairsBoard: 'pairs_board',
  completesFlush: 'completes_flush',
  completesStraight: 'completes_straight',
  overcard: 'overcard',
  brick: 'brick'
} as const

export type CardClass = (typeof CARD_CLASS)[keyof typeof CARD_CLASS]

export const POT_TYPE = {
  limped: 'limped',
  singleRaised: 'single_raised',
  threeBet: 'three_bet',
  fourBet: 'four_bet',
  fiveBetPlus: 'five_bet_plus'
} as const

export type PotType = (typeof POT_TYPE)[keyof typeof POT_TYPE]

export const POSITION = {
  sb: 'sb',
  bb: 'bb',
  ep: 'ep',
  lj: 'lj',
  hj: 'hj',
  co: 'co',
  btn: 'btn'
} as const

export type Position = (typeof POSITION)[keyof typeof POSITION]

export const PLAYER_ROLE = {
  raiser: 'raiser',
  caller: 'caller',
  limper: 'limper',
  none: 'none'
} as const

export type PlayerRole = (typeof PLAYER_ROLE)[keyof typeof PLAYER_ROLE]

export const STAKE = {
  nl2: 'nl2',
  nl5: 'nl5',
  nl10: 'nl10',
  nl16: 'nl16',
  nl25: 'nl25',
  nl50: 'nl50',
  nl100: 'nl100',
  nl200: 'nl200',
  nl400: 'nl400',
  nl500: 'nl500',
  nl600: 'nl600',
  nl1000: 'nl1000',
  nl2000: 'nl2000',
  nl5000: 'nl5000',
  other: 'other'
} as const

export type Stake = (typeof STAKE)[keyof typeof STAKE]

export const POSITION_RELATIVE = {
  inPosition: 'in_position',
  outOfPosition: 'out_of_position',
  notTwoPlayer: 'not_two_player'
} as const

export type PositionRelative =
  (typeof POSITION_RELATIVE)[keyof typeof POSITION_RELATIVE]

export const PLAYERS_AT_FLOP = {
  two: 'two',
  three: 'three',
  fourOrMore: 'four_or_more'
} as const

export type PlayersAtFlop =
  (typeof PLAYERS_AT_FLOP)[keyof typeof PLAYERS_AT_FLOP]

export const DEPTH_BUCKET = {
  under30: 'under_30',
  from30To60: '30_60',
  from60To80: '60_80',
  from80To120: '80_120',
  from120To175: '120_175',
  over175: 'over_175'
} as const

export type DepthBucket = (typeof DEPTH_BUCKET)[keyof typeof DEPTH_BUCKET]

export const SPOT_KIND = {
  firstIn: 'first_in',
  vsLimp: 'vs_limp',
  vsOpen: 'vs_open',
  vsOpenAndCall: 'vs_open_and_call',
  vs3bet: 'vs_3bet',
  vs3betCold: 'vs_3bet_cold',
  vsSqueeze: 'vs_squeeze',
  vs4bet: 'vs_4bet',
  bbOption: 'bb_option',
  other: 'other',
  firstToAct: 'first_to_act',
  checkedTo: 'checked_to',
  facingBet: 'facing_bet',
  facingRaise: 'facing_raise'
} as const

export type SpotKind = (typeof SPOT_KIND)[keyof typeof SPOT_KIND]

export const PREFLOP_SPOT_KINDS = [
  SPOT_KIND.firstIn,
  SPOT_KIND.vsLimp,
  SPOT_KIND.vsOpen,
  SPOT_KIND.vsOpenAndCall,
  SPOT_KIND.vs3bet,
  SPOT_KIND.vs3betCold,
  SPOT_KIND.vsSqueeze,
  SPOT_KIND.vs4bet,
  SPOT_KIND.bbOption,
  SPOT_KIND.other
] as const satisfies readonly SpotKind[]

export const POSTFLOP_SPOT_KINDS = [
  SPOT_KIND.firstToAct,
  SPOT_KIND.checkedTo,
  SPOT_KIND.facingBet,
  SPOT_KIND.facingRaise
] as const satisfies readonly SpotKind[]

export const PRIOR_LINE = {
  none: 'none',
  playerBetCalled: 'player_bet_called',
  playerCalledBet: 'player_called_bet',
  checkedThrough: 'checked_through',
  raiseBefore: 'raise_before'
} as const

export type PriorLine = (typeof PRIOR_LINE)[keyof typeof PRIOR_LINE]

export const SIZE_BUCKET = {
  under25: 'under_25',
  from25To40: '25_40',
  from40To60: '40_60',
  from60To90: '60_90',
  from90To130: '90_130',
  over130: 'over_130',
  allIn: 'all_in'
} as const

export type SizeBucket = (typeof SIZE_BUCKET)[keyof typeof SIZE_BUCKET]

export const PREFLOP_RAISE_SIZE = {
  solvedSize: 'solved_size',
  smaller: 'smaller',
  larger: 'larger'
} as const

export type PreflopRaiseSize =
  (typeof PREFLOP_RAISE_SIZE)[keyof typeof PREFLOP_RAISE_SIZE]
