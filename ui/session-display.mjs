import * as gameBalance from '../engine/game-balance.mjs';

// Session seats are eliminated only at settlement, not when an all-in empties a stack.
const remainingPlayers = (view) => view.seats.filter((p) => p.eliminatedAt === null).length;
export { remainingPlayers };
const tournamentProgress = (view) =>
  `LEVEL ${view.currentBlinds?.level ?? view.nextBlinds?.level ?? 1} · ${remainingPlayers(view)} LEFT`;
export { tournamentProgress };
const freePlayLabel = (view) =>
  view.mode === 'FREE_PLAY'
    ? `${gameBalance.freePlayRules(view.freePlayLength).length === 'LEGACY' ? 'LEGACY 90' : gameBalance.freePlayRules(view.freePlayLength).length + ' GAME'}`
    : '';
export { freePlayLabel };
const freePlayProgress = (view) => {
  const f = gameBalance.freePlayRules(view.freePlayLength);
  return `STACK ${view.seats[0].stack.toLocaleString('en-US')} / ${f.target.toLocaleString('en-US')} · ${Math.max(0, f.maxHands - view.completedHands)} HANDS LEFT`;
};
export { freePlayProgress };
