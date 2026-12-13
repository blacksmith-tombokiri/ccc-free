import * as opponentRange from './opponent-range.mjs';
import * as E from '../engine/poker-core.mjs';
import * as gameVariantConfig from '../engine/game-variant-config.mjs';
import * as equityFoundation from '../engine/equity-foundation.mjs';
import * as contextualRangePolicy from './contextual-range-policy.mjs';
import * as rangeCandidate from './range-candidate.mjs';
import * as irishPolicy from './irish-policy.mjs';
import * as nlhPolicy from './nlh-policy.mjs';
import * as ploPolicy from './plo-policy.mjs';
import * as fiveCardPolicy from './five-card-policy.mjs';
import * as bigOPolicy from './big-o-policy.mjs';
import * as discardStrategy from './discard-policy.mjs';
import * as doubleBoardPolicy from './double-board-policy.mjs';
import * as doubleBoardPolicyV010 from './double-board-policy-v0.10.mjs';
import * as stackPressurePolicy from './stack-pressure-policy.mjs';

export { seededRandom };
export { unknownCardPool };
export { estimateEquity };
export { decisionContext };
export { sizeRaise };
export { isLegalDecision };
export { playCpuTurn };
/** CCC CPUBrain v1.0: public-view-only common policy. No runner internals or DOM. */

