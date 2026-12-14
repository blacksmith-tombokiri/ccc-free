import { VARIANT_IDS, getVariant } from '../engine/game-variant-config.mjs';
import {
  sessionInitialStack,
  freePlayRules,
  normalizeFreePlayOutcome,
  outcomeLabel,
} from '../engine/game-balance.mjs';
import { esc } from './card-renderer.mjs';
import { careerTotals } from './career-stats.mjs';

import * as modGameBalance from '../engine/game-balance.mjs';
import * as modCpuCharacterCatalog from '../cpu/cpu-character-catalog.mjs';
import * as modCpuProfileRenderer from './cpu-profile-renderer.mjs';

const nat = (x) => Number.isSafeInteger(x) && x >= 0;
const validId = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(x);
const keys = (x, k) =>
  x &&
  typeof x === 'object' &&
  !Array.isArray(x) &&
  Object.keys(x).length === k.length &&
  k.every((a) => Object.hasOwn(x, a));
const check = (x) => {
  if (!x) throw Error('INVALID_RECORDS');
};
const same = (a, b) =>
  a === b ||
  (a !== null &&
    b !== null &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    Array.isArray(a) === Array.isArray(b) &&
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => Object.hasOwn(b, k) && same(a[k], b[k])));
const ACHIEVEMENTS = Object.freeze([
  ['first_clear', 'FIRST CLEAR', '初めてミッションクリア', 1, 'FREE PLAY'],
  ['endurance', 'ENDURANCE', '初めて規定ハンドを完走', 1, 'FREE PLAY'],
  ['positive_finish', 'POSITIVE FINISH', 'プラス収支で完走', 2, 'FREE PLAY'],
  ['speed_star', 'SPEED STAR', '規定ハンド数の25%以内にクリア', 2, 'FREE PLAY'],
  ['double_stack', 'DOUBLE STACK', '初期スタックの2倍以上で完走', 3, 'FREE PLAY'],
  ['comeback', 'COMEBACK', '初期スタックの50%以下からクリア', 4, 'FREE PLAY'],
  ['miracle_comeback', 'MIRACLE COMEBACK', '初期スタックの20%以下からクリア', 5, 'FREE PLAY'],
  ['first_crown', 'FIRST CROWN', '初めてトーナメント優勝', 1, 'TOURNAMENT'],
  ['heads_up', 'HEADS UP', '初めてヘッズアップのハンドを開始', 1, 'TOURNAMENT'],
  ['survivor', 'SURVIVOR', '5BB以下を経験してヘッズアップのハンドを開始', 3, 'TOURNAMENT'],
  ['comeback_king', 'COMEBACK KING', '5BB以下からトーナメント優勝', 4, 'TOURNAMENT'],
  ['chip_and_chair', 'A CHIP AND A CHAIR', '1BB以下からトーナメント優勝', 5, 'TOURNAMENT'],
  ['first_scoop', 'FIRST SCOOP', '初めてSCOOPを達成', 1, 'SPECIAL'],
  ['triple_scoop', 'TRIPLE SCOOP', '1セッションで3ポット以上SCOOP', 3, 'SPECIAL'],
  ['nine_styles', 'NINE STYLES', '全9種目で1セッション以上終了', 1, 'SPECIAL'],
  ['all_rounder', 'ALL ROUNDER', '全9種目でミッションクリア', 4, 'SPECIAL'],
  ['grand_slam', 'GRAND SLAM', '全9種目でトーナメント優勝', 5, 'SPECIAL'],
]);
function achievementEvidence(mode, t, huHand) {
  let minStack = null,
    minBB = null,
    minBeforeHU = null;
  if (t) {
    for (let i = 0; i < t.stacks.length - 1; i++) {
      const n = t.stacks[i],
        h = t.startHand + i;
      if (!nat(n) || n === 0) continue;
      minStack = Math.min(minStack ?? Infinity, n);
      if (mode === 'TOURNAMENT') {
        const bb = n / modGameBalance.blindsFor(mode, h).bigBlind;
        minBB = Math.min(minBB ?? Infinity, bb);
        if (huHand !== null && h + 1 <= huHand) minBeforeHU = Math.min(minBeforeHU ?? Infinity, bb);
      }
    }
  }
  return { minStack, minBB, huHand, minBeforeHU };
}
function validateEvidence(a) {
  const e = a.achievementEvidence;
  check(
    keys(e, ['minStack', 'minBB', 'huHand', 'minBeforeHU']) &&
      (e.minStack === null || (nat(e.minStack) && e.minStack > 0)) &&
      [e.minBB, e.minBeforeHU].every((x) => x === null || (Number.isFinite(x) && x > 0)) &&
      (e.huHand === null || (nat(e.huHand) && e.huHand >= 1 && e.huHand <= a.hands)),
  );
  if (a.mode === 'FREE_PLAY') check(e.minBB === null && e.huHand === null && e.minBeforeHU === null);
  else
    check(
      (e.minStack === null) === (e.minBB === null) &&
        (e.minBeforeHU === null || (e.huHand !== null && e.minBB !== null && e.minBeforeHU >= e.minBB)),
    );
  if (a.trace) check(same(e, achievementEvidence(a.mode, a.trace, e.huHand)));
}
function deriveAchievements(rows, archive = null) {
  const out = { ...archive?.achievements },
    played = new Set(),
    cleared = new Set(),
    won = new Set();
  for (const [k, g] of Object.entries(archive?.groups ?? {})) {
    const [id, mode] = k.split(':');
    played.add(id);
    if (g.counts[0]) {
      if (mode === 'FREE_PLAY') cleared.add(id);
      else won.add(id);
    }
  }
  for (const a of rows) {
    const add = (id, ok) => {
      if (ok && !Object.hasOwn(out, id)) out[id] = a.sessionId;
    };
    played.add(a.variantId);
    const e = a.achievementEvidence || {};
    if (a.mode === 'FREE_PLAY') {
      const f = freePlayRules(a.length),
        c = a.status === 'CLEAR',
        end = a.status === 'FINISHED';
      if (c) cleared.add(a.variantId);
      add('first_clear', c);
      add('endurance', end);
      add('positive_finish', end && a.stack > f.initialStack);
      add('speed_star', c && a.hands * 4 <= f.maxHands);
      add('double_stack', end && a.stack >= f.initialStack * 2);
      add('comeback', c && e.minStack != null && e.minStack * 2 <= f.initialStack);
      add('miracle_comeback', c && e.minStack != null && e.minStack * 5 <= f.initialStack);
    } else {
      const c = a.status === 'CHAMPION',
        hu = e.huHand != null;
      if (c) won.add(a.variantId);
      add('first_crown', c);
      add('heads_up', hu);
      add('survivor', hu && e.minBeforeHU != null && e.minBeforeHU <= 5);
      add('comeback_king', c && e.minBB != null && e.minBB <= 5);
      add('chip_and_chair', c && e.minBB != null && e.minBB <= 1);
    }
    add('first_scoop', a.stats[13] >= 1);
    add('triple_scoop', a.stats[13] >= 3);
    add(
      'nine_styles',
      VARIANT_IDS.every((v) => played.has(v)),
    );
    add(
      'all_rounder',
      VARIANT_IDS.every((v) => cleared.has(v)),
    );
    add(
      'grand_slam',
      VARIANT_IDS.every((v) => won.has(v)),
    );
  }
  return out;
}
const medalIcons = Object.freeze({
  first_clear: '<path d="M8 25l10 10L40 12"/><path d="M12 10h16M12 15h10" opacity=".55"/>',
  endurance: '<path d="M12 6v36M12 9h25l-6 8 6 8H12"/><path d="M6 42h12"/>',
  positive_finish: '<path d="M6 38h36M8 34l10-10 7 5 14-17M29 12h10v10"/><path d="M12 10v10M7 15h10"/>',
  speed_star:
    '<path d="M23 5l4.5 11 12 .8-9.2 7.8 3 11.5L23 30l-10.3 6 3-11.5L6 16.8 18 16z"/><path d="M3 40h18M30 40h13"/>',
  double_stack:
    '<ellipse cx="16" cy="16" rx="9" ry="4"/><path d="M7 16v16c0 5 18 5 18 0V16M7 24c0 5 18 5 18 0"/><ellipse cx="33" cy="24" rx="8" ry="4"/><path d="M25 24v12c0 5 16 5 16 0V24M25 30c0 5 16 5 16 0"/>',
  comeback: '<path d="M7 9v29h34M10 15l12 17 17-20M29 12h10v10"/>',
  miracle_comeback:
    '<path d="M27 4L10 26h13l-3 18 18-25H25z" fill="currentColor" stroke="none"/><path d="M7 6v8M3 10h8M40 32v9M36 36.5h8"/>',
  first_crown: '<path d="M7 13l10 10 7-15 7 15 10-10-5 22H12z"/><path d="M12 40h24"/>',
  heads_up:
    '<circle cx="13" cy="13" r="6"/><circle cx="35" cy="13" r="6"/><path d="M3 37v-7c0-7 20-7 20 0v7M25 37v-7c0-7 20-7 20 0v7M21 19l6 0"/>',
  survivor:
    '<path d="M24 5l16 6v13c0 9-8 15-16 19-8-4-16-10-16-19V11z"/><path d="M12 24h7l4-10 5 18 4-8h4"/>',
  comeback_king: '<path d="M5 21l10 8 9-15 9 15 10-8-5 18H10zM10 43h28M24 3v9M19 8l5-5 5 5"/>',
  chip_and_chair:
    '<circle cx="13" cy="13" r="9"/><path d="M13 8v10M10 10l3-2"/><path d="M28 8h12v23H25V20h15M25 31v11M40 31v11M18 20v11h7"/>',
  first_scoop:
    '<path d="M7 9h15v22H7zM26 9h15v22H26zM14 15v9M34 15v9M5 39h38M24 31v8"/><path d="M10 35l4 4-4 4M38 35l-4 4 4 4"/>',
  triple_scoop:
    '<rect x="4" y="12" width="11" height="24" rx="2"/><rect x="19" y="7" width="11" height="29" rx="2"/><rect x="34" y="12" width="11" height="24" rx="2"/><path d="M8 24h3M23 18h3M38 24h3M9 41h30"/>',
  nine_styles:
    '<rect x="7" y="7" width="9" height="9" rx="1.5"/><rect x="19" y="7" width="9" height="9" rx="1.5"/><rect x="31" y="7" width="9" height="9" rx="1.5"/><rect x="7" y="19" width="9" height="9" rx="1.5"/><rect x="19" y="19" width="9" height="9" rx="1.5"/><rect x="31" y="19" width="9" height="9" rx="1.5"/><rect x="7" y="31" width="9" height="9" rx="1.5"/><rect x="19" y="31" width="9" height="9" rx="1.5"/><rect x="31" y="31" width="9" height="9" rx="1.5"/>',
  all_rounder:
    '<path d="M24 4l19 11-3 22-16 7-16-7-3-22z"/><path d="M24 12l10 7-3 13H17l-3-13zM24 4v8M43 15l-9 4M40 37l-9-5M8 37l9-5M5 15l9 4"/>',
  grand_slam:
    '<path d="M13 9h22v13c0 8-5 12-11 12S13 30 13 22zM13 13H5v6c0 5 4 8 8 8M35 13h8v6c0 5-4 8-8 8M24 34v7M14 44h20"/><path d="M24 13l2 4 5 .5-3.5 3.5 1 5-4.5-2.5-4.5 2.5 1-5-3.5-3.5 5-.5z" fill="currentColor" stroke="none"/>',
});
function achievementRows(defs, unlocked) {
  return `<div class="ach-medal-grid">${defs
    .map(([id, name, desc, stars]) => {
      const earned = Object.hasOwn(unlocked, id) && !!unlocked[id],
        tier = stars <= 2 ? 'bronze' : stars === 3 ? 'silver' : 'gold';
      return `<div class="ach-row ach-tier-${tier}${earned ? ' earned' : ' locked'}" data-achievement="${id}"><span class="ach-symbol" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${medalIcons[id]}</svg></span><div class="ach-medal-info"><strong>${esc(name)}</strong><small>${esc(desc)}</small><span class="ach-state">${earned ? 'UNLOCKED' : 'LOCKED'}</span><span class="ach-stars" aria-label="暫定難易度 ${stars}/5">${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}</span></div><span class="ach-tier-label">${tier.toUpperCase()}</span></div>`;
    })
    .join('')}</div>`;
}
function renderAchievements(records) {
  const a = records.achievements,
    n = Object.keys(a).length;
  return (
    section(
      'COLLECTION',
      `<div class="rec-grid"><div><small>UNLOCKED</small><strong>${n} / ${ACHIEVEMENTS.length}</strong></div></div><div class="ach-progress"><span style="width:${(100 * n) / ACHIEVEMENTS.length}%"></span></div><p class="muted">実績は記念記録です。ゲーム内報酬・能力補正はありません。★は暫定難易度（1〜2：BRONZE / 3：SILVER / 4〜5：GOLD）。逆転実績はハンド開始前のスタック（強制ベット前）で判定。旧記録は確認できる範囲で反映します。</p>`,
    ) +
    ['FREE PLAY', 'TOURNAMENT', 'SPECIAL']
      .map((g) =>
        section(
          g,
          achievementRows(
            ACHIEVEMENTS.filter((d) => d[4] === g),
            a,
          ),
        ),
      )
      .join('')
  );
}
function resultAchievements(records, id) {
  const a = records.achievements,
    defs = ACHIEVEMENTS.filter((d) => a[d[0]] === id);
  return defs.length
    ? `<section class="rec-section ach-unlocked"><h2>ACHIEVEMENTS UNLOCKED</h2>${achievementRows(defs, a)}</section>`
    : '';
}
const legacyFresh = () => ({
  schemaVersion: 3,
  achievements: {},
  variantStats: {},
  personalBests: {},
  sessionHistory: [],
  activeTrace: null,
});
const emptyArchive = () => ({ ids: [], groups: {}, achievements: {} });
const fresh = () => ({ ...legacyFresh(), schemaVersion: 4, archive: emptyArchive() });
const groupKey = (a) => [a.variantId, a.mode, a.length ?? '-'].join(':');
const groupSpec = (id, mode, length) => ({ variantId: id, mode, length });
const groupFor = (r, id, mode, length) => r.archive?.groups[groupKey(groupSpec(id, mode, length))];
const statusIndex = (a) =>
  a.mode === 'TOURNAMENT' ? a.rank - 1 : ['CLEAR', 'FINISHED', 'GAME_OVER'].indexOf(a.status);
