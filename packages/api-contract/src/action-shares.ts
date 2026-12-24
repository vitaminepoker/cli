import { z } from 'zod'

import {
  count,
  openValue,
  QUERY_INTERVAL_STATUS,
  share
} from './query-blocks.ts'

export const SHARE_INTERVAL_STATUS = {
  returned: QUERY_INTERVAL_STATUS.returned,
  noValue: QUERY_INTERVAL_STATUS.noValue
} as const

const INTERVAL_STATUS_TEXT =
  'returned: low and high are given. no_value: there is no chance, so no value exists. '

function shareEstimateSchema(title: string, description: string, over: string) {
  return z
    .object({
      value: share.nullable().meta({
        title: 'Value',
        description: `count over ${over}. Null when there is no chance.`
      }),
      low: share.nullable().meta({
        title: 'Low end',
        description: 'Rounded down at 4 decimals.'
      }),
      high: share.nullable().meta({
        title: 'High end',
        description: 'Rounded up at 4 decimals.'
      }),
      intervalHoldsTrueValueShare: share.nullable().meta({
        title: 'Share of intervals that hold the true value',
        description:
          'How often an interval from this many hands holds the true share, from 0 to 1: the lowest share known for a group of this size. Null without an interval.'
      }),
      intervalStatus: openValue(
        'Interval status',
        Object.values(SHARE_INTERVAL_STATUS),
        INTERVAL_STATUS_TEXT
      )
    })
    .meta({ title, description })
}

const gapSchema = z
  .object({
    value: z.number().meta({
      title: 'Value',
      description:
        "This block's share minus the solver's share, from -1 to 1. Above 0: the player takes the action more often than the solver."
    }),
    low: z.number().meta({
      title: 'Low end',
      description: 'Rounded down at 4 decimals.'
    }),
    high: z.number().meta({
      title: 'High end',
      description: 'Rounded up at 4 decimals.'
    }),
    lowJoint: z.number().meta({
      title: 'Joint low end',
      description:
        'The low end, moved down with the number of gaps in the call, to compare its groups with each other. A second period is widened on its own.'
    }),
    highJoint: z.number().meta({
      title: 'Joint high end',
      description: 'The high end, moved up in the same way.'
    }),
    intervalHoldsTrueValueShare: share.meta({
      title: 'Share of intervals that hold the true value',
      description:
        'How often the interval from low to high, from this many hands beside the solver, holds the true gap, from 0 to 1: the lowest share known for a group of this size.'
    }),
    intervalStatus: openValue(
      'Interval status',
      [SHARE_INTERVAL_STATUS.returned],
      'returned: low and high are given. '
    )
  })
  .meta({
    title: 'Gap to the solver',
    description:
      'How far the player is from the solver on the same decisions. With zero between lowJoint and highJoint, the difference may be chance.'
  })

const besideSolverSchema = z
  .object({
    count: count.meta({
      title: 'Times taken',
      description:
        'How many times the player took the action, of chancesBesideSolver.'
    }),
    share: share.meta({
      title: 'Player share',
      description: 'count over chancesBesideSolver.'
    }),
    solverHandsShare: share.nullable().meta({
      title: "Solver share with the player's cards",
      description:
        "How often the solver takes the action at the same decisions with the player's own cards: the mean of its frequencies there."
    }),
    solverRangeShare: share.nullable().meta({
      title: 'Solver share with its whole range',
      description:
        'How often the solver takes the action at the same decisions with every hand it brings there. Given only with other_players, whose cards are not known; null there too where the solved game has no such action at one of the decisions.'
    }),
    gap: gapSchema.nullable()
  })
  .meta({
    title: 'Beside the solver',
    description:
      "The same action over the decisions of chancesBesideSolver only, so both shares count the same decisions. Null when chancesBesideSolver is 0, and where a filter or a group uses playerSizeBucket: such a group holds only some of the actions of the player, and the solver has them all. Also null where the account's player took, at one of the decisions after the flop, an action that the solved game does not have there, such as an all-in where its bet has a size: that action shows in share, and a comparison without it would overstate the others. One such action empties a group over every street; street preflop gives the comparison before the flop. With other_players, an action that the solved game lacks has no solver share and no gap. Before the flop, the solver's shares are those of the 100 bb game at every stack; depthBucket reads the stacks apart."
  })

