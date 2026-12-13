import * as E from '../engine/poker-core.mjs';
import * as nlhPolicy from './nlh-policy.mjs';

export { heightenPloPreflopScore };
export { omahaHoleFeatures };
export { ploPreflop };
export { omahaBoardFeatures };
export { ploRaiseTarget };
export { decidePLO4 };
/** PLO4 baseline policy: public cards only. Structural signals are not probabilities. */

export const PLO_POLICY_VERSION = '0.1';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const rank = (c) => E.RANK_VALUE[c.rank];
const count = (a, key) => a.reduce((m, c) => (m.set(key(c), (m.get(key(c)) ?? 0) + 1), m), new Map());
const knownPool = (h, b) => {
  const known = new Set([...h, ...b].map(E.cardText));
  return E.createDeck().filter((c) => !known.has(E.cardText(c)));
};
// HEIGHTEN 1.4.9 ploPreflopStrength: exactly four cards, structural prior only.
function heightenPloPreflopScore(h) {
  if (h.length !== 4) return 0;
  const vals = h.map(rank).sort((a, b) => b - a),
    r = count(h, rank),
    s = count(h, (c) => c.suit),
    pairs = [...r]
      .filter(([, n]) => n >= 2)
      .map(([v]) => v)
      .sort((a, b) => b - a),
    suited = [...s.values()].filter((n) => n >= 2).length,
    unique = [...r.keys()].sort((a, b) => b - a),
    span = unique[0] - unique.at(-1);
  return clamp(
    ((vals[0] + vals[1]) / 28) * 0.34 +
      (pairs[0] === 14 ? 0.28 : pairs[0] >= 11 ? 0.2 : pairs.length ? 0.1 : 0) +
      (suited >= 2 ? 0.13 : suited ? 0.06 : 0) +
      (unique.length >= 4 && span <= 4 ? 0.14 : unique.length >= 3 && span <= 5 ? 0.08 : 0) +
      (vals[0] >= 13 && vals[1] >= 12 && vals[2] >= 10 ? 0.08 : 0),
  );
}
// Generic structural features (4 or 5 cards). Do not assume five-card policy is tuned.
function omahaHoleFeatures(h) {
  const r = count(h, rank),
    s = count(h, (c) => c.suit),
    pairs = [...r]
      .filter(([, n]) => n >= 2)
      .map(([v]) => v)
      .sort((a, b) => b - a),
    suitedSuits = [...s].filter(([, n]) => n >= 2).map(([s]) => s);
  const rs = new Set(h.map(rank));
  if (rs.has(14)) rs.add(1);
  const connectivity = Math.max(
    ...Array.from(
      { length: 10 },
      (_, i) => Array.from({ length: 5 }, (_, j) => i + 1 + j).filter((x) => rs.has(x)).length,
    ),
  );
  const nutSuited = suitedSuits.filter((s) => h.some((c) => c.suit === s && c.rank === 'A')).length;
  const connectedPairs = E.combinations(h, 2).filter(([a, b]) => {
    const x = rank(a),
      y = rank(b);
    return x !== y && (Math.abs(x - y) <= 2 || (Math.max(x, y) === 14 && Math.min(x, y) <= 3));
  }).length;
  return {
    pairs,
    aces: pairs.includes(14),
    suitedSuits,
    doubleSuited: suitedSuits.length >= 2,
    nutSuited,
    connectivity,
    connectedPairs,
    tripsInHole: [...r.values()].some((n) => n >= 3),
    excessSuited: [...s.values()].some((n) => n >= 3),
  };
}
function ploPreflop(v) {
  const h = v.players[v.actor].hole,
    f = omahaHoleFeatures(h),
    acts = (v.actionHistory ?? []).filter((a) => a.type === 'action' && a.street === 'Pre-Flop'),
    raises = acts.filter((a) => a.action === 'raise_to');
  const score = clamp(
    heightenPloPreflopScore(h) +
      0.035 * f.nutSuited +
      0.025 * (f.connectivity >= 4) +
      0.025 * (f.pairs.length >= 2) -
      0.07 * Number(f.tripsInHole) -
      0.025 * Number(f.excessSuited),
  );
  return {
    ...f,
    score,
    heightenScore: heightenPloPreflopScore(h),
    position: nlhPolicy.nlhPosition(v),
    raises: raises.length,
    limpers: raises.length
      ? 0
      : new Set(
          acts.filter((a) => a.action === 'call' && a.id !== v.actor && a.id !== v.bbId).map((a) => a.id),
        ).size,
  };
}
// Exact current-board nuts versus any legal unseen two-card opponent combination.
// No hidden cards. This is NOT river certainty before the river, nor a range estimate.
function currentNuts(ev, b, pool) {
  const triples = E.combinations(b, 3);
  let canTie = false;
  for (let i = 0; i < pool.length; i++)
    for (let j = i + 1; j < pool.length; j++)
      for (const t of triples) {
        const c = E.compareScores(E.evaluateFive([pool[i], pool[j], ...t]).score, ev.score);
        if (c > 0) return { isNuts: false, exclusiveNuts: false };
        if (c === 0) canTie = true;
      }
  return { isNuts: true, exclusiveNuts: !canTie };
}
function omahaBoardFeatures(h, b, otherPublicCards = []) {
  const ev = E.evaluateOmahaHigh(h, b);
  if (!ev) return null;
  const pool = knownPool(h, [...b, ...otherPublicCards]),
    bs = count(b, (c) => c.suit),
    hs = count(h, (c) => c.suit),
    br = b.map(rank),
    paired = new Set(br).size < br.length,
    monotone = [...bs.values()].some((n) => n >= 3);
  const ranks = new Set(br);
  if (ranks.has(14)) ranks.add(1);
  const connected = Array.from(
    { length: 10 },
    (_, i) => Array.from({ length: 5 }, (_, j) => i + 1 + j).filter((x) => ranks.has(x)).length,
  ).some((n) => n >= 3);
  const nuts = currentNuts(ev, b, pool);
  const flushDrawSuits =
    b.length < 5 && ev.category < 5
      ? E.SUITS.filter((s) => (hs.get(s) ?? 0) >= 2 && (bs.get(s) ?? 0) === 2)
      : [];
  // Highest unseen suited rank is in hero hand, with a second suited card.
  // Nut ordinary flush draw, not absolute nuts (straight flushes/full houses etc.).
  const nutFlushDraw = flushDrawSuits.some((s) => {
    const top = E.createDeck()
      .filter(
        (c) => c.suit === s && ![...b, ...otherPublicCards].some((x) => E.cardText(x) === E.cardText(c)),
      )
      .sort((a, b) => rank(b) - rank(a))
      .slice(0, 1);
    return top.every((c) => h.some((x) => E.cardText(x) === E.cardText(c)));
  });
  const aceFlushBlocker = E.SUITS.some(
    (s) => (bs.get(s) ?? 0) >= 3 && h.some((c) => c.suit === s && c.rank === 'A'),
  );
  const loneAceFlushBlocker = E.SUITS.some(
    (s) => (bs.get(s) ?? 0) >= 3 && (hs.get(s) ?? 0) === 1 && h.some((c) => c.suit === s && c.rank === 'A'),
  );
  const straight = [],
    flush = [],
    redraw = [],
    improve = [],
    holePairs = E.combinations(h, 2);
  if (b.length < 5)
    for (const c of pool) {
      const next = E.evaluateOmahaHigh(h, [...b, c]),
        better = E.compareScores(next.score, ev.score) > 0;
      // Compare best legal hand after one card: count structural completions, not winning outs.
      if (
        ev.category < 4 &&
        E.combinations([...b, c], 3).some((t) =>
          holePairs.some((pair) => E.straightHigh([...pair, ...t].map(rank))),
        )
      )
        straight.push(E.cardText(c));
      if (ev.category < 5 && flushDrawSuits.includes(c.suit)) flush.push(E.cardText(c));
      if (better && next.category > ev.category) improve.push(E.cardText(c));
      if (
        ev.category >= 3 &&
        better &&
        (next.category > ev.category || ev.category === 4 || ev.category === 5 || ev.category === 8)
      )
        redraw.push(E.cardText(c));
    }
  const drawOuts = new Set([...straight, ...flush]).size,
    wet = paired || monotone || connected || [...bs.values()].some((n) => n >= 2);
  const vulnerability = clamp(
    (nuts.isNuts ? 0 : 0.4) +
      (b.length < 5 && wet ? 0.25 : 0) +
      (ev.category <= 2 ? 0.25 : 0) +
      (paired && ev.category < 6 ? 0.15 : 0) -
      (redraw.length >= 7 ? 0.12 : 0),
  );
  return {
    category: ev.category,
    score: ev.score,
    ...nuts,
    paired,
    monotone,
    connected,
    wet,
    flushDrawSuits,
    nutFlushDraw,
    aceFlushBlocker,
    loneAceFlushBlocker,
    straightOuts: straight.length,
    flushOuts: flush.length,
    drawOuts,
    wrap: straight.length > 8,
    redrawOuts: redraw.length,
    improvementOuts: improve.length,
    vulnerability,
  };
}
function ploRaiseTarget(v, r, f, kind, ctx) {
  const p = v.players[v.actor];
  let raw;
  if (v.street === 'Pre-Flop') {
    if (!f.raises) raw = v.bigBlind * (3 + f.limpers);
    else raw = r.maxTarget;
  } else {
    const fraction =
      kind === 'bluff'
        ? 0.5
        : kind === 'semi_bluff'
          ? f.nutFlushDraw || f.wrap
            ? 0.75
            : 0.6
          : f.isNuts && f.wet
            ? 1
            : f.wet
              ? 0.75
              : ctx.opponents > 1
                ? 0.75
                : 0.6;
    raw =
      v.currentBet === 0
        ? p.streetContribution + v.pot * fraction
        : v.currentBet + (v.pot + Math.max(0, v.currentBet - p.streetContribution)) * fraction;
  }
  return { type: 'raise_to', target: clamp(Math.round(raw), r.minTarget, r.maxTarget) };
}
function decidePLO4(v, e, ctx, o, rng, tuning = {}) {
  const p = v.players[v.actor],
    legal = v.legalActions,
    range = legal.find((a) => a.type === 'raise_range'),
    call = legal.some((a) => a.type === 'call'),
    check = legal.some((a) => a.type === 'check'),
    pre = v.street === 'Pre-Flop';
  const f = pre ? (tuning.preflop ?? ploPreflop)(v) : omahaBoardFeatures(p.hole, v.boards[0]);
  const caution = pre ? 0 : (tuning.postflopCaution?.(f, ctx) ?? 0);
  const activeOpp = v.playerIds.filter((id) => id !== v.actor && v.players[id].status === 'active').length,
    hasAllIn = v.playerIds.some((id) => id !== v.actor && v.players[id].status === 'allin');
  const closed =
    call && (ctx.call >= p.stack || activeOpp === 0 || (v.street === 'River' && v.pending?.length === 1));
  const relative = e.equity - 1 / (ctx.opponents + 1),
    edge = Number.isFinite(e.callEV)
      ? e.callEV / Math.max(1, (e.contestablePot ?? 0) + (e.projectedRefund ?? 0))
      : e.equity - ctx.potOdds;
  const margin = closed
    ? 0
    : (pre ? 0.035 : v.street === 'River' ? 0.015 : 0.045) +
      Math.min(0.065, (ctx.call / Math.max(1, p.stack)) * 0.065) +
      (pre ? 0 : f.vulnerability * 0.025 + caution);
  const adjusted = edge - margin + (closed ? 0 : o.participation + (ctx.position - 0.5) * 0.04);
  const roll = rng();
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new RangeError('rng must return [0,1)');
  const result = (type, reason, kind = null) => ({
    action: type === 'raise_to' ? ploRaiseTarget(v, range, f, kind, ctx) : { type },
    reason,
    analysis: {
      ...f,
      relative,
      edge,
      adjusted,
      closed,
      hasAllIn,
      ...(tuning.postflopCaution ? { fiveCardCaution: caution } : {}),
    },
  });
  if (closed && (!range || ctx.call >= p.stack || activeOpp === 0))
    return adjusted >= 0 ? result('call', 'plo_closed_call_ev') : result('fold', 'plo_closed_fold_ev');
  if (pre) {
    const threshold = { UTG: 0.6, HJ: 0.57, CO: 0.5, BTN: 0.46, 'BTN/SB': 0.44, SB: 0.54, BB: 0.52 }[
      f.position
    ];
    const prior = (f.score - threshold) * 0.22;
    const open =
      !f.raises &&
      range &&
      relative + prior + o.aggression + o.participation * 0.3 > 0.065 &&
      (!call || adjusted > -0.04) &&
      roll < clamp(0.83 + o.aggression, 0.15, 0.97);
    const reraise =
      f.raises > 0 &&
      range &&
      relative + prior + (f.aces ? 0.025 : 0) + o.aggression > (f.raises === 1 ? 0.13 : 0.19) &&
      (!call || adjusted > 0.04) &&
      roll < clamp(0.6 + o.aggression, 0.1, 0.92);
    if (open || reraise)
      return result('raise_to', open ? 'plo_open_or_isolate' : 'plo_value_reraise', 'value');
    if (check) return result('check', 'plo_bb_check');
    if (
      call &&
      adjusted >= 0 &&
      (f.raises ||
        f.limpers ||
        f.position === 'SB' ||
        f.position === 'BTN/SB' ||
        !range ||
        f.score >= threshold + 0.09)
    )
      return result('call', 'plo_preflop_priced_call');
    return result('fold', 'plo_preflop_fold');
  }
  const canPressure = range && !range.shortAllInOnly && !hasAllIn && activeOpp > 0;
  const nutBonus = f.isNuts ? 0.075 : 0,
    drawBonus = f.redrawOuts >= 7 ? 0.025 : 0;
  const value =
    relative + nutBonus + drawBonus - f.vulnerability * 0.065 - caution + o.aggression >
      (call ? 0.18 : 0.1) &&
    (!call || adjusted > 0.045) &&
    (f.category >= 2 || (ctx.opponents === 1 && relative > 0.26));
  const semi =
    canPressure &&
    v.street !== 'River' &&
    ctx.opponents <= 2 &&
    (f.nutFlushDraw || f.wrap || f.drawOuts >= 12) &&
    relative > -0.06 + caution &&
    (!call || adjusted > 0.025) &&
    roll < clamp(0.22 + o.aggression, 0.03, 0.5);
  const bluff =
    canPressure &&
    !call &&
    ctx.opponents === 1 &&
    f.loneAceFlushBlocker &&
    !f.isNuts &&
    f.category < 5 &&
    relative < 0.02 &&
    roll < o.bluffRate * 0.6;
  if (range && value && roll < clamp((call ? 0.55 : 0.78) + o.aggression, 0.1, 0.96))
    return result('raise_to', 'plo_value_raise', 'value');
  if (semi) return result('raise_to', 'plo_semi_bluff', 'semi_bluff');
  if (bluff) return result('raise_to', 'plo_blocker_bluff', 'bluff');
  if (check) return result('check', 'plo_free_check');
  if (call && adjusted >= 0) return result('call', 'plo_postflop_priced_call');
  return result('fold', 'plo_postflop_fold');
}
