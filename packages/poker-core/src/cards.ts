export const RANK_CHARS = '23456789TJQKA'
export const SUIT_CHARS = 'cdhs'

export const RANK_COUNT = 13
export const SUIT_COUNT = 4
export const CARD_COUNT = 52

export type Rank = number
export type Suit = number
export type CardId = number

const CARD_TEXT = /^[2-9TJQKA][cdhs]$/

export function isCardId(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < CARD_COUNT
}

export function assertCardId(value: number): CardId {
  if (!isCardId(value)) throw new RangeError(`Not a card id: ${value}`)
  return value
}

export function cardId(rank: Rank, suit: Suit): CardId {
  if (!Number.isInteger(rank) || rank < 0 || rank >= RANK_COUNT) {
    throw new RangeError(`Not a rank number: ${rank}`)
  }
  if (!Number.isInteger(suit) || suit < 0 || suit >= SUIT_COUNT) {
    throw new RangeError(`Not a suit number: ${suit}`)
  }
  return rank * SUIT_COUNT + suit
}

export function rankOf(card: CardId): Rank {
  return Math.floor(assertCardId(card) / SUIT_COUNT)
}

export function suitOf(card: CardId): Suit {
  return assertCardId(card) % SUIT_COUNT
}

export function rankChar(rank: Rank): string {
  const char = RANK_CHARS[rank]
  if (char === undefined || !Number.isInteger(rank)) {
    throw new RangeError(`Not a rank number: ${rank}`)
  }
  return char
}

export function rankFromChar(char: string): Rank {
  const rank = char.length === 1 ? RANK_CHARS.indexOf(char) : -1
  if (rank < 0) throw new SyntaxError(`Not a rank character: "${char}"`)
  return rank
}

export function isCardText(text: string): boolean {
  return CARD_TEXT.test(text)
}

export function parseCard(text: string): CardId {
  if (!CARD_TEXT.test(text)) throw new SyntaxError(`Not a card: "${text}"`)
  return cardId(
    RANK_CHARS.indexOf(text.charAt(0)),
    SUIT_CHARS.indexOf(text.charAt(1))
  )
}

export function cardText(card: CardId): string {
  return `${rankChar(rankOf(card))}${SUIT_CHARS.charAt(suitOf(card))}`
}

export function parseCards(text: string): CardId[] {
  if (text.length % 2 !== 0)
    throw new SyntaxError(`Not a list of cards: "${text}"`)
  const cards: CardId[] = []
  for (let i = 0; i < text.length; i += 2)
    cards.push(parseCard(text.slice(i, i + 2)))
  return cards
}

export function hasDuplicateCards(cards: readonly CardId[]): boolean {
  return new Set(cards).size !== cards.length
}
