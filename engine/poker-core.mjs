export { createDeck };
export { randomUint32 };
export { shuffleDeck };
export { cardText };
export { isRedSuit };
export { combinations };
export { straightHigh };
export { evaluateFive };
export { compareScores };
export { evaluateHigh };
export { ato5RankValue };
export { ato5RankText };
export { compareAto5Scores };
export { evaluateFiveAto5Low };
export { evaluateFiveEightOrBetterLow };
export { evaluateOmahaHigh };
export { evaluateOmahaEightOrBetterLow };
export { nextSeat };
export { clockwiseOrder };
export { activePlayerIds };
export { actionablePlayerIds };
export { firstActiveFrom };
export { firstPendingFrom };
export { nextPendingAfter };
export { payChips };
export { postForcedBet };
export { setupBlindGameOpening };
export { dealRoundRobin };
export { burnCard };
export { dealBoardCards };
export { beginNoLimitRound };
export { noLimitActionBounds };
export { legalNoLimitCoreActions };
export { applyNoLimitAction };
export { totalPotContributions };
export { potLimitCalculationPot };
export { potLimitRulesMaximumTarget };
export { potLimitMaximumTarget };
export { potLimitFractionTarget };
export { calculatePotTiers };
export { previewPots };
export { buildPotsAndReturnUncalled };
export { awardHighPots };
export { hiLoBestWinners };
export { hiLoOrderedWinners };
export { hiLoDistributeAmount };
export { awardHiLoPots };
// CCC Common Poker Engine v0.1 — extracted from viewed HEIGHTEN v1.4.9 code.
// Formatting condensed; no UI, session, CPU or game-specific adapters.
const RANKS = Object.freeze(['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A']);
export { RANKS };
const SUITS = Object.freeze(['♣', '♦', '♥', '♠']);
export { SUITS };
function createDeck() {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));
}
function randomUint32() {
  if (globalThis.crypto?.getRandomValues) {
    const values = new Uint32Array(1);
    globalThis.crypto.getRandomValues(values);
    return values[0];
  }
  return Math.floor(Math.random() * 0x100000000);
}
function shuffleDeck(deck = createDeck()) {
  const result = deck.map((card) => ({ ...card }));
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomUint32() % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function cardText(card) {
  return card ? `${card.rank}${card.suit}` : '';
}
function isRedSuit(suit) {
  return suit === '♦' || suit === '♥';
}
const RANK_VALUE = Object.freeze({
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
  8: 8,
  9: 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
});
export { RANK_VALUE };
const VALUE_NAME = Object.freeze({
  14: 'Aces',
  13: 'Kings',
  12: 'Queens',
  11: 'Jacks',
  10: 'Tens',
  9: 'Nines',
  8: 'Eights',
  7: 'Sevens',
  6: 'Sixes',
  5: 'Fives',
  4: 'Fours',
  3: 'Threes',
  2: 'Twos',
});
const RANK_SHORT = Object.freeze({
  14: 'A',
  13: 'K',
  12: 'Q',
  11: 'J',
  10: 'T',
  9: '9',
  8: '8',
  7: '7',
  6: '6',
  5: '5',
  4: '4',
  3: '3',
  2: '2',
});
function combinations(items, choose) {
  const out = [];
  const walk = (start, picked) => {
    if (picked.length === choose) {
      out.push(picked.slice());
      return;
    }
    for (let i = start; i <= items.length - (choose - picked.length); i += 1) {
      picked.push(items[i]);
      walk(i + 1, picked);
      picked.pop();
    }
  };
  walk(0, []);
  return out;
}
function straightHigh(values) {
  const unique = [...new Set(values)].sort((a, b) => b - a);
  if (unique.includes(14)) unique.push(1);
  for (let i = 0; i <= unique.length - 5; i += 1) {
    if (unique[i] - unique[i + 4] === 4) return unique[i];
  }
  return 0;
}
function evaluateFiveReference(cards) {
  const values = cards.map((c) => RANK_VALUE[c.rank]).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const sHigh = straightHigh(values);
  const counts = new Map();
  values.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  if (flush && sHigh)
    return {
      score: [8, sHigh],
      category: 8,
      cards,
      label: sHigh === 14 ? 'Royal Flush' : `Straight Flush — ${RANK_SHORT[sHigh]} High`,
    };
  if (groups[0][1] === 4)
    return {
      score: [7, groups[0][0], groups[1][0]],
      category: 7,
      cards,
      label: `Four of a Kind — ${VALUE_NAME[groups[0][0]]}`,
    };
  if (groups[0][1] === 3 && groups[1][1] === 2)
    return {
      score: [6, groups[0][0], groups[1][0]],
      category: 6,
      cards,
      label: `Full House — ${RANK_SHORT[groups[0][0]]} over ${RANK_SHORT[groups[1][0]]}`,
    };
  if (flush)
    return { score: [5, ...values], category: 5, cards, label: `Flush — ${RANK_SHORT[values[0]]} High` };
  if (sHigh) return { score: [4, sHigh], category: 4, cards, label: `Straight — ${RANK_SHORT[sHigh]} High` };
  if (groups[0][1] === 3) {
    const kickers = groups
      .filter((g) => g[1] === 1)
      .map((g) => g[0])
      .sort((a, b) => b - a);
    return {
      score: [3, groups[0][0], ...kickers],
      category: 3,
      cards,
      label: `Three of a Kind — ${VALUE_NAME[groups[0][0]]}`,
    };
  }
  const pairs = groups
    .filter((g) => g[1] === 2)
    .map((g) => g[0])
    .sort((a, b) => b - a);
  if (pairs.length >= 2) {
    const kicker = groups
      .filter((g) => g[1] === 1)
      .map((g) => g[0])
      .sort((a, b) => b - a)[0];
    return {
      score: [2, pairs[0], pairs[1], kicker],
      category: 2,
      cards,
      label: `Two Pair — ${RANK_SHORT[pairs[0]]} & ${RANK_SHORT[pairs[1]]}`,
    };
  }
  if (pairs.length === 1) {
    const kickers = groups
      .filter((g) => g[1] === 1)
      .map((g) => g[0])
      .sort((a, b) => b - a);
    return {
      score: [1, pairs[0], ...kickers],
      category: 1,
      cards,
      label: `One Pair — ${VALUE_NAME[pairs[0]]}`,
    };
  }
  return { score: [0, ...values], category: 0, cards, label: `High Card — ${RANK_SHORT[values[0]]}` };
}
// v0.14: compare compact integer scores; construct labels only for winning combinations.
const PACK = new Uint32Array(32768),
  STRAIGHT = new Uint8Array(32768);
for (let m = 0; m < PACK.length; m++) {
  let p = 0,
    k = 16;
  for (let r = 14; r >= 2; r--)
    if (m & (1 << r)) {
      if (k >= 0) p |= r << k;
      k -= 4;
    }
  PACK[m] = p;
  const a = m | (m & 16384 ? 2 : 0),
    run = a & (a >> 1) & (a >> 2) & (a >> 3) & (a >> 4);
  STRAIGHT[m] = run ? 35 - Math.clz32(run) : 0;
}
const top = (m) => 31 - Math.clz32(m);
function validDistinct(cards) {
  let lo = 0,
    hi = 0;
  for (const c of cards) {
    const r = RANK_VALUE[c.rank],
      s = SUITS.indexOf(c.suit);
    if (!r || s < 0) return false;
    const i = s * 13 + r - 2,
      b = 1 << (i & 31);
    if (i < 32) {
      if (lo & b) return false;
      lo |= b;
    } else {
      if (hi & b) return false;
      hi |= b;
    }
  }
  return true;
}
function code5(a, b, c, d, e) {
  const x = 1 << RANK_VALUE[a.rank],
    y = 1 << RANK_VALUE[b.rank],
    z = 1 << RANK_VALUE[c.rank],
    w = 1 << RANK_VALUE[d.rank],
    u = 1 << RANK_VALUE[e.rank];
  let seen = x | y,
    twice = x & y,
    thrice = twice & z,
    four = 0;
  twice |= seen & z;
  seen |= z;
  four = thrice & w;
  thrice |= twice & w;
  twice |= seen & w;
  seen |= w;
  four |= thrice & u;
  thrice |= twice & u;
  twice |= seen & u;
  seen |= u;
  const flush = a.suit === b.suit && a.suit === c.suit && a.suit === d.suit && a.suit === e.suit,
    straight = STRAIGHT[seen];
  if (flush && straight) return (8 << 20) | (straight << 16);
  if (four) return (7 << 20) | (top(four) << 16) | (PACK[seen ^ four] >> 4);
  if (thrice && twice ^ thrice) return (6 << 20) | (top(thrice) << 16) | (PACK[twice ^ thrice] >> 4);
  if (flush) return (5 << 20) | PACK[seen];
  if (straight) return (4 << 20) | (straight << 16);
  if (thrice) return (3 << 20) | (top(thrice) << 16) | (PACK[seen ^ thrice] >> 4);
  if (twice) {
    const rest = seen ^ twice;
    if (twice & (twice - 1)) return (2 << 20) | PACK[twice] | (PACK[rest] >> 8);
    return (1 << 20) | (top(twice) << 16) | (PACK[rest] >> 4);
  }
  return PACK[seen];
}
function evaluateFive(cards) {
  return evaluateFiveReference(cards);
}
function compareScores(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0,
      bv = b[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}
function evaluateHigh(cards) {
  if (cards.length < 5) return null;
  if (!validDistinct(cards)) {
    let best = null;
    for (const c of combinations(cards, 5)) {
      const ev = evaluateFiveReference(c);
      if (!best || compareScores(ev.score, best.score) > 0) best = ev;
    }
    return best;
  }
  let best = -1,
    pick;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++) {
            const score = code5(cards[a], cards[b], cards[c], cards[d], cards[e]);
            if (score > best) {
              best = score;
              pick = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            }
          }
  return evaluateFiveReference(pick);
}
function ato5RankValue(card) {
  return card.rank === 'A' ? 1 : RANK_VALUE[card.rank];
}
function ato5RankText(value) {
  return value === 1
    ? 'A'
    : value === 10
      ? 'T'
      : value === 11
        ? 'J'
        : value === 12
          ? 'Q'
          : value === 13
            ? 'K'
            : String(value);
}
function compareAto5Scores(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0,
      bv = b[i] ?? 0;
    if (av !== bv) return av < bv ? 1 : -1;
  }
  return 0;
}
function evaluateFiveAto5Low(cards) {
  if (!cards || cards.length !== 5) return null;
  const values = cards.map(ato5RankValue).sort((a, b) => b - a),
    counts = new Map();
  values.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const quads = groups.find((g) => g[1] === 4),
    trips = groups.find((g) => g[1] === 3);
  const pairs = groups
    .filter((g) => g[1] === 2)
    .map((g) => g[0])
    .sort((a, b) => a - b);
  const singlesDesc = groups
    .filter((g) => g[1] === 1)
    .map((g) => g[0])
    .sort((a, b) => b - a);
  let score, label;
  if (quads) {
    score = [5, quads[0], ...singlesDesc];
    label = `Four of a Kind — ${ato5RankText(quads[0])}s`;
  } else if (trips && pairs.length) {
    score = [4, trips[0], pairs[0]];
    label = `Full House — ${ato5RankText(trips[0])} over ${ato5RankText(pairs[0])}`;
  } else if (trips) {
    score = [3, trips[0], ...singlesDesc];
    label = `Three of a Kind — ${ato5RankText(trips[0])}s`;
  } else if (pairs.length >= 2) {
    const pairDesc = pairs.slice().sort((a, b) => b - a);
    score = [2, pairDesc[0], pairDesc[1], ...singlesDesc];
    label = `Two Pair — ${ato5RankText(pairDesc[0])} & ${ato5RankText(pairDesc[1])}`;
  } else if (pairs.length === 1) {
    score = [1, pairs[0], ...singlesDesc];
    label = `Pair of ${ato5RankText(pairs[0])}s`;
  } else {
    score = [0, ...values];
    label = `${values.map(ato5RankText).join('-')} | ${ato5RankText(values[0])}-high Low`;
  }
  return { score, category: score[0], cards: cards.slice(), label, highLowCard: values[0] };
}
function evaluateFiveEightOrBetterLow(cards) {
  if (!cards || cards.length !== 5) return null;
  const result = evaluateFiveAto5Low(cards);
  if (!result || result.category !== 0 || result.highLowCard > 8) return null;
  return { ...result, qualifies: true, qualifier: 8, label: `${result.label} · 8 or Better` };
}
function evaluateOmahaHigh(holeCards, board) {
  if (!holeCards || holeCards.length < 2 || !board || board.length < 3) return null;
  if (!validDistinct([...holeCards, ...board])) {
    let best = null;
    for (const h of combinations(holeCards, 2))
      for (const b of combinations(board, 3)) {
        const ev = evaluateFiveReference([...h, ...b]);
        if (!best || compareScores(ev.score, best.score) > 0)
          best = { ...ev, holeCards: h.slice(), boardCards: b.slice() };
      }
    return best;
  }
  let best = -1,
    h,
    b;
  const H = holeCards,
    B = board;
  for (let i = 0; i < H.length - 1; i++)
    for (let j = i + 1; j < H.length; j++)
      for (let k = 0; k < B.length - 2; k++)
        for (let l = k + 1; l < B.length - 1; l++)
          for (let m = l + 1; m < B.length; m++) {
            const score = code5(H[i], H[j], B[k], B[l], B[m]);
            if (score > best) {
              best = score;
              h = [H[i], H[j]];
              b = [B[k], B[l], B[m]];
            }
          }
  return { ...evaluateFiveReference([...h, ...b]), holeCards: h, boardCards: b };
}
function evaluateOmahaEightOrBetterLow(holeCards, board) {
  if (!holeCards || holeCards.length < 2 || !board || board.length < 3) return null;
  if (!validDistinct([...holeCards, ...board])) {
    let best = null;
    for (const h of combinations(holeCards, 2))
      for (const b of combinations(board, 3)) {
        const cards = [...h, ...b],
          ev = evaluateFiveEightOrBetterLow(cards);
        if (ev && (!best || compareAto5Scores(ev.score, best.score) > 0))
          best = { ...ev, cards, holeCards: h.slice(), boardCards: b.slice() };
      }
    return best;
  }
  const H = holeCards,
    B = board,
    hr = H.map(ato5RankValue),
    br = B.map(ato5RankValue);
  let best = Infinity,
    h,
    b;
  const triples = [];
  for (let k = 0; k < B.length - 2; k++)
    for (let l = k + 1; l < B.length - 1; l++)
      for (let m = l + 1; m < B.length; m++) {
        const x = br[k],
          y = br[l],
          z = br[m];
        if (x <= 8 && y <= 8 && z <= 8 && x !== y && x !== z && y !== z)
          triples.push([k, l, m, (1 << x) | (1 << y) | (1 << z)]);
      }
  if (!triples.length) return null;
  for (let i = 0; i < H.length - 1; i++)
    for (let j = i + 1; j < H.length; j++) {
      const x = hr[i],
        y = hr[j];
      if (x > 8 || y > 8 || x === y) continue;
      const mask = (1 << x) | (1 << y);
      for (const [k, l, m, t] of triples) {
        if (mask & t) continue;
        const score = mask | t;
        if (score < best) {
          best = score;
          h = [H[i], H[j]];
          b = [B[k], B[l], B[m]];
        }
      }
    }
  if (!h) return null;
  const cards = [...h, ...b];
  return { ...evaluateFiveEightOrBetterLow(cards), cards, holeCards: h, boardCards: b };
}
function nextSeat(playerIds, id) {
  return playerIds[(playerIds.indexOf(id) + 1) % playerIds.length];
}
function clockwiseOrder(playerIds, id) {
  const out = [];
  let cursor = id;
  for (let i = 0; i < playerIds.length; i += 1) {
    out.push(cursor);
    cursor = nextSeat(playerIds, cursor);
  }
  return out;
}
function activePlayerIds(state, playerIds) {
  return playerIds.filter((id) => state.players[id].status !== 'folded');
}
function actionablePlayerIds(state, playerIds) {
  return playerIds.filter((id) => state.players[id].status === 'active');
}
function firstActiveFrom(state, playerIds, id, { includeStart = true, actionable = false } = {}) {
  const order = clockwiseOrder(playerIds, id);
  const scan = includeStart ? order : order.slice(1).concat(order.slice(0, 1));
  return (
    scan.find(
      (pid) =>
        state.players[pid].status !== 'folded' && (!actionable || state.players[pid].status === 'active'),
    ) ?? null
  );
}
function firstPendingFrom(state, playerIds, startId) {
  if (!startId) return null;
  for (const id of clockwiseOrder(playerIds, startId)) {
    if (state.pending.has(id) && state.players[id].status === 'active') return id;
  }
  return null;
}
function nextPendingAfter(state, playerIds, id) {
  let cursor = nextSeat(playerIds, id);
  for (let i = 0; i < playerIds.length; i += 1) {
    if (state.pending.has(cursor) && state.players[cursor].status === 'active') return cursor;
    cursor = nextSeat(playerIds, cursor);
  }
  return null;
}
function payChips(state, id, amount) {
  const p = state.players[id];
  const paid = Math.max(0, Math.min(amount, p.stack));
  p.stack -= paid;
  p.streetContribution += paid;
  p.totalContribution += paid;
  if (p.stack === 0) p.status = 'allin';
  return paid;
}
function postForcedBet(state, id, amount, label) {
  const paid = payChips(state, id, amount);
  state.players[id].lastAction = `${label} ${paid}`;
  state.currentBet = Math.max(state.currentBet, state.players[id].streetContribution);
  return paid;
}
function setupBlindGameOpening(
  state,
  { smallBlindId, bigBlindId, smallBlind, bigBlind, dealHoleCards, beginFirstBettingRound },
) {
  postForcedBet(state, smallBlindId, smallBlind, 'SB');
  postForcedBet(state, bigBlindId, bigBlind, 'BB');
  dealHoleCards(state);
  beginFirstBettingRound(state);
}
function dealRoundRobin(state, order, count, targetKey = 'hole') {
  for (let round = 0; round < count; round += 1) {
    for (const id of order) state.players[id][targetKey].push(state.deck.pop());
  }
}
function burnCard(state) {
  state.burn.push(state.deck.pop());
}
function dealBoardCards(state, count) {
  for (let i = 0; i < count; i += 1) state.board.push(state.deck.pop());
}
function beginNoLimitRound(
  state,
  {
    playerIds,
    street,
    minimumBet,
    openingActor,
    currentBet = 0,
    lastFullRaiseSize = minimumBet,
    resetStreetContributions = true,
  },
) {
  state.street = street;
  state.minimumBet = minimumBet;
  if (resetStreetContributions)
    playerIds.forEach((id) => {
      state.players[id].streetContribution = 0;
      state.players[id].lastAction = '';
    });
  state.currentBet = currentBet;
  state.lastFullRaiseSize = lastFullRaiseSize;
  state.pending = new Set(actionablePlayerIds(state, playerIds));
  state.raiseAllowed = Object.fromEntries(playerIds.map((id) => [id, state.players[id].status === 'active']));
  state.actedAtBet = Object.fromEntries(playerIds.map((id) => [id, null]));
  state.actor = firstPendingFrom(state, playerIds, openingActor);
}
function noLimitActionBounds(state, id, { maximumTarget = null } = {}) {
  const p = state.players[id],
    toCall = Math.max(0, state.currentBet - p.streetContribution),
    stackTarget = p.streetContribution + p.stack;
  const maxTarget = Math.max(p.streetContribution, Math.min(stackTarget, maximumTarget ?? stackTarget));
  const minFullTarget =
    state.currentBet === 0 ? state.minimumBet : state.currentBet + state.lastFullRaiseSize;
  const canIncrease = Boolean(state.raiseAllowed?.[id]) && maxTarget > state.currentBet;
  return { p, toCall, maxTarget, minFullTarget, canIncrease };
}
function legalNoLimitCoreActions(state, id, { maximumTarget = null } = {}) {
  if (!state || state.completed || state.actor !== id || state.players[id].status !== 'active') return [];
  const { p, toCall, maxTarget, minFullTarget, canIncrease } = noLimitActionBounds(state, id, {
    maximumTarget,
  });
  const actions = [{ type: 'fold', label: 'FOLD' }];
  if (toCall === 0) actions.push({ type: 'check', label: 'CHECK' });
  else
    actions.push({
      type: 'call',
      label: p.stack <= toCall ? `CALL ALL-IN ${p.stack}` : `CALL ${toCall}`,
      amount: Math.min(toCall, p.stack),
    });
  if (canIncrease)
    actions.push({
      type: 'raise_range',
      opening: state.currentBet === 0,
      minTarget: minFullTarget,
      maxTarget,
      shortAllInOnly: maxTarget < minFullTarget,
    });
  return actions;
}
function markNoLimitActionClosed(state, id) {
  if (!state.actedAtBet) state.actedAtBet = {};
  state.actedAtBet[id] = state.currentBet;
  state.raiseAllowed[id] = false;
}
function resetPendingAfterNoLimitFullRaise(state, playerIds, raiser) {
  if (!state.actedAtBet) state.actedAtBet = {};
  state.pending = new Set(actionablePlayerIds(state, playerIds).filter((id) => id !== raiser));
  playerIds.forEach((id) => {
    state.raiseAllowed[id] = id !== raiser && state.players[id].status === 'active';
  });
  state.actedAtBet[raiser] = state.currentBet;
  state.raiseAllowed[raiser] = false;
}
function refreshNoLimitCumulativeReopen(state, playerIds, raiser) {
  if (!state.actedAtBet) state.actedAtBet = {};
  const fullRaiseSize = state.lastFullRaiseSize;
  actionablePlayerIds(state, playerIds).forEach((pid) => {
    if (pid === raiser) return;
    if (state.players[pid].streetContribution < state.currentBet) state.pending.add(pid);
    const actedAt = state.actedAtBet?.[pid];
    if (actedAt !== null && actedAt !== undefined && state.currentBet - actedAt >= fullRaiseSize)
      state.raiseAllowed[pid] = true;
  });
}
function applyNoLimitAction(state, id, action, { playerIds, maximumTarget = null } = {}) {
  if (!state || state.completed || state.actor !== id || !action) return { ok: false };
  const legal = legalNoLimitCoreActions(state, id, { maximumTarget }),
    simple = legal.find((item) => item.type === action.type),
    range = legal.find((item) => item.type === 'raise_range'),
    p = state.players[id],
    beforeCurrent = state.currentBet,
    toCall = Math.max(0, state.currentBet - p.streetContribution);
  if (['fold', 'check', 'call'].includes(action.type)) {
    if (!simple) return { ok: false };
    if (action.type === 'fold') {
      p.status = 'folded';
      p.lastAction = 'FOLD';
      state.pending.delete(id);
      state.raiseAllowed[id] = false;
    } else if (action.type === 'check') {
      p.lastAction = 'CHECK';
      state.pending.delete(id);
      markNoLimitActionClosed(state, id);
    } else {
      const paid = payChips(state, id, toCall);
      p.lastAction = p.status === 'allin' ? `CALL ALL-IN ${paid}` : `CALL ${paid}`;
      state.pending.delete(id);
      if (p.status === 'active') markNoLimitActionClosed(state, id);
      else state.raiseAllowed[id] = false;
    }
  } else if (action.type === 'raise_to') {
    if (!range) return { ok: false };
    const target = Number(action.target);
    if (!Number.isFinite(target) || target <= state.currentBet || target > range.maxTarget)
      return { ok: false };
    const isShortAllIn = target < range.minTarget;
    if (isShortAllIn && target !== range.maxTarget) return { ok: false };
    payChips(state, id, target - p.streetContribution);
    const newTotal = p.streetContribution,
      raiseSize = beforeCurrent === 0 ? newTotal : newTotal - beforeCurrent;
    const fullRaise =
      beforeCurrent === 0 ? newTotal >= state.minimumBet : raiseSize >= state.lastFullRaiseSize;
    state.currentBet = Math.max(state.currentBet, newTotal);
    if (fullRaise) {
      state.lastFullRaiseSize = raiseSize;
      resetPendingAfterNoLimitFullRaise(state, playerIds, id);
    } else {
      state.pending.delete(id);
      if (!state.actedAtBet) state.actedAtBet = {};
      state.actedAtBet[id] = state.currentBet;
      state.raiseAllowed[id] = false;
      refreshNoLimitCumulativeReopen(state, playerIds, id);
    }
    const allIn = p.status === 'allin';
    if (beforeCurrent === 0) p.lastAction = allIn ? `ALL-IN ${newTotal}` : `BET ${newTotal}`;
    else p.lastAction = allIn ? `ALL-IN ${newTotal}` : `RAISE TO ${newTotal}`;
  } else return { ok: false };
  state.actor = nextPendingAfter(state, playerIds, id);
  return { ok: true };
}
function totalPotContributions(state, playerIds) {
  return playerIds.reduce((sum, id) => sum + state.players[id].totalContribution, 0);
}
function potLimitCalculationPot(state, playerIds) {
  if (state?.street !== 'Pre-Flop' || !state.potLimitNominalBlindContributions)
    return totalPotContributions(state, playerIds);
  return playerIds.reduce((sum, id) => {
    const actual = state.players[id]?.totalContribution ?? 0,
      nominalBlind = state.potLimitNominalBlindContributions[id] ?? 0;
    return sum + Math.max(actual, nominalBlind);
  }, 0);
}
function potLimitRulesMaximumTarget(state, id, playerIds) {
  const p = state.players[id];
  if (!p) return 0;
  const toCall = Math.max(0, state.currentBet - p.streetContribution),
    potBeforeAction = potLimitCalculationPot(state, playerIds),
    potAfterCall = potBeforeAction + toCall;
  return state.currentBet + potAfterCall;
}
function potLimitMaximumTarget(state, id, playerIds) {
  const p = state.players[id];
  if (!p) return 0;
  const rulesMaximum = potLimitRulesMaximumTarget(state, id, playerIds),
    stackMaximum = p.streetContribution + p.stack;
  return Math.max(p.streetContribution, Math.min(stackMaximum, rulesMaximum));
}
function potLimitFractionTarget(state, id, playerIds, fraction) {
  const p = state.players[id];
  if (!p) return 0;
  const toCall = Math.max(0, state.currentBet - p.streetContribution),
    potBeforeAction = potLimitCalculationPot(state, playerIds),
    potAfterCall = potBeforeAction + toCall;
  if (state.currentBet === 0) return Math.round(potBeforeAction * fraction);
  return Math.round(state.currentBet + potAfterCall * fraction);
}
function calculatePotTiers(state, playerIds) {
  const contributions = Object.fromEntries(playerIds.map((id) => [id, state.players[id].totalContribution]));
  const thresholds = [...new Set(Object.values(contributions).filter((v) => v > 0))].sort((a, b) => a - b);
  const tiers = [];
  let previous = 0;
  for (const threshold of thresholds) {
    const contributors = playerIds.filter((id) => contributions[id] >= threshold),
      amount = (threshold - previous) * contributors.length;
    if (amount > 0)
      tiers.push({
        amount,
        contributors,
        eligible: contributors.filter((id) => state.players[id].status !== 'folded'),
        uncalled: contributors.length === 1,
      });
    previous = threshold;
  }
  return tiers;
}
function previewPots(state, playerIds) {
  return calculatePotTiers(state, playerIds)
    .filter((tier) => !tier.uncalled)
    .map((tier, index) => ({
      index,
      name: index === 0 ? 'MAIN POT' : `SIDE POT ${index}`,
      amount: tier.amount,
      eligible: tier.eligible.slice(),
    }));
}
function buildPotsAndReturnUncalled(state, playerIds) {
  const pots = [];
  for (const tier of calculatePotTiers(state, playerIds)) {
    if (tier.uncalled) {
      const id = tier.contributors[0];
      state.players[id].stack += tier.amount;
      state.players[id].totalContribution -= tier.amount;
    } else pots.push({ amount: tier.amount, eligible: tier.eligible.slice() });
  }
  return pots;
}
function awardHighPots({
  state,
  playerIds,
  pots,
  surviving,
  reason,
  evaluate,
  evaluatePlayer = null,
  compare,
  oddChipOrder,
}) {
  const payouts = Object.fromEntries(playerIds.map((id) => [id, 0])),
    evaluations = {},
    potResults = [];
  if (reason === 'showdown')
    surviving.forEach((id) => {
      evaluations[id] = evaluatePlayer
        ? evaluatePlayer(id, state)
        : evaluate([...state.players[id].hole, ...state.board]);
    });
  pots.forEach((pot, potIndex) => {
    let winners;
    if (pot.eligible.length <= 1 || reason !== 'showdown') {
      winners = pot.eligible.length ? pot.eligible : surviving;
      if (reason !== 'showdown' && surviving.length === 1) winners = surviving;
    } else {
      let best = null;
      winners = [];
      for (const id of pot.eligible) {
        const ev = evaluations[id];
        if (!best || compare(ev.score, best.score) > 0) {
          best = ev;
          winners = [id];
        } else if (compare(ev.score, best.score) === 0) winners.push(id);
      }
    }
    const potPayouts = Object.fromEntries(playerIds.map((id) => [id, 0]));
    if (winners.length) {
      const base = Math.floor(pot.amount / winners.length);
      let remainder = pot.amount % winners.length;
      winners.forEach((id) => {
        payouts[id] += base;
        potPayouts[id] += base;
        state.players[id].stack += base;
      });
      for (const id of oddChipOrder(winners)) {
        if (remainder <= 0) break;
        payouts[id] += 1;
        potPayouts[id] += 1;
        state.players[id].stack += 1;
        remainder -= 1;
      }
    }
    potResults.push({
      index: potIndex,
      name: potIndex === 0 ? 'MAIN POT' : `SIDE POT ${potIndex}`,
      amount: pot.amount,
      eligible: pot.eligible.slice(),
      winners: winners.slice(),
      payouts: potPayouts,
    });
  });
  return { payouts, evaluations, potResults };
}
function hiLoBestWinners(ids, evaluations, compare) {
  let best = null;
  const winners = [];
  for (const id of ids) {
    const ev = evaluations[id];
    if (!ev) continue;
    if (!best || compare(ev.score, best.score) > 0) {
      best = ev;
      winners.length = 0;
      winners.push(id);
    } else if (compare(ev.score, best.score) === 0) winners.push(id);
  }
  return winners;
}
function hiLoOrderedWinners(winners, orderFn) {
  if (!winners?.length) return [];
  if (typeof orderFn !== 'function') return winners.slice();
  const ordered = orderFn(winners.slice());
  return Array.isArray(ordered) && ordered.length ? ordered : winners.slice();
}
function hiLoDistributeAmount({ state, playerIds, amount, winners, orderFn, aggregatePayouts }) {
  const detail = Object.fromEntries(playerIds.map((id) => [id, 0]));
  if (!winners?.length || amount <= 0) return detail;
  const base = Math.floor(amount / winners.length);
  let remainder = amount % winners.length;
  winners.forEach((id) => {
    aggregatePayouts[id] += base;
    detail[id] += base;
    state.players[id].stack += base;
  });
  for (const id of hiLoOrderedWinners(winners, orderFn)) {
    if (remainder <= 0) break;
    aggregatePayouts[id] += 1;
    detail[id] += 1;
    state.players[id].stack += 1;
    remainder -= 1;
  }
  return detail;
}
function awardHiLoPots({
  state,
  playerIds,
  pots,
  surviving,
  reason,
  evaluateHighPlayer,
  evaluateLowPlayer,
  compareHigh = compareScores,
  compareLow = compareAto5Scores,
  highOddChipOrder = null,
  lowOddChipOrder = null,
  splitOddTo = 'high',
}) {
  const payouts = Object.fromEntries(playerIds.map((id) => [id, 0])),
    highEvaluations = {},
    lowEvaluations = {},
    potResults = [];
  if (reason === 'showdown')
    surviving.forEach((id) => {
      highEvaluations[id] = evaluateHighPlayer(id, state);
      lowEvaluations[id] = evaluateLowPlayer(id, state) || null;
    });
  pots.forEach((pot, potIndex) => {
    const eligible = pot.eligible.slice();
    let highWinners = [],
      lowWinners = [],
      highAmount = pot.amount,
      lowAmount = 0;
    if (reason !== 'showdown' || eligible.length <= 1)
      highWinners = reason !== 'showdown' && surviving.length === 1 ? surviving.slice() : eligible.slice();
    else {
      highWinners = hiLoBestWinners(eligible, highEvaluations, compareHigh);
      const lowEligible = eligible.filter((id) => Boolean(lowEvaluations[id]));
      if (lowEligible.length) {
        lowWinners = hiLoBestWinners(lowEligible, lowEvaluations, compareLow);
        if (splitOddTo === 'low') {
          lowAmount = Math.ceil(pot.amount / 2);
          highAmount = Math.floor(pot.amount / 2);
        } else {
          highAmount = Math.ceil(pot.amount / 2);
          lowAmount = Math.floor(pot.amount / 2);
        }
      }
    }
    const highPayouts = hiLoDistributeAmount({
      state,
      playerIds,
      amount: highAmount,
      winners: highWinners,
      orderFn: (winners) =>
        highOddChipOrder ? highOddChipOrder(winners, highEvaluations, pot, state) : winners,
      aggregatePayouts: payouts,
    });
    const lowPayouts = hiLoDistributeAmount({
      state,
      playerIds,
      amount: lowAmount,
      winners: lowWinners,
      orderFn: (winners) =>
        lowOddChipOrder ? lowOddChipOrder(winners, lowEvaluations, pot, state) : winners,
      aggregatePayouts: payouts,
    });
    potResults.push({
      index: potIndex,
      name: potIndex === 0 ? 'MAIN POT' : `SIDE POT ${potIndex}`,
      amount: pot.amount,
      eligible,
      highAmount,
      lowAmount,
      highWinners: highWinners.slice(),
      lowWinners: lowWinners.slice(),
      highPayouts,
      lowPayouts,
      hasQualifyingLow: lowWinners.length > 0,
      bothWaysWinners: highWinners.filter((id) => lowWinners.includes(id)),
      scoopWinner:
        highWinners.length === 1 && lowWinners.length === 1 && highWinners[0] === lowWinners[0]
          ? highWinners[0]
          : null,
    });
  });
  return { payouts, highEvaluations, lowEvaluations, potResults };
}
