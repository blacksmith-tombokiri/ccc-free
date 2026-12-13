import * as E from '../engine/poker-core.mjs';
import * as V from '../engine/game-variant-config.mjs';
import { projectedPayout } from '../engine/equity-foundation.mjs';

const EXACT_LIMIT = 2000,
  SAMPLES = 3000;
function choose(n, k) {
  if (k < 0 || k > n) return 0;
  let x = 1;
  for (let i = 1; i <= k; i++) x = (x * (n - i + 1)) / i;
  return Math.round(x);
}
function* combinations(a, k, start = 0, picked = []) {
  if (k === 0) {
    yield picked.slice();
    return;
  }
  for (let i = start; i <= a.length - k; i++) {
    picked.push(a[i]);
    yield* combinations(a, k - 1, i + 1, picked);
    picked.pop();
  }
}
function calculate({ variantId, hands, boards, pots, order }) {
  const v = V.getVariant(variantId),
    ids = Object.keys(hands),
    known = [...Object.values(hands).flat(), ...boards.flat()];
  const seen = new Set(known.map(E.cardText)),
    pool = E.createDeck().filter((c) => !seen.has(E.cardText(c)));
  const total = pots.reduce((a, p) => a + p.amount, 0);
  if (
    !total ||
    ids.length < 2 ||
    seen.size !== known.length ||
    boards.length !== v.boardCount ||
    ids.some((id) => hands[id].length !== v.finalHoleCards)
  )
    throw Error('INVALID_PUBLIC_EQUITY');
  const missing = boards.map((b) => 5 - b.length);
  let remaining = pool.length,
    cases = 1;
  for (const k of missing) {
    cases *= choose(remaining, k);
    remaining -= k;
  }
  if (!cases) throw Error('INVALID_PUBLIC_EQUITY');
  const exact = cases <= EXACT_LIMIT,
    sums = Object.fromEntries(ids.map((id) => [id, 0])),
    model = { pots, order, refund: 0 };
  let trials = 0;
  function trial(full) {
    const evaluations = ids.map((id) => V.evaluateVariantShowdown(variantId, hands[id], full));
    const highs = full.map((_, j) => Object.fromEntries(ids.map((id, i) => [id, evaluations[i].high[j]])));
    const lows = Object.fromEntries(ids.map((id, i) => [id, evaluations[i].low]));
    let distributed = 0;
    for (const id of ids) {
      const amount = projectedPayout(model, id, highs, lows, v.showdown.split);
      sums[id] += amount;
      distributed += amount;
    }
    if (distributed !== total) throw Error('PUBLIC_EQUITY_PAYOUT_MISMATCH');
    trials++;
  }
  function enumerate(i, left, full) {
    if (i === boards.length) {
      trial(full);
      return;
    }
    for (const cards of combinations(left, missing[i])) {
      const picked = new Set(cards);
      enumerate(
        i + 1,
        left.filter((c) => !picked.has(c)),
        [...full, [...boards[i], ...cards]],
      );
    }
  }
  if (exact) enumerate(0, pool, []);
  else {
    // Separate deterministic stream derived only from the public snapshot. No game RNG, folds, discards or deck.
    let seed = 2166136261;
    for (const c of JSON.stringify([variantId, hands, boards]))
      seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < SAMPLES; i++) {
      const a = pool.slice();
      let at = 0;
      const full = boards.map((b, j) => {
        const x = b.slice();
        for (let k = 0; k < missing[j]; k++) {
          const r = at + Math.floor(random() * (a.length - at));
          [a[at], a[r]] = [a[r], a[at]];
          x.push(a[at++]);
        }
        return x;
      });
      trial(full);
    }
  }
  return {
    exact,
    trials,
    shares: Object.fromEntries(
      ids.map((id) => [id, Math.max(0, Math.min(100, (100 * (sums[id] / trials)) / total))]),
    ),
  };
}
export { calculate };
