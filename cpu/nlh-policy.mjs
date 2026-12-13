import * as E from '../engine/poker-core.mjs';

export { heightenPreflopScore };
export { nlhPosition };
export { nlhPreflop };
export { nlhBoardFeatures };
export { nlhRaiseTarget };
export { decideNLH };
/** CCC NLH policy v0.1. Only masked player view and estimated equity. */

export const NLH_POLICY_VERSION = '0.1';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const rank = (c) => E.RANK_VALUE[c.rank];
// HEIGHTEN v1.4.9 preflopStrength: retained as a descriptive prior, NOT a probability.
function heightenPreflopScore(h) {
  if (h.length !== 2) return 0;
  const [hi, lo] = h.map(rank).sort((a, b) => b - a),
    gap = hi - lo;
  return clamp(
    ((hi + lo) / 28) * 0.42 +
      (hi === lo ? 0.3 + (hi / 14) * 0.18 : 0) +
      (h[0].suit === h[1].suit ? 0.07 : 0) +
      (gap === 1 ? 0.07 : gap === 2 ? 0.035 : 0) +
      (hi >= 11 && lo >= 10 ? 0.1 : 0) +
      (hi === 14 ? 0.06 : 0),
  );
}
function nlhPosition(v) {
  const id = v.actor,
    ids = v.playerIds;
  if (id === v.buttonId) return ids.length === 2 ? 'BTN/SB' : 'BTN';
  if (id === v.sbId) return 'SB';
  if (id === v.bbId) return 'BB';
  const others = E.clockwiseOrder(ids, E.nextSeat(ids, v.bbId)).filter(
    (x) => ![v.buttonId, v.sbId, v.bbId].includes(x),
  );
  const distance = others.length - 1 - others.indexOf(id);
  return distance === 0 ? 'CO' : distance === 1 ? 'HJ' : 'UTG';
}
function nlhPreflop(v) {
  const h = v.players[v.actor].hole,
    [hi, lo] = h.map(rank).sort((a, b) => b - a);
  const actions = (v.actionHistory ?? []).filter((a) => a.type === 'action' && a.street === 'Pre-Flop');
  const raises = actions.filter((a) => a.action === 'raise_to'),
    last = raises.at(-1);
  const limpers = raises.length
    ? 0
    : actions.filter((a) => a.action === 'call' && a.id !== v.actor && a.id !== v.bbId).length;
  const position = nlhPosition(v),
    pair = hi === lo,
    suited = h[0].suit === h[1].suit;
  const premium = (pair && hi >= 12) || (hi === 14 && lo === 13);
  return {
    position,
    score: heightenPreflopScore(h),
    pair,
    suited,
    gap: hi - lo,
    premium,
    raises: raises.length,
    limpers,
    lastRaiser: last?.id ?? null,
    stage: raises.length === 0 ? 'unopened' : raises.length === 1 ? 'facing_open' : 'facing_reraise',
  };
}
function nlhBoardFeatures(h, b, dead = []) {
  const ev = E.evaluateHigh([...h, ...b]);
  if (!ev) return null;
  const br = b.map(rank),
    hr = h.map(rank),
    top = Math.max(...br);
  const paired = new Set(br).size < br.length;
  const bs = E.SUITS.map((s) => b.filter((c) => c.suit === s).length),
    maxSuit = Math.max(...bs);
  const ranks = new Set(br);
  if (ranks.has(14)) ranks.add(1);
  const connected = Array.from({ length: 10 }, (_, i) => i + 1).some(
    (start) => Array.from({ length: 5 }, (_, j) => start + j).filter((x) => ranks.has(x)).length >= 3,
  );
  const wet = (maxSuit >= 2 && connected) || maxSuit >= 3 || connected || paired;
  const topPair = ev.category === 1 && hr.includes(top) && ev.score[1] === top;
  const overPair = ev.category === 1 && hr[0] === hr[1] && hr[0] > top;
  const boardEv = b.length === 5 ? E.evaluateHigh(b) : null;
  const boardOnly = !!boardEv && E.compareScores(ev.score, boardEv.score) === 0;
  const known = new Set([...h, ...b, ...dead].map(E.cardText)),
    pool = E.createDeck().filter((c) => !known.has(E.cardText(c)));
  const flushSuit = E.SUITS.find(
    (s) => h.some((c) => c.suit === s) && [...h, ...b].filter((c) => c.suit === s).length === 4,
  );
  const flushDraw = b.length < 5 && ev.category < 5 && !!flushSuit;
  // One-card straight improvements involving at least one hero rank, excluding board-only draws.
  const allRanks = new Set([...hr, ...br]);
  if (allRanks.has(14)) allRanks.add(1);
  const straightRanks = new Set();
  if (b.length < 5 && ev.category < 4)
    for (let start = 1; start <= 10; start++) {
      const window = Array.from({ length: 5 }, (_, j) => start + j),
        missing = window.filter((x) => !allRanks.has(x));
      if (missing.length === 1 && window.some((x) => allRanks.has(x) && !ranks.has(x)))
        straightRanks.add(missing[0] === 1 ? 14 : missing[0]);
    }
  const straightDraw = straightRanks.size > 0;
  const drawOuts =
    b.length === 5
      ? 0
      : pool.filter((c) => (flushDraw && c.suit === flushSuit) || straightRanks.has(rank(c))).length;
  const nutFlushBlocker = E.SUITS.some((s, i) => bs[i] >= 3 && h.some((c) => c.suit === s && c.rank === 'A'));
  return {
    category: ev.category,
    score: ev.score,
    topPair,
    overPair,
    boardOnly,
    paired,
    connected,
    monotone: maxSuit >= 3,
    wet,
    flushDraw,
    straightDraw,
    straightRanks: [...straightRanks],
    drawOuts,
    nutFlushBlocker,
  };
}
function nlhRaiseTarget(v, r, features, kind, ctx) {
  const p = v.players[v.actor];
  let raw;
  if (v.street === 'Pre-Flop') {
    if (features.raises === 0) raw = v.bigBlind * ((features.position === 'SB' ? 3 : 2.5) + features.limpers);
    else
      raw =
        v.currentBet *
        (features.position === 'BTN' || features.position === 'CO' || features.position === 'BTN/SB'
          ? 3
          : 3.8);
  } else if (v.currentBet === 0) {
    const fraction =
      kind === 'bluff' || kind === 'cbet'
        ? 0.33
        : kind === 'semi_bluff'
          ? 0.5
          : features.wet
            ? 0.75
            : ctx.opponents > 1
              ? 0.66
              : 0.5;
    raw = p.streetContribution + v.pot * fraction;
  } else
    raw =
      v.currentBet +
      (v.pot + Math.max(0, v.currentBet - p.streetContribution)) *
        (kind === 'semi_bluff' ? 0.5 : features.wet ? 0.75 : 0.6);
  return { type: 'raise_to', target: clamp(Math.round(raw), r.minTarget, r.maxTarget) };
}
// Separate decision policy; common engine remains responsible for action legality.
function decideNLH(v, e, ctx, o, rng) {
  const legal = v.legalActions,
    range = legal.find((a) => a.type === 'raise_range'),
    check = legal.some((a) => a.type === 'check'),
    call = legal.some((a) => a.type === 'call');
  const p = v.players[v.actor],
    pre = v.street === 'Pre-Flop',
    f = pre ? nlhPreflop(v) : nlhBoardFeatures(p.hole, v.boards[0], v.ownDiscards ?? []);
  const activeOpp = v.playerIds.filter((id) => id !== v.actor && v.players[id].status === 'active').length;
  const hasAllIn = v.playerIds.some((id) => id !== v.actor && v.players[id].status === 'allin');
  const closed =
    call && (ctx.call >= p.stack || activeOpp === 0 || (v.street === 'River' && v.pending?.length === 1));
  const fair = 1 / (ctx.opponents + 1),
    relative = e.equity - fair;
  const edge = Number.isFinite(e.callEV)
    ? e.callEV / Math.max(1, e.contestablePot + e.projectedRefund)
    : e.equity - ctx.potOdds;
  const late = ctx.position - 0.5,
    pressure = ctx.call / Math.max(1, p.stack);
  const margin = closed ? 0 : (v.street === 'River' ? 0.015 : 0.035) + Math.min(0.07, pressure * 0.07);
  const adjusted = edge - margin + (closed ? 0 : o.participation + late * 0.025);
  const roll = rng();
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new RangeError('rng must return [0,1)');
  const result = (type, reason, kind = null) => ({
    action: type === 'raise_to' ? nlhRaiseTarget(v, range, f, kind, ctx) : { type },
    reason,
    analysis: { ...f, relative, edge, adjusted, closed, hasAllIn },
  });
  // No raising into dry side pot; closing all-in calls based on payout EV without style penalties.
  if (closed && (!range || ctx.call >= p.stack || activeOpp === 0))
    return adjusted >= 0 ? result('call', 'nlh_closed_call_ev') : result('fold', 'nlh_closed_fold_ev');
  if (pre) {
    const openThreshold = { UTG: 0.52, HJ: 0.49, CO: 0.43, BTN: 0.39, 'BTN/SB': 0.37, SB: 0.46, BB: 0.49 }[
      f.position
    ];
    // A structural score is not equity. It only modifies open/raise thresholds slightly.
    const prior = (f.score - openThreshold) * 0.18;
    const open =
      f.raises === 0 &&
      range &&
      (e.equity >= 0.85 || relative + prior + o.aggression + o.participation * 0.35 > 0.075) &&
      (!call || adjusted > -0.055) &&
      roll < clamp(0.82 + o.aggression, 0.15, 0.98);
    const reraise =
      f.raises > 0 &&
      range &&
      (e.equity >= 0.85 ||
        (relative + (f.premium ? 0.055 : 0) + o.aggression > (f.raises === 1 ? 0.15 : 0.22) &&
          adjusted > 0.055)) &&
      (!call || adjusted >= 0) &&
      roll < clamp(0.58 + o.aggression, 0.1, 0.92);
    if (open || reraise)
      return result('raise_to', open ? 'nlh_open_or_isolate' : 'nlh_value_reraise', 'value');
    if (check) return result('check', 'nlh_bb_check');
    // Open-limp only when completing from SB, or behind an existing limper. Otherwise raise/fold.
    if (
      call &&
      adjusted >= 0 &&
      (f.raises > 0 || f.limpers > 0 || f.position === 'SB' || f.position === 'BTN/SB' || !range)
    )
      return result('call', 'nlh_preflop_priced_call');
    return result('fold', 'nlh_preflop_fold');
  }
  const preflopRaiser =
    (v.actionHistory ?? [])
      .filter((a) => a.type === 'action' && a.street === 'Pre-Flop' && a.action === 'raise_to')
      .at(-1)?.id ?? null;
  f.hasInitiative = preflopRaiser === v.actor;
  f.cBetOpportunity = v.street === 'Flop' && v.currentBet === 0 && f.hasInitiative;
  const canPressure = range && !hasAllIn && !range.shortAllInOnly && activeOpp > 0;
  const valueSignal =
    (f.topPair || f.overPair ? 0.025 : 0) + (f.category >= 2 ? 0.025 : 0) - (f.boardOnly ? 0.12 : 0);
  const value =
    relative + valueSignal + o.aggression > (call ? 0.17 : 0.085) &&
    (!call || adjusted > 0.06) &&
    !f.boardOnly;
  const draw = f.drawOuts >= 8 && !f.boardOnly;
  const semi =
    canPressure &&
    draw &&
    ctx.opponents <= 2 &&
    relative > -0.07 &&
    (!call || adjusted > 0.025) &&
    roll < clamp(0.24 + o.aggression, 0.04, 0.55);
  const bluff =
    canPressure &&
    !call &&
    ctx.opponents === 1 &&
    !f.boardOnly &&
    f.category < 2 &&
    relative < 0.025 &&
    roll < o.bluffRate * (f.nutFlushBlocker ? 1.4 : f.wet ? 0.35 : 1);
  if (range && value && roll < clamp((call ? 0.54 : 0.77) + o.aggression, 0.12, 0.97))
    return result('raise_to', 'nlh_value_raise', 'value');
  if (semi) return result('raise_to', 'nlh_semi_bluff', 'semi_bluff');
  const cbet =
    canPressure &&
    f.cBetOpportunity &&
    !f.wet &&
    !f.boardOnly &&
    ctx.opponents === 1 &&
    relative > -0.12 &&
    e.equity > 0.2 &&
    roll < clamp(0.16 + o.aggression * 0.5, 0.02, 0.35);
  if (cbet) return result('raise_to', 'nlh_selective_cbet', 'cbet');
  if (bluff) return result('raise_to', 'nlh_selective_bluff', 'bluff');
  if (check) return result('check', 'nlh_free_check');
  if (call && adjusted >= 0) return result('call', 'nlh_postflop_priced_call');
  return result('fold', 'nlh_postflop_fold');
}