function compact(r) {
  if (!r.archive) r.archive = emptyArchive();
  r.schemaVersion = 4;
  const count = Math.max(0, r.sessionHistory.length - 100);
  if (!count) return;
  const old = r.sessionHistory.splice(0, count),
    ar = r.archive;
  ar.achievements = deriveAchievements(old, ar);
  for (const a of old) {
    const k = groupKey(a),
      g =
        ar.groups[k] ??
        (ar.groups[k] = { counts: Array(a.mode === 'TOURNAMENT' ? 6 : 3).fill(0), recent: [], best: {} });
    g.counts[statusIndex(a)]++;
    g.recent.push([a.status, a.rank, a.hands, a.stack]);
    if (g.recent.length > 20) g.recent.shift();
    for (const [k, n, dir] of recordMetrics(a))
      if (!Object.hasOwn(g.best, k) || (dir === 'min' ? n < g.best[k] : n > g.best[k])) g.best[k] = n;
    ar.ids.push(a.sessionId);
  }
}
function validateArchive(ar) {
  check(
    keys(ar, ['ids', 'groups', 'achievements']) &&
      Array.isArray(ar.ids) &&
      ar.ids.every(validId) &&
      new Set(ar.ids).size === ar.ids.length &&
      ar.groups &&
      typeof ar.groups === 'object' &&
      !Array.isArray(ar.groups) &&
      ar.achievements &&
      typeof ar.achievements === 'object' &&
      !Array.isArray(ar.achievements),
  );
  const ids = new Set(ar.ids);
  let total = 0;
  for (const [k, g] of Object.entries(ar.groups)) {
    const [id, mode, l, ...extra] = k.split(':'),
      free = mode === 'FREE_PLAY';
    check(
      !extra.length &&
        VARIANT_IDS.includes(id) &&
        (free ? ['SHORT', 'NORMAL', 'LONG', 'LEGACY'].includes(l) : mode === 'TOURNAMENT' && l === '-') &&
        keys(g, ['counts', 'recent', 'best']) &&
        Array.isArray(g.counts) &&
        g.counts.length === (free ? 3 : 6) &&
        g.counts.every(nat),
    );
    const n = g.counts.reduce((a, b) => a + b, 0);
    check(nat(n) && n > 0 && Array.isArray(g.recent) && g.recent.length === Math.min(20, n));
    total += n;
    const seen = Array(g.counts.length).fill(0);
    for (const a of g.recent) {
      check(Array.isArray(a) && a.length === 4 && nat(a[2]) && a[2] > 0 && nat(a[3]));
      let i;
      if (free) {
        const f = freePlayRules(l),
          o = modGameBalance.freePlayOutcome(a[3], a[2], l);
        check(a[1] === null && a[2] <= f.maxHands && o.status === a[0] && o.status !== 'CONTINUE');
        i = ['CLEAR', 'FINISHED', 'GAME_OVER'].indexOf(a[0]);
      } else {
        check(
          Number.isInteger(a[1]) &&
            a[1] >= 1 &&
            a[1] <= 6 &&
            a[0] === (a[1] === 1 ? 'CHAMPION' : 'ELIMINATED') &&
            a[3] === (a[1] === 1 ? 30000 : 0),
        );
        i = a[1] - 1;
      }
      seen[i]++;
    }
    check(seen.every((v, i) => v <= g.counts[i]));
    const allowed = free
      ? ['FASTEST CLEAR', 'BEST COMPLETE STACK', 'BEST FINAL STACK', 'BEST COMEBACK']
      : ['BEST PLACE', 'FASTEST WIN', 'BEST COMEBACK (BB)'];
    check(
      g.best &&
        typeof g.best === 'object' &&
        !Array.isArray(g.best) &&
        Object.entries(g.best).every(
          ([k, v]) => allowed.includes(k) && Number.isFinite(v) && v > 0 && (k.endsWith('(BB)') || nat(v)),
        ),
    );
  }
  check(total === ar.ids.length);
  for (const [k, v] of Object.entries(ar.achievements))
    check(ACHIEVEMENTS.some((a) => a[0] === k) && ids.has(v));
  return ids;
}
function groupRecent(g) {
  return (g?.recent ?? []).map(([status, rank, hands, stack]) => ({ status, rank, hands, stack }));
}
const lengthOf = (r) => (r.mode === 'FREE_PLAY' ? (r.freePlayLength ?? 'LEGACY') : null);
const initial = (r) => sessionInitialStack(r);
const statKeys = [
  'hands',
  'handsWon',
  'showdown',
  'showdownWon',
  'preflopHands',
  'vpipCount',
  'pfrCount',
  'bettingActions',
  'raises',
  'biggestWin',
  'biggestPot',
  'peakStack',
  'netChips',
  'splitScoopPots',
  'splitPartialPots',
  'fullPotWins',
];
function row(r, trace, at) {
  return {
    sessionId: r.sessionId,
    variantId: r.variantId,
    mode: r.mode,
    length: lengthOf(r),
    rank: r.outcome.rank,
    status: r.outcome.status,
    hands: r.completedHands,
    stack: r.seats[0].stack,
    net: r.playerStats.netChips,
    at,
    trace,
    stats: statKeys.map((k) => r.playerStats[k]),
    achievementEvidence: achievementEvidence(r.mode, trace, r.headsUp?.handNumber ?? null),
  };
}
function traceFor(s, old) {
  const h = s.completedHands,
    stack = s.seats[0].stack;
  if (old?.sessionId === s.sessionId) {
    if (old.startHand + old.stacks.length - 1 === h) {
      check(old.stacks.at(-1) === stack);
      return old;
    }
    if (old.startHand + old.stacks.length === h) return { ...old, stacks: [...old.stacks, stack] };
  }
  return { sessionId: s.sessionId, startHand: h, stacks: [stack] };
}
function validTrace(t, id, h, stack, start) {
  check(
    keys(t, ['sessionId', 'startHand', 'stacks']) &&
      t.sessionId === id &&
      nat(t.startHand) &&
      Array.isArray(t.stacks) &&
      t.stacks.length > 0 &&
      t.stacks.every(nat) &&
      t.startHand + t.stacks.length - 1 === h &&
      t.stacks.at(-1) === stack &&
      (t.startHand !== 0 || t.stacks[0] === start),
  );
}
function migrate(d) {
  let r = d.records;
  if (r?.schemaVersion === 1) {
    check(
      keys(r, ['schemaVersion', 'achievements', 'variantStats', 'personalBests', 'sessionHistory']) &&
        ['achievements', 'variantStats', 'personalBests'].every((k) => keys(r[k], [])) &&
        Array.isArray(r.sessionHistory) &&
        !r.sessionHistory.length,
    );
    d.records = legacyFresh();
    r = d.records;
    if (d.lastResult) {
      const a = d.lastResult;
      r.sessionHistory.push(
        row(a, { sessionId: a.sessionId, startHand: a.completedHands, stacks: [a.seats[0].stack] }, null),
      );
    }
    if (d.activeSession) r.activeTrace = traceFor(d.activeSession, null);
    r.achievements = deriveAchievements(r.sessionHistory);
  } else if (r?.schemaVersion === 2) {
    check(keys(r, Object.keys(legacyFresh())) && keys(r.achievements, []) && Array.isArray(r.sessionHistory));
    for (const a of r.sessionHistory) {
      check(!Object.hasOwn(a, 'achievementEvidence'));
      a.achievementEvidence = achievementEvidence(
        a.mode,
        a.trace,
        a.sessionId === d.lastResult?.sessionId ? (d.lastResult.headsUp?.handNumber ?? null) : null,
      );
    }
    r.schemaVersion = 3;
    r.achievements = deriveAchievements(r.sessionHistory);
  }
}
function validate(d) {
  const r = d.records;
  check(
    ((r.schemaVersion === 3 && keys(r, Object.keys(legacyFresh()))) ||
      (r.schemaVersion === 4 && keys(r, Object.keys(fresh())) && r.sessionHistory.length <= 100)) &&
      ['variantStats', 'personalBests'].every((k) => keys(r[k], [])) &&
      Array.isArray(r.sessionHistory),
  );
  const ids = r.schemaVersion === 4 ? validateArchive(r.archive) : new Set();
  for (const a of r.sessionHistory) {
    check(
      keys(a, [
        'sessionId',
        'variantId',
        'mode',
        'length',
        'rank',
        'status',
        'hands',
        'stack',
        'net',
        'at',
        'trace',
        'stats',
        'achievementEvidence',
      ]) &&
        validId(a.sessionId) &&
        !ids.has(a.sessionId) &&
        VARIANT_IDS.includes(a.variantId) &&
        nat(a.hands) &&
        a.hands > 0 &&
        nat(a.stack) &&
        Number.isSafeInteger(a.net) &&
        (a.at === null || nat(a.at)) &&
        Array.isArray(a.stats) &&
        a.stats.length === statKeys.length &&
        a.stats.every((n, i) => (statKeys[i] === 'netChips' ? Number.isSafeInteger(n) : nat(n))) &&
        a.stats[0] === a.hands &&
        a.stats[12] === a.net,
    );
    ids.add(a.sessionId);
    if (a.mode === 'TOURNAMENT') {
      check(
        a.length === null &&
          Number.isInteger(a.rank) &&
          a.rank >= 1 &&
          a.rank <= 6 &&
          a.status === (a.rank === 1 ? 'CHAMPION' : 'ELIMINATED') &&
          a.stack === (a.rank === 1 ? 30000 : 0) &&
          a.net === a.stack - 5000,
      );
    } else {
      check(a.mode === 'FREE_PLAY' && ['SHORT', 'NORMAL', 'LONG', 'LEGACY'].includes(a.length));
      const f = freePlayRules(a.length),
        o = modGameBalance.freePlayOutcome(a.stack, a.hands, a.length);
      check(
        o.status !== 'CONTINUE' &&
          o.status === a.status &&
          a.hands <= f.maxHands &&
          a.net === a.stack - f.initialStack,
      );
      a.rank = normalizeFreePlayOutcome({ status: a.status, rank: a.rank }, a.stack, a.hands, a.length).rank;
    }
    if (a.trace)
      validTrace(
        a.trace,
        a.sessionId,
        a.hands,
        a.stack,
        a.mode === 'TOURNAMENT' ? 5000 : freePlayRules(a.length).initialStack,
      );
    else check(a.trace === null);
    validateEvidence(a);
  }
  if (d.activeSession) {
    const a = d.activeSession;
    validTrace(r.activeTrace, a.sessionId, a.completedHands, a.seats[0].stack, initial(a));
    check(a.phase === 'SESSION_END' ? ids.has(a.sessionId) : !ids.has(a.sessionId));
  } else check(r.activeTrace === null);
  if (d.lastResult) {
    const a = d.lastResult,
      z = r.sessionHistory.at(-1);
    check(z && same({ ...row(a, z.trace, z.at), achievementEvidence: z.achievementEvidence }, z));
    check(z.achievementEvidence.huHand === (a.headsUp?.handNumber ?? null));
  } else check(ids.size === 0);
  check(same(r.achievements, deriveAchievements(r.sessionHistory, r.archive)));
}
function checkpoint(d, s, result) {
  const r = d.records;
  r.activeTrace = traceFor(s, r.activeTrace);
  if (s.phase === 'SESSION_END') {
    check(result && result.sessionId === s.sessionId);
    const existing = r.sessionHistory.find((a) => a.sessionId === s.sessionId);
    if (existing) {
      check(
        same(
          { ...row(result, existing.trace, existing.at), achievementEvidence: existing.achievementEvidence },
          existing,
        ),
      );
    } else {
      check(!r.archive?.ids.includes(s.sessionId));
      r.sessionHistory.push(row(result, structuredClone(r.activeTrace), Date.now()));
      compact(r);
      r.achievements = deriveAchievements(r.sessionHistory, r.archive);
    }
  }
}
const avg = (a) => (a.length ? a.reduce((s, n) => s + n, 0) / a.length : null);
const points = (rank) => (6 - rank) * 20;
function tournament(records, id) {
  const g = groupFor(records, id, 'TOURNAMENT', null),
    rows = records.sessionHistory.filter((a) => a.mode === 'TOURNAMENT' && a.variantId === id),
    ranks = rows.map((a) => a.rank),
    recent = [...groupRecent(g).map((a) => a.rank), ...ranks].slice(-20),
    distribution = [1, 2, 3, 4, 5, 6].map(
      (i, j) => (g?.counts[j] ?? 0) + ranks.filter((r) => r === i).length,
    ),
    n = distribution.reduce((a, b) => a + b, 0),
    average = n ? distribution.reduce((a, b, i) => a + b * (i + 1), 0) / n : null;
  return {
    n,
    average,
    score: n ? distribution.reduce((a, b, i) => a + b * points(i + 1), 0) / n : null,
    recent,
    recentAverage: avg(recent),
    distribution,
  };
}
const num = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
const dec = (n) => (n == null ? '—' : n.toFixed(2));
const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) + '%' : '—');
const signed = (n) => (n > 0 ? '+' : '') + num(n);
const grid = (rows) =>
  '<div class="rec-grid">' +
  rows.map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(String(v))}</strong></div>`).join('') +
  '</div>';
const section = (title, body) => `<section class="rec-section"><h2>${title}</h2>${body}</section>`;
const chart = (view, body, label) =>
  `<svg class="rec-chart" viewBox="${view}" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const names = ['NLH', 'Pineapple', 'Irish', 'PLO4', 'PLO5', 'Big O', 'Courchevel', 'PLO4 DBBP', 'PLO5 DBBP'];

