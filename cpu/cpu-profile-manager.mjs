import * as cpuBrain from './cpu-brain.mjs';

/** CCC CPUProfileManager v0.2. Private session state; no DOM, network or unmasked cards. */

export const PROFILE_MANAGER_VERSION = '0.2';
const make = (id, participation, aggression) => Object.freeze({ id, participation, aggression });
export const PERSONALITIES = Object.freeze([
  make('shark', 'tight', 'aggressive'),
  make('attacker', 'standard', 'aggressive'),
  make('wild', 'loose', 'aggressive'),
  make('solid', 'tight', 'standard'),
  make('balanced', 'standard', 'standard'),
  make('adventurer', 'loose', 'standard'),
  make('rock', 'tight', 'passive'),
  make('cautious', 'standard', 'passive'),
  make('caller', 'loose', 'passive'),
]);
const byId = new Map(PERSONALITIES.map((p) => [p.id, p]));
const P = Object.freeze({ tight: -0.04, standard: 0, loose: 0.04 });
const A = Object.freeze({ passive: -0.07, standard: 0, aggressive: 0.07 });
// Single production policy. Research options remain on the low-level CPUBrain.
export const STANDARD_THINKING = Object.freeze({
  samples: 32,
  maxSamples: 64,
  rangeMode: 'weighted',
  actionJitter: 0.01,
});
const legacyDifficultyOk = (x) => ['easy', 'normal', 'hard'].includes(x);
const uint = (x) => Number.isInteger(x) && x >= 0 && x <= 0xffffffff;
const check = (cond, msg) => {
  if (!cond) throw new RangeError(msg);
};
const modeOk = (x) => x === 'name' || x === 'mask';
const validId = (x) =>
  typeof x === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(x) && !(x in Object.prototype);
