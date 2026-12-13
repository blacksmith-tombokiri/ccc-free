import * as gameBalance from './game-balance.mjs';

export { nextLive };
export { nextButton };
export { rankEliminations };

export const IDS = Object.freeze(['player', 'cpu1', 'cpu2', 'cpu3', 'cpu4', 'cpu5']);
export const INITIAL_STACK =
  gameBalance.SESSION_DEFAULTS.bigBlind * gameBalance.SESSION_DEFAULTS.startingStackBB;
export const INITIAL_TOTAL = INITIAL_STACK * gameBalance.SESSION_DEFAULTS.tablePlayers;
const initialSeats = (stack = INITIAL_STACK) =>
  IDS.map((id, index) => ({
    id,
    index,
    kind: index ? 'cpu' : 'human',
    stack,
    rank: null,
    eliminatedAt: null,
    refillCount: 0,
    refillTotal: 0,
  }));
export { initialSeats };
function nextLive(seats, from) {
  const i = IDS.indexOf(from);
  if (i < 0) throw new Error('Unknown seat');
  for (let j = 1; j <= IDS.length; j++) {
    const id = IDS[(i + j) % IDS.length];
    if (seats.find((s) => s.id === id)?.stack > 0) return id;
  }
  throw new Error('No live seat');
}
function nextButton(seats, { buttonId, bbId, playerIds }) {
  const live = seats.filter((s) => s.stack > 0);
  if (live.length < 2) throw new Error('Too few live seats');
  if (live.length === 2 && playerIds.length > 2 && bbId) {
    const bb = nextLive(seats, bbId);
    return live.find((s) => s.id !== bb).id;
  }
  return nextLive(seats, buttonId);
}
function rankEliminations(seats, starting, handNumber) {
  const alive = seats.filter((s) => s.stack > 0),
    out = seats.filter((s) => s.stack === 0 && Object.hasOwn(starting, s.id));
  out.sort((a, b) => starting[b.id] - starting[a.id]);
  for (let i = 0; i < out.length; i++) {
    out[i].rank =
      i && starting[out[i].id] === starting[out[i - 1].id] ? out[i - 1].rank : alive.length + i + 1;
    out[i].eliminatedAt = handNumber;
  }
  if (alive.length === 1) alive[0].rank = 1;
  return out;
}
