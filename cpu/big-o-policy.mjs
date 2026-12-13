import * as E from '../engine/poker-core.mjs';
import * as fiveCardPolicy from './five-card-policy.mjs';
import * as ploPolicy from './plo-policy.mjs';

export { lowHoleFeatures };
export { bigOLowBoardFeatures };
export { bigOPreflop };
export { decideBigO };
/** Big O (5-card Omaha 8-or-better) policy. Public information only. */

export const BIG_O_POLICY_VERSION = '0.1';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lowRank = E.ato5RankValue;
const distinctLow = (cards) => [...new Set(cards.map(lowRank).filter((x) => x <= 8))].sort((a, b) => a - b);
const poolOf = (h, b) => {
  const known = new Set([...h, ...b].map(E.cardText));
  return E.createDeck().filter((c) => !known.has(E.cardText(c)));
};
// HEIGHTEN O8 prior generalized to 5 cards. Distinct ranks matter, not number of cards.
function lowHoleFeatures(h) {
  const r = distinctLow(h),
    has = (x) => r.includes(x),
    a2 = has(1) && has(2),
    a3 = has(1) && has(3),
    twoThree = has(2) && has(3);
  const score = clamp(
    r.length * 0.08 +
      (has(1) ? 0.12 : 0) +
      (has(2) ? 0.13 : 0) +
      (a2 ? 0.28 : a3 ? 0.17 : twoThree ? 0.09 : 0) +
      (r.length >= 3 ? 0.08 : 0),
  );
  return {
    lowRanks: r,
    lowHoleScore: score,
    a2,
    a3,
    twoThree,
    backupLowRanks: Math.max(0, r.length - 2),
    lowPairCount: (r.length * (r.length - 1)) / 2,
  };
}
// Same rank-only 2+3 logic as core. Low ignores suits and straights. Rank availability
// is enough: the two hole ranks must differ and be absent from the chosen board triple.
function bestRankLow(holeRanks, boardRanks) {
  let best = null,
    winningPairs = [];
  const triples = E.combinations(boardRanks, 3);
  for (const pair of E.combinations(holeRanks, 2))
    for (const t of triples) {
      const r = [...pair, ...t];
      if (new Set(r).size !== 5) continue;
      const score = [0, ...r.sort((a, b) => b - a)],
        cmp = best ? E.compareAto5Scores(score, best) : 1;
      if (cmp > 0) {
        best = score;
        winningPairs = [pair];
      } else if (cmp === 0 && !winningPairs.some((p) => p[0] === pair[0] && p[1] === pair[1]))
        winningPairs.push(pair);
    }
  return { score: best, winningPairs };
}
function lowState(h, b, pool) {
  const br = distinctLow(b),
    own = bestRankLow(distinctLow(h), br),
    opp = bestRankLow(distinctLow(pool), br);
  const cmp = own.score && opp.score ? E.compareAto5Scores(own.score, opp.score) : null;
  const isNutLow = !!own.score && (!opp.score || cmp >= 0),
    exclusiveNutLow = isNutLow && (!opp.score || cmp > 0);
  return {
    boardLowRanks: br,
    lowScore: own.score,
    opponentBestLow: opp.score,
    winningPairs: own.winningPairs,
    isNutLow,
    exclusiveNutLow,
    canTieNutLow: isNutLow && !exclusiveNutLow,
  };
}
function bigOLowBoardFeatures(h, b) {
  if (h.length !== 5 || b.length < 3 || b.length > 5)
    throw new RangeError('Big O requires five hole cards and 3–5 board cards');
  const pool = poolOf(h, b),
    s = lowState(h, b, pool),
    r = lowHoleFeatures(h);
  // Public board feasibility: at least 3 distinct low board ranks by river.
  const lowBoardPossible = s.boardLowRanks.length + 5 - b.length >= 3;
  // More exact hero feasibility: a distinct hole pair must leave enough board ranks.
  const heroLowPossible = E.combinations(r.lowRanks, 2).some((p) => {
    const seen = s.boardLowRanks.filter((x) => !p.includes(x)),
      available = distinctLow(pool).filter((x) => !p.includes(x) && !seen.includes(x));
    return seen.length + Math.min(5 - b.length, available.length) >= 3;
  });
  let lowCompletionOuts = 0,
    nutLowOuts = 0,
    improvementOuts = 0,
    counterfeitCandidates = 0,
    counterfeitRiskOuts = 0,
    backupProtectionOuts = 0;
  const winningRanks = new Set(s.winningPairs.flat());
  if (b.length < 5)
    for (const c of pool) {
      const next = lowState(
        h,
        [...b, c],
        pool.filter((x) => E.cardText(x) !== E.cardText(c)),
      );
      if (!s.lowScore && next.lowScore) lowCompletionOuts++;
      if (!s.isNutLow && next.isNutLow) nutLowOuts++;
      if (s.lowScore && next.lowScore && E.compareAto5Scores(next.lowScore, s.lowScore) > 0)
        improvementOuts++;
      // An extra board card cannot invalidate an already-made low (old triple remains).
      // Counterfeit here means a matching low hole rank enables a superior opposing low.
      if (s.lowScore && winningRanks.has(lowRank(c))) {
        counterfeitCandidates++;
        if (s.isNutLow && !next.isNutLow) counterfeitRiskOuts++;
        else if (s.isNutLow && next.isNutLow && next.winningPairs.some((p) => !p.includes(lowRank(c))))
          backupProtectionOuts++;
      }
    }
  return {
    ...r,
    ...s,
    lowBoardPossible,
    heroLowPossible,
    lowCompletionOuts,
    nutLowOuts,
    lowImprovementOuts: improvementOuts,
    counterfeitCandidates,
    counterfeitRiskOuts,
    backupProtectionOuts,
    unknownCards: pool.length,
  };
}
function bigOPreflop(v) {
  const h = v.players[v.actor].hole,
    high = fiveCardPolicy.fiveCardHoleFeatures(h),
    low = lowHoleFeatures(h),
    base = ploPolicy.ploPreflop(v);
  // HEIGHTEN best-side/other-side concept; five-card high prior and low prior are not probabilities.
  const hi = high.score,
    lo = low.lowHoleScore,
    score = clamp(0.55 * Math.max(hi, lo) + 0.35 * Math.min(hi, lo) + (hi > 0.55 && lo > 0.55 ? 0.1 : 0));
  return { ...base, ...low, highStructure: hi, score };
}
function decideBigO(v, e, ctx, o, rng) {
  if (v.variantId !== 'BIG_O') throw new RangeError('Big O only');
  const p = v.players[v.actor],
    legal = v.legalActions,
    range = legal.find((a) => a.type === 'raise_range'),
    call = legal.some((a) => a.type === 'call'),
    check = legal.some((a) => a.type === 'check'),
    pre = v.street === 'Pre-Flop';
  const f = pre ? bigOPreflop(v) : ploPolicy.omahaBoardFeatures(p.hole, v.boards[0]),
    low = pre ? f : bigOLowBoardFeatures(p.hole, v.boards[0]);
  const activeOpp = v.playerIds.filter((id) => id !== v.actor && v.players[id].status === 'active').length,
    hasAllIn = v.playerIds.some((id) => id !== v.actor && v.players[id].status === 'allin');
  const closed =
    call && (ctx.call >= p.stack || activeOpp === 0 || (v.street === 'River' && v.pending?.length === 1));
  const fair = 1 / (ctx.opponents + 1),
    relative = e.equity - fair,
    highShare = e.highShare ?? e.equity,
    lowShare = e.lowShare ?? 0,
    scoop = e.scoopRate ?? 0,
    quarter = e.distribution?.quarterOrLessPositiveRate ?? 0;
  const lowBoardPossible = pre || low.lowBoardPossible;
  const oneWay =
    lowBoardPossible && ((highShare < 0.12 && lowShare >= 0.25) || (lowShare < 0.12 && highShare >= 0.25));
  const edge = Number.isFinite(e.callEV)
    ? e.callEV / Math.max(1, (e.contestablePot ?? 0) + (e.projectedRefund ?? 0))
    : e.equity - ctx.potOdds;
  const counterfeitRisk = pre ? 0 : low.counterfeitRiskOuts / Math.max(1, low.unknownCards);
  // Do not discount actual equity again. Extra margin is for future action / realization only.
  const margin = closed
    ? 0
    : (pre ? 0.035 : v.street === 'River' ? 0.015 : 0.045) +
      Math.min(0.065, (ctx.call / Math.max(1, p.stack)) * 0.065) +
      (oneWay ? 0.025 : 0) +
      quarter * 0.025 +
      counterfeitRisk * 0.03;
  const adjusted = edge - margin + (closed ? 0 : o.participation + (ctx.position - 0.5) * 0.035);
  const roll = rng();
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new RangeError('Invalid rng');
  const result = (type, reason, kind = 'value') => ({
    action: type === 'raise_to' ? ploPolicy.ploRaiseTarget(v, range, f, kind, ctx) : { type },
    reason: 'big_o_' + reason,
    analysis: {
      policy: 'BIG_O',
      high: f,
      low,
      highShare,
      lowShare,
      scoopRate: scoop,
      quarterOrLessPositiveRate: quarter,
      oneWay,
      relative,
      edge,
      adjusted,
      closed,
      lowBoardPossible,
    },
  });
  // No heuristic penalty on a final call. If side-pot raising is still possible, allow
  // value raises only with sufficient edge; never bluff into an all-in opponent.
  if (closed && (!range || ctx.call >= p.stack || activeOpp === 0))
    return adjusted >= 0 ? result('call', 'closed_call_ev') : result('fold', 'closed_fold_ev');
  const scoopBonus = lowBoardPossible ? 0.12 * scoop : 0,
    quarterPenalty = lowBoardPossible ? 0.09 * quarter : 0,
    oneWayPenalty = oneWay ? 0.065 : 0;
  if (pre) {
    const threshold =
      { UTG: 0.59, HJ: 0.56, CO: 0.51, BTN: 0.47, 'BTN/SB': 0.45, SB: 0.54, BB: 0.52 }[f.position] ?? 0.55;
    const prior = (f.score - threshold) * 0.22;
    const aggression =
      relative + prior + scoopBonus - quarterPenalty - oneWayPenalty + o.aggression + o.participation * 0.3;
    const raise =
      range &&
      aggression > (f.raises ? (f.raises === 1 ? 0.15 : 0.2) : 0.075) &&
      (!call || adjusted > (f.raises ? 0.045 : -0.03)) &&
      roll < clamp((f.raises ? 0.58 : 0.8) + o.aggression, 0.1, 0.96);
    if (raise) return result('raise_to', f.raises ? 'value_reraise' : 'open_or_isolate');
    if (check) return result('check', 'bb_check');
    if (
      call &&
      adjusted >= 0 &&
      (f.raises ||
        f.limpers ||
        f.position === 'SB' ||
        f.position === 'BTN/SB' ||
        !range ||
        f.score >= threshold + 0.06)
    )
      return result('call', 'preflop_priced_call');
    return result('fold', 'preflop_fold');
  }
  const canPressure = range && !range.shortAllInOnly && !hasAllIn && activeOpp > 0;
  const nutBonus =
    (f.isNuts ? 0.045 : 0) +
    (low.isNutLow && highShare >= 0.15 ? 0.025 : 0) +
    (f.isNuts && low.isNutLow ? 0.035 : 0);
  const caution = fiveCardPolicy.fiveCardCaution(f, ctx) * (low.isNutLow ? 0.25 : 1);
  const value =
    relative + scoopBonus - quarterPenalty - oneWayPenalty + nutBonus - caution + o.aggression >
      (call ? 0.17 : 0.1) &&
    (!call || adjusted > 0.045);
  // One-sided hands can still bet for value when the estimated share is sufficiently high;
  // do not confuse low absence with a split pot. The risk signals never override closed EV.
  const bothWays = highShare >= 0.15 && lowShare >= 0.15;
  const semi =
    canPressure &&
    v.street !== 'River' &&
    ctx.opponents <= 2 &&
    (f.nutFlushDraw || f.wrap || low.nutLowOuts >= 8) &&
    (!lowBoardPossible || bothWays) &&
    relative > -0.04 &&
    (!call || adjusted > 0.025) &&
    roll < clamp(0.19 + o.aggression, 0.02, 0.45);
  const bluff =
    canPressure &&
    !call &&
    ctx.opponents === 1 &&
    f.loneAceFlushBlocker &&
    !f.isNuts &&
    !low.isNutLow &&
    relative < 0.01 &&
    roll < o.bluffRate * 0.35;
  if (range && value && roll < clamp((call ? 0.53 : 0.74) + o.aggression, 0.1, 0.95))
    return result('raise_to', 'value_raise');
  if (semi) return result('raise_to', 'semi_bluff', 'semi_bluff');
  if (bluff) return result('raise_to', 'blocker_bluff', 'bluff');
  if (check) return result('check', 'free_check');
  if (call && adjusted >= 0) return result('call', 'postflop_priced_call');
  return result('fold', 'postflop_fold');
}
