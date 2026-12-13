import * as E from '../engine/poker-core.mjs';
import * as ploPolicy from './plo-policy.mjs';

export { fiveCardHoleFeatures };
export { courchevelPreviewFeatures };
export { fiveCardPreflop };
export { fiveCardCaution };
export { decideFiveCardOmaha };
/** PLO5 and Courchevel high-only policy. Reuses exact Omaha 2+3 and public-view equity. */

export const FIVE_CARD_POLICY_VERSION = '0.1';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const rank = (c) => E.RANK_VALUE[c.rank];
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
function fiveCardHoleFeatures(h) {
  if (h.length !== 5) throw new RangeError('Five hole cards required');
  const f = ploPolicy.omahaHoleFeatures(h),
    subsets = E.combinations(h, 4).map(ploPolicy.heightenPloPreflopScore),
    best = Math.max(...subsets),
    mean = avg(subsets);
  const connectedPairRate = f.connectedPairs / 10;
  // Best four-card nucleus + contribution of the remaining card. No automatic bonus for 5th card.
  const score = clamp(
    0.65 * best +
      0.35 * mean +
      0.035 * f.nutSuited +
      0.025 * (f.connectivity >= 4) +
      0.025 * (f.pairs.length >= 2) -
      0.07 * Number(f.tripsInHole) -
      0.025 * Number(f.excessSuited),
  );
  return { ...f, bestFourScore: best, meanFourScore: mean, connectedPairRate, score };
}
// Structural preview fit, not equity: only information revealed before preflop betting.
function courchevelPreviewFeatures(h, preview) {
  if (h.length !== 5 || !preview || h.some((c) => E.cardText(c) === E.cardText(preview)))
    throw new RangeError('Invalid Courchevel preview');
  const r = rank(preview),
    matchingRank = h.filter((c) => rank(c) === r).length,
    suited = h.filter((c) => c.suit === preview.suit);
  const highestAvailable = E.createDeck()
    .filter((c) => c.suit === preview.suit && E.cardText(c) !== E.cardText(preview))
    .sort((a, b) => rank(b) - rank(a))[0];
  const nutSuitFit = suited.length >= 2 && suited.some((c) => E.cardText(c) === E.cardText(highestAvailable));
  // A distinct hole pair and preview must fit in a legal 5-rank straight window.
  const straightFitPairs = E.combinations(h, 2).filter((pair) => {
    const values = [...pair, preview].map(rank);
    if (new Set(values).size !== 3) return false;
    return Array.from({ length: 10 }, (_, i) => i + 1).some((start) =>
      values.every((v) => (v >= start && v < start + 5) || (v === 14 && start === 1)),
    );
  }).length;
  const allRemainingRankInHand = matchingRank === 3; // Three matching hole cards leave no further same-rank card; current set path only.
  // A pair plus matching board rank gives at least trips once flop is revealed, not a made five-card hand yet.
  const fit = clamp(
    (matchingRank >= 2 ? 0.055 : matchingRank === 1 ? 0.015 : 0) +
      (nutSuitFit ? 0.035 : suited.length >= 2 ? 0.018 : 0) +
      (0.045 * straightFitPairs) / 10 -
      0.012,
    -0.012,
    0.1,
  );
  return {
    matchingRank,
    setFit: matchingRank >= 2,
    allRemainingRankInHand,
    suitedCount: suited.length,
    nutSuitFit,
    straightFitPairs,
    previewAdjustment: fit,
  };
}
function fiveCardPreflop(v) {
  const h = v.players[v.actor].hole,
    base = ploPolicy.ploPreflop(v),
    f = fiveCardHoleFeatures(h);
  const preview = v.variantId === 'COURCHEVEL' ? courchevelPreviewFeatures(h, v.boards[0][0]) : null;
  return {
    ...base,
    ...f,
    heightenScore: f.bestFourScore,
    score: clamp(f.score + (preview?.previewAdjustment ?? 0)),
    preview,
  };
}
// Equity already uses 5-card opponents. A small heuristic margin only affects open future action;
// no discount to raw equity or closed call EV. Current nuts remain governed by redraw/equity.
function fiveCardCaution(f, ctx) {
  if (f.isNuts) return 0;
  return 0.015 + Math.min(0.025, Math.max(0, ctx.opponents - 1) * 0.008) + (f.category <= 2 ? 0.01 : 0);
}
function decideFiveCardOmaha(v, e, ctx, o, rng) {
  if (!['PLO5', 'COURCHEVEL'].includes(v.variantId))
    throw new RangeError('Unsupported five-card high-only policy');
  const d = ploPolicy.decidePLO4(v, e, ctx, o, rng, {
    preflop: fiveCardPreflop,
    postflopCaution: fiveCardCaution,
  });
  return {
    ...d,
    reason: d.reason.replace(/^plo_/, v.variantId === 'PLO5' ? 'plo5_' : 'courchevel_'),
    analysis: { ...d.analysis, policy: v.variantId, opponentHoleCount: 5 },
  };
}