export const actionsSchema = z
  .object({
    chances: count.meta({
      title: 'Chances',
      description:
        'Every decision of the group, with a solver answer or without one.'
    }),
    hands: count.meta({
      title: 'Hands',
      description: 'The hands that hold those decisions.'
    }),
    chancesBesideSolver: count.meta({
      title: 'Chances beside the solver',
      description:
        "The decisions of the group that stand beside the solver: those where the solver's frequencies are known (with the player's own cards; with other_players, with every hand that the solver brings there) and that were reached at solved sizes. Every bet or raise before the decision is within 5% of its solved size or less than one cent from it. After the flop those are the bets and raises of the flop and the turn, and a river bet of any size takes no decision out; before the flop, the raises. After the flop an all-in counts as the solved all-in. Before the flop an all-in is a raise too: its size is what the player has in after a call, and the solved all-in is 100 bb. The size of the own action takes no decision out. Before the flop a decision counts here whatever the player does there, also with an action that the solved game does not have, such as a limp, which has no loss. The later decisions of a hand stay out after such an action by any player. A decision behind two callers of the last raise stays out where the solved game has no call. The other decisions stay in chances and in the losses."
    }),
    handsBesideSolver: count.meta({
      title: 'Hands beside the solver',
      description: 'The hands that hold the decisions of chancesBesideSolver.'
    }),
    kinds: z
      .array(
        z.object({
          kind: openValue('Action kind', [
            'fold',
            'check',
            'call',
            'bet',
            'raise'
          ]),
          count: count.meta({
            title: 'Times taken',
            description:
              'How many times the player took the action, of chances.'
          }),
          share: shareEstimateSchema(
            'Player share',
            "The player's share of the action over every chance, as a tracker counts it. The interval counts hands, not decisions, because the decisions of one hand hang together, and it leaves room for hands with several chances: it is narrower where filters name the spot.",
            'chances'
          ),
          besideSolver: besideSolverSchema.nullable()
        })
      )
      .meta({ title: 'By kind' })
  })
  .meta({
    title: 'Actions',
    description:
      "How often the player took each action. share counts every chance; besideSolver counts only the decisions reached at solved sizes where the solver's frequencies are known. The two count different decisions, so compare the solver with the share inside besideSolver. Before the flop, the solver's shares are those of the 100 bb game at every stack; depthBucket reads the stacks apart."
  })

const countedHandsSchema = (title: string, yes: string) =>
  z
    .object({
      count: count.meta({ title: 'Hands', description: yes }),
      share: shareEstimateSchema(title, 'The share of the hands.', 'hands')
    })
    .meta({ title })

export const preflopHandsSchema = z
  .object({
    hands: count.meta({
      title: 'Hands',
      description:
        'The hands in which the player had a decision before the flop, each once, in the group of the first of these decisions. A hand where everyone folds to the big blind is not one of them. Where other filters narrow the group, only the hands whose first decision before the flop passes them count, so read the VPIP and the PFR of a player with street alone.'
    }),
    vpip: countedHandsSchema(
      'VPIP',
      'The hands in which the player called or raised before the flop at least once.'
    ),
    pfr: countedHandsSchema(
      'PFR',
      'The hands in which the player raised before the flop at least once.'
    )
  })
  .meta({
    title: 'Hands before the flop',
    description:
      'VPIP and PFR, counted by hand. Given only when street is exactly preflop and no filter or group uses playerSizeBucket; null otherwise. actions of the same group counts decisions, not hands: read the solver before the flop there, in besideSolver of each kind.'
  })

export const statSchema = z.object({
  name: z.string().meta({ title: 'Name' }),
  meaning: z.string().meta({
    title: 'Meaning',
    description: 'What is a chance, and what counts.'
  }),
  filters: z
    .array(
      z.object({
        dimension: z.string().meta({ title: 'Dimension' }),
        values: z.array(z.string()).meta({ title: 'Values' })
      })
    )
    .meta({
      title: 'Filters',
      description:
        'The inputs of analyze_decisions that select the chances: each dimension is the name of an input, with the values to send. More filters narrow them; groupBy playerPosition splits them by position.'
    }),
  readFrom: openValue(
    'Read from',
    ['actions', 'preflopHands'],
    'The block of a group that holds the number. actions: the item of kinds whose kind is readKey, with its count over chances. preflopHands: vpip or pfr, named by readKey, with its count over hands. '
  ),
  readKey: z.string().meta({ title: 'Read key' })
})
