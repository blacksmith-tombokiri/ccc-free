export { freePlayRules };
export { sessionInitialStack };
export { blindsFor };
export { freePlayOutcome };
// Keep stable status codes and the nullable rank field for save compatibility.
// Historical ranks are accepted only when they match the former thresholds.
export const normalizeFreePlayOutcome = function (outcome, stack, hands, length = 'LEGACY') {
  const o = freePlayOutcome(stack, hands, length),
    initial = freePlayRules(length).initialStack;
  const legacy =
    o.status === 'CLEAR'
      ? 'S'
      : o.status === 'FINISHED'
        ? stack >= 2 * initial
          ? 'A'
          : stack >= 1.5 * initial
            ? 'B'
            : stack >= initial
              ? 'C'
              : 'D'
        : null;
  if (
    !outcome ||
    Object.keys(outcome).length !== 2 ||
    outcome.status !== o.status ||
    !Object.hasOwn(outcome, 'rank') ||
    (outcome.rank !== null && outcome.rank !== legacy) ||
    o.status === 'CONTINUE'
  )
    throw Error('Invalid FREE PLAY outcome');
  return o;
};
export const outcomeLabel = (status) =>
  ({
    CLEAR: 'MISSION CLEAR',
    FINISHED: 'GAME COMPLETE',
    GAME_OVER: 'GAME OVER',
    CHAMPION: 'CHAMPION',
    ELIMINATED: 'ELIMINATED',
  })[status] ?? String(status).replaceAll('_', ' ');
/** CCC approved balance. Pure configuration; no session state or UI. */
export const BALANCE_VERSION = '1.3';
export const BOMB_ANTE_BB = 2;
const bbSchedule = Object.freeze([
  50, 100, 150, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200, 4800, 6400, 9600, 12800, 19200, 25600, 30000,
]);
export const SESSION_DEFAULTS = Object.freeze({
  tablePlayers: 6,
  smallBlind: bbSchedule[0] / 2,
  bigBlind: bbSchedule[0],
  startingStackBB: 100,
  freePlay: Object.freeze({
    clearStackBB: 300,
    maxHands: 90,
    playerRebuy: false,
    cpuRebuy: true,
    blindProgression: 'fixed',
    saveAt: 'hand_end',
  }),
  tournament: Object.freeze({
    playerRebuy: false,
    cpuRebuy: false,
    winRemainingPlayers: 1,
    blindProgression: 'increasing',
    handsPerLevel: 6,
    blindSchedule: bbSchedule,
  }),
  mix: Object.freeze({ handsPerVariant: null, rotation: null }),
});
// Immutable, versioned presets; old saves keep the original 90-hand rules.
export const FREE_PLAY_LENGTHS = Object.freeze(['SHORT', 'NORMAL', 'LONG']);
const rule = (length, initialStack, maxHands, bombAnteChips) =>
  Object.freeze({ length, initialStack, maxHands, target: initialStack * 3, bombAnteChips });
export const FREE_PLAY_RULES = Object.freeze({
  SHORT: rule('SHORT', 1500, 30, 50),
  NORMAL: rule('NORMAL', 3000, 48, 60),
  LONG: rule('LONG', 5000, 72, 100),
  LEGACY: rule('LEGACY', 5000, 90, 100),
});
function freePlayRules(length = 'LEGACY') {
  if (!Object.hasOwn(FREE_PLAY_RULES, length)) throw new RangeError('Invalid FREE PLAY length');
  return FREE_PLAY_RULES[length];
}
function sessionInitialStack(state) {
  return state.mode === 'FREE_PLAY'
    ? freePlayRules(state.freePlayLength).initialStack
    : SESSION_DEFAULTS.startingStackBB * SESSION_DEFAULTS.bigBlind;
}
/** completedHands is zero-based count BEFORE the next hand. */
function blindsFor(mode, completedHands = 0) {
  if (!Number.isSafeInteger(completedHands) || completedHands < 0)
    throw new RangeError('Invalid completed hand count');
  if (mode === 'FREE_PLAY')
    return { level: 1, smallBlind: SESSION_DEFAULTS.smallBlind, bigBlind: SESSION_DEFAULTS.bigBlind };
  if (mode !== 'TOURNAMENT') throw new RangeError('Unknown session mode');
  const { handsPerLevel, blindSchedule } = SESSION_DEFAULTS.tournament;
  const index = Math.min(Math.floor(completedHands / handsPerLevel), blindSchedule.length - 1),
    bigBlind = blindSchedule[index];
  return { level: index + 1, smallBlind: bigBlind / 2, bigBlind };
}
/** Evaluation at hand end only. SessionManager will own progression. */
function freePlayOutcome(stack, completedHands, length = 'LEGACY') {
  if (
    !Number.isSafeInteger(stack) ||
    stack < 0 ||
    !Number.isSafeInteger(completedHands) ||
    completedHands < 0
  )
    throw new RangeError('Invalid hand-end state');
  const rules = freePlayRules(length),
    initial = rules.initialStack;
  if (stack === 0) return { status: 'GAME_OVER', rank: null };
  if (stack >= rules.target) return { status: 'CLEAR', rank: null };
  if (completedHands < rules.maxHands) return { status: 'CONTINUE', rank: null };
  return { status: 'FINISHED', rank: null };
}