export const CPU_BRAIN_VERSION = '1.0';
export const DEFAULT_CPU_OPTIONS = Object.freeze({
  samples: 32,
  maxSamples: 64,
  rangeMode: 'weighted',
  nlhRangePolicy: 'stable',
  irishPolicy: 'stable',
  stackPolicy: 'stable',
  nlhPolicy: 'specialized',
  ploPolicy: 'specialized',
  fiveCardPolicy: 'specialized',
  bigOPolicy: 'specialized',
  doubleBoardPolicy: 'specialized',
  discardPolicy: 'specialized',
  aggression: 0,
  participation: 0,
  bluffRate: 0.035,
});
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const key = E.cardText;
function randomUnit(rng) {
  const x = rng();
  if (!Number.isFinite(x) || x < 0 || x >= 1) throw new RangeError('rng must return [0,1)');
  return x;
}
function shuffled(cards, rng) {
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(randomUnit(rng) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function seededRandom(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function validateView(v) {
  if (
    !v ||
    v.completed ||
    !v.actor ||
    !Array.isArray(v.legalActions) ||
    !v.legalActions.length ||
    !v.players?.[v.actor]
  )
    throw new RangeError('An acting player view is required');
  const hero = v.players[v.actor];
  if (hero.hole.some((c) => !c)) throw new RangeError('Own hole cards missing');
  for (const id of v.playerIds)
    if (id !== v.actor && v.players[id].hole.some((c) => c !== null))
      throw new RangeError('Opponent cards must be masked');
  return gameVariantConfig.getVariant(v.variantId);
}
// Select a plausible retained pair using only the flop, never sampled future cards.
function pairPotential(pair, flop) {
  const cards = [...pair, ...flop];
  const ev = E.evaluateHigh(cards);
  const vals = cards.map((c) => E.RANK_VALUE[c.rank]);
  const ranks = new Set(vals);
  if (ranks.has(14)) ranks.add(1);
  let straight = 0;
  for (let n = 1; n <= 10; n++) {
    let k = 0;
    for (let j = n; j < n + 5; j++) k += Number(ranks.has(j));
    straight = Math.max(straight, k);
  }
  const suits = Object.fromEntries(E.SUITS.map((s) => [s, cards.filter((c) => c.suit === s).length]));
  const flush = Math.max(...Object.values(suits));
  return (
    ev.category * 10 +
    (ev.score[1] ?? 0) * 0.12 +
    (ev.score[2] ?? 0) * 0.008 +
    (flush === 4 ? 7 : flush === 3 ? 1 : 0) +
    (straight === 4 ? 3 : 0) +
    sum(pair.map((c) => E.RANK_VALUE[c.rank])) * 0.02
  );
}
function retainedPair(hole, flop) {
  if (hole.length === 2) return hole;
  return E.combinations(hole, 2)
    .map((pair) => ({ pair, score: pairPotential(pair, flop) }))
    .sort((a, b) => b.score - a.score)[0].pair;
}
function high(v, h, b) {
  return v.family === 'omaha' ? E.evaluateOmahaHigh(h, b) : E.evaluateHigh([...h, ...b]);
}
function share(evals, cmp) {
  let best = null,
    w = [];
  for (let i = 0; i < evals.length; i++) {
    const ev = evals[i];
    if (!ev) continue;
    const c = best ? cmp(ev.score, best.score) : 1;
    if (c > 0) {
      best = ev;
      w = [i];
    } else if (c === 0) w.push(i);
  }
  return { hero: w.includes(0) ? 1 / w.length : 0, exists: w.length > 0 };
}
function unknownCardPool(view) {
  validateView(view);
  const known = new Set(
    [...view.players[view.actor].hole, ...(view.ownDiscards ?? []), ...view.boards.flat()].map(key),
  );
  return E.createDeck().filter((c) => !known.has(key(c)));
}
// Estimate raw showdown share AND projected chip payout, with adaptive sampling.
function estimateEquity(
  view,
  {
    samples = 32,
    maxSamples = samples,
    rng = Math.random,
    rangeMode = 'weighted',
    discardPolicy = 'specialized',
    nlhRangePolicy = 'stable',
  } = {},
) {
  const v = validateView(view);
  if (
    !Number.isSafeInteger(samples) ||
    samples < 1 ||
    samples > 1000 ||
    !Number.isSafeInteger(maxSamples) ||
    maxSamples < samples ||
    maxSamples > 1000 ||
    !['weighted', 'uniform'].includes(rangeMode) ||
    !['specialized', 'common'].includes(discardPolicy) ||
    !['stable', 'contextual', 'priorityA'].includes(nlhRangePolicy)
  )
    throw new RangeError('Invalid sample budget, range mode or discard policy');
  const own = view.players[view.actor].hole,
    boards = view.boards,
    hero = view.actor;
  const opponents = view.playerIds.filter((id) => id !== hero && view.players[id].status !== 'folded');
  const pool = unknownCardPool(view);
  const enhanced = !!v.discard && discardPolicy === 'specialized',
    retain = enhanced ? discardStrategy.selectFlopPair : retainedPair;
  const discard = view.legalActions.find((a) => a.type === 'discard'),
    comparePairs = !!discard || (enhanced && view.street === 'Flop' && own.length > 2),
    candidates = comparePairs
      ? E.combinations(
          own.map((_, i) => i),
          v.discard.count,
        )
      : [null];
  const priority =
    v.id === 'NLH' &&
    view.street === 'Pre-Flop' &&
    rangeMode === 'weighted' &&
    nlhRangePolicy === 'priorityA';
  const contextual = v.id === 'NLH' && rangeMode === 'weighted' && nlhRangePolicy === 'contextual';
  const model = equityFoundation.callPotModel(view),
    evidence = priority
      ? rangeCandidate.contextualEvidence(view)
      : contextual
        ? contextualRangePolicy.contextualEvidence(view)
        : opponentRange.rangeEvidence(view),
    ctx = decisionContext(view);
  const totals = candidates.map(() => ({
    share: 0,
    share2: 0,
    payout: 0,
    payout2: 0,
    high: 0,
    low: 0,
    boardShares: Array(v.boardCount).fill(0),
    scoop: 0,
    zero: 0,
    half: 0,
    quarter: 0,
    lowQualify: 0,
    bothPositive: 0,
    oneBoardOnly: 0,
    oneBoardExclusive: 0,
  }));
  const maxAmount = model.contestable + model.refund;
  let count = 0,
    goal = samples;
  const paired =
    comparePairs && enhanced ? candidates.map(() => candidates.map(() => ({ sum: 0, squares: 0 }))) : null;
  while (count < goal) {
    const d = shuffled(pool, rng);
    const oppHoles = opponents.map((id) =>
      priority
        ? rangeCandidate.sampleContextualOpponent(d, evidence[id], () => randomUnit(rng))
        : contextual
          ? contextualRangePolicy.sampleContextualOpponent(d, evidence[id], () => randomUnit(rng))
          : opponentRange.sampleOpponent(
              d,
              v.holeCards,
              v,
              evidence[id],
              () => randomUnit(rng),
              rangeMode,
              retain,
            ),
    );
    const full = boards.map((b) => [...b, ...Array.from({ length: 5 - b.length }, () => d.pop())]);
    const flop = full[0].slice(0, 3);
    const oppFinal = oppHoles.map((h) => (v.discard ? retain(h, flop) : h));
    const oppHigh = full.map((b) => oppFinal.map((h) => high(v, h, b)));
    const oppLow =
      v.showdown.split === 'hi_lo' ? oppFinal.map((h) => E.evaluateOmahaEightOrBetterLow(h, full[0])) : [];
    const trial = [];
    for (let i = 0; i < candidates.length; i++) {
      const indices = candidates[i];
      const h = indices ? own.filter((_, j) => !indices.includes(j)) : v.discard ? retain(own, flop) : own;
      const highLists = full.map((b, k) => [high(v, h, b), ...oppHigh[k]]),
        hs = highLists.map((es) => share(es, E.compareScores).hero);
      let value = sum(hs) / hs.length,
        low = 0,
        lowExists = false,
        lowList = [];
      if (v.showdown.split === 'hi_lo') {
        lowList = [E.evaluateOmahaEightOrBetterLow(h, full[0]), ...oppLow];
        const l = share(lowList, E.compareAto5Scores);
        low = l.hero;
        lowExists = l.exists;
        value = l.exists ? (hs[0] + low) / 2 : hs[0];
      }
      const ids = [hero, ...opponents],
        asMap = (es) => Object.fromEntries(ids.map((id, k) => [id, es[k]]));
      const payout = equityFoundation.projectedPayout(
        model,
        hero,
        highLists.map(asMap),
        asMap(lowList),
        v.showdown.split,
      );
      trial.push(maxAmount ? payout / maxAmount : value);
      const t = totals[i];
      t.share += value;
      t.share2 += value * value;
      t.payout += payout;
      t.payout2 += payout * payout;
      t.high += hs[0];
      t.low += low;
      t.scoop += Number(value === 1);
      t.zero += Number(value === 0);
      t.half += Number(Math.abs(value - 0.5) < 1e-9);
      t.quarter += Number(value > 0 && value <= 0.25);
      t.lowQualify += Number(lowExists);
      hs.forEach((x, k) => (t.boardShares[k] += x));
      if (hs.length === 2) {
        t.bothPositive += Number(hs.every((x) => x > 0));
        t.oneBoardOnly += Number(hs[0] > 0 !== hs[1] > 0);
        t.oneBoardExclusive += Number((hs[0] === 1 && hs[1] === 0) || (hs[1] === 1 && hs[0] === 0));
      }
    }
    if (paired)
      for (let i = 0; i < trial.length; i++)
        for (let j = i + 1; j < trial.length; j++) {
          const d = trial[i] - trial[j];
          paired[i][j].sum += d;
          paired[i][j].squares += d * d;
        }
    count++;
    if (count === goal && goal < maxSamples) {
      const scores = totals.map((t) => t.share / count).sort((a, b) => b - a),
        t = totals[0];
      const err = Math.max(
        0.5 / Math.sqrt(count),
        count > 1
          ? Math.sqrt(Math.max(0, (t.share2 - (t.share * t.share) / count) / (count - 1) / count))
          : 0,
      );
      const payoutEdge = maxAmount ? (t.payout / count - model.call) / maxAmount : scores[0];
      const fair = 1 / (opponents.length + 1);
      let near = comparePairs
        ? scores[0] - scores[1] < 2 * err
        : Math.abs(payoutEdge - (ctx.call ? 0.045 : 0)) < 2 * err ||
          Math.abs(scores[0] - fair - (ctx.call ? 0.17 : 0.09)) < 2 * err;
      if (paired && count > 1) {
        const order = totals
          .map((t, i) => ({ i, score: maxAmount ? t.payout : t.share }))
          .sort((a, b) => b.score - a.score);
        const i = Math.min(order[0].i, order[1].i),
          j = Math.max(order[0].i, order[1].i),
          p = paired[i][j],
          mean = p.sum / count,
          se = Math.sqrt(Math.max(0, (p.squares - (p.sum * p.sum) / count) / (count - 1) / count));
        near = Math.abs(mean) <= Math.max(0.015, 2 * se);
      }
      if (near) goal = Math.min(maxSamples, goal * 2);
    }
  }
  const scores = totals
    .map((t, i) => ({
      indices: candidates[i],
      equity: t.share / count,
      standardError:
        count > 1
          ? Math.sqrt(Math.max(0, (t.share2 - (t.share * t.share) / count) / (count - 1) / count))
          : null,
      highShare: t.high / count,
      lowShare: t.low / count,
      boardShares: t.boardShares.map((x) => x / count),
      scoopRate: t.scoop / count,
      distribution: {
        zeroShareRate: t.zero / count,
        halfShareRate: t.half / count,
        quarterOrLessPositiveRate: t.quarter / count,
        lowQualifyRate: v.showdown.split === 'hi_lo' ? t.lowQualify / count : null,
      },
      ...(v.boardCount === 2
        ? {
            jointBoardRates: {
              bothPositiveRate: t.bothPositive / count,
              oneBoardOnlyRate: t.oneBoardOnly / count,
              oneBoardExclusiveRate: t.oneBoardExclusive / count,
            },
          }
        : {}),
      expectedPayout: t.payout / count,
      callEV: model.call ? t.payout / count - model.call : null,
    }))
    .sort((a, b) =>
      enhanced && comparePairs && maxAmount
        ? b.expectedPayout - a.expectedPayout || b.equity - a.equity
        : b.equity - a.equity,
    );
  return {
    ...scores[0],
    samples: count,
    opponents: opponents.length,
    candidates: scores,
    rangeMode,
    contestablePot: model.contestable,
    projectedRefund: model.refund,
  };
}
function decisionContext(view) {
  validateView(view);
  const p = view.players[view.actor],
    call = view.legalActions.find((a) => a.type === 'call')?.amount ?? 0;
  const cap = p.totalContribution + call;
  const eligiblePot = sum(view.playerIds.map((id) => Math.min(cap, view.players[id].totalContribution)));
  const potOdds = call ? call / (eligiblePot + call) : 0;
  const active = view.playerIds.filter((id) => id !== view.actor && view.players[id].status !== 'folded');
  const effectiveStack = Math.min(p.stack, Math.max(0, ...active.map((id) => view.players[id].stack)));
  const order = E.clockwiseOrder(
    view.playerIds,
    E.nextSeat(view.playerIds, view.street === 'Pre-Flop' && view.bbId ? view.bbId : view.buttonId),
  );
  const live = order.filter((id) => view.players[id].status === 'active');
  const position = live.length > 1 ? live.indexOf(view.actor) / (live.length - 1) : 0.5;
  return {
    call,
    potOdds,
    pot: view.pot,
    eligiblePot,
    effectiveStack,
    position,
    opponents: active.length,
    street: view.street,
    limit: view.limit,
  };
}
function sizeRaise(view, range, tier = 'medium') {
  if (!range) return null;
  const p = view.players[view.actor],
    bb = view.bigBlind;
  const facing = view.currentBet > 0;
  let raw;
  if (view.street === 'Pre-Flop' && view.currentBet === bb)
    raw = bb * ({ small: 2.5, medium: 3, large: 4 }[tier] ?? 3);
  else if (!facing)
    raw = p.streetContribution + view.pot * ({ small: 1 / 3, medium: 2 / 3, large: 1 }[tier] ?? 2 / 3);
  else
    raw =
      view.currentBet +
      (view.pot + Math.max(0, view.currentBet - p.streetContribution)) *
        ({ small: 0.4, medium: 0.65, large: 1 }[tier] ?? 0.65);
  return { type: 'raise_to', target: clamp(Math.round(raw), range.minTarget, range.maxTarget) };
}
function isLegalDecision(view, action) {
  if (!action) return false;
  const legal = view.legalActions;
  if (action.type === 'raise_to') {
    const r = legal.find((a) => a.type === 'raise_range');
    return Boolean(
      r &&
        Number.isSafeInteger(action.target) &&
        action.target >= r.minTarget &&
        action.target <= r.maxTarget,
    );
  }
  if (action.type === 'discard') {
    const d = legal.find((a) => a.type === 'discard');
    return Boolean(
      d &&
        Array.isArray(action.indices) &&
        action.indices.length === d.count &&
        new Set(action.indices).size === d.count &&
        Array.from(action.indices).every((i) => Number.isInteger(i) && i >= 0 && i < d.holeCount),
    );
  }
  return ['fold', 'call', 'check'].includes(action.type) && legal.some((a) => a.type === action.type);
}
class CPUBrain {
  constructor({ rng = Math.random, evaluator = estimateEquity, ...opts } = {}) {
    this.rng = rng;
    this.evaluator = evaluator;
    this.options = {
      ...DEFAULT_CPU_OPTIONS,
      ...opts,
      maxSamples:
        opts.maxSamples ?? (opts.samples !== undefined ? opts.samples : DEFAULT_CPU_OPTIONS.maxSamples),
    };
    const o = this.options;
    if (
      !['stable', 'contextual', 'priorityA'].includes(o.nlhRangePolicy) ||
      !['stable', 'experimental'].includes(o.irishPolicy) ||
      !['stable', 'experimental', 'shallow'].includes(o.stackPolicy) ||
      !['specialized', 'common'].includes(o.discardPolicy) ||
      !['specialized', 'common', 'experimental'].includes(o.doubleBoardPolicy) ||
      !['specialized', 'common'].includes(o.bigOPolicy) ||
      !['specialized', 'common'].includes(o.fiveCardPolicy) ||
      !['specialized', 'common'].includes(o.ploPolicy) ||
      !['specialized', 'common'].includes(o.nlhPolicy) ||
      !Number.isInteger(o.samples) ||
      o.samples < 1 ||
      o.samples > 1000 ||
      !Number.isInteger(o.maxSamples) ||
      o.maxSamples < o.samples ||
      o.maxSamples > 1000 ||
      !['weighted', 'uniform'].includes(o.rangeMode) ||
      !Number.isFinite(o.aggression) ||
      Math.abs(o.aggression) > 0.25 ||
      !Number.isFinite(o.participation) ||
      Math.abs(o.participation) > 0.25 ||
      !Number.isFinite(o.bluffRate) ||
      o.bluffRate < 0 ||
      o.bluffRate > 0.3
    )
      throw new RangeError('Invalid CPU options');
  }
  decide(view) {
    const v = validateView(view),
      ctx = decisionContext(view);
    let o = this.options;
    const e = this.evaluator(view, {
      samples: o.samples,
      maxSamples: o.maxSamples,
      rangeMode: o.rangeMode,
      discardPolicy: o.discardPolicy,
      nlhRangePolicy: o.nlhRangePolicy,
      rng: this.rng,
    });
    if (!Number.isFinite(e.equity) || e.equity < 0 || e.equity > 1)
      throw new RangeError('Invalid equity estimate');
    const legal = view.legalActions,
      range = legal.find((a) => a.type === 'raise_range'),
      check = legal.some((a) => a.type === 'check'),
      call = legal.some((a) => a.type === 'call');
    let action, reason, analysis;
    const pressure =
      o.stackPolicy === 'shallow' && v.id === 'NLH' && view.phase === 'betting' && view.street === 'Pre-Flop'
        ? stackPressurePolicy.stackPressureContext(view)
        : null;
    const stack =
      o.stackPolicy === 'experimental' && view.phase === 'betting'
        ? stackPressurePolicy.stackPressureContext(view)
        : pressure && Math.min(pressure.startBB, pressure.effBB) <= 30
          ? pressure
          : null;
    if (stack) o = stackPressurePolicy.adaptStackOptions(view, e, o, stack);
    if (v.discard && o.discardPolicy === 'specialized' && view.phase === 'discard') {
      ({ action, reason, analysis } = discardStrategy.chooseDiscard(view, e));
    } else if (view.phase === 'discard') {
      action = { type: 'discard', indices: e.indices };
      reason = 'best_sampled_retained_pair';
    } else if (v.discard && o.discardPolicy === 'specialized') {
      ({ action, reason, analysis } =
        view.players[view.actor].hole.length === 2
          ? nlhPolicy.decideNLH(view, e, ctx, o, this.rng)
          : (v.id === 'IRISH' && o.irishPolicy === 'experimental'
              ? irishPolicy.decideIrish
              : discardStrategy.decideBeforeDiscard)(view, e, ctx, o, this.rng));
    } else if (v.id === 'NLH' && o.nlhPolicy === 'specialized') {
      ({ action, reason, analysis } = nlhPolicy.decideNLH(view, e, ctx, o, this.rng));
    } else if (v.id === 'PLO4' && o.ploPolicy === 'specialized') {
      ({ action, reason, analysis } = ploPolicy.decidePLO4(view, e, ctx, o, this.rng));
    } else if (['PLO5', 'COURCHEVEL'].includes(v.id) && o.fiveCardPolicy === 'specialized') {
      ({ action, reason, analysis } = fiveCardPolicy.decideFiveCardOmaha(view, e, ctx, o, this.rng));
    } else if (v.id === 'BIG_O' && o.bigOPolicy === 'specialized') {
      ({ action, reason, analysis } = bigOPolicy.decideBigO(view, e, ctx, o, this.rng));
    } else if (['PLO4_DBBP', 'PLO5_DBBP'].includes(v.id) && o.doubleBoardPolicy !== 'common') {
      ({ action, reason, analysis } = (
        o.doubleBoardPolicy === 'experimental'
          ? doubleBoardPolicy.decideDoubleBoard
          : doubleBoardPolicyV010.decideDoubleBoard
      )(view, e, ctx, o, this.rng));
    } else {
      const fair = 1 / (ctx.opponents + 1);
      const relative = e.equity - fair;
      const roll = randomUnit(this.rng);
      const late = ctx.position - 0.5;
      const pressure = ctx.call / Math.max(1, view.players[view.actor].stack);
      const closed =
        ctx.call >= view.players[view.actor].stack ||
        view.playerIds.filter((id) => id !== view.actor && view.players[id].status === 'active').length ===
          0 ||
        (view.street === 'River' && view.pending?.length === 1);
      const riskMargin = closed
        ? 0
        : (view.street === 'River' ? 0.015 : 0.045) + Math.min(0.09, pressure * 0.08);
      const pricedEdge = Number.isFinite(e.callEV)
        ? e.callEV / Math.max(1, e.contestablePot + e.projectedRefund)
        : e.equity - ctx.potOdds;
      const edge = pricedEdge - riskMargin + (closed ? 0 : o.participation + late * 0.025);
      const valueRaise =
        relative + o.aggression + late * 0.025 > (call ? 0.17 : 0.09) && (!call || edge > 0.06);
      const bluff =
        !call &&
        !view.playerIds.some((id) => id !== view.actor && view.players[id].status === 'allin') &&
        ctx.opponents <= 2 &&
        roll < o.bluffRate &&
        relative < 0.02 &&
        view.street !== 'Pre-Flop';
      if (range && ((valueRaise && roll < (call ? 0.48 : 0.68)) || bluff)) {
        action = sizeRaise(view, range, bluff ? 'small' : relative > 0.25 ? 'large' : 'medium');
        reason = bluff ? 'occasional_bluff' : 'value_raise';
      } else if (check) {
        action = { type: 'check' };
        reason = 'free_check';
      } else if (call && edge >= 0) {
        action = { type: 'call' };
        reason = 'equity_vs_pot_odds';
      } else {
        action = { type: 'fold' };
        reason = 'insufficient_estimated_equity';
      }
    }
    if (stack) {
      const before = action;
      action = stackPressurePolicy.adaptStackAction(view, e, stack, action, reason);
      analysis = { ...analysis, stackPressure: stack, stackSizingChanged: action.target !== before.target };
    }
    if (!isLegalDecision(view, action)) throw new Error('CPU produced illegal action');
    const selected =
      view.phase === 'discard' && o.discardPolicy === 'specialized' ? analysis?.candidates?.[0] : null;
    const estimate = selected ? { ...e, ...selected } : e;
    return {
      action,
      reason,
      estimate,
      context: ctx,
      ...(analysis ? { analysis } : {}),
      revision: view.revision,
      variantId: v.id,
    };
  }
}
export { CPUBrain };
// Controller adapter: only passes masked view to CPU; re-check revision on application.
function playCpuTurn(runner, brain) {
  if (runner.completed) throw new Error('Hand complete');
  const id = runner.actor,
    view = runner.getView(id),
    decision = brain.decide(view);
  const result = runner.applyAction(id, decision.action, { expectedRevision: decision.revision });
  if (!result.ok) throw new Error('CPU action rejected: ' + result.error);
  return { id, decision, result };
}
