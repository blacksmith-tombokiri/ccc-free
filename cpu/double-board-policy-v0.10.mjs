import * as E from '../engine/poker-core.mjs';
import * as ploPolicy from './plo-policy.mjs';
import * as fiveCardPolicy from './five-card-policy.mjs';

export { doubleBoardFeatures };
export { decideDoubleBoard };
/** Double Board Bomb Pot: shared deck, separate Omaha high boards, one PL action. */

export const DOUBLE_BOARD_POLICY_VERSION = '0.1.1';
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
  const [hi, lo] = [...shares].sort((a, b) => b - a),
    scoop = e.scoopRate ?? 0,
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
  const fiveCaution =
    p.hole.length === 5 ? f.boards.reduce((s, b) => s + fiveCardPolicy.fiveCardCaution(b, ctx), 0) / 2 : 0;
  // Whole-pot odds already price split shares. Extra caution only for future action.
  const margin = closed
    ? 0
    : (v.street === 'River'
        ? 0
        : 0.025 + fiveCaution * 0.5 + (oneWay && !locked ? 0.015 : 0) + zero * 0.015) +
      Math.min(0.035, (ctx.call / Math.max(1, p.stack)) * 0.035);
  const adjusted = edge - margin + (closed ? 0 : o.participation + (ctx.position - 0.5) * 0.025);
  const roll = rng();
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new RangeError('Invalid rng');
  // DBBP-only personality signal. Preserve zero for standard and bound jitter.
  const styleAggression = clamp(o.aggression * (o.aggression < -0.035 ? 1.4 : 1.75), -0.15, 0.15);
  const noUpsideHU = ctx.opponents === 1 && locked && lo <= 0.02;
  const analysis = {
    dbbpPersonalityRevision: 1,
    styleAggression,
    noUpsideHU,
    policy: v.variantId,
    ...f,
    boardShares: shares,
    scoopRate: scoop,
    zeroShareRate: zero,
    quarterOrLessPositiveRate: quarter,
    jointBoardRates: e.jointBoardRates ?? null,
    oneWay,
    bothWays,
    relative,
    edge,
    adjusted,
    closed,
    fiveCardCaution: fiveCaution,
    spr: ctx.effectiveStack / Math.max(1, v.pot),
  };
  const result = (type, reason, kind = 'value') => ({
    action: type === 'raise_to' ? ploPolicy.ploRaiseTarget(v, range, f, kind, ctx) : { type },
    reason: 'db_' + reason,
    analysis,
  });
  // Two exclusive river nuts: no random passivity. Respect the legal PL range.
  if (f.lockedBoardCount === 2) {
    if (range && activeOpp > 0) {
      const raw = call ? v.currentBet + v.pot + ctx.call : p.streetContribution + 0.75 * v.pot;
      return {
        action: { type: 'raise_to', target: clamp(Math.round(raw), range.minTarget, range.maxTarget) },
        reason: 'db_locked_both_value',
        analysis,
      };
    }
    if (call) return result('call', 'locked_both_call');
    if (check) return result('check', 'locked_both_check');
  }
  if (closed && (!range || ctx.call >= p.stack || activeOpp === 0))
    return edge >= 0 ? result('call', 'closed_call_ev') : result('fold', 'closed_fold_ev');
  // A locked half has real value, especially multiway; don't apply a blanket one-way penalty.
  const valueBase =
    relative +
    0.12 * scoop +
    0.025 * f.nutBoardCount +
    0.025 * Number(bothWays) -
    0.06 * quarter -
    0.04 * Number(oneWay && !locked) -
    0.5 * fiveCaution;
  const valueThreshold = call ? 0.19 : 0.12;
  // Only amplify personality when both boards offer credible upside.
  // A weak second board must not become a raise merely due to personality.
  const styleEligible = bothWays || (hi >= 0.6 && lo >= 0.2) || (scoop >= 0.16 && lo >= 0.15);
  const valueAggression = styleEligible ? styleAggression : o.aggression;
  const valueScore = valueBase + valueAggression;
  const value =
    range &&
    !noUpsideHU &&
    relative > 0 &&
    valueScore > valueThreshold &&
    (!call || adjusted > 0.035) &&
    (bothWays || locked || scoop >= 0.16 || relative > 0.25);
  analysis.styleEligible = styleEligible;
  analysis.valueScore = valueScore;
  analysis.valueThreshold = valueThreshold;
  const canPressure = range && !range.shortAllInOnly && !hasAllIn && activeOpp > 0;
  const semiAggression =
    styleEligible && (f.drawBoardCount === 2 || (f.nutBoardCount >= 1 && lo >= 0.2))
      ? styleAggression
      : o.aggression;
  const semi =
    canPressure &&
    v.street !== 'River' &&
    ctx.opponents <= 2 &&
    !noUpsideHU &&
    f.drawBoardCount >= 1 &&
    (bothWays || f.nutBoardCount >= 1) &&
    relative > -0.035 &&
    (!call || adjusted > 0.025) &&
    roll < clamp(0.18 + semiAggression, 0.02, 0.42);
  const bluff =
    canPressure &&
    !call &&
    ctx.opponents === 1 &&
    f.boards.every((b) => b.loneAceFlushBlocker && !b.isNuts) &&
    relative < 0.01 &&
    roll < o.bluffRate * 0.25;
  if (value && roll < clamp((call ? 0.5 : 0.72) + valueAggression, 0.1, 0.95))
    return result('raise_to', 'value');
  if (semi) return result('raise_to', 'semi_bluff', 'semi_bluff');
  if (bluff) return result('raise_to', 'double_blocker_bluff', 'bluff');
  if (check) return result('check', 'free_check');
  if (call && adjusted >= 0) return result('call', 'priced_call');
  return result('fold', 'insufficient_ev');
}
