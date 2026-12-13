import * as E from '../engine/poker-core.mjs';
import * as nlhPolicy from './nlh-policy.mjs';

export { discardPreflopFeatures };
export { flopPairFeatures };
export { selectFlopPair };
export { chooseDiscard };
export { decideBeforeDiscard };
/** Crazy Pineapple / Irish policy. All inputs are own cards and public information. */

export const DISCARD_POLICY_VERSION = '0.1';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const rank = (c) => E.RANK_VALUE[c.rank];
const sum = (a) => a.reduce((x, y) => x + y, 0);
function discardPreflopFeatures(hole) {
  const scores = E.combinations(hole, 2)
    .map(nlhPolicy.heightenPreflopScore)
    .sort((a, b) => b - a);
  const best = scores[0],
    mean = sum(scores) / scores.length;
  return {
    best,
    mean,
    usablePairs: scores.filter((x) => x >= 0.45).length,
    pairCount: scores.length,
    score: 0.65 * best + 0.35 * mean,
  };
}
// Flop-only descriptive prior. No opponent holdings or later community cards.
function flopPairFeatures(pair, flop, originalHole = pair) {
  if (pair.length !== 2 || flop.length !== 3)
    throw new RangeError('Two retained cards and three flop cards required');
  const cards = [...pair, ...flop],
    ev = E.evaluateHigh(cards),
    known = new Set([...originalHole, ...flop].map(E.cardText));
  const pool = E.createDeck().filter((c) => !known.has(E.cardText(c)));
  const flushSuit =
    ev.category < 5 ? E.SUITS.find((s) => cards.filter((c) => c.suit === s).length === 4) : null;
  const ranks = new Set(cards.map(rank));
  if (ranks.has(14)) ranks.add(1);
  const missing = new Set();
  if (ev.category < 4)
    for (let start = 1; start <= 10; start++) {
      const window = Array.from({ length: 5 }, (_, i) => start + i),
        m = window.filter((r) => !ranks.has(r));
      if (m.length === 1) missing.add(m[0] === 1 ? 14 : m[0]);
    }
  const flush = pool.filter((c) => c.suit === flushSuit),
    straight = pool.filter((c) => missing.has(rank(c)));
  const outs = new Set([...flush, ...straight].map(E.cardText));
  // Highest available hole card of the suit; does not imply invulnerability to full houses.
  const highest = E.createDeck()
    .filter(
      (c) =>
        c.suit === flushSuit &&
        !flop.some((b) => E.cardText(b) === E.cardText(c)) &&
        !originalHole.some(
          (h) => !pair.some((p) => E.cardText(p) === E.cardText(h)) && E.cardText(h) === E.cardText(c),
        ),
    )
    .reduce((m, c) => Math.max(m, rank(c)), 0);
  const nutFlushDraw = !!flushSuit && pair.some((c) => c.suit === flushSuit && rank(c) === highest);
  const topPair =
    ev.category === 1 &&
    pair.some((c) => rank(c) === Math.max(...flop.map(rank))) &&
    ev.score[1] === Math.max(...flop.map(rank));
  const overPair =
    ev.category === 1 && rank(pair[0]) === rank(pair[1]) && rank(pair[0]) > Math.max(...flop.map(rank));
  const made = [0.08, 0.3, 0.57, 0.69, 0.8, 0.88, 0.94, 0.98, 1][ev.category];
  const score =
    made +
    (ev.score[1] ?? 0) * 0.003 +
    (ev.score[2] ?? 0) * 0.001 +
    (topPair || overPair ? 0.045 : 0) +
    Math.min(0.24, outs.size * 0.017) +
    (nutFlushDraw ? 0.035 : 0);
  return {
    category: ev.category,
    handScore: ev.score,
    topPair,
    overPair,
    flushOuts: flush.length,
    straightOuts: straight.length,
    drawOuts: outs.size,
    nutFlushDraw,
    score,
  };
}
function selectFlopPair(hole, flop) {
  if (hole.length === 2) return hole;
  return E.combinations(hole, 2)
    .map((pair) => ({ pair, ...flopPairFeatures(pair, flop, hole) }))
    .sort((a, b) => b.score - a.score || E.compareScores(b.handScore, a.handScore))[0].pair;
}
function chooseDiscard(v, e) {
  const h = v.players[v.actor].hole,
    b = v.boards[0];
  const candidates = e.candidates.map((c) => ({
    ...c,
    keep: h.filter((_, i) => !c.indices.includes(i)).map(E.cardText),
    features: flopPairFeatures(
      h.filter((_, i) => !c.indices.includes(i)),
      b,
      h,
    ),
  }));
  // Projected payout is the objective, not just total share, when side pots differ.
  const hasPot = e.contestablePot > 0 && candidates.every((c) => Number.isFinite(c.expectedPayout));
  candidates.sort(
    (a, b) =>
      (hasPot ? b.expectedPayout - a.expectedPayout : 0) ||
      b.equity - a.equity ||
      b.features.score - a.features.score,
  );
  return {
    action: { type: 'discard', indices: candidates[0].indices },
    reason: 'discard_best_projected_payout',
    analysis: { candidates, objective: hasPot ? 'expectedPayout' : 'equity', pairedSampling: true },
  };
}
function decideBeforeDiscard(v, e, ctx, o, rng) {
  const h = v.players[v.actor].hole,
    pre = v.street === 'Pre-Flop',
    legal = v.legalActions,
    r = legal.find((a) => a.type === 'raise_range'),
    check = legal.some((a) => a.type === 'check'),
    call = legal.some((a) => a.type === 'call');
  const preActions = (v.actionHistory ?? []).filter((a) => a.type === 'action' && a.street === 'Pre-Flop'),
    raises = preActions.filter((a) => a.action === 'raise_to').length;
  const limpers = raises
    ? 0
    : preActions.filter((a) => a.action === 'call' && a.id !== v.actor && a.id !== v.bbId).length;
  const f = { ...discardPreflopFeatures(h), position: nlhPolicy.nlhPosition(v), raises, limpers };
  if (!pre) {
    const pairs = E.combinations(h, 2).map((pair) => flopPairFeatures(pair, v.boards[0], h));
    const best = e.candidates?.[0]?.indices;
    Object.assign(
      f,
      best
        ? flopPairFeatures(
            h.filter((_, i) => !best.includes(i)),
            v.boards[0],
            h,
          )
        : pairs.sort((a, b) => b.score - a.score)[0],
    );
    f.wet =
      E.SUITS.some((s) => v.boards[0].filter((c) => c.suit === s).length >= 2) ||
      new Set(v.boards[0].map(rank)).size < 3;
  }
  const active = v.playerIds.filter((id) => id !== v.actor && v.players[id].status === 'active').length,
    allin = v.playerIds.some((id) => id !== v.actor && v.players[id].status === 'allin');
  const closed = call && (ctx.call >= v.players[v.actor].stack || active === 0),
    relative = e.equity - 1 / (ctx.opponents + 1),
    edge = Number.isFinite(e.callEV)
      ? e.callEV / Math.max(1, e.contestablePot + e.projectedRefund)
      : e.equity - ctx.potOdds;
  const adjusted = edge - (closed ? 0 : 0.04) + (closed ? 0 : o.participation + (ctx.position - 0.5) * 0.025),
    roll = rng();
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new RangeError('rng must return [0,1)');
  const result = (type, reason, kind = 'value') => ({
    action: type === 'raise_to' ? nlhPolicy.nlhRaiseTarget(v, r, f, kind, ctx) : { type },
    reason,
    analysis: { ...f, relative, edge, adjusted, closed },
  });
  if (closed && (!r || ctx.call >= v.players[v.actor].stack || active === 0))
    return result(edge >= 0 ? 'call' : 'fold', 'discard_variant_closed_ev');
  if (pre) {
    const threshold = { UTG: 0.52, HJ: 0.49, CO: 0.43, BTN: 0.39, 'BTN/SB': 0.37, SB: 0.46, BB: 0.49 }[
      f.position
    ];
    const value =
      relative + (f.score - threshold) * 0.18 + o.aggression + o.participation * 0.35 >
        (raises ? 0.15 : 0.075) &&
      (!call || adjusted > (raises ? 0.055 : -0.055));
    if (r && value && roll < clamp((raises ? 0.58 : 0.82) + o.aggression, 0.1, 0.98))
      return result('raise_to', 'discard_variant_preflop_raise');
    if (check) return result('check', 'discard_variant_bb_check');
    if (call && adjusted >= 0 && (raises || limpers || ['SB', 'BTN/SB'].includes(f.position) || !r))
      return result('call', 'discard_variant_preflop_call');
  } else {
    const value =
      relative + (f.category >= 2 ? 0.025 : 0) + o.aggression > (call ? 0.17 : 0.085) &&
      (!call || adjusted > 0.06);
    if (r && value && roll < clamp((call ? 0.54 : 0.77) + o.aggression, 0.1, 0.97))
      return result('raise_to', 'discard_variant_flop_value');
    if (
      r &&
      !allin &&
      active > 0 &&
      !r.shortAllInOnly &&
      ctx.opponents <= 2 &&
      f.drawOuts >= 8 &&
      relative > -0.07 &&
      (!call || adjusted > 0.025) &&
      roll < clamp(0.24 + o.aggression, 0.04, 0.55)
    )
      return result('raise_to', 'discard_variant_flop_semi_bluff', 'semi_bluff');
    if (check) return result('check', 'discard_variant_flop_check');
    if (call && adjusted >= 0) return result('call', 'discard_variant_flop_call');
  }
  return result('fold', 'discard_variant_fold');
}
