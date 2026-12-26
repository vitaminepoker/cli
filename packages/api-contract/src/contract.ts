import { oc } from '@orpc/contract'

import { getCatalogOutputSchema } from './catalog.ts'
import {
  analyzeDecisionsInputSchema,
  analyzeDecisionsOutputSchema,
  listDecisionsInputSchema,
  listDecisionsOutputSchema
} from './decisions.ts'
import { getEquityInputSchema, getEquityOutputSchema } from './equity.ts'
import {
  createFeedbackInputSchema,
  createFeedbackOutputSchema,
  FEEDBACK_LIMITS,
  FEEDBACK_TOOL
} from './feedback.ts'
import {
  analyzeHandInputSchema,
  analyzeHandOutputSchema
} from './hand-analysis.ts'
import { getHandInputSchema, getHandOutputSchema } from './hands.ts'
import { getIcmInputSchema, getIcmOutputSchema } from './icm.ts'
import {
  createImportInputSchema,
  createImportOutputSchema,
  getImportOutputSchema,
  importIdInputSchema,
  listImportsInputSchema,
  listImportsOutputSchema,
  readSiteChoice
} from './imports.ts'
import { PUBLIC_ERRORS, type PublicErrorCode } from './public-error.ts'
import {
  analyzeRangesInputSchema,
  analyzeRangesOutputSchema
} from './rivers.ts'
import { accountSchema } from './schemas.ts'
import { UPLOAD_PAGE_ADDRESS } from './service-notes.ts'
import {
  getStrategyInputSchema,
  getStrategyOutputSchema
} from './strategies.ts'
import {
  analyzeStrategyInputSchema,
  analyzeStrategyOutputSchema
} from './strategy-analysis.ts'
import { TOOL_KIND, toolNamesOf, type ToolMeta } from './tools.ts'

const errorMap = Object.fromEntries(
  Object.entries(PUBLIC_ERRORS).map(([code, rule]) => [
    code,
    { status: rule.status }
  ])
) as {
  [Code in PublicErrorCode]: { status: (typeof PUBLIC_ERRORS)[Code]['status'] }
}

export const baseTool = oc.$meta<ToolMeta>({}).errors(errorMap)

const PREFLOP_LOSS_TEXT =
  "A decision graded before the flop is read against the solved game of six players at 100 big blinds: its loss is in big blinds of that game, not converted with the hand's pot. Losses count graded decisions only; coverage says how much has no loss, by count and money, why, and what still answers."

