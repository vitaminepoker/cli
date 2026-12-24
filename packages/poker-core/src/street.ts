export const STREET = {
  preflop: 'preflop',
  flop: 'flop',
  turn: 'turn',
  river: 'river'
} as const

export type Street = (typeof STREET)[keyof typeof STREET]
