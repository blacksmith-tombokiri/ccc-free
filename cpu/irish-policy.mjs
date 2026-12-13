import * as E from '../engine/poker-core.mjs';
import * as nlhPolicy from './nlh-policy.mjs';
import * as discardStrategy from './discard-policy.mjs';

export { irishFlexibility };
export { decideIrish };
/** Irish research policy. Existing six-candidate discard EV remains the objective. */

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function irishFlexibility(h) {
  const scores = E.combinations(h, 2)
    .map((pair) => nlhPolicy.heightenPreflopScore(pair))
    .sort((a, b) => b - a);
  return {
    best: scores[0],
    second: scores[1],
    mean: scores.reduce((a, b) => a + b, 0) / scores.length,
    usable: scores.filter((s) => s >= 0.5).length,
  };
}
function decideIrish(v, e, ctx, o, rng) {
  const h = v.players[v.actor].hole,
    p = v.players[v.actor],
    pre = v.street === 'Pre-Flop',
    legal = v.legalActions;
  const r = legal.find((a) => a.type === 'raise_range'),
    call = legal.find((a) => a.type === 'call');
  const priorRaises = (v.actionHistory ?? []).filter(
    (a) => a.type === 'action' && a.street === 'Pre-Flop' && a.action === 'raise_to',
  ).length;
  const flex = irishFlexibility(h),
    active = v.playerIds.filter((id) => id !== v.actor && v.players[id].status === 'active').length;
  const closed = !!call && (ctx.call >= p.stack || active === 0);
  const edge = Number.isFinite(e.callEV)
    ? e.callEV / Math.max(1, (e.contestablePot ?? 0) + (e.projectedRefund ?? 0))
    : e.equity - ctx.potOdds;
  const best = e.candidates?.[0]?.indices;
  const pair =
    !pre && best
      ? discardStrategy.flopPairFeatures(
          h.filter((_, i) => !best.includes(i)),
          v.boards[0],
          h,
        )
      : null;
  let risk = 0;
  if (!closed && call && ctx.call >= 2 * v.bigBlind && pre && priorRaises > 0)
    risk = clamp((0.48 - flex.mean) * 0.18, 0, 0.035);
  if (
    !closed &&
    call &&
    !pre &&
    pair &&
    pair.category <= 1 &&
    !pair.topPair &&
    !pair.overPair &&
    !pair.nutFlushDraw &&
    pair.drawOuts < 8
  )
    risk = 0.02;
  const adjusted = { ...o, participation: clamp(o.participation - risk, -0.25, 0.25) };
  const d = discardStrategy.decideBeforeDiscard(v, e, ctx, adjusted, rng);
  if (!closed && d.action.type === 'raise_to' && r && !r.shortAllInOnly) {
    let raw = d.action.target;
    if (pre && priorRaises === 0) {
      raw =
        v.bigBlind *
        ((d.analysis.position === 'SB' ? 3 : 2.5) +
          (d.analysis.limpers ?? 0) +
          (flex.mean >= 0.55 ? 0.25 : 0));
    } else if (!pre && v.currentBet === 0 && pair) {
      const strong = pair.category >= 2 || (pair.nutFlushDraw && pair.drawOuts >= 12);
      raw = p.streetContribution + v.pot * (strong ? 0.75 : pair.drawOuts >= 8 ? 0.5 : 0.45);
    }
    d.action = { type: 'raise_to', target: clamp(Math.round(raw), r.minTarget, r.maxTarget) };
  }
  return { ...d, analysis: { ...d.analysis, irishV013: { flex, risk, edge, pair, closed } } };
}