const questionTools = {
  account: {
    get: baseTool
      .route({
        method: 'GET',
        path: '/account',
        operationId: 'get_account',
        summary: 'Get account',
        description:
          'Returns the account that makes this call: the account id, the e-mail, the name, the prefix of the API key when the call uses one, the number of tool calls so far (today, this month and in total; days and months in UTC), the hands played and watched, the dates of the first and the last hand, the imports, the work on its hands that has not ended, and the data version. Call it to check that a key or a chat-app connection works, or to see the usage. The call counts do not include this call.'
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          aliases: ['whoami'],
          examples: ['vitamine whoami', 'vitamine account get --json'],
          showKeySource: true
        }
      })
      .output(accountSchema)
  },
  import: {
    create: baseTool
      .route({
        method: 'POST',
        path: '/imports',
        operationId: 'create_import',
        summary: 'Create import',
        description: `A chat agent cannot send a file: ask the player to use the upload page of the web app, ${UPLOAD_PAGE_ADDRESS}. A program that holds the file calls this tool, then sends the file to uploadPath with PUT and the same API key, while the status is pending and receivedAt is empty. It starts the import of one hand-history file: a text file or a zip file of ${readSiteChoice()} cash hands, all of one site. The same file (the same SHA-256) again answers the same import, so nothing is stored twice; sent as another site after its file arrived, it is refused with conflict. A site we do not read is refused with format_not_supported before any upload. The question is recorded only when the server refuses the input with invalid_input.`
      })
      .meta({
        kind: TOOL_KIND.write,
        idempotent: true,
        cli: {
          examples: [
            'vitamine import hands.zip',
            'vitamine import create --file-name hands.txt --size-bytes 5120 --sha256 <hex> --site pokerstars'
          ]
        }
      })
      .input(createImportInputSchema)
      .output(createImportOutputSchema),
    get: baseTool
      .route({
        method: 'POST',
        path: '/imports/get',
        operationId: 'get_import',
        summary: 'Get import',
        description:
          'Returns one import of this account: its status, its counts of hands by outcome (found, stored, repeated, rejected, unreadable), how many of its hands to analyse are analysed, the unreadable hands and the rejections by code, each with its reason, and failure when it failed. The status is pending, processing, completed or failed; while it is processing, hands.analyzed of hands.toAnalyze says how far the analysis is, and completed means every hand to analyse is analysed. It never returns hand text. The question is recorded only when the server refuses the input with invalid_input.'
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: { examples: ['vitamine import get --import-id <id>'] }
      })
      .input(importIdInputSchema)
      .output(getImportOutputSchema)
  },
  imports: {
    list: baseTool
      .route({
        method: 'POST',
        path: '/imports/list',
        operationId: 'list_imports',
        summary: 'List imports',
        description:
          'Returns the imports of this account, newest first, with the same fields as get_import. It returns at most limit imports and a nextCursor; pass that cursor to get the next page, until nextCursor is empty. The question is recorded only when the server refuses the input with invalid_input.'
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          noun: 'import',
          examples: ['vitamine import list', 'vitamine import list --limit 5']
        }
      })
      .input(listImportsInputSchema)
      .output(listImportsOutputSchema)
  },
  catalog: {
    get: baseTool
      .route({
        method: 'GET',
        path: '/catalog',
        operationId: 'get_catalog',
        summary: 'Get catalog',
        description:
          'Returns the reference data the other query tools rest on, the same for every account: every dimension a decision is classified by, with its values and meanings; every measure with its unit; the common names of habits, such as VPIP or continuation bet, with the filters and the number to read; the scenarios that have solved spots, with the inputs of those spots and the bet sizes of each street after the flop; and how often an interval holds the true value, by group size. The hands and imports of the account are in get_account. Every number is data, not advice.'
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: { examples: ['vitamine catalog get --json'] }
      })
      .output(getCatalogOutputSchema)
  },
  decisions: {
    analyze: baseTool
      .route({
        method: 'POST',
        path: '/decisions/analyze',
        operationId: 'analyze_decisions',
        summary: 'Analyze decisions',
        description: `Measures the player's decisions, or another player's (decisionsOf), in groups. The period holds the analysed hands in the dates (other_players: all), or with importId those of its imports; the other filters only choose the decisions of the groups, and a group's loss in bb per 100 hands divides by the period's hands (of the sample with explore or confirm). Each group gives its loss in bb per 100 hands and in % of the pot per decision, each with an interval and, after the flop only, the share of such intervals that hold the true value, a joint low end over the call's groups, a q-value against the player's other decisions of the street, splits by size match and inputs, the differences from the solved spot with its precision (solver_precision), and the real result. actions counts each action over all chances with an interval; besideSolver only those reached at solved sizes, null where the account's player took a postflop action the solved game lacks. With street only preflop, preflopHands holds VPIP and PFR. get_catalog lists filters of stats such as 3-bet. ${PREFLOP_LOSS_TEXT} Before the flop lossAboveSolvedPlayBb100 is the first number: lossBb100 minus solvedPlayLossBb100, the loss of the solution's own play of those hands. Below 0 is no gain: that play loses more. It and solvedPlayLossBb100 are null where a filter or group uses playerSizeBucket, as besideSolver is. An interval covers the player's sample only. With scope.jobsInProgress above 0 the answer can lack the newest hands and grades; at 0 it is current. After the flop each graded decision comes from the solved depth nearest by ratio to the hand's effective stack, among the solved spots of its flop that its grade could use. The question is recorded.`
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: [
            'vitamine decisions analyze --group-by street --json',
            'vitamine decisions analyze --street turn --spot-kind facing_bet --sample confirm --json'
          ]
        }
      })
      .input(analyzeDecisionsInputSchema)
      .output(analyzeDecisionsOutputSchema),
    list: baseTool
      .route({
        method: 'POST',
        path: '/decisions/list',
        operationId: 'list_decisions',
        summary: 'List decisions',
        description: `Lists single decisions of the account's player only, with the filters, period and jobsInProgress rules of analyze_decisions; each row shows its newest numbers. It holds the hand's references, the street, the cards, the board, the action with its amount, the pot, every dimension value, the coverage with its reason, and the loss, close-call gap, precision and reach. ${PREFLOP_LOSS_TEXT} Before the flop a row's loss counts only what is above the loss of the solution's own play of the hand, never below 0, and is 0 for a play get_hand recommends, so rows add up neither to lossBb100 of analyze_decisions, which counts whole losses, nor to its lossAboveSolvedPlayBb100. The loss and the close-call gap leave out the solved actions the hand's own stack cannot make, unless one is the action the player took (solvedActionsAtThisStack says when some exist; with not_judged every action is compared). siteHandNumber with actionIndex names a decision for good; handId changes when its import is deleted and stored again. After the flop each graded decision comes from the solved depth nearest to the hand's effective stack, by the ratio of the stacks (the larger over the smaller), among the solved spots of its flop that its grade could use. The question is recorded.`
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: [
            'vitamine decisions list --street turn --order-by lossBb --limit 10 --json'
          ]
        }
      })
      .input(listDecisionsInputSchema)
      .output(listDecisionsOutputSchema)
  },
  equity: {
    get: baseTool
      .route({
        method: 'POST',
        path: '/equity/get',
        operationId: 'get_equity',
        summary: 'Get equity',
        description:
          "Returns each player's equity: the share of the pot the player wins on average when every board card still to come is dealt and nobody bets again. Give 2 to 9 players in ranges, separated by vs, such as \"AhKh vs QQ+, AKs vs any_two_cards\": each is one exact hand, a range, or any_two_cards. Give the board (no card, or 3 to 5 cards) and, in deadCards, cards that are out of play. Every way to give each player one hand of its range with no card shared counts by the product of the hands' weights, and a tied pot is split. The answer gives each player's equity, winsShare and tiesShare, and with groupBy the player's range in groups by madeHand, by draw (both need a board) or by handClass (up to 169 groups for each player), each with its share of the range and its equity. Every number is a share from 0 to 1. margin is 0 when the numbers are exact, which is always so for two players on a board; otherwise each share but a group's equity is within margin of its exact value in at least 99 of 100 answers, and a group's equity within its own equityMargin. An equity question that takes long to answer can meet a limit: limit_reached while the account has other calls open, or after 30 such questions in a minute. Then send it again after retryAfterSeconds or, when that is not given, when the other calls have answered. The question is recorded."
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: [
            'vitamine equity get --ranges "AhKh vs QQ, AKs:0.5, JTs, 7h6h" --board Qh7h2c --group-by madeHand,draw --json',
            'vitamine equity get --ranges "AsAh vs KsKh" --json'
          ]
        }
      })
      .input(getEquityInputSchema)
      .output(getEquityOutputSchema)
  },
  icm: {
    get: baseTool
      .route({
        method: 'POST',
        path: '/icm/get',
        operationId: 'get_icm',
        summary: 'Get ICM',
        description:
          "Returns what each stack of a tournament is worth in prize money, by ICM: a player's chance to win is the player's share of the chips, the chance of each lower place follows the same rule among the players left, and prizeEquity is the average prize. Give stacks (2 to 18 players, in chips or in big blinds) and payouts (the prizes still to be paid, first place first, in any one unit). The answer gives each player's chipShare, prizeEquity in the unit of payouts, and prizeShare of the prize pool. With riskPremiumPlayerIndex it adds, for that player against each other player, an all-in between the two for the smaller of their stacks: each one's prize equity after a win and after a loss, the bubbleFactor (the prize equity a loss costs over the prize equity a win adds) and the riskPremium (how far above 0.5 the chance to win must be for the all-in to be worth the same prize money as not playing it). It counts no blinds, no antes and no skill. An ICM question that takes long to answer can meet a limit: limit_reached while the account has other calls open, or after 30 such questions in a minute. Then send it again after retryAfterSeconds or, when that is not given, when the other calls have answered. The question is recorded."
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: [
            'vitamine icm get --stacks 50,30,20 --payouts 50,30,20 --risk-premium-player-index 0 --json',
            'vitamine icm get --stacks 13500,9000,7200,6100,4800,3600,2500,1800,1500 --payouts 30,20,14,10.5,8,6.5,5,3.5,2.5 --json'
          ]
        }
      })
      .input(getIcmInputSchema)
      .output(getIcmOutputSchema)
  },
  hand: {
    get: baseTool
      .route({
        method: 'POST',
        path: '/hands/get',
        operationId: 'get_hand',
        summary: 'Get hand',
        description: `Returns one hand of this account with every action, and for each of the player's decisions its grade: the solution's actions with frequency, value and the gap to the best action in % of the pot and in bb, the chosen action, the loss with the largest possible loss beside it, the precision (null, never 0, on the flop and the turn where the stacks, a raise before the flop or the flop pot are not the solved spot's), the close-call gap, the reach, the nearest solved spot with its distances, and the answer at the other size of a bet between two sizes. A decision graded before the flop has the numbers of analyze_hand: those of the solved game, with a typical error beside each value, a loss above the solution's own play and recommendedPlay, the action to take there. hand holds the fields for get_strategy to read the whole range at a decision: cut the four lists before the action at the decision's actionIndex, which counts hand.actions from 0 across streets, and the board to its street (no board before the flop). When get_strategy's first nearestSolvedSpots entry differs from the decision's one entry in depthBb, openSizeBb or the rake, the two answers come from different solved spots. get_strategy's answer is that decision only when notAnsweredReason is null, decision.position is hand.playerPosition and decision.street is the decision's street. handLoss adds the shown losses; its precisionBb adds the figures they read against, and is not a limit. A solved bet or raise the hand's own stack cannot make is not_possible in atThisStack; the loss and the gaps leave it out unless the player took it. A flop or turn loss is the chosen action's gap less its valuePrecisionBb, never below 0. Values count from the start of the flop (before it, of the hand), so a fold is negative; a mapped line has only the gaps between actions. coverage says how much of the hand has no loss, by count and by money, why, and what still answers. opponentCards and secondBoard hold what the hand history states. The question is recorded.`
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: ['vitamine hand get --site-hand-number 123456789 --json']
        }
      })
      .input(getHandInputSchema)
      .output(getHandOutputSchema),
    analyze: baseTool
      .route({
        method: 'POST',
        path: '/hands/analyze',
        operationId: 'analyze_hand',
        summary: 'Analyze hand',
        description:
          "Grades a hand the player tells, on every street. Give each street's actions in order, such as btn:raise_to:2.5. The answer repeats the hand and names the solved spot with its distances. Each player decision has the solved actions for the exact hand (before the flop, its hand class) with frequencies, values and gaps to the best action, the loss in % of the pot and in bb, the largest possible loss and, after the flop, the precision. Every number in bb after the flop uses the real pot of the hand. Before the flop the values, gaps, losses, typical errors and raise totals in bb are those of the solved game of six players at 100 big blinds, a shorter table as that game after the first seats fold. There recommendedPlay names the action to take: the best-valued one the solution takes at least one time in four, or the fold where a call is worth less by more than the error; and a second where two cannot be told apart. Neither has a loss. Null: none is named. It is the solved spot's play: read it with differencesFromSolvedSpot. Any other loss there counts only what is above that of the solution's own play of the hand, or of a named play, never below 0. Values count from the start of the solved spot's first street (before the flop, of the hand), so a fold is negative. On the flop and the turn valuePrecisionBb is what best play after the action could still gain, which only raises its value; a loss is the chosen action's gap less it, never below 0. There precisionBb is null, never 0, off the solved spot's stack, raise or flop pot. Losses and gaps read against precisionBb, a gap also against the larger of the two valuePrecisionBb; on the river both against the larger. A solved bet or raise the hand's stack cannot make is not_possible in atThisStack; losses and gaps leave it out. coverage says how much has no grade, why, and what still answers. For the whole range, send get_strategy the hand's fields up to the decision. The question is recorded, with how each decision was answered, its loss and, on the river, its precision."
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: [
            'vitamine hand analyze --players 6 --player-position bb --player-cards AhQd --board Ks7d2c --amount-unit big_blinds --effective-stack 100 --preflop-actions btn:raise_to:2.5,bb:call --flop-actions bb:check,btn:bet:1.8,bb:call --json'
          ]
        }
      })
      .input(analyzeHandInputSchema)
      .output(analyzeHandOutputSchema)
  },
  ranges: {
    analyze: baseTool
      .route({
        method: 'POST',
        path: '/ranges/analyze',
        operationId: 'analyze_ranges',
        summary: 'Analyze ranges',
        description:
          "Answers the decision after the last action of the last street of a board, for two ranges that you write. Give the board, the pot at the start of that street and the smaller stack behind, the actions made on it so far, such as [\"bet:4.7\"], and the two ranges, such as \"AA, KK, AKs, KQs:0.5, QhJh\", for the player out of position and the player in position. Send the amounts as the player told them, in big blinds or in money (amountUnit); bet takes the bet and raise_to the player's total on the street after the raise. A board of five cards is answered; with three or four the answer is spot_not_covered. The answer gives the solved strategy of the whole range at the decision with its value, the answers of the player who is not to act to each action, both ranges by group with groupBy, the player's own hand with playerCards, and for a player who faces a bet four numbers: the hand's share of the pot at a showdown against the bettor's range, the share a call needs, the value of a call at eleven shares, and, with groupBy, the parts of each group of the bettor's range that the hand beats, ties and loses to. Every number in % of the pot is on the pot at the decision; values count from the pot given, so a fold is negative. A large answer: allHands with wide ranges; groupBy handClass gives the strategy by hand class, and hands gives rows only for the hands you name. Every answer shows the largest possible loss of the game and the decision's precision. The question is recorded, with how it was answered and the answer without its rows by hand, or less for a large answer."
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: [
            'vitamine ranges analyze --board 8h8d3cAhKh --amount-unit big_blinds --pot 10 --stack-behind 90 --street-actions bet:4.7 --player-cards AdKc --out-of-position-range "AA, KK, QQ, AKs, AQs, KQs:0.5, JTs" --in-position-range "AA, KK, JJ, TT, AKo, AQs, QJs" --group-by madeHand --json'
          ]
        }
      })
      .input(analyzeRangesInputSchema)
      .output(analyzeRangesOutputSchema)
  },
  strategy: {
    get: baseTool
      .route({
        method: 'POST',
        path: '/strategies/get',
        operationId: 'get_strategy',
        summary: 'Get strategy',
        description:
          "Reads the whole range at one decision, on any street. Give the hand as analyze_hand takes it, or with a scenario of get_catalog, and no board before the flop. The decision asked is the one after the last action given. Before the flop, with playerPosition, it is that player's next decision: the seats that act before it are read as folding. The answer repeats the hand and names the solved spot with its distances. It gives each solved action with its amount and the range's frequency. After the flop it adds what the range gives up if every hand always takes the action, how the other player's range answers it, and what each range is worth; every number in bb counts the hand's own chips, and values count from the start of the flop, so a fold is negative. On the flop and the turn a row has valuePrecisionsBb if hands names it, up to 200 rows. Before the flop the answer is the solved game of six players at 100 big blinds: each row of hands is a hand class, and its values, typical errors and raise totals in bb are those of that game, counted from the start of the hand. Where a raise before it has another size, a row gives gapsToBestBb and no values. A cost or gap below the precision, or before the flop the typical errors, cannot be told from 0. The precision is null, never 0, before the flop, and on the flop and the turn off the solved spot's stack, raise or flop pot. With playerPosition and playerCards, the hands that hold those cards are left out of the other player's range after the flop, and player gives their solution when that player is to act; before the flop its recommendedPlay names the action to take: the best-valued of those taken at least one time in four, or the fold where a call is worth less by more than the error; null where none is named. It is the solved spot's play: read it with the distances of nearestSolvedSpots. The question is recorded, with how the decision was answered and, on the river, its precision."
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: [
            'vitamine strategy get --scenario btn_open_bb_call --amount-unit big_blinds --effective-stack 100 --board Ks7d2c --json',
            'vitamine strategy get --players 6 --preflop-actions btn:raise_to:2.5x --player-position bb --amount-unit big_blinds --effective-stack 100 --hands AJo,KTs --json',
            'vitamine strategy get --players 6 --preflop-actions btn:raise_to:2.5x,bb:call --amount-unit big_blinds --effective-stack 100 --board Ks7d2c5h --flop-actions check,bet:33%,call --turn-actions check --hands AKs,AhQh --group-by madeHand --json'
          ]
        }
      })
      .input(getStrategyInputSchema)
      .output(getStrategyOutputSchema),
    analyze: baseTool
      .route({
        method: 'POST',
        path: '/strategies/analyze',
        operationId: 'analyze_strategy',
        summary: 'Analyze strategy',
        description:
          'Answers one decision on the flop of a solved scenario across every flop, and prices simple rules for it. Give the hand as get_strategy takes it, with no board: scenario, or players with preflopActions; amountUnit and effectiveStack; and flopActions, the actions on the flop before the decision, such as ["check"]. The answer echoes the hand and gives how often the actions reach the decision, how often the player takes each action there, the precision and the largest possible loss; with groupBy, the same by flop type, hand class or flop class, with what each group gives up if it always takes one action. With rules, such as "all=bet:33%" or "flopSuits:monotone=check;all=bet:33%", it gives each rule\'s cost per time at the decision against the solution\'s own play, in % of the pot and in bb, both with the best play of each hand afterwards and with the solution\'s own later play, how much of the decision the rule decides, its frequencies, and the flop classes where it costs most. A cost holds against an opponent who plays the solution and does not adapt. Each flop counts by how often it comes with both ranges, and each hand by how often it is at the decision. Read a cost against precisionPctPot; a cost below 0 is never a gain to rely on. No number is per 100 hands: for bb per 100 hands, multiply costBb without where by reachedShare and by the number of hands, out of 100 you play, in which you play the scenario in the seat of decision.position. The question is recorded, with how it was answered and a short summary of each priced rule.'
      })
      .meta({
        kind: TOOL_KIND.read,
        cli: {
          examples: [
            'vitamine strategy analyze --scenario btn_open_bb_call --amount-unit big_blinds --effective-stack 100 --flop-actions check --group-by flopSuits --json',
            'vitamine strategy analyze --players 6 --preflop-actions btn:raise_to:2.5x,bb:call --amount-unit big_blinds --effective-stack 100 --flop-actions check --rules "all=bet:33%,flopSuits:monotone=check;all=bet:33%@60%" --json'
          ]
        }
      })
      .input(analyzeStrategyInputSchema)
      .output(analyzeStrategyOutputSchema)
  }
}

