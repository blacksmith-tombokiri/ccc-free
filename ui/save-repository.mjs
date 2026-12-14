import * as gameBalance from '../engine/game-balance.mjs';
import * as sessionManager from '../game.mjs';
import * as gameVariantConfig from '../engine/game-variant-config.mjs';
import * as sessionStats from '../engine/session-stats.mjs';
import * as tableRenderer from './table-renderer.mjs';
import * as resultRenderer from './result-renderer.mjs';
import * as playerRecords from './player-records.mjs';
import { advanceCareer, seedCareer, validateCareer } from './career-stats.mjs';
import { appendHandHistory, validateHandHistory } from './hand-history.mjs';
import { appendHandLog, pruneHandLog, validateHandLog } from './hand-log.mjs';

export { validateData };
export { parseBackup };
export { checkpointData };
export { describeData };

export const SAVE_REPOSITORY_VERSION = '0.2',
  STORAGE_KEY = 'ccc.playerData.v1',
  MAX_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_BYTES = 32 * 1024 * 1024;
export const DEFAULT_SETTINGS = Object.freeze({
  gameSpeed: 'NORMAL',
  fastAfterFold: true,
  autoNextHand: false,
  animation: true,
  allInAnimation: true,
  allInEquity: true,
  visualEffects: true,
  batterySaver: false,
});
const defaultSetup = () => ({
  variantId: 'NLH',
  mode: 'FREE_PLAY',
  identityMode: 'name',
  freePlayLength: 'NORMAL',
});
function setupFrom(s, previous = defaultSetup()) {
  return s
    ? {
        variantId: s.selector?.variantId ?? s.variantId,
        mode: s.mode,
        identityMode: s.identityMode,
        freePlayLength: gameBalance.FREE_PLAY_LENGTHS.includes(s.freePlayLength)
          ? s.freePlayLength
          : previous.freePlayLength,
      }
    : previous;
}
const emptyData = () => ({
  lastSetup: defaultSetup(),
  format: 'CCC_PLAYER_DATA',
  formatVersion: 1,
  settings: { ...DEFAULT_SETTINGS },
  activeSession: null,
  lastResult: null,
  records: playerRecords.fresh(),
});
export { emptyData };
const obj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const keys = (x, ks) => obj(x) && Object.keys(x).length === ks.length && ks.every((k) => Object.hasOwn(x, k));
const check = (ok, code = 'INVALID_DATA') => {
  if (!ok) throw new Error(code);
};
const nat = (x) => Number.isSafeInteger(x) && x >= 0;
const mode = (x) => ['FREE_PLAY', 'TOURNAMENT'].includes(x);
const identity = (x) => ['name', 'mask'].includes(x);
const id = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(x);
const bytes = (s) => new TextEncoder().encode(s).length;
const equal = (a, b) =>
  a === b ||
  (a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    Array.isArray(a) === Array.isArray(b) &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => Object.hasOwn(b, k) && equal(a[k], b[k])));
