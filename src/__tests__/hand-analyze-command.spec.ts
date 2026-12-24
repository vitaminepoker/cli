import { describe, expect, it } from 'vitest'

import { analyzeHandOutputSchema } from '@repo/api-contract/client'

import { jsonResponse, newApiKey, runVitamine } from './fake-io.ts'

const ANSWER = analyzeHandOutputSchema.parse({
  formatVersion: 1,
  hand: {
    players: 6,
    playerPosition: 'bb',
    playerCards: 'AhQd',
    board: 'Ks7d2c',
    amountUnit: 'money',
    bigBlind: 0.05,
    smallBlind: 0.02,
    effectiveStack: 5,
    preflopActions: ['btn:raise_to:0.13', 'bb:call'],
    flopActions: ['bb:check', 'btn:bet:0.09', 'bb:call'],
    turnActions: [],
    riverActions: [],
    effectiveStackBb: 100,
    positionsAtFlop: ['bb', 'btn'],
    potAtFlopBb: 5.5,
    stackToPotRatioAtFlop: 17.727,
    actions: []
  },
  scenario: null,
  nearestSolvedSpots: [],
  decisions: [],
  coverage: { decisions: 0, moneyBb: 0, parts: [] }
})

describe('vitamine hand analyze', () => {
  it('builds every input field from its flag, the lists from commas and the numbers as numbers', async () => {
    const result = await runVitamine(
      [
        'hand',
        'analyze',
        '--players',
        '6',
        '--player-position',
        'bb',
        '--player-cards',
        'AhQd',
        '--board',
        'Ks7d2c',
        '--amount-unit',
        'money',
        '--big-blind',
        '0.05',
        '--small-blind',
        '0.02',
        '--effective-stack',
        '5',
        '--preflop-actions',
        'btn:raise_to:0.13,bb:call',
        '--flop-actions',
        'check,btn:bet:33%,call',
        '--json'
      ],
      {
        env: { VITAMINE_API_KEY: newApiKey() },
        fetch: () => jsonResponse(ANSWER)
      }
    )

    expect(result.exitCode).toBe(0)
    const [request] = result.requests
    expect(request?.method).toBe('POST')
    expect(request?.url).toBe('https://vitaminepoker.com/v1/hands/analyze')
    expect(await request?.json()).toEqual({
      players: 6,
      playerPosition: 'bb',
      playerCards: 'AhQd',
      board: 'Ks7d2c',
      amountUnit: 'money',
      bigBlind: 0.05,
      smallBlind: 0.02,
      effectiveStack: 5,
      preflopActions: ['btn:raise_to:0.13', 'bb:call'],
      flopActions: ['check', 'btn:bet:33%', 'call'],
      turnActions: [],
      riverActions: []
    })
    expect(JSON.parse(result.stdout)).toEqual(ANSWER)
  })
})