function radar(records) {
  const a = VARIANT_IDS.map((id) => tournament(records, id)),
    xy = (i, v) => [
      200 + ((115 * v) / 100) * Math.cos(((i * 40 - 90) * Math.PI) / 180),
      155 + ((115 * v) / 100) * Math.sin(((i * 40 - 90) * Math.PI) / 180),
    ],
    poly = (v) => a.map((_, i) => xy(i, v).join(',')).join(' ');
  let b = [20, 40, 60, 80, 100]
    .map((v) => `<polygon points="${poly(v)}" fill="none" stroke="#557c9a"/>`)
    .join('');
  b += `<polygon points="${poly(50)}" fill="none" stroke="#bdd2e4" stroke-dasharray="4 4"/>`;
  a.forEach((z, i) => {
    const [x, y] = xy(i, 100),
      [lx, ly] = xy(i, 130);
    b += `<line x1="200" y1="155" x2="${x}" y2="${y}" stroke="#557c9a"/><text x="${lx}" y="${ly}" text-anchor="middle" fill="#e0edf8" font-size="10">${names[i]}</text><text x="${lx}" y="${ly + 13}" text-anchor="middle" fill="#e7cc85" font-size="11">${z.n ? z.score.toFixed(1) + (z.n < 5 ? '*' : '') : '—'} (${z.n})</text>`;
  });
  if (a.every((z) => z.n))
    b += `<polygon points="${a.map((z, i) => xy(i, z.score).join(',')).join(' ')}" fill="#e7cc8525" stroke="#e7cc85" stroke-width="2"/>`;
  else
    a.forEach((z, i) => {
      const next = (i + 1) % 9;
      if (z.n && a[next].n) {
        const [x, y] = xy(i, z.score),
          [u, v] = xy(next, a[next].score);
        b += `<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="#e7cc85" stroke-width="2"/>`;
      }
    });
  a.forEach((z, i) => {
    if (z.n) {
      const [x, y] = xy(i, z.score);
      b += `<circle cx="${x}" cy="${y}" r="4" fill="#e7cc85"/>`;
    }
  });
  return (
    chart('0 -12 400 345', b, '9種目の通算順位得点。未プレイは評価なし') +
    '<p class="muted">50＝均等順位の基準 / 括弧内は大会数 / * 1〜4戦は暫定 / — 未評価</p>'
  );
}
function recentChart(z) {
  if (!z.n) return '<p class="muted">NO RECORDS / 未プレイ</p>';
  const x = (i) => 40 + (z.recent.length === 1 ? 150 : (i * 330) / (z.recent.length - 1)),
    y = (r) => 18 + (r - 1) * 25;
  let b = [1, 2, 3, 4, 5, 6]
    .map(
      (r) =>
        `<text x="24" y="${y(r) + 4}" fill="#bdd2e4" font-size="11" text-anchor="end">${r}位</text><line x1="40" y1="${y(r)}" x2="370" y2="${y(r)}" stroke="#557c9a"/>`,
    )
    .join('');
  b +=
    `<line x1="40" x2="370" y1="${y(z.average)}" y2="${y(z.average)}" stroke="#bdd2e4" stroke-dasharray="5 4"/><polyline points="${z.recent.map((r, i) => `${x(i)},${y(r)}`).join(' ')}" fill="none" stroke="#e7cc85" stroke-width="2"/>` +
    z.recent
      .map(
        (r, i) => `<circle cx="${x(i)}" cy="${y(r)}" r="3.5" fill="#e7cc85"><title>${r}位</title></circle>`,
      )
      .join('');
  return (
    chart('0 0 390 160', b, '直近大会順位') +
    '<p class="muted">古い順 → 最新 / 破線：通算平均順位</p><p class="muted">' +
    z.recent.map((r) => r + '位').join(' · ') +
    '</p>'
  );
}
function stackChart(t, mode, target) {
  if (!t) return '<p class="muted">履歴なし</p>';
  const max = Math.max(1, target || 0, ...t.stacks),
    x = (i) => 48 + (t.stacks.length === 1 ? 150 : (i * 320) / (t.stacks.length - 1)),
    y = (n) => 145 - (n / max) * 125;
  let b = [0, 0.5, 1]
    .map(
      (f) =>
        `<line x1="48" x2="368" y1="${y(max * f)}" y2="${y(max * f)}" stroke="#557c9a"/><text x="44" y="${y(max * f) + 3}" fill="#bdd2e4" text-anchor="end" font-size="9">${num(Math.round(max * f))}</text>`,
    )
    .join('');
  if (target)
    b += `<line x1="48" x2="368" y1="${y(target)}" y2="${y(target)}" stroke="#e7cc85" stroke-dasharray="4 4"/>`;
  b += `<polyline points="${t.stacks.map((n, i) => `${x(i)},${y(n)}`).join(' ')}" fill="none" stroke="#e7cc85" stroke-width="2"/><circle cx="${x(t.stacks.length - 1)}" cy="${y(t.stacks.at(-1))}" r="4" fill="#e7cc85"/>`;
  return (
    chart('0 0 390 170', b, 'スタック推移') +
    `<p class="muted">HAND ${t.startHand} → ${t.startHand + t.stacks.length - 1}${t.startHand > 0 ? ' / 旧版からの途中記録（以前の推移なし）' : ''}</p>`
  );
}
function overallStats(records) {
  const rows = records.sessionHistory,
    free = rows.filter((a) => a.mode === 'FREE_PLAY'),
    tour = rows.filter((a) => a.mode === 'TOURNAMENT'),
    played = new Set(rows.map((a) => a.variantId));
  let fc = free.length,
    tc = tour.length,
    clear = free.filter((a) => a.status === 'CLEAR').length,
    complete = free.filter((a) => a.status === 'FINISHED').length,
    wins = tour.filter((a) => a.status === 'CHAMPION').length,
    top3 = tour.filter((a) => a.rank <= 3).length,
    rankSum = tour.reduce((n, a) => n + a.rank, 0);
  for (const [k, g] of Object.entries(records.archive?.groups ?? {})) {
    const [id, mode] = k.split(':');
    played.add(id);
    const n = g.counts.reduce((a, b) => a + b, 0);
    if (mode === 'FREE_PLAY') {
      fc += n;
      clear += g.counts[0];
      complete += g.counts[1];
    } else {
      tc += n;
      wins += g.counts[0];
      top3 += g.counts.slice(0, 3).reduce((a, b) => a + b, 0);
      rankSum += g.counts.reduce((a, b, i) => a + b * (i + 1), 0);
    }
  }
  return {
    total: fc + tc,
    free: fc,
    tour: tc,
    clear,
    complete,
    over: fc - clear - complete,
    wins,
    top3,
    average: tc ? rankSum / tc : null,
    played: played.size,
  };
}
function careerSection(career) {
  if (!career) return '';
  const all = careerTotals(career);
  const groupHtml = mode => {
    const g=careerTotals(career,{mode}),s=g.stats;
    return '<h3>'+mode.replace('_',' ')+'</h3>'+grid([
      ['HANDS RECORDED',num(s.hands+g.legacyHands)],
      ['NET CHIPS',signed(s.netChips+g.legacyNet)],
      ['HANDS WON',num(s.handsWon)],
      ['HAND WIN RATE',pct(s.handsWon,s.hands)],
      ['DETAILED HANDS',num(s.hands)],
    ]);
  };
  return section('CAREER STATISTICS',grid([['TOTAL HANDS RECORDED',num(all.stats.hands+all.legacyHands)]])+
    groupHtml('FREE_PLAY')+groupHtml('TOURNAMENT')+
    '<p class="muted">正常に保存されたハンドの累計。勝率はポットを獲得したハンドの割合（分割獲得を含む）。旧版で消失した履歴は復元できません。</p>'+
    (all.legacyBasicSessions||all.legacyMissingSessions?'<p class="muted">旧圧縮履歴：基本統計のみ '+num(all.legacyBasicSessions)+' セッション、ハンド統計なし '+num(all.legacyMissingSessions)+' セッション。勝率は詳細記録分のみ。</p>':''));
}
function overallSection(records) {
  const z = overallStats(records);
  return section(
    'CAREER SUMMARY',
    grid([
      ['TOTAL SESSIONS', z.total],
      ['GAMES PLAYED', z.played + ' / ' + VARIANT_IDS.length],
    ]) +
      '<h3>FREE PLAY</h3>' +
      grid([
        ['GAMES', z.free],
        ['MISSION CLEAR', z.clear],
        ['GAME COMPLETE', z.complete],
        ['GAME OVER', z.over],
        ['CLEAR RATE', pct(z.clear, z.free)],
        ['COMPLETE RATE', pct(z.complete, z.free)],
        ['SURVIVAL RATE', pct(z.clear + z.complete, z.free)],
      ]) +
      '<h3>TOURNAMENT</h3>' +
      grid([
        ['TOURNAMENTS', z.tour],
        ['CHAMPIONSHIPS', z.wins],
        ['WIN RATE', pct(z.wins, z.tour)],
        ['TOP3 RATE', pct(z.top3, z.tour)],
        ['AVG PLACE', dec(z.average)],
      ]),
  );
}
function bbText(n) {
  return n == null ? '—' : (n < 0.01 ? n.toPrecision(2) : n.toFixed(2)) + ' BB';
}
function evidenceSection(a) {
  const e = a.achievementEvidence || {},
    free = a.mode === 'FREE_PLAY',
    success = free ? a.status === 'CLEAR' : a.status === 'CHAMPION',
    items = [['LOWEST STACK', num(e.minStack)]];
  if (!free)
    items.push(
      ['LOWEST STACK (BB)', bbText(e.minBB)],
      ['HEADS UP', e.huHand == null ? '—' : 'HAND ' + e.huHand],
    );
  if (success) {
    if (free)
      items.push([
        'CLEAR FROM',
        e.minStack == null
          ? '—'
          : ((100 * e.minStack) / freePlayRules(a.length).initialStack).toFixed(1) + '%',
      ]);
    else items.push(['WIN FROM', bbText(e.minBB)]);
  }
  return section(
    'SURVIVAL RECORD',
    grid(items) +
      '<p class="muted">最低値は各ハンド開始時（強制ベット前）。0チップは除外。— は記録なし、または該当なし。' +
      (a.trace?.startHand > 0 ? '途中からの記録のため、最低値は記録範囲内です。' : '') +
      '</p>',
  );
}
// Trace pruning must not change historical best comparisons. A retained evidence value
// is a verified observed minimum; partial legacy traces are also valid observations.
function recordMetrics(a) {
  const e = a.achievementEvidence || {},
    free = a.mode === 'FREE_PLAY',
    v = [];
  if (free) {
    if (a.status === 'CLEAR') {
      v.push(['FASTEST CLEAR', a.hands, 'min']);
      if (e.minStack != null) v.push(['BEST COMEBACK', e.minStack, 'min']);
    }
    if (a.status === 'FINISHED') v.push(['BEST COMPLETE STACK', a.stack, 'max']);
    if (a.stack > 0) v.push(['BEST FINAL STACK', a.stack, 'max']);
  } else {
    v.push(['BEST PLACE', a.rank, 'min']);
    if (a.status === 'CHAMPION') {
      v.push(['FASTEST WIN', a.hands, 'min']);
      if (e.minBB != null) v.push(['BEST COMEBACK (BB)', e.minBB, 'min']);
    }
  }
  return v;
}
function recordValue(k, n) {
  return k.endsWith('(BB)')
    ? bbText(n)
    : k === 'BEST PLACE'
      ? n + '位'
      : k.startsWith('FASTEST')
        ? n + ' HANDS'
        : num(n);
}
function personalRecords(records, a, priorOnly = false) {
  const best = new Map(Object.entries(groupFor(records, a.variantId, a.mode, a.length)?.best ?? {}));
  for (const r of records.sessionHistory) {
    if (priorOnly && r.sessionId === a.sessionId) break;
    if (r.mode !== a.mode || r.variantId !== a.variantId || r.length !== a.length) continue;
    for (const [k, n, dir] of recordMetrics(r)) {
      if (!best.has(k) || (dir === 'min' ? n < best.get(k) : n > best.get(k))) best.set(k, n);
    }
  }
  return best;
}
function newRecords(records, a) {
  const prev = personalRecords(records, a, true);
  return recordMetrics(a)
    .filter(([k, n, dir]) => !prev.has(k) || (dir === 'min' ? n < prev.get(k) : n > prev.get(k)))
    .map(([k, n]) => [k, recordValue(k, n)]);
}
function recordNotice(records, a, past = false) {
  const v = newRecords(records, a);
  return v.length ? section(past ? 'RECORDS SET / 当時の自己ベスト' : 'NEW RECORD!', grid(v)) : '';
}
function personalSection(records, mode, id, length) {
  const m = personalRecords(records, { mode, variantId: id, length });
  const keys =
    mode === 'FREE_PLAY'
      ? ['FASTEST CLEAR', 'BEST COMPLETE STACK', 'BEST FINAL STACK', 'BEST COMEBACK']
      : ['BEST PLACE', 'FASTEST WIN', 'BEST COMEBACK (BB)'];
  return section(
    'PERSONAL BEST',
    grid(keys.map((k) => [k, m.has(k) ? recordValue(k, m.get(k)) : '—'])) +
      '<p class="muted">逆転記録はクリア・優勝したゲームの記録範囲内の最低値です。</p>',
  );
}
function historyRows(records) {
  return records.sessionHistory.slice(-100).reverse();
}
function dateLabel(at) {
  return at == null
    ? '日時不明'
    : new Date(at).toLocaleString('ja-JP', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
}
function renderHistory(records) {
  const rows = historyRows(records);
  return section(
    'RECENT SESSIONS',
    `<p class="muted">最新 ${rows.length} / ${overallStats(records).total} 戦。終了済みのみ。古いセーブではスタック推移や詳細が一部記録されていません。</p>` +
      (rows.length
        ? '<div class="history-list">' +
          rows
            .map(
              (a) =>
                `<button class="history-item" data-history-id="${esc(a.sessionId)}"><span><strong>${esc(getVariant(a.variantId).name)} / ${esc(a.length ?? 'TOURNAMENT')}</strong><small>${esc(dateLabel(a.at))}</small></span><span><strong>${esc(outcomeLabel(a.status))}${a.mode === 'TOURNAMENT' ? ' · ' + a.rank + '位' : ''}</strong><small>${a.hands} HANDS · ${num(a.stack)} CHIPS</small></span></button>`,
            )
            .join('') +
          '</div>'
        : '<p class="muted">NO RECORDS / 未プレイ</p>'),
  );
}
// STEP 5E: presentation-only result composition; existing records and rules remain authoritative.
const RESULT_VISUALS = {
  CLEAR: [
    'mission',
    'ミッション達成',
    'M22 45 L34 57 L58 31 M40 9 L47 13 55 12 59 20 67 24 66 33 71 40 66 47 67 56 59 60 55 68 47 67 40 71 33 67 25 68 21 60 13 56 14 47 9 40 14 33 13 24 21 20 25 12 33 13 Z',
  ],
  FINISHED: [
    'complete',
    '規定ハンド完走',
    'M22 65 V18 M23 20 H58 L50 31 58 43 H23 M31 20 V43 M40 20 V43 M49 20 V39',
  ],
  GAME_OVER: [
    'over',
    'スタック消失',
    'M40 16 V44 M40 56 V58 M22 66 H58 M18 11 H62 L71 20 V60 L62 69 H18 L9 60 V20 Z',
  ],
  CHAMPION: [
    'champion',
    'トーナメント優勝',
    'M20 22 L30 39 40 17 50 39 60 22 55 52 H25 Z M25 59 H55 M31 66 H49',
  ],
  ELIMINATED: [
    'eliminated',
    'トーナメント終了',
    'M40 11 L64 21 V42 Q63 59 40 70 Q17 59 16 42 V21 Z M28 40 H52 M40 28 V52',
  ],
};
function resultHero({ status, variantId, mode, length, rank, stack, hands, at, past = false }) {
  const free = mode === 'FREE_PLAY',
    f = free ? freePlayRules(length) : null,
    [tone, desc, path] = RESULT_VISUALS[status] ?? RESULT_VISUALS.ELIMINATED;
  const progress = free ? (stack / f.target) * 100 : 0;
  const ordinal = (n) => (Number.isInteger(n) ? n + ({ 1: 'ST', 2: 'ND', 3: 'RD' }[n] ?? 'TH') : '—');
  return `<div class="rec-hero result-hero result-tone-${tone}${free ? ' rec-outcome-' + status.toLowerCase() : ''}" data-result-status="${esc(status)}"><div class="result-hero-emblem" aria-hidden="true"><svg viewBox="0 0 80 80"><path d="M40 2 72 20 V60 L40 78 8 60 V20 Z" class="result-emblem-frame"/><path d="${path}" class="result-emblem-symbol"/></svg></div><div class="result-hero-copy"><small>${esc(getVariant(variantId).name)} / ${esc(free ? length : 'TOURNAMENT')}${past ? ' · ' + esc(dateLabel(at)) : ''}</small><b>${esc(outcomeLabel(status))}</b><p>${desc}</p></div><div class="result-hero-value"><small>${free ? 'FINAL STACK' : 'FINAL PLACE'}</small><strong>${free ? num(stack) : ordinal(rank)}</strong><span>${free ? 'CHIPS' : '/ 6 PLAYERS'}</span></div>${free ? `<div class="result-goal"><div class="result-goal-label"><small>MISSION TARGET · ${num(f.target)}</small><strong>${progress.toFixed(1)}%</strong></div><div class="result-goal-track" role="progressbar" aria-label="目標スタック到達率" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.max(0, progress)).toFixed(1)}"><i style="width:${Math.min(100, Math.max(0, progress))}%"></i></div></div>` : ''}</div>`;
}
function resultCore(metrics, trace, mode, target) {
  return (
    '<div class="result-core">' +
    section('SESSION RESULT', grid(metrics)) +
    section(
      'STACK HISTORY',
      stackChart(trace, mode, target) +
        (trace && target
          ? `<p class="muted result-target-legend">破線：MISSION TARGET ${num(target)}</p>`
          : ''),
    ) +
    '</div>'
  );
}
function renderPastResult(records, id) {
  const a = historyRows(records).find((a) => a.sessionId === id);
  if (!a) return '';
  const free = a.mode === 'FREE_PLAY',
    f = free ? freePlayRules(a.length) : null;
  return (
    resultHero({ ...a, past: true }) +
    resultCore(
      free
        ? [
            ['NET CHIPS', signed(a.net)],
            ['PEAK STACK', num(a.stats[11])],
            ['HANDS', a.hands + ' / ' + f.maxHands],
            ['STACK MULTIPLIER', (a.stack / f.initialStack).toFixed(2) + '×'],
          ]
        : [
            ['HANDS', a.hands],
            ['FINAL STACK', num(a.stack)],
            ['FINAL BLIND LEVEL', modGameBalance.blindsFor(a.mode, a.hands - 1).level],
          ],
      a.trace,
      a.mode,
      f?.target,
    ) +
    evidenceSection(a) +
    recordNotice(records, a, true) +
    '<p class="muted result-history-note">保存済みの基本戦績のみ。対戦相手・全順位表は過去履歴には保存されません。最新の完全な結果はHOMEのLAST RESULTから確認できます。</p>'
  );
}
function renderResult(r, records) {
  const a = records.sessionHistory.find((a) => a.sessionId === r.sessionId),
    t = a?.trace,
    free = r.mode === 'FREE_PLAY',
    f = free ? freePlayRules(lengthOf(r)) : null,
    rank = r.outcome.rank ?? '—',
    stack = r.seats[0].stack;
  let out = resultHero({
    status: r.outcome.status,
    variantId: r.variantId,
    mode: r.mode,
    length: lengthOf(r),
    rank,
    stack,
    hands: r.completedHands,
  });
  out += resultCore(
    free
      ? [
          ['NET CHIPS', signed(r.playerStats.netChips)],
          ['PEAK STACK', num(r.playerStats.peakStack)],
          ['HANDS', `${r.completedHands} / ${f.maxHands}`],
          ['STACK MULTIPLIER', (stack / f.initialStack).toFixed(2) + '×'],
        ]
      : [
          ['HANDS', r.completedHands],
          ['FINAL STACK', num(stack)],
          ['FINAL BLIND LEVEL', modGameBalance.blindsFor(r.mode, r.completedHands - 1).level],
        ],
    t,
    r.mode,
    f?.target,
  );
  out += resultAchievements(records, r.sessionId);
  if (a) out += recordNotice(records, a) + evidenceSection(a);
  if (!free) {
    const seats = [...r.seats].sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
    out += section(
      'STANDINGS',
      '<table class="rec-table result-standings"><thead><tr><th>PLAYER</th><th>PLACE</th><th>STACK</th></tr></thead><tbody>' +
        seats
          .map(
            (p) =>
              `<tr class="${p.id === 'player' ? 'result-you' : ''}"><td>${esc(p.id === 'player' ? 'YOU' : modCpuCharacterCatalog.publicName(r.roster.find((x) => x.id === p.id)) || p.id)}</td><td>${p.rank == null ? '残存・順位未確定' : p.rank + '位'}</td><td>${num(p.stack)}</td></tr>`,
          )
          .join('') +
        '</tbody></table>',
    );
  }
  out += section(
    r.identityMode === 'mask' ? 'IDENTITY REVEAL / 正体公開' : 'OPPONENTS',
    modCpuProfileRenderer.opponents(r.roster),
  );
  return out;
}
function renderRecords(records, mode, id, length, career = null) {
  if (mode === 'TOURNAMENT') {
    const z = tournament(records, id);
    return (
      overallSection(records) + careerSection(career) +
      section('PLAYER RADAR', radar(records)) +
      section(
        esc(getVariant(id).name) + ' / TOURNAMENT',
        grid([
          ['大会数', z.n],
          ['通算平均順位', dec(z.average)],
          ['直近' + z.recent.length + '戦平均', dec(z.recentAverage)],
          ['順位得点', z.score == null ? '—' : z.score.toFixed(1)],
          ['優勝率', pct(z.distribution[0], z.n)],
          [
            'TOP3率',
            pct(
              z.distribution.slice(0, 3).reduce((a, b) => a + b, 0),
              z.n,
            ),
          ],
        ]),
      ) +
      personalSection(records, mode, id, null) +
      section('RECENT 20 TOURNAMENTS', recentChart(z)) +
      section(
        '順位分布',
        '<table class="rec-table">' +
          z.distribution
            .map(
              (n, i) =>
                `<tr><td>${i + 1}位</td><td style="width:60%"><span class="rec-bar" style="width:${z.n ? (100 * n) / z.n : 0}%"></span></td><td>${n}回</td></tr>`,
            )
            .join('') +
          '</table>',
      )
    );
  }
  const z = freePlayStats(records, id, length),
    { rows } = z;
  return (
    overallSection(records) + careerSection(career) +
    section(
      esc(getVariant(id).name) + ' / ' + esc(length),
      grid([
        ['終了ゲーム数', z.n],
        ['MISSION CLEAR', z.clear],
        ['GAME COMPLETE', z.complete],
        ['GAME OVER', z.over],
        ['CLEAR RATE', pct(z.clear, z.n)],
        ['COMPLETE RATE', pct(z.complete, z.n)],
        ['SURVIVAL RATE', pct(z.clear + z.complete, z.n)],
      ]),
    ) +
    personalSection(records, mode, id, length) +
    section(
      'RECENT 20 SESSIONS',
      rows.length
        ? '<table class="rec-table"><thead><tr><th>RESULT</th><th>HANDS</th><th>STACK</th></tr></thead><tbody>' +
            rows
              .slice(-20)
              .reverse()
              .map(
                (a) =>
                  `<tr><td>${esc(outcomeLabel(a.status))}</td><td>${a.hands}</td><td>${num(a.stack)}</td></tr>`,
              )
              .join('') +
            '</tbody></table>'
        : '<p class="muted">NO RECORDS / 未プレイ</p>',
    )
  );
}
function freePlayStats(records, id, length) {
  const g = groupFor(records, id, 'FREE_PLAY', length),
    live = records.sessionHistory.filter(
      (a) => a.mode === 'FREE_PLAY' && a.variantId === id && a.length === length,
    ),
    rows = [...groupRecent(g), ...live].slice(-20);
  let [clear, complete, over] = g?.counts ?? [0, 0, 0],
    fastest = g?.best['FASTEST CLEAR'] ?? null,
    bestComplete = g?.best['BEST COMPLETE STACK'] ?? null,
    bestFinal = g?.best['BEST FINAL STACK'] ?? null;
  for (const a of live) {
    bestFinal = Math.max(bestFinal ?? 0, a.stack);
    if (a.status === 'CLEAR') {
      clear++;
      fastest = Math.min(fastest ?? Infinity, a.hands);
    } else if (a.status === 'FINISHED') {
      complete++;
      bestComplete = Math.max(bestComplete ?? 0, a.stack);
    } else if (a.status === 'GAME_OVER') over++;
  }
  if (bestFinal === null && over) bestFinal = 0;
  return { rows, n: clear + complete + over, clear, complete, over, fastest, bestComplete, bestFinal };
}
export {
  fresh,
  migrate,
  validate,
  compact,
  checkpoint,
  tournament,
  freePlayStats,
  renderResult,
  renderRecords,
  renderAchievements,
  ACHIEVEMENTS,
  achievementEvidence,
  deriveAchievements,
  overallStats,
  historyRows,
  renderHistory,
  renderPastResult,
  newRecords,
  personalRecords,
};
