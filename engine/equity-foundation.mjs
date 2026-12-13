import * as E from './poker-core.mjs';
import * as potNormalization from './pot-normalization.mjs';

export { callPotModel };
export { projectedPayout };

const sum = (a) => a.reduce((x, y) => x + y, 0);
// Pot tiers after the hero calls, holding all other contributions fixed.
// Not a prediction of future betting. Refunds and integer odd chips match runner.
function callPotModel(view) {
  const hero = view.actor,
    ids = view.playerIds,
    call = view.legalActions.find((a) => a.type === 'call')?.amount ?? 0;
  const c = Object.fromEntries(
    ids.map((id) => [id, view.players[id].totalContribution + (id === hero ? call : 0)]),
  );
  const levels = [...new Set(Object.values(c).filter((x) => x > 0))].sort((a, b) => a - b);
  let prev = 0,
    refund = 0;
  const pots = [];
  for (const level of levels) {
    const contributors = ids.filter((id) => c[id] >= level),
      amount = (level - prev) * contributors.length;
    prev = level;
    if (contributors.length === 1) {
      if (contributors[0] === hero) refund += amount;
      continue;
    }
    const eligible = contributors.filter((id) => view.players[id].status !== 'folded');
    pots.push({ amount, eligible });
  }
  const eligible = potNormalization
    .normalizeShowdownPots(pots, { mergeDeadUpper: true })
    .filter((p) => p.eligible.includes(hero));
  return {
    call,
    refund,
    pots: eligible,
    contestable: sum(eligible.map((p) => p.amount)),
    order: E.clockwiseOrder(ids, E.nextSeat(ids, view.buttonId)),
  };
}
function winners(ids, evals, compare) {
  let best = null,
    out = [];
  for (const id of ids) {
    const e = evals[id];
    if (!e) continue;
    const c = best ? compare(e.score, best.score) : 1;
    if (c > 0) {
      best = e;
      out = [id];
    } else if (c === 0) out.push(id);
  }
  return out;
}
function award(amount, ids, hero, order) {
  if (!ids.includes(hero)) return 0;
  const idx = order.filter((id) => ids.includes(id)).indexOf(hero);
  return Math.floor(amount / ids.length) + Number(idx < amount % ids.length);
}
function projectedPayout(model, hero, highs, lows, split) {
  let out = model.refund;
  for (const p of model.pots) {
    const ids = p.eligible;
    if (!ids.includes(hero)) continue;
    if (ids.length === 1) {
      out += p.amount;
      continue;
    }
    const w = winners(ids, highs[0], E.compareScores);
    if (split === 'double_high') {
      out +=
        award(Math.ceil(p.amount / 2), w, hero, model.order) +
        award(Math.floor(p.amount / 2), winners(ids, highs[1], E.compareScores), hero, model.order);
    } else if (split === 'hi_lo') {
      const l = winners(ids, lows, E.compareAto5Scores);
      out += l.length
        ? award(Math.ceil(p.amount / 2), w, hero, model.order) +
          award(Math.floor(p.amount / 2), l, hero, model.order)
        : award(p.amount, w, hero, model.order);
    } else out += award(p.amount, w, hero, model.order);
  }
  return out;
}