const statsKeys = [
  ...Object.keys(sessionStats.freshStats()),
  'vpip',
  'pfr',
  'aggressionFrequency',
  'bbPer100',
];
function stats(s) {
  check(keys(s, statsKeys));
  for (const [k, v] of Object.entries(s)) {
    if (['vpip', 'pfr', 'aggressionFrequency', 'bbPer100'].includes(k))
      check(v === null || Number.isFinite(v));
    else check(k === 'netChips' ? Number.isSafeInteger(v) : nat(v));
  }
}
function validateResult(r) {
  if (r === null) return;
  check(
    keys(r, [
      'sessionId',
      'mode',
      'variantId',
      'identityMode',
      'outcome',
      'completedHands',
      'clearAt',
      'seats',
      'roster',
      'playerStats',
      'byVariant',
      'headsUp',
      'eliminatedCount',
      'refillTotal',
      ...(Object.hasOwn(r, 'freePlayLength') ? ['freePlayLength'] : []),
    ]) &&
      id(r.sessionId) &&
      mode(r.mode) &&
      identity(r.identityMode) &&
      gameVariantConfig.VARIANT_IDS.includes(r.variantId) &&
      nat(r.completedHands) &&
      r.completedHands > 0 &&
      nat(r.refillTotal) &&
      nat(r.eliminatedCount) &&
      r.eliminatedCount <= 6,
  );
  check(
    keys(r.outcome, ['status', 'rank']) &&
      (r.mode === 'FREE_PLAY'
        ? ['CLEAR', 'FINISHED', 'GAME_OVER'].includes(r.outcome.status) &&
          ['S', 'A', 'B', 'C', 'D', null].includes(r.outcome.rank)
        : ['CHAMPION', 'ELIMINATED'].includes(r.outcome.status) &&
          Number.isInteger(r.outcome.rank) &&
          r.outcome.rank >= 1 &&
          r.outcome.rank <= 6),
  );
  check(r.clearAt === (r.outcome.status === 'CLEAR' ? r.completedHands : null));
  check(Array.isArray(r.seats) && r.seats.length === 6 && Array.isArray(r.roster) && r.roster.length === 5);
  r.seats.forEach((p, i) => {
    check(
      keys(p, ['id', 'index', 'kind', 'stack', 'rank', 'eliminatedAt', 'refillCount', 'refillTotal']) &&
        p.id === (i ? 'cpu' + i : 'player') &&
        p.index === i &&
        p.kind === (i ? 'cpu' : 'human') &&
        nat(p.stack) &&
        nat(p.refillCount) &&
        nat(p.refillTotal) &&
        (p.rank === null || (nat(p.rank) && p.rank >= 1 && p.rank <= 6)) &&
        (p.eliminatedAt === null || (nat(p.eliminatedAt) && p.eliminatedAt <= r.completedHands)),
    );
  });
  r.roster.forEach((p, i) => {
    check(
      keys(p, ['id', 'kind', 'label', 'displayName', 'personality']) &&
        p.id === 'cpu' + (i + 1) &&
        p.kind === 'cpu' &&
        typeof p.label === 'string' &&
        p.label.length <= 100 &&
        typeof p.displayName === 'string' &&
        p.displayName.length <= 100 &&
        keys(p.personality, ['participation', 'aggression']) &&
        typeof p.personality.participation === 'string' &&
        typeof p.personality.aggression === 'string',
    );
  });
  if (Object.hasOwn(r, 'freePlayLength')) {
    check(r.mode === 'FREE_PLAY' && gameBalance.FREE_PLAY_LENGTHS.includes(r.freePlayLength));
    const f = gameBalance.freePlayRules(r.freePlayLength),
      o = gameBalance.normalizeFreePlayOutcome(
        r.outcome,
        r.seats[0].stack,
        r.completedHands,
        r.freePlayLength,
      );
    r.outcome = o;
    check(
      r.completedHands <= f.maxHands &&
        equal(o, r.outcome) &&
        o.status !== 'CONTINUE' &&
        r.seats.every(
          (p, i) => p.refillTotal === p.refillCount * f.initialStack && (i > 0 || p.refillCount === 0),
        ) &&
        r.seats.reduce((n, p) => n + p.stack, 0) === 6 * f.initialStack + r.refillTotal &&
        r.seats.reduce((n, p) => n + p.refillTotal, 0) === r.refillTotal &&
        r.playerStats.netChips === r.seats[0].stack - f.initialStack,
    );
  } else if (r.mode === 'FREE_PLAY') {
    r.outcome = (0, gameBalance.normalizeFreePlayOutcome)(
      r.outcome,
      r.seats[0].stack,
      r.completedHands,
      'LEGACY',
    );
    check(r.completedHands <= gameBalance.freePlayRules('LEGACY').maxHands);
  }
  stats(r.playerStats);
  check(keys(r.byVariant, [r.variantId]));
  stats(r.byVariant[r.variantId]);
  check(
    r.headsUp === null ||
      (keys(r.headsUp, ['handNumber', 'effectiveStackBB']) &&
        nat(r.headsUp.handNumber) &&
        Number.isFinite(r.headsUp.effectiveStackBB) &&
        r.headsUp.effectiveStackBB > 0),
  );
}
function validateData(data) {
  const d = structuredClone(data);
  if (!Object.hasOwn(d, 'lastSetup')) d.lastSetup = setupFrom(d.activeSession ?? d.lastResult);
  check(keys(d, [...Object.keys(emptyData()), ...(Object.hasOwn(d, 'handHistory') ? ['handHistory'] : []), ...(Object.hasOwn(d, 'careerStats') ? ['careerStats'] : []), ...(Object.hasOwn(d, 'handLog') ? ['handLog'] : [])]));
  if (Object.hasOwn(d, 'careerStats')) validateCareer(d.careerStats);
  if (Object.hasOwn(d, 'handHistory')) validateHandHistory(d.handHistory);
  if (Object.hasOwn(d, 'handLog')) validateHandLog(d.handLog,d.handHistory);
  const p = d.lastSetup;
  check(
    keys(p, Object.keys(defaultSetup())) &&
      gameVariantConfig.VARIANT_IDS.includes(p.variantId) &&
      mode(p.mode) &&
      identity(p.identityMode) &&
      gameBalance.FREE_PLAY_LENGTHS.includes(p.freePlayLength),
  );
  check(d.format === 'CCC_PLAYER_DATA' && d.formatVersion === 1, 'INCOMPATIBLE_FORMAT');
  if (
    keys(
      d.settings,
      Object.keys(DEFAULT_SETTINGS).filter((k) => !['allInAnimation', 'allInEquity'].includes(k)),
    )
  )
    d.settings.allInAnimation = true;
  if (
    keys(
      d.settings,
      Object.keys(DEFAULT_SETTINGS).filter((k) => k !== 'allInEquity'),
    )
  )
    d.settings.allInEquity = true;
  check(keys(d.settings, Object.keys(DEFAULT_SETTINGS)));
  for (const [k, v] of Object.entries(d.settings))
    check(k === 'gameSpeed' ? ['NORMAL', 'FAST'].includes(v) : typeof v === 'boolean', 'INVALID_SETTINGS');
  validateResult(d.lastResult);
  if (d.activeSession !== null) {
    let m;
    try {
      m = sessionManager.SessionManager.restore(d.activeSession);
      const v = m.getView();
      tableRenderer.renderTable(v);
      resultRenderer.renderHandResult(v);
      if (v.phase === 'SESSION_END') {
        const result = m.getResult();
        if (result.mode === 'FREE_PLAY') d.activeSession.outcome = structuredClone(result.outcome);
        check(equal(result, d.lastResult), 'RESULT_MISMATCH');
      }
    } catch {
      throw new Error('INVALID_SESSION');
    }
  }
  playerRecords.migrate(d);
  playerRecords.validate(d);
  if (d.records.schemaVersion === 3) {
    if (d.records.sessionHistory.length > 100 && !d.careerStats) d.careerStats = seedCareer(d);
    playerRecords.compact(d.records);
    playerRecords.validate(d);
  }
  return d;
}
function parseBackup(raw) {
  check(typeof raw === 'string' && bytes(raw) <= MAX_IMPORT_BYTES, 'FILE_TOO_LARGE');
  let d;
  try {
    d = JSON.parse(raw);
  } catch {
    throw new Error('INVALID_JSON');
  }
  return validateData(d);
}
function checkpointData(data, checkpoint, result = null, events = []) {
  const d = structuredClone(data);
  d.careerStats = advanceCareer(d, checkpoint);
  d.activeSession = structuredClone(checkpoint);
  d.lastSetup = setupFrom(checkpoint, d.lastSetup);
  if (checkpoint.phase === 'SESSION_END') {
    check(result !== null);
    d.lastResult = structuredClone(result);
  }
  playerRecords.checkpoint(d, checkpoint, result);
  if (checkpoint.lastHandSummary && !(d.handHistory??[]).some(e=>e.summary.handId===checkpoint.lastHandSummary.handId)) {
    try {
      const roster=sessionManager.SessionManager.restore(checkpoint).getView().roster;
      d.handHistory=appendHandHistory(d.handHistory??[],checkpoint,roster);
    } catch {} // Optional history must not block an otherwise valid checkpoint.
  }
  pruneHandLog(d.handLog,d.handHistory);
  try {
    const log=appendHandLog(d.handLog,d.handHistory,checkpoint.lastHandSummary?.handId,events);
    if(log)d.handLog=log;
  } catch {} // Optional log must never block a valid checkpoint.
  return d;
}
function describeData(d) {
  const s = d.activeSession;
  return {
    variantId: s?.selector.variantId ?? null,
    mode: s?.mode ?? null,
    freePlayLength: s?.mode === 'FREE_PLAY' ? (s.freePlayLength ?? 'LEGACY') : null,
    completedHands: s?.completedHands ?? 0,
    phase: s?.phase ?? null,
    lastResult: d.lastResult
      ? {
          variantId: d.lastResult.variantId,
          mode: d.lastResult.mode,
          outcome: d.lastResult.outcome,
          completedHands: d.lastResult.completedHands,
        }
      : null,
  };
}
function trimOptional(data){
  if(data.handLog?.entries.length){data.handLog.entries.shift();return true;}
  if(data.handHistory?.length){data.handHistory.shift();pruneHandLog(data.handLog,data.handHistory);return true;}
  return false;
}
/** Single-envelope storage; never mutates the committed state before setItem succeeds. */
class SaveRepository {
  #storage;
  #raw = null;
  #data = emptyData();
  #error = null;
  #conflict = false;
  #invalid = false;
  constructor(storage) {
    this.#storage = storage;
    try {
      this.#raw = storage.getItem(STORAGE_KEY);
      if (this.#raw !== null) {
        try {
          this.#data = parseBackup(this.#raw);
        } catch (e) {
          this.#error = e.message;
          this.#invalid = true;
        }
      }
    } catch {
      this.#error = 'STORAGE_UNAVAILABLE';
    }
  }
  get data() {
    return structuredClone(this.#data);
  }
  get error() {
    return this.#error;
  }
  get invalid() {
    return this.#invalid;
  }
  get conflict() {
    return this.#conflict;
  }
  get resumable() {
    return !!this.#data.activeSession && this.#data.activeSession.phase !== 'SESSION_END';
  }
  markExternalChange() {
    this.#conflict = true;
    this.#error = 'EXTERNAL_CHANGE';
  }
  commit(candidate, { replaceInvalid = false } = {}) {
    if (this.#conflict) return { ok: false, code: 'EXTERNAL_CHANGE' };
    if (this.#invalid && !replaceInvalid) return { ok: false, code: this.#error };
    let valid, raw;
    try {
      valid = validateData(candidate);
      raw = JSON.stringify(valid);
      while (bytes(raw)>MAX_BYTES && trimOptional(valid)) raw=JSON.stringify(valid);
      check(bytes(raw) <= MAX_BYTES, 'FILE_TOO_LARGE');
    } catch (e) {
      return { ok: false, code: e.message };
    }
    try {
      if (this.#storage.getItem(STORAGE_KEY) !== this.#raw) {
        this.markExternalChange();
        return { ok: false, code: 'EXTERNAL_CHANGE' };
      }
      // History is optional: prefer the critical checkpoint if browser quota is smaller.
      for (;;) {
        try { this.#storage.setItem(STORAGE_KEY, raw); break; }
        catch (e) {
          if (e?.name!=='QuotaExceededError'||!trimOptional(valid)) throw e;
          raw=JSON.stringify(valid);
        }
      }
    } catch {
      this.#error = 'WRITE_FAILED';
      return { ok: false, code: this.#error };
    }
    this.#raw = raw;
    this.#data = valid;
    this.#error = null;
    this.#invalid = false;
    return { ok: true };
  }
  saveCheckpoint(checkpoint, result, events = []) {
    const saved=this.commit(checkpointData(this.#data, checkpoint, result, events));
    if(saved.ok && checkpoint.lastHandSummary && !this.#data.handHistory?.some(e=>e.summary.handId===checkpoint.lastHandSummary.handId)) saved.historyOmitted=true;
    if(saved.ok && events.some(e=>e.type==='HAND_EVENT'&&e.event?.type==='hand_completed'&&e.handId===checkpoint.lastHandSummary?.handId) && !this.#data.handLog?.entries.some(e=>e.handId===checkpoint.lastHandSummary.handId)) saved.logOmitted=true;
    return saved;
  }
  saveSettings(patch) {
    return this.commit({ ...this.data, settings: { ...this.#data.settings, ...patch } });
  }
  import(raw) {
    let d;
    try {
      d = parseBackup(raw);
    } catch (e) {
      return { ok: false, code: e.message };
    }
    return this.commit(d, { replaceInvalid: true });
  }
  export() {
    return JSON.stringify(this.#data);
  }
}
export { SaveRepository };