export const contract = {
  ...questionTools,
  feedback: {
    create: baseTool
      .route({
        method: 'POST',
        path: '/feedback',
        operationId: FEEDBACK_TOOL,
        summary: 'Create feedback',
        description: `Sends one message from the player to the makers of this service, of one kind: a spot or a file format with no answer, a missing feature, an answer that looks unclear or wrong, a limit that was hit, or other. The message holds the problem the player is trying to solve and what was tried, with the tools that were called and the codes that came back. playerConfirmed true states that the player saw this exact message and agreed to send it; a call with false is refused and keeps no text. A text that holds an API key of this service or a signed JWT access token is refused. The same problem and tried again from the same account answer the first message, unchanged, and keep nothing new. An account can send ${FEEDBACK_LIMITS.perDay} messages a day and ${FEEDBACK_LIMITS.perMonth} a month (days and months in UTC); after that the call answers limit_reached with the wait in retryAfterSeconds. An accepted message is kept in the account until the data is erased: its fields as sent, the time, the way in and the app that called. Of a refused message only field names, its size and a fingerprint are kept, never its text. The answer gives the id of the message, its state (received) and the time it arrived.`
      })
      .meta({
        kind: TOOL_KIND.write,
        cli: {
          examples: [
            'vitamine feedback create --kind missing_coverage --problem "No answer for a limped pot at 100 bb" --tried "get_strategy on Ks7d2c" --tools get_strategy --refusals spot_not_covered --player-confirmed'
          ]
        }
      })
      .input(
        createFeedbackInputSchema([
          ...toolNamesOf(questionTools),
          FEEDBACK_TOOL
        ])
      )
      .output(createFeedbackOutputSchema)
  }
}

export type Contract = typeof contract
