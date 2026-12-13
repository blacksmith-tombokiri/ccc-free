import * as gameBalance from './game-balance.mjs';
import * as sessionSeating from './session-seating.mjs';
import * as sessionRng from './session-rng.mjs';
import * as sessionVariantSelector from './session-variant-selector.mjs';
import * as sessionStats from './session-stats.mjs';

export { assert };
export { validateSave };

export const LEGACY_VERSIONS = Object.freeze({
  schemaVersion: 1,
  sessionManagerVersion: '0.1',
  engineVersion: '1.0.1',
  balanceVersion: '1.0',
  rngVersion: sessionRng.RNG_VERSION,
});
export const VERSIONS = Object.freeze({
  ...LEGACY_VERSIONS,
  schemaVersion: 2,
  sessionManagerVersion: '0.2',
  engineVersion: '1.0.2',
});
export const FREE_PLAY_VERSIONS = Object.freeze({
  ...VERSIONS,
  schemaVersion: 3,
  sessionManagerVersion: '0.3',
  engineVersion: '1.0.3',
  balanceVersion: gameBalance.BALANCE_VERSION,
});
const safeInt = (n) => Number.isSafeInteger(n) && n >= 0;
export { safeInt };
const sum = (a) => a.reduce((x, y) => x + y, 0);
export { sum };
function assert(ok, msg) {
  if (!ok) throw new Error(msg);
}
const sameKeys = (o, ids) =>
  o &&
  typeof o === 'object' &&
  !Array.isArray(o) &&
  Object.keys(o).length === ids.length &&
  ids.every((k) => Object.hasOwn(o, k));
