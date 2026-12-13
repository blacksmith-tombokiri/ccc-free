import * as sessionSeating from './session-seating.mjs';
import * as gameBalance from './game-balance.mjs';

export { recordHand };
export { publicStats };

const freshStats = (peakStack = sessionSeating.INITIAL_STACK) => ({
  hands: 0,
  handsWon: 0,
  showdown: 0,
  showdownWon: 0,
  preflopHands: 0,
  vpipCount: 0,
  pfrCount: 0,
  bettingActions: 0,
  raises: 0,
  biggestWin: 0,
  biggestPot: 0,
  peakStack,
  netChips: 0,
  splitScoopPots: 0,
  splitPartialPots: 0,
  fullPotWins: 0,
});
export { freshStats };
const initialStats = (stack = sessionSeating.INITIAL_STACK) => ({
  overall: Object.fromEntries(sessionSeating.IDS.map((id) => [id, freshStats(stack)])),
  byVariant: {},
  headsUp: null,
});
export { initialStats };
function recordHand(stats, r, events, starting) {
  const v = (stats.byVariant[r.variantId] ??= Object.fromEntries(
    sessionSeating.IDS.map((id) => [id, freshStats(starting[id] ?? 0)]),
  ));
  for (const id of Object.keys(starting)) {
    const actions = events.filter((e) => e.type === 'action' && e.id === id),
      pre = actions.filter((e) => e.street === 'Pre-Flop'),
      won = r.payouts[id] > 0,
      sd = r.reason === 'showdown' && r.surviving.includes(id),
      normal = !r.variantId.endsWith('_DBBP');
    for (const s of [stats.overall[id], v[id]]) {
      s.hands++;
      s.handsWon += +won;
      s.showdown += +sd;
      s.showdownWon += +(sd && won);
      s.preflopHands += +normal;
      s.vpipCount += +(normal && pre.some((a) => a.paid > 0 && ['call', 'raise_to'].includes(a.action)));
      s.pfrCount += +(normal && pre.some((a) => a.action === 'raise_to'));
      s.bettingActions += actions.length;
      s.raises += actions.filter((a) => a.action === 'raise_to').length;
      s.biggestWin = Math.max(s.biggestWin, r.net[id]);
      if (won) s.biggestPot = Math.max(s.biggestPot, r.totalPot);
      s.peakStack = Math.max(s.peakStack, starting[id], r.stacks[id]);
      s.netChips += r.net[id];
      for (const p of r.potResults) {
        const pay = p.payouts[id] ?? 0;
        if (pay > 0 && pay === p.amount) s.fullPotWins++;
        const split =
          (p.highAmount > 0 && p.lowAmount > 0) ||
          (p.boardResults?.length === 2 && p.boardResults.every((b) => b.amount > 0));
        if (split && p.scoopWinner === id) s.splitScoopPots++;
        if (split && pay > 0 && pay < p.amount) s.splitPartialPots++;
      }
    }
  }
}
function publicStats(s, mode) {
  const pct = (a, b) => (b ? (100 * a) / b : null);
  return {
    ...s,
    vpip: pct(s.vpipCount, s.preflopHands),
    pfr: pct(s.pfrCount, s.preflopHands),
    aggressionFrequency: pct(s.raises, s.bettingActions),
    bbPer100:
      mode === 'FREE_PLAY' && s.hands
        ? (100 * s.netChips) / gameBalance.SESSION_DEFAULTS.bigBlind / s.hands
        : null,
  };
}
