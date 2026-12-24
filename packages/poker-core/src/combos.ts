import {
  CARD_COUNT,
  RANK_COUNT,
  SUIT_COUNT,
  assertCardId,
  cardId,
  cardText,
  parseCards,
  rankChar,
  rankOf,
  suitOf,
  type CardId,
  type Rank
} from './cards.ts'

export const COMBO_COUNT = 1326
export const HAND_CLASS_COUNT = 169

export type ComboIndex = number

export type Combo = { readonly low: CardId; readonly high: CardId }

export function comboIndex(first: CardId, second: CardId): ComboIndex {
  assertCardId(first)
  assertCardId(second)
  if (first === second)
    throw new RangeError(`A combo needs two different cards: ${first}`)
  const low = Math.min(first, second)
  const high = Math.max(first, second)
  return (low * (101 - low)) / 2 + high - 1
}

const COMBOS: readonly Combo[] = (() => {
  const combos: Combo[] = []
  for (let low = 0; low < CARD_COUNT; low++) {
    for (let high = low + 1; high < CARD_COUNT; high++)
      combos.push({ low, high })
  }
  return combos
})()

export function isComboIndex(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < COMBO_COUNT
}

export function comboCards(index: ComboIndex): Combo {
  const combo = Number.isInteger(index) ? COMBOS[index] : undefined
  if (combo === undefined) throw new RangeError(`Not a combo index: ${index}`)
  return combo
}

export function comboText(index: ComboIndex): string {
  const { low, high } = comboCards(index)
  return `${cardText(low)}${cardText(high)}`
}

export function parseCombo(text: string): ComboIndex {
  const cards = parseCards(text)
  const [first, second] = cards
  if (cards.length !== 2 || first === undefined || second === undefined) {
    throw new SyntaxError(`Not a combo: "${text}"`)
  }
  return comboIndex(first, second)
}

export function comboSharesCard(
  index: ComboIndex,
  cards: readonly CardId[]
): boolean {
  const { low, high } = comboCards(index)
  return cards.includes(low) || cards.includes(high)
}

export function combosOverlap(a: ComboIndex, b: ComboIndex): boolean {
  const first = comboCards(a)
  return comboSharesCard(b, [first.low, first.high])
}

export const HAND_CLASS_KIND = {
  pair: 'pair',
  suited: 'suited',
  offsuit: 'offsuit'
} as const

export type HandClassKind =
  (typeof HAND_CLASS_KIND)[keyof typeof HAND_CLASS_KIND]

export type HandClass = {
  readonly name: string
  readonly kind: HandClassKind
  readonly highRank: Rank
  readonly lowRank: Rank
}

function handClassName(
  highRank: Rank,
  lowRank: Rank,
  kind: HandClassKind
): string {
  switch (kind) {
    case HAND_CLASS_KIND.pair:
      return `${rankChar(highRank)}${rankChar(lowRank)}`
    case HAND_CLASS_KIND.suited:
      return `${rankChar(highRank)}${rankChar(lowRank)}s`
    case HAND_CLASS_KIND.offsuit:
      return `${rankChar(highRank)}${rankChar(lowRank)}o`
    default: {
      const _exhaustiveCheck: never = kind
      throw new Error(`Unhandled hand class kind: ${String(_exhaustiveCheck)}`)
    }
  }
}

export const HAND_CLASSES: readonly HandClass[] = (() => {
  const classes: HandClass[] = []
  for (let row = RANK_COUNT - 1; row >= 0; row--) {
    for (let column = RANK_COUNT - 1; column >= 0; column--) {
      const kind =
        row === column
          ? HAND_CLASS_KIND.pair
          : column < row
            ? HAND_CLASS_KIND.suited
            : HAND_CLASS_KIND.offsuit
      const highRank = Math.max(row, column)
      const lowRank = Math.min(row, column)
      classes.push({
        name: handClassName(highRank, lowRank, kind),
        kind,
        highRank,
        lowRank
      })
    }
  }
  return classes
})()

const HAND_CLASS_BY_NAME = new Map(
  HAND_CLASSES.map((handClass) => [handClass.name, handClass])
)

export function parseHandClass(name: string): HandClass {
  const handClass = HAND_CLASS_BY_NAME.get(name)
  if (handClass === undefined)
    throw new SyntaxError(`Not a hand class: "${name}"`)
  return handClass
}

export function handClassOfCombo(index: ComboIndex): HandClass {
  const { low, high } = comboCards(index)
  const highRank = rankOf(high)
  const lowRank = rankOf(low)
  const kind =
    highRank === lowRank
      ? HAND_CLASS_KIND.pair
      : suitOf(low) === suitOf(high)
        ? HAND_CLASS_KIND.suited
        : HAND_CLASS_KIND.offsuit
  return parseHandClass(handClassName(highRank, lowRank, kind))
}

export function handClassCombos(handClass: HandClass): ComboIndex[] {
  const combos: ComboIndex[] = []
  const { highRank, lowRank, kind } = handClass
  for (let highSuit = 0; highSuit < SUIT_COUNT; highSuit++) {
    for (let lowSuit = 0; lowSuit < SUIT_COUNT; lowSuit++) {
      switch (kind) {
        case HAND_CLASS_KIND.pair:
          if (lowSuit < highSuit)
            combos.push(
              comboIndex(cardId(lowRank, lowSuit), cardId(highRank, highSuit))
            )
          break
        case HAND_CLASS_KIND.suited:
          if (lowSuit === highSuit)
            combos.push(
              comboIndex(cardId(lowRank, lowSuit), cardId(highRank, highSuit))
            )
          break
        case HAND_CLASS_KIND.offsuit:
          if (lowSuit !== highSuit)
            combos.push(
              comboIndex(cardId(lowRank, lowSuit), cardId(highRank, highSuit))
            )
          break
        default: {
          const _exhaustiveCheck: never = kind
          throw new Error(
            `Unhandled hand class kind: ${String(_exhaustiveCheck)}`
          )
        }
      }
    }
  }
  return combos.sort((a, b) => a - b)
}

export function handClassFromRanks(
  first: Rank,
  second: Rank,
  kind: HandClassKind
): HandClass {
  return parseHandClass(
    handClassName(Math.max(first, second), Math.min(first, second), kind)
  )
}

export const HANDS_BESIDE_ONE_HAND = 1225

function pairCountsOfHandClasses(): readonly (readonly number[])[] {
  const combos = HAND_CLASSES.map(handClassCombos)
  return combos.map((own) =>
    combos.map((other) => {
      let free = 0
      for (const first of own)
        for (const second of other) if (!combosOverlap(first, second)) free++
      return free / own.length
    })
  )
}

let pairCounts: readonly (readonly number[])[] | undefined

export function handClassPairCounts(): readonly (readonly number[])[] {
  pairCounts ??= pairCountsOfHandClasses()
  return pairCounts
}

export const HAND_CLASS_COMBO_COUNTS: readonly number[] = HAND_CLASSES.map(
  (handClass) => handClassCombos(handClass).length
)
