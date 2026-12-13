import * as E from '../engine/poker-core.mjs';
import * as ploPolicy from './plo-policy.mjs';
import * as fiveCardPolicy from './five-card-policy.mjs';

export { doubleBoardFeatures };
export { doubleBoardRaiseTarget };
export { decideDoubleBoard };
/** Double Board Bomb Pot: shared deck, separate Omaha high boards, one PL action. */

export const DOUBLE_BOARD_POLICY_VERSION = '0.2';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
function doubleBoardFeatures(h, boards) {
  if (
    ![4, 5].includes(h.length) ||
    boards.length !== 2 ||
    boards[0].length !== boards[1].length ||
    boards.some((b) => b.length < 3 || b.length > 5)
  )
    throw new RangeError('Invalid double board');
  const known = [...h, ...boards.flat()].map(E.cardText);
  if (new Set(known).size !== known.length) throw new RangeError('Duplicate known cards');
  const features = boards.map((b, i) => ploPolicy.omahaBoardFeatures(h, b, boards[1 - i]));
  return {
    boards: features,
    unknownCards: 52 - known.length,
    nutBoardCount: features.filter((f) => f.isNuts).length,
    exclusiveNutBoardCount: features.filter((f) => f.exclusiveNuts).length,
    lockedBoardCount: boards[0].length === 5 ? features.filter((f) => f.exclusiveNuts).length : 0,
    drawBoardCount: features.filter((f) => f.nutFlushDraw || f.wrap || f.drawOuts >= 12 || f.redrawOuts >= 7)
      .length,
    wet: features.some((f) => f.wet),
    nutFlushDraw: features.some((f) => f.nutFlushDraw),
    wrap: features.some((f) => f.wrap),
    isNuts: features.every((f) => f.isNuts),
  };
}
/** Size by strength of both boards, not merely whether either board is wet. */
function doubleBoardRaiseTarget(v, r, ctx, fraction) {
  const p = v.players[v.actor];
  const raw =
    v.currentBet === 0
      ? p.streetContribution + v.pot * fraction
      : v.currentBet + (v.pot + ctx.call) * fraction;
  return { type: 'raise_to', target: clamp(Math.round(raw), r.minTarget, r.maxTarget) };
}
function decideDoubleBoard(v, e, ctx, o, rng) {
  if (!['PLO4_DBBP', 'PLO5_DBBP'].includes(v.variantId)) throw new RangeError('Double board only');
  const p = v.players[v.actor],
    f = doubleBoardFeatures(p.hole, v.boards),
    legal = v.legalActions,
    range = legal.find((a) => a.type === 'raise_range'),
    call = legal.some((a) => a.type === 'call'),
    check = legal.some((a) => a.type === 'check');
  const shares = e.boardShares ?? [e.equity, e.equity];
  if (shares.length !== 2 || shares.some((x) => !Number.isFinite(x) || x < 0 || x > 1))
    throw new RangeError('Invalid board shares');
  const strongIndex = shares[0] >= shares[1] ? 0 : 1,
    hi = shares[strongIndex],
    lo = shares[1 - strongIndex],
    strong = f.boards[strongIndex];
  const scoop = e.scoopRate ?? 0,
    quarter = e.distribution?.quarterOrLessPositiveRate ?? 0,
    zero = e.distribution?.zeroShareRate ?? 0;
  const oneWay = hi >= 0.65 && lo <= 0.2,
    bothWays = lo >= 0.3,
    locked = f.lockedBoardCount > 0;
  const activeOpp = v.playerIds.filter((id) => id !== v.actor && v.players[id].status === 'active').length,
    hasAllIn = v.playerIds.some((id) => id !== v.actor && v.players[id].status === 'allin');
  const closed =
    call && (ctx.call >= p.stack || activeOpp === 0 || (v.street === 'River' && v.pending?.length === 1));
  const edge = Number.isFinite(e.callEV)
    ? e.callEV / Math.max(1, (e.contestablePot ?? 0) + (e.projectedRefund ?? 0))
    : e.equity - ctx.potOdds;
  const relative = e.equity - 1 / (ctx.opponents + 1);
  const spr = ctx.effectiveStack / Math.max(1, v.pot),
    lowSPR = clamp((4 - spr) / 3);
  // A current nut hand is not a locked half. Require sampled share and either
  // redraw strength or second-board equity before treating it as robust early.
  const robustHalf =
    hi >= 0.7 && strong.isNuts && (locked || v.street === 'River' || strong.redrawOuts >= 7 || lo >= 0.12);
  const fiveCaution =
    p.hole.length === 5 ? f.boards.reduce((s, b) => s + fiveCardPolicy.fiveCardCaution(b, ctx), 0) / 2 : 0;
  // Future-action reserve, smaller at low SPR. Do not discount actual call EV twice.
  const futureMargin =
    v.street === 'River'
      ? 0
      : (0.025 + fiveCaution * 0.5 + (oneWay && !robustHalf ? 0.015 : 0) + zero * 0.015) *
        (1 - 0.35 * lowSPR);
  const margin = closed
    ? 0
    : futureMargin + Math.min(0.035, (ctx.call / Math.max(1, p.stack)) * 0.035) * (1 - 0.5 * lowSPR);
  const adjusted = edge - margin + (closed ? 0 : o.participation + (ctx.position - 0.5) * 0.025);
  const roll = rng();
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new RangeError('Invalid rng');
  // Incremental money needs positive expected share against continuing opponents.
  // Multiway half-value is a heuristic (not a guaranteed EV); at heads-up a
  // locked half with no other-board equity has no additional showdown value.
  const halfValue =
    robustHalf &&
    ((activeOpp >= 2 && !hasAllIn && (locked || lo >= 0.15 || strong.redrawOuts >= 7)) || lo >= 0.2);
  const noUpsideHU = ctx.opponents === 1 && locked && lo <= 0.02;
  const valueScore =
    relative +
    0.12 * scoop +
    0.025 * f.nutBoardCount +
    0.025 * Number(bothWays) -
    0.06 * quarter -
    0.04 * Number(oneWay && !robustHalf) -
    0.5 * fiveCaution +
    o.aggression;
  const threshold = (call ? 0.19 : 0.12) - 0.015 * lowSPR;
  const valueEligible = bothWays || halfValue || scoop >= 0.16 || (!oneWay && relative > 0.25);
  const value =
    range &&
    !noUpsideHU &&
    valueEligible &&
    valueScore > threshold &&
    relative > 0 &&
    (!call || adjusted > 0.035) &&
    (!oneWay || !call || lo >= 0.15 || locked);
  const canPressure = range && !range.shortAllInOnly && !hasAllIn && activeOpp > 0;
  const semi =
    canPressure &&
    v.street !== 'River' &&
    ctx.opponents <= 2 &&
    f.drawBoardCount >= 1 &&
    (bothWays || f.nutBoardCount >= 1) &&
    relative > -0.035 &&
    (!call || adjusted > 0.025) &&
    roll < clamp(0.18 + o.aggression, 0.02, 0.42);
  const bluff =
    canPressure &&
    !call &&
    ctx.opponents === 1 &&
    f.boards.every((b) => b.loneAceFlushBlocker && !b.isNuts) &&
    relative < 0.01 &&
    roll < o.bluffRate * 0.25;
  const fraction = oneWay ? 0.5 : f.isNuts && f.wet ? 1 : f.wet || ctx.opponents > 1 ? 0.75 : 0.6;
  const analysis = {
    policy: v.variantId,
    ...f,
    boardShares: shares,
    scoopRate: scoop,
    zeroShareRate: zero,
    quarterOrLessPositiveRate: quarter,
    jointBoardRates: e.jointBoardRates ?? null,
    oneWay,
    bothWays,
    robustHalf,
    halfValue,
    noUpsideHU,
    relative,
    edge,
    adjusted,
    closed,
    fiveCardCaution: fiveCaution,
    spr,
    lowSPR,
    margin,
    valueScore,
    valueThreshold: threshold,
    valueEligible,
    valueFraction: fraction,
  };
  const result = (type, reason, size = fraction) => ({
    action: type === 'raise_to' ? doubleBoardRaiseTarget(v, range, ctx, size) : { type },
    reason: 'db_' + reason,
    analysis,
  });
  if (closed && (!range || ctx.call >= p.stack || activeOpp === 0))
    return edge >= 0 ? result('call', 'closed_call_ev') : result('fold', 'closed_fold_ev');
  if (value && roll < clamp((call ? 0.5 : 0.72) + o.aggression * 1.6, 0.1, 0.95))
    return result('raise_to', halfValue && oneWay ? 'half_value' : 'value');
  if (semi) return result('raise_to', 'semi_bluff', f.nutFlushDraw || f.wrap ? 0.75 : 0.6);
  if (bluff) return result('raise_to', 'double_blocker_bluff', 0.5);
  if (check) return result('check', 'free_check');
  if (call && adjusted >= 0) return result('call', 'priced_call');
  return result('fold', 'insufficient_ev');
}
