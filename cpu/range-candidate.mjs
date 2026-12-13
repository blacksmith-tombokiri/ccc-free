import * as nlhPolicy from './nlh-policy.mjs';

export { contextualEvidence };
export { actionLikelihood };
export { contextualWeight };
export { sampleContextualOpponent };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function contextualEvidence(v) {
  const out = Object.fromEntries(v.playerIds.map((id) => [id, []]));
  let board = [],
    raises = 0,
    street = null;
  for (const a of v.actionHistory ?? []) {
    if (a.type === 'board_revealed') {
      board = (a.boards?.[0] ?? a.board ?? []).slice();
      continue;
    }
    if (a.type !== 'action' || !Object.hasOwn(out, a.id)) continue;
    if (street !== a.street) {
      street = a.street;
      raises = 0;
    }
    if (['call', 'raise_to'].includes(a.action))
      out[a.id].push({
        street,
        board: board.slice(),
        action: a.action,
        priorRaises: raises,
        position: nlhPolicy.nlhPosition({ ...v, actor: a.id }),
        size: a.paid / Math.max(1, a.potBefore ?? a.pot - a.paid),
        allIn: !!a.allIn,
        stackBB: a.stackBefore / v.bigBlind,
      });
    if (a.action === 'raise_to') raises++;
  }
  return Object.fromEntries(Object.entries(out).map(([id, x]) => [id, x.slice(-3)]));
}
function actionLikelihood(h, e) {
  const raising = e.action === 'raise_to',
    size = clamp(e.size ?? 0, 0, 2);
  if (e.street === 'Pre-Flop' || e.board.length < 3) {
    const score = nlhPolicy.heightenPreflopScore(h),
      late = ['CO', 'BTN', 'BTN/SB', 'SB'].includes(e.position);
    let threshold = raising
      ? e.priorRaises >= 1
        ? 0.65
        : late
          ? 0.4
          : 0.51
      : e.priorRaises >= 1
        ? 0.43
        : 0.28;
    if (!raising && e.position === 'BB' && size < 0.35) threshold -= 0.12;
    if (e.allIn && e.stackBB <= 7) threshold -= 0.13;
    return 0.2 + 0.8 / (1 + Math.exp(-8 * (score - threshold)));
  }
  const f = nlhPolicy.nlhBoardFeatures(h, e.board);
  if (!f) return 1;
  let strength = f.boardOnly ? 0.23 : [0.12, 0.38, 0.66, 0.76, 0.84, 0.9, 0.95, 0.98, 1][f.category];
  if (f.topPair || f.overPair) strength += 0.16;
  if (f.category === 1 && !f.topPair && !f.overPair) strength -= 0.07;
  if (e.board.length < 5) strength += Math.min(0.23, f.drawOuts * 0.018);
  const threshold = raising ? 0.55 + 0.1 * size : 0.3 + 0.07 * size;
  return 0.2 + 0.8 / (1 + Math.exp(-7 * (strength - threshold)));
}
function contextualWeight(h, evidence) {
  if (!evidence?.length) return 1;
  const logs = evidence.map((e, i) => ({ w: 1 + i * 0.25, l: Math.log(actionLikelihood(h, e)) }));
  return Math.exp(logs.reduce((s, x) => s + x.w * x.l, 0) / logs.reduce((s, x) => s + x.w, 0));
}
// Ten proposals, cubed soft likelihood; research only. Remove only the selected two cards.
function sampleContextualOpponent(deck, evidence, rng) {
  if (!evidence?.length) return [deck.pop(), deck.pop()];
  const candidates = Array.from({ length: 10 }, () => {
    const a = Math.floor(rng() * deck.length);
    let b = Math.floor(rng() * (deck.length - 1));
    if (b >= a) b++;
    return { idx: [a, b], weight: contextualWeight([deck[a], deck[b]], evidence) ** 3 };
  });
  let r = rng() * candidates.reduce((s, c) => s + c.weight, 0),
    selected = candidates.at(-1);
  for (const c of candidates) {
    r -= c.weight;
    if (r < 0) {
      selected = c;
      break;
    }
  }
  return selected.idx.sort((a, b) => b - a).map((i) => deck.splice(i, 1)[0]);
}