const validName = (x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 64;
const delta = (rng, w) => (rng() * 2 - 1) * w;
const clone = (x) => JSON.parse(JSON.stringify(x));
function randomStream(initial) {
  let state = initial;
  return {
    next() {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 4294967296;
    },
    get state() {
      return state;
    },
  };
}
// Avalanche adjacent seed draws so different CPUs do not start at nearby points of the same LCG stream.
function mixSeed(x) {
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return (x ^ (x >>> 15)) >>> 0;
}
function normalizeNames(names) {
  check(names && typeof names === 'object' && !Array.isArray(names), 'Invalid names');
  const out = {};
  for (const [id, n] of Object.entries(names)) {
    check(byId.has(id) && validName(n), 'Invalid display name');
    out[id] = n.trim();
  }
  check(new Set(Object.values(out)).size === Object.keys(out).length, 'Duplicate display names');
  return out;
}
class CPUProfileManager {
  #rows;
  #mode;
  #names;
  #finished = false;
  #policy;
  constructor(options = {}) {
    check(options && typeof options === 'object' && !Array.isArray(options), 'Invalid settings');
    check(!Object.hasOwn(options, 'difficulty'), 'Difficulty selection removed; omit difficulty');
    const {
      cpuIds,
      seed = Math.floor(Math.random() * 2 ** 32),
      identityMode = 'name',
      displayNames = {},
      policyVersion = 'legacy',
    } = options;
    check(['legacy', 'priority-a-1'].includes(policyVersion), 'Invalid policy version');
    this.#policy = policyVersion;
    check(
      Array.isArray(cpuIds) &&
        cpuIds.length >= 1 &&
        cpuIds.length <= 5 &&
        Array.from(cpuIds).every(validId) &&
        new Set(cpuIds).size === cpuIds.length,
      'Expected 1–5 unique CPU ids',
    );
    check(uint(seed) && modeOk(identityMode), 'Invalid settings');
    this.#mode = identityMode;
    this.#names = normalizeNames(displayNames);
    const rng = randomStream(seed),
      pool = PERSONALITIES.map((p) => p.id);
    // Separate draws for assignment and private per-player streams, no game-deck RNG dependency.
    this.#rows = cpuIds.map((id, i) => ({
      id,
      slot: i + 1,
      profileId: pool.splice(Math.floor(rng.next() * pool.length), 1)[0],
      participationOffset: delta(() => rng.next(), 0.01),
      aggressionOffset: delta(() => rng.next(), 0.01),
      rngState: mixSeed(Math.floor(rng.next() * 2 ** 32)),
    }));
  }
  get identityMode() {
    return this.#mode;
  }
  get finished() {
    return this.#finished;
  }
  #row(id) {
    const row = this.#rows.find((r) => r.id === id);
    check(row, 'Unknown CPU id');
    return row;
  }
  /** Public DTO for UI/network. Never serialize the manager's private state to opponents. */
  publicRoster() {
    return this.#rows.map((r) => this.#publicRow(r, this.#mode === 'name' || this.#finished));
  }
  #publicRow(r, reveal) {
    const p = byId.get(r.profileId);
    return {
      id: r.id,
      kind: 'cpu',
      label: `CPU ${r.slot}`,
      displayName: reveal ? (this.#names[r.profileId] ?? `CPU ${r.slot}`) : `CPU ${r.slot}`,
      ...(reveal ? { personality: { participation: p.participation, aggression: p.aggression } } : {}),
    };
  }
  /** Called by trusted session controller only after final settlement. Irreversible. */
  finish() {
    this.#finished = true;
    return this.publicRoster();
  }
  /** Private engine interface, not a public view. Fresh options with fixed offsets and small per-action jitter. */
  #options(r, rng) {
    const p = byId.get(r.profileId),
      d = STANDARD_THINKING;
    return {
      samples: d.samples,
      maxSamples: d.maxSamples,
      rangeMode: d.rangeMode,
      participation: P[p.participation] + r.participationOffset + delta(rng, d.actionJitter),
      aggression: A[p.aggression] + r.aggressionOffset + delta(rng, d.actionJitter),
      bluffRate: 0.035,
    };
  }
  /** Compatible with playCpuTurn(runner, manager); returns engine diagnostics for trusted controller only. */
  decide(view) {
    check(!this.#finished, 'Session finished');
    const r = this.#row(view?.actor),
      stream = randomStream(r.rngState),
      rng = () => stream.next();
    const opts = this.#options(r, rng);
    const result = new cpuBrain.CPUBrain({
      ...opts,
      rng,
      ...(this.#policy === 'priority-a-1' ? { stackPolicy: 'shallow', nlhRangePolicy: 'priorityA' } : {}),
    }).decide(view);
    r.rngState = stream.state;
    return result;
  }
  /** Private persistence: write only to trusted save storage. No hidden cards included. */
  exportState() {
    return clone({
      version: PROFILE_MANAGER_VERSION,
      identityMode: this.#mode,
      displayNames: this.#names,
      finished: this.#finished,
      rows: this.#rows,
      ...(this.#policy === 'legacy' ? {} : { policyVersion: this.#policy }),
    });
  }
  static restore(s) {
    check(
      s &&
        (!Object.hasOwn(s, 'policyVersion') ||
          (s.version === PROFILE_MANAGER_VERSION && s.policyVersion === 'priority-a-1')) &&
        ['0.1', PROFILE_MANAGER_VERSION].includes(s.version) &&
        typeof s.finished === 'boolean' &&
        Array.isArray(s.rows),
      'Invalid snapshot',
    );
    check(modeOk(s.identityMode) && s.displayNames !== undefined, 'Missing settings');
    check(
      s.version === '0.1' ? legacyDifficultyOk(s.difficulty) : !Object.hasOwn(s, 'difficulty'),
      'Invalid difficulty in snapshot',
    );
    const manager = new CPUProfileManager({
      cpuIds: s.rows.map((r) => r?.id),
      seed: 0,
      identityMode: s.identityMode,
      displayNames: s.displayNames,
      policyVersion: Object.hasOwn(s, 'policyVersion') ? s.policyVersion : 'legacy',
    });
    const used = new Set();
    manager.#rows = s.rows.map((r, i) => {
      check(
        r.slot === i + 1 &&
          byId.has(r.profileId) &&
          !used.has(r.profileId) &&
          uint(r.rngState) &&
          Number.isFinite(r.participationOffset) &&
          Math.abs(r.participationOffset) <= 0.01 &&
          Number.isFinite(r.aggressionOffset) &&
          Math.abs(r.aggressionOffset) <= 0.01,
        'Invalid profile snapshot',
      );
      used.add(r.profileId);
      return {
        id: r.id,
        slot: r.slot,
        profileId: r.profileId,
        participationOffset: r.participationOffset,
        aggressionOffset: r.aggressionOffset,
        rngState: r.rngState,
      };
    });
    manager.#finished = s.finished;
    return manager;
  }
}
export { CPUProfileManager };
