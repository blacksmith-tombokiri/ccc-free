import * as E from '../engine/poker-core.mjs';
import * as gameVariantConfig from '../engine/game-variant-config.mjs';

export { rangeEvidence };
export { rangeHandScore };
export { rangeWeight };
export { sampleOpponent };
/** Public-information-only evaluation helpers; no actual deck or opponents' cards. */

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const sum = (a) => a.reduce((x, y) => x + y, 0);
// Soft, bounded range model: public actions are evidence, not hard exclusions.
// Use only boards that were visible WHEN the action occurred.
function rangeEvidence(view) {
  const out = Object.fromEntries(view.playerIds.map((id) => [id, []]));
  let boards = Array.from({ length: gameVariantConfig.getVariant(view.variantId).boardCount }, () => []);
  for (const e of view.actionHistory ?? []) {
    if (e.type === 'board_revealed') boards = e.boards ?? [e.board];
    if (e.type !== 'action' || !out[e.id] || !['raise_to', 'call'].includes(e.action)) continue;
    const ratio = e.paid / Math.max(1, e.potBefore ?? e.pot - e.paid);
    const weight =
      e.action === 'raise_to' ? 0.55 + Math.min(0.45, ratio * 0.3) : 0.18 + Math.min(0.25, ratio * 0.15);
    out[e.id].push({ street: e.street, boards: boards.map((b) => b.slice()), weight, action: e.action });
  }
  return Object.fromEntries(Object.entries(out).map(([id, es]) => [id, es.slice(-3)]));
}
function pairStrength(h) {
  const [a, b] = h.map((c) => E.RANK_VALUE[c.rank]).sort((a, b) => b - a);
  return clamp(
    0.15 +
      (a + b - 4) / 48 +
      (a === b ? 0.26 : 0) +
      (h[0].suit === h[1].suit ? 0.08 : 0) +
      (a - b <= 2 ? 0.07 : 0),
    0,
    1,
  );
}
function rangeHandScore(v, h, boards, street, retain) {
  if (v.discard && ['Turn', 'River'].includes(street) && retain) h = retain(h, boards[0].slice(0, 3));
  const pairs = E.combinations(h, 2),
    pre = Math.max(...pairs.map(pairStrength));
  if (!boards[0] || boards[0].length < 3) {
    const hit = boards[0]?.length === 1 && h.some((c) => c.rank === boards[0][0].rank);
    return clamp(pre + (hit ? 0.1 : 0), 0, 1);
  }
  // Lightweight made-hand signal, not a full variant evaluator. Prior to discard, best retained pair.
  const made = boards.map((b) => {
    if (b.length < 3) return pre;
    let best = 0;
    for (const pair of pairs) {
      const ev = v.family === 'omaha' ? E.evaluateOmahaHigh(pair, b) : E.evaluateHigh([...pair, ...b]);
      if (ev) best = Math.max(best, clamp(0.15 + ev.category * 0.095 + (ev.score[1] ?? 0) / 100, 0, 1));
    }
    return best;
  });
  return 0.2 * pre + (0.8 * sum(made)) / made.length;
}
function rangeWeight(v, h, evidence, retain) {
  if (!evidence?.length) return 1;
  const z = sum(evidence.map((e) => e.weight));
  const strength = sum(evidence.map((e) => e.weight * rangeHandScore(v, h, e.boards, e.street, retain))) / z;
  return clamp(1 - Math.min(0.75, z * 0.55) * (1 - strength), 0.25, 1);
}
// Draw from same remaining deck. Up to three tries; rejected candidates go back.
function sampleOpponent(deck, count, v, evidence, rng, mode, retain) {
  if (mode === 'uniform' || !evidence?.length) return Array.from({ length: count }, () => deck.pop());
  for (let attempt = 0; attempt < 3; attempt++) {
    const available = deck.map((_, i) => i),
      idx = [];
    for (let j = 0; j < count; j++) {
      const k = Math.floor(rng() * available.length);
      idx.push(available.splice(k, 1)[0]);
    }
    const cards = idx.map((k) => deck[k]);
    if (attempt === 2 || rng() < rangeWeight(v, cards, evidence, retain)) {
      idx.sort((a, b) => b - a).forEach((k) => deck.splice(k, 1));
      return cards;
    }
  }
}