export { sameKeys };
function validateStats(s, h) {
  assert(sameKeys(s, Object.keys(sessionStats.freshStats())), 'Invalid stats keys');
  for (const [k, n] of Object.entries(s))
    assert(k === 'netChips' ? Number.isSafeInteger(n) : safeInt(n), `Invalid stats ${k}`);
  assert(
    s.hands === h &&
      s.handsWon <= h &&
      s.showdown <= h &&
      s.showdownWon <= Math.min(s.handsWon, s.showdown) &&
      s.preflopHands <= h &&
      s.pfrCount <= s.vpipCount &&
      s.vpipCount <= s.preflopHands &&
      s.raises <= s.bettingActions &&
      s.splitScoopPots <= s.fullPotWins,
    'Invalid stats counters',
  );
}
function validateSave(input, CPUProfileManager) {
  const s = structuredClone(input);
  assert(s && [1, 2, 3].includes(s.schemaVersion), 'INCOMPATIBLE_SAVE: schemaVersion');
  const modern = s.schemaVersion === 3;
  assert(
    sameKeys(s, [
      ...Object.keys(VERSIONS),
      ...(modern ? ['freePlayLength'] : []),
      'sessionId',
      'mode',
      'identityMode',
      'selector',
      'phase',
      'completedHands',
      'lastSettledHandId',
      'nextButtonId',
      'seats',
      'stats',
      'refillTotal',
      'outcome',
      'lastHandSummary',
      'lastEventSeq',
      'paused',
      'rng',
      'cpuState',
    ]),
    'INVALID_SAVE',
  );
  const versions = s.schemaVersion === 1 ? LEGACY_VERSIONS : modern ? FREE_PLAY_VERSIONS : VERSIONS;
  for (const [k, v] of Object.entries(versions)) assert(s[k] === v, `INCOMPATIBLE_SAVE: ${k}`);
  assert(
    s.schemaVersion === 1
      ? !Object.hasOwn(s.cpuState ?? {}, 'policyVersion')
      : s.cpuState?.policyVersion === 'priority-a-1',
    'INCOMPATIBLE_SAVE: CPU policy',
  );
  assert(typeof s.sessionId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(s.sessionId), 'Invalid session ID');
  assert(
    ['FREE_PLAY', 'TOURNAMENT'].includes(s.mode) && ['name', 'mask'].includes(s.identityMode),
    'Invalid mode',
  );
  assert(
    !modern || (s.mode === 'FREE_PLAY' && gameBalance.FREE_PLAY_LENGTHS.includes(s.freePlayLength)),
    'Invalid FREE PLAY length',
  );
  const initial = gameBalance.sessionInitialStack(s);
  const selector = sessionVariantSelector.restoreSelector(s.selector);
  const variant = selector.select();
  assert(
    ['READY', 'BETWEEN_HANDS', 'SESSION_END'].includes(s.phase) &&
      safeInt(s.completedHands) &&
      safeInt(s.lastEventSeq) &&
      s.lastEventSeq >= 1 &&
      typeof s.paused === 'boolean',
    'Invalid phase/counters',
  );
  const h = s.completedHands,
    terminal = s.phase === 'SESSION_END';
  assert(
    (s.phase === 'READY') === (h === 0) && s.lastSettledHandId === (h ? `${s.sessionId}:${h}` : null),
    'Invalid hand ID',
  );
  assert(sameKeys(s.rng, ['deckState']) && sessionRng.isUint32(s.rng.deckState), 'Invalid deck state');
  assert(sameKeys(s.selector, ['type', 'variantId']), 'Invalid selector');
  assert(!terminal || !s.paused, 'Invalid terminal pause');
  assert(Array.isArray(s.seats) && s.seats.length === 6, 'Invalid seats');
  for (let i = 0; i < 6; i++) {
    const p = s.seats[i];
    assert(
      sameKeys(p, ['id', 'index', 'kind', 'stack', 'rank', 'eliminatedAt', 'refillCount', 'refillTotal']) &&
        p.id === sessionSeating.IDS[i] &&
        p.index === i &&
        p.kind === (i ? 'cpu' : 'human') &&
        safeInt(p.stack) &&
        safeInt(p.refillCount) &&
        p.refillCount <= h &&
        p.refillTotal === p.refillCount * initial,
      'Invalid seat',
    );
    assert(p.rank === null || (Number.isInteger(p.rank) && p.rank >= 1 && p.rank <= 6), 'Invalid rank');
    assert(
      p.eliminatedAt === null ||
        (Number.isInteger(p.eliminatedAt) && p.eliminatedAt >= 1 && p.eliminatedAt <= h),
      'Invalid elimination',
    );
    if (s.mode === 'FREE_PLAY')
      assert(
        p.rank === null && p.eliminatedAt === null && (i || p.refillCount === 0) && (terminal || p.stack > 0),
        'Invalid FREE PLAY seat',
      );
    else
      assert(
        p.refillCount === 0 &&
          (p.stack === 0
            ? p.rank >= 2 && p.eliminatedAt !== null
            : p.eliminatedAt === null && (p.rank === null || (terminal && p.rank === 1))),
        'Invalid tournament seat',
      );
  }
  const live = s.seats.filter((p) => p.stack > 0),
    hero = s.seats[0];
  assert(
    safeInt(s.refillTotal) &&
      s.refillTotal === sum(s.seats.map((p) => p.refillTotal)) &&
      sum(s.seats.map((p) => p.stack)) === initial * sessionSeating.IDS.length + s.refillTotal,
    'Chip audit failed',
  );
  assert(
    terminal ? s.nextButtonId === null : live.length >= 2 && live.some((p) => p.id === s.nextButtonId),
    'Invalid next button',
  );
  if (s.mode === 'FREE_PLAY') {
    const o = gameBalance.freePlayOutcome(hero.stack, h, s.freePlayLength);
    assert(
      h <= gameBalance.freePlayRules(s.freePlayLength).maxHands &&
        terminal === (o.status !== 'CONTINUE') &&
        (terminal
          ? !!(s.outcome = gameBalance.normalizeFreePlayOutcome(s.outcome, hero.stack, h, s.freePlayLength))
          : s.outcome === null),
      'Invalid FREE PLAY outcome',
    );
  } else {
    const end = hero.stack === 0 || live.length === 1;
    assert(
      terminal === end &&
        (terminal
          ? s.outcome?.status === (hero.stack === 0 ? 'ELIMINATED' : 'CHAMPION') &&
            s.outcome.rank === hero.rank
          : s.outcome === null),
      'Invalid tournament outcome',
    );
    assert(
      live.length === 1 ? live[0].rank === 1 : live.every((p) => p.rank === null),
      'Invalid winner rank',
    );
    const groups = new Map();
    for (const p of s.seats.filter((p) => p.stack === 0)) {
      const g = groups.get(p.eliminatedAt) ?? [];
      g.push(p);
      groups.set(p.eliminatedAt, g);
    }
    let remaining = 6;
    for (const [, g] of [...groups].sort((a, b) => a[0] - b[0])) {
      remaining -= g.length;
      const ranks = g.map((p) => p.rank).sort((a, b) => a - b);
      for (let i = 0; i < ranks.length; i++)
        assert(
          ranks[i] === (i && ranks[i] === ranks[i - 1] ? ranks[i - 1] : remaining + i + 1),
          'Invalid elimination ranks',
        );
    }
  }
  assert(
    s.cpuState?.version === '0.2' &&
      s.cpuState.identityMode === s.identityMode &&
      s.cpuState.finished === terminal &&
      s.cpuState.rows?.length === 5 &&
      s.cpuState.rows.every((r, i) => r.id === sessionSeating.IDS[i + 1]),
    'Invalid CPU state',
  );
  const cpu = CPUProfileManager.restore(s.cpuState);
  assert(
    sameKeys(s.stats, ['overall', 'byVariant', 'headsUp']) &&
      sameKeys(s.stats?.overall, sessionSeating.IDS) &&
      sameKeys(s.stats?.byVariant, h ? [variant] : []),
    'Invalid stats structure',
  );
  for (const p of s.seats) {
    const n = p.eliminatedAt ?? h,
      a = s.stats.overall[p.id];
    validateStats(a, n);
    assert(
      a.netChips === p.stack - initial - p.refillTotal &&
        a.peakStack >= initial &&
        a.peakStack >= p.stack &&
        a.preflopHands === (variant.endsWith('_DBBP') ? 0 : n),
      'Stats ledger mismatch',
    );
    if (h) {
      const b = s.stats.byVariant[variant][p.id];
      validateStats(b, n);
      assert(
        Object.keys(a).every((k) => a[k] === b[k]),
        'Variant stats mismatch',
      );
    }
  }
  assert(
    s.stats.headsUp === null ||
      (s.mode === 'TOURNAMENT' &&
        safeInt(s.stats.headsUp.handNumber) &&
        s.stats.headsUp.handNumber >= 1 &&
        s.stats.headsUp.handNumber <= h &&
        Number.isFinite(s.stats.headsUp.effectiveStackBB) &&
        s.stats.headsUp.effectiveStackBB > 0),
    'Invalid HU record',
  );
  assert(
    h
      ? s.lastHandSummary?.handId === s.lastSettledHandId && s.lastHandSummary?.result?.variantId === variant
      : s.lastHandSummary === null,
    'Invalid last summary',
  );
  if (h) validateSummary(s);
  if (!h)
    assert(
      s.seats.every((p) => p.stack === initial && p.rank === null && p.refillCount === 0),
      'Invalid initial state',
    );
  return { s, selector, cpu };
}
function validateSummary(s) {
  const a = s.lastHandSummary,
    r = a.result,
    h = s.completedHands,
    initial = gameBalance.sessionInitialStack(s);
  if (s.schemaVersion === 3) {
    const b = gameBalance.blindsFor(s.mode, h - 1);
    assert(
      sameKeys(a.blinds, ['level', 'smallBlind', 'bigBlind', 'antePerPlayer']) &&
        Object.entries(b).every(([k, v]) => a.blinds[k] === v) &&
        a.blinds.antePerPlayer ===
          (r.variantId.endsWith('_DBBP') ? gameBalance.freePlayRules(s.freePlayLength).bombAnteChips : 0),
      'Invalid last blinds',
    );
  }
  assert(
    sameKeys(a, [
      'handId',
      'handNumber',
      'blinds',
      'buttonId',
      'sbId',
      'bbId',
      'ownHole',
      'ownDiscards',
      'showdownHands',
      'result',
    ]) && a.handNumber === h,
    'Invalid summary structure',
  );
  const ids = s.seats.filter((p) => p.eliminatedAt === null || p.eliminatedAt === h).map((p) => p.id);
  assert(
    ids.includes(a.buttonId) && ['fold', 'showdown'].includes(r.reason) && safeInt(r.totalPot),
    'Invalid last hand',
  );
  for (const key of ['stacks', 'net', 'payouts', 'refunds'])
    assert(sameKeys(r[key], ids), 'Invalid result keys');
  for (const id of ids) {
    const p = s.seats.find((p) => p.id === id);
    assert(
      safeInt(r.stacks[id]) &&
        safeInt(r.payouts[id]) &&
        safeInt(r.refunds[id]) &&
        Number.isSafeInteger(r.net[id]) &&
        r.stacks[id] - r.net[id] > 0,
      'Invalid result amounts',
    );
    assert(
      p.stack === r.stacks[id] ||
        (s.mode === 'FREE_PLAY' &&
          s.phase === 'BETWEEN_HANDS' &&
          p.kind === 'cpu' &&
          r.stacks[id] === 0 &&
          p.stack === initial),
      'Last hand ledger mismatch',
    );
  }
  assert(
    sum(Object.values(r.net)) === 0 &&
      sum(Object.values(r.payouts)) === r.totalPot &&
      Array.isArray(r.potResults) &&
      sum(r.potResults.map((p) => p.amount)) === r.totalPot,
    'Invalid result ledger',
  );
  assert(
    Array.isArray(r.surviving) &&
      r.surviving.every((id) => ids.includes(id)) &&
      sameKeys(a.showdownHands, r.reason === 'showdown' ? r.surviving : []),
    'Invalid showdown',
  );
  const allowed = [
    'reason',
    'variantId',
    'street',
    'board',
    'boards',
    'payouts',
    'evaluations',
    'highEvaluations',
    'lowEvaluations',
    'boardEvaluations',
    'potResults',
    'refunds',
    'totalPot',
    'stacks',
    'net',
    'winners',
    'surviving',
  ];
  assert(
    Object.keys(r).every((k) => allowed.includes(k)),
    'Unexpected result field',
  );
  const cards = [a.ownHole, a.ownDiscards, ...Object.values(a.showdownHands), ...r.boards];
  assert(
    cards.every(
      (cs) =>
        Array.isArray(cs) &&
        cs.every(
          (c) =>
            sameKeys(c, ['rank', 'suit']) &&
            typeof c.rank === 'string' &&
            c.rank.length === 1 &&
            '23456789TJQKA'.includes(c.rank) &&
            ['♣', '♦', '♥', '♠'].includes(c.suit),
        ),
    ),
    'Invalid public cards',
  );
}
