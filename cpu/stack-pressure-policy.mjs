export { stackPressureContext };
export { adaptStackOptions };
export { adaptStackAction };
/** Experimental, public-information-only stack/table adaptation. Not product default. */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function stackPressureContext(v) {
  const p = v.players[v.actor],
    opp = v.playerIds
      .filter((id) => id !== v.actor && v.players[id].status !== 'folded')
      .map((id) => v.players[id]);
  const active = opp.filter((x) => x.status === 'active');
  // Matchable additional chips after current call, not total stack or dead side pots.
  const call = v.legalActions.find((x) => x.type === 'call')?.amount ?? 0;
  const remaining = Math.max(0, p.stack - call),
    matchable = Math.min(
      remaining,
      Math.max(
        0,
        ...active.map((x) => Math.max(0, x.stack - Math.max(0, v.currentBet - x.streetContribution))),
      ),
    );
  const startBB = p.startingStack / v.bigBlind,
    effBB =
      Math.min(
        p.stack + p.streetContribution,
        Math.max(0, ...active.map((x) => x.stack + x.streetContribution)),
      ) / v.bigBlind;
  const pressure = clamp((30 - startBB) / 23, 0, 1),
    short = clamp((15 - startBB) / 8, 0, 1),
    smallTable = (6 - v.playerIds.length) / 4;
  const pre = v.street === 'Pre-Flop',
    actions = (v.actionHistory ?? []).filter((x) => x.type === 'action' && x.street === 'Pre-Flop');
  const raises = actions.filter((x) => x.action === 'raise_to').length,
    limpers = actions.filter((x) => x.action === 'call' && x.id !== v.actor && x.id !== v.bbId).length;
  const unopened = pre && raises === 0 && limpers === 0,
    hasAllIn = opp.some((x) => x.status === 'allin'),
    closed =
      call > 0 &&
      (call >= p.stack || active.length === 0 || (v.street === 'River' && v.pending?.length === 1));
  return {
    startBB,
    effBB,
    matchable,
    remaining,
    spr: matchable / Math.max(1, v.pot + call),
    pressure,
    short,
    smallTable,
    pre,
    raises,
    limpers,
    unopened,
    hasAllIn,
    closed,
    call,
    activeOpp: active.length,
    liveOpp: opp.length,
    tableSize: v.playerIds.length,
    forcedCostBB: v.antePerPlayer
      ? v.antePerPlayer / v.bigBlind
      : (v.smallBlind + v.bigBlind) / v.bigBlind / v.playerIds.length,
    band:
      startBB >= 60
        ? 'DEEP'
        : startBB >= 30
          ? 'STANDARD'
          : startBB >= 15
            ? 'SHALLOW'
            : startBB >= 7
              ? 'SHORT'
              : 'CRITICAL',
  };
}
function adaptStackOptions(v, e, o, s) {
  const base = { ...o };
  // Do not widen marginal calls into existing aggression or split-pot games.
  if (!s.pre || s.hasAllIn || s.closed || v.variantId === 'BIG_O') return base;
  const edge = Number.isFinite(e.callEV)
    ? e.callEV / Math.max(1, (e.contestablePot ?? 0) + (e.projectedRefund ?? 0))
    : null;
  const late = [v.buttonId, v.sbId].includes(v.actor) || s.tableSize <= 3;
  const hu = s.tableSize === 2;
  const factor = v.limit === 'PL' ? 0.6 : 1;
  if (s.unopened && late && s.activeOpp > 0) {
    const boost = factor * (0.045 * s.smallTable + 0.045 * s.short + 0.012 * s.pressure);
    base.aggression = clamp(o.aggression + boost, -0.25, 0.25);
    // Only inexpensive calls with nonnegative projected EV; preserve raise/fold logic.
    if (edge !== null && edge >= 0 && s.call <= v.bigBlind)
      base.participation = clamp(
        o.participation + factor * (0.025 * s.smallTable + 0.02 * s.short),
        -0.25,
        0.25,
      );
  } else if (
    hu &&
    v.actor === v.bbId &&
    s.raises === 1 &&
    s.call <= 2 * v.bigBlind &&
    edge !== null &&
    edge >= 0.025
  ) {
    base.participation = clamp(o.participation + factor * 0.02, -0.25, 0.25);
  }
  // Do not increase calling of speculative hands facing costly raises when shallow.
  if (s.raises > 0 && s.call > 2 * v.bigBlind && s.startBB < 30)
    base.participation = clamp(base.participation - 0.025 * s.pressure, -0.25, 0.25);
  return base;
}
function adaptStackAction(v, e, s, action, reason) {
  if (
    action.type !== 'raise_to' ||
    !s.pre ||
    s.hasAllIn ||
    s.closed ||
    v.variantId === 'BIG_O' ||
    s.activeOpp === 0
  )
    return action;
  const r = v.legalActions.find((x) => x.type === 'raise_range'),
    p = v.players[v.actor];
  if (
    !r ||
    s.effBB > 10 ||
    s.startBB > 15 ||
    !s.unopened ||
    !['NLH', 'CRAZY_PINEAPPLE', 'IRISH', 'PLO4', 'PLO5', 'COURCHEVEL'].includes(v.variantId)
  )
    return action;
  // Change sizing only for already-selected value opens, no blind push/fold conversion.
  if (!/open_or_isolate|preflop_raise/.test(reason) || e.equity < 1 / (s.liveOpp + 1) + 0.12) return action;
  const cap = Math.min(
    r.maxTarget,
    p.streetContribution + p.stack,
    Math.max(
      ...v.playerIds
        .filter((id) => id !== v.actor && v.players[id].status === 'active')
        .map((id) => v.players[id].stack + v.players[id].streetContribution),
    ),
  );
  if (cap < r.minTarget) return action;
  return { ...action, target: Math.max(action.target, Math.min(cap, r.maxTarget)) };
}
