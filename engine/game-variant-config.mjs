import * as pokerCore from './poker-core.mjs';
import * as gameBalance from './game-balance.mjs';

export { getVariant };
export { bettingFor };
export { cardBudget };
export { getHandPlan };
export { forcedBetAmounts };
export { evaluateVariantShowdown };
// CCC GameVariantConfig v0.1 — configuration + pure helpers; no hand runner.

export const SESSION_DEFAULTS = gameBalance.SESSION_DEFAULTS;
export const CONFIG_VERSION = '0.2';
export const STREETS = Object.freeze(['Pre-Flop', 'Flop', 'Turn', 'River']);
function freeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.values(o).forEach(freeze);
    Object.freeze(o);
  }
  return o;
}
const limits = (first, late = first) => ({ 'Pre-Flop': first, Flop: first, Turn: late, River: late });
function make(
  id,
  name,
  holeCards,
  {
    family = 'holdem',
    limit = 'NL',
    late = limit,
    discard = 0,
    boards = 1,
    split = 'high',
    early = 0,
    bomb = false,
  } = {},
) {
  const betting = limits(limit, late);
  if (bomb) betting['Pre-Flop'] = null;
  return {
    id,
    name,
    family,
    deckSize: 52,
    minPlayers: 2,
    maxPlayers: 6,
    holeCards,
    finalHoleCards: holeCards - discard,
    boardCount: boards,
    boardCards: 5,
    opening: {
      kind: bomb ? 'bomb_ante' : 'blinds',
      preflopBetting: !bomb,
      preflopBoardCards: early,
      anteBB: bomb ? gameBalance.BOMB_ANTE_BB : 0,
    },
    betting,
    discard: discard
      ? { count: discard, after: 'Flop', before: 'Turn', includeAllIn: true, visibility: 'private' }
      : null,
    deal: { burnPerStreet: 1, burnScope: 'shared', flopCards: 3 - early, turnCards: 1, riverCards: 1 },
    showdown: {
      construction: family === 'holdem' ? 'best_five' : 'exact_2_hole_3_board',
      split,
      lowQualifier: split === 'hi_lo' ? 8 : null,
      oddSplitTo: split === 'hi_lo' ? 'high' : split === 'double_high' ? 'board_a' : null,
      oddChipOrder: 'clockwise_left_of_button',
      foldWin: 'unsplit',
    },
  };
}
export const VARIANTS = freeze({
  NLH: make('NLH', "NL Hold'em", 2),
  CRAZY_PINEAPPLE: make('CRAZY_PINEAPPLE', 'Crazy Pineapple', 3, { discard: 1 }),
  IRISH: make('IRISH', 'Irish Poker', 4, { limit: 'PL', late: 'NL', discard: 2 }),
  PLO4: make('PLO4', 'PLO4', 4, { family: 'omaha', limit: 'PL' }),
  PLO5: make('PLO5', 'PLO5', 5, { family: 'omaha', limit: 'PL' }),
  BIG_O: make('BIG_O', 'Big O', 5, { family: 'omaha', limit: 'PL', split: 'hi_lo' }),
  COURCHEVEL: make('COURCHEVEL', 'Courchevel', 5, { family: 'omaha', limit: 'PL', early: 1 }),
  PLO4_DBBP: make('PLO4_DBBP', 'PLO4 Double Board Bomb Pot', 4, {
    family: 'omaha',
    limit: 'PL',
    boards: 2,
    split: 'double_high',
    bomb: true,
  }),
  PLO5_DBBP: make('PLO5_DBBP', 'PLO5 Double Board Bomb Pot', 5, {
    family: 'omaha',
    limit: 'PL',
    boards: 2,
    split: 'double_high',
    bomb: true,
  }),
});
export const VARIANT_IDS = Object.freeze(Object.keys(VARIANTS));
function getVariant(id) {
  if (!Object.hasOwn(VARIANTS, id)) throw new RangeError('Unknown variant: ' + id);
  return VARIANTS[id];
}
function bettingFor(id, street) {
  if (!STREETS.includes(street)) throw new RangeError('Unknown street: ' + street);
  return getVariant(id).betting[street];
}
function cardBudget(id, players) {
  const v = getVariant(id);
  if (!Number.isInteger(players) || players < v.minPlayers || players > v.maxPlayers)
    throw new RangeError('Unsupported seat count');
  const hole = players * v.holeCards,
    board = v.boardCount * v.boardCards,
    burn = 3 * v.deal.burnPerStreet * (v.deal.burnScope === 'shared' ? 1 : v.boardCount);
  return { hole, board, burn, total: hole + board + burn, remaining: v.deckSize - hole - board - burn };
}
// Ordered declarative plan. A hand runner must stop on fold-win and skip only betting when appropriate;
// discard remains mandatory for surviving all-in players.
function getHandPlan(id) {
  const v = getVariant(id);
  const p = [
    { type: 'forced_bets', kind: v.opening.kind },
    { type: 'deal_hole', count: v.holeCards },
  ];
  if (v.opening.preflopBoardCards)
    p.push({ type: 'deal_board', street: 'Pre-Flop', countPerBoard: v.opening.preflopBoardCards });
  if (v.opening.preflopBetting) p.push({ type: 'betting', street: 'Pre-Flop', limit: v.betting['Pre-Flop'] });
  for (const [street, count] of [
    ['Flop', v.deal.flopCards],
    ['Turn', v.deal.turnCards],
    ['River', v.deal.riverCards],
  ]) {
    p.push(
      { type: 'burn', street, count: v.deal.burnPerStreet, scope: v.deal.burnScope },
      { type: 'deal_board', street, countPerBoard: count },
      { type: 'betting', street, limit: v.betting[street] },
    );
    if (v.discard?.after === street)
      p.push({ type: 'discard', count: v.discard.count, includeAllIn: true, visibility: 'private' });
  }
  p.push({ type: 'showdown', split: v.showdown.split });
  return freeze(p);
}
function forcedBetAmounts(
  id,
  { smallBlind, bigBlind, bombAnteBB = getVariant(id).opening.anteBB, bombAnteChips } = {},
) {
  const v = getVariant(id);
  if (!Number.isSafeInteger(bigBlind) || bigBlind <= 0) throw new RangeError('Positive integer BB required');
  if (v.opening.kind === 'bomb_ante') {
    const ante = bombAnteChips === undefined ? bigBlind * bombAnteBB : bombAnteChips;
    if (
      (bombAnteChips === undefined && (!Number.isSafeInteger(bombAnteBB) || bombAnteBB <= 0)) ||
      !Number.isSafeInteger(ante) ||
      ante <= 0
    )
      throw new RangeError('Invalid bomb ante');
    return { kind: 'bomb_ante', smallBlind: 0, bigBlind: 0, antePerPlayer: ante, minimumBet: bigBlind };
  }
  if (!Number.isSafeInteger(smallBlind) || smallBlind <= 0 || smallBlind >= bigBlind)
    throw new RangeError('Invalid SB');
  return { kind: 'blinds', smallBlind, bigBlind, antePerPlayer: 0, minimumBet: bigBlind };
}
// Showdown only: all surviving hands must already have discarded, boards complete.
function evaluateVariantShowdown(id, hole, boards) {
  const v = getVariant(id);
  if (
    !Array.isArray(hole) ||
    hole.length !== v.finalHoleCards ||
    !Array.isArray(boards) ||
    boards.length !== v.boardCount ||
    boards.some((b) => !Array.isArray(b) || b.length !== 5)
  )
    throw new RangeError('Incomplete showdown cards');
  const all = [...hole, ...boards.flat()];
  const ranks = '23456789TJQKA',
    suits = ['♣', '♦', '♥', '♠'];
  if (
    all.some(
      (c) =>
        !c ||
        typeof c.rank !== 'string' ||
        c.rank.length !== 1 ||
        !ranks.includes(c.rank) ||
        !suits.includes(c.suit),
    ) ||
    new Set(all.map((c) => c.rank + c.suit)).size !== all.length
  )
    throw new RangeError('Invalid or duplicate cards');
  const high = boards.map((b) =>
    v.family === 'holdem' ? pokerCore.evaluateHigh([...hole, ...b]) : pokerCore.evaluateOmahaHigh(hole, b),
  );
  return {
    high,
    low: v.showdown.split === 'hi_lo' ? pokerCore.evaluateOmahaEightOrBetterLow(hole, boards[0]) : null,
  };
}
