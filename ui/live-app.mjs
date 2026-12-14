import * as gameVariantConfig from '../engine/game-variant-config.mjs';
import * as discardController from './discard-controller.mjs';
import * as playController from './play-controller.mjs';
import * as tableRenderer from './table-renderer.mjs';
import * as resultRenderer from './result-renderer.mjs';
import * as basicActions from './basic-actions.mjs';
import * as betController from './bet-controller.mjs';
import * as interactionGuard from './interaction-guard.mjs';
import * as sessionDisplay from './session-display.mjs';
import * as cardRenderer from './card-renderer.mjs';
import * as presentationController from './presentation-controller.mjs';
import * as menuSave from './menu-save.mjs';
import * as modSoundEngine from './sound-engine.mjs';
import * as modGuideController from './guide-controller.mjs';
import { QuickGuideController } from './quick-guide-controller.mjs';
import { AppUpdateController } from './app-update.mjs';
import { HandHistoryController } from './hand-history.mjs';
import * as modCpuProfileController from './cpu-profile-controller.mjs';
import * as modGameBalance from '../engine/game-balance.mjs';

const $ = (id) => document.getElementById(id);
let snap = null,
  lastRenderedView = null,
  stageBaseKey = null;
const discard = new discardController.DiscardController(),
  bet = new betController.BetController(),
  hold = new betController.HoldRepeater(),
  guard = new interactionGuard.InteractionGuard();
let pointer = null;
function stopHold() {
  hold.stop();
  pointer = null;
}
const narrow = () => innerWidth <= 1000 && innerWidth < innerHeight;
const canRun = () => !document.hidden && !narrow();
const c = new playController.PlayController({
  onChange: render,
  canRun,
  presentation: new presentationController.PresentationController(),
});
const menu = new menuSave.MenuSave(c);
const audio = new modSoundEngine.SoundEngine();
menu.audio = audio;
c.sound = audio;
menu.quickGuide = new QuickGuideController(menu);
menu.appUpdate = new AppUpdateController(menu);
menu.handHistory = new HandHistoryController(menu);
const guide = new modGuideController.GuideController(menu);
const profiles = new modCpuProfileController.CPUProfileController(menu);
function equityLabel(e, id) {
  const q = e.equity,
    x = q?.shares[id];
  if (!Number.isFinite(x))
    return e.equityPending
      ? '<span class="public-equity">…</span>'
      : e.equityUnavailable
        ? '<span class="public-equity">—</span>'
        : '';
  const value =
    x === 0
      ? '0.0%'
      : x === 100
        ? '100.0%'
        : x < 0.05
          ? '&lt;0.1%'
          : x > 99.95
            ? '&gt;99.9%'
            : x.toFixed(1) + '%';
  return `<span class="public-equity" data-equity="${id}" title="${q.exact ? '全組合せ' : 'サンプリングによる近似値'} · ${q.trials} 通り">${q.exact ? '' : '≈'}${value}</span>`;
}

// STEP 5: presentation-only, never changes poker state.
let fxLastHand = null;
function fxFlight(node, from, to, markup, duration, delay = 0) {
  if (!from || !to) return;
  const root = node.getBoundingClientRect(),
    a = from.getBoundingClientRect(),
    b = to.getBoundingClientRect();
  if (!a.width || !b.width) return;
  const el = document.createElement('span');
  el.className = 'fx-flight';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = markup;
  el.style.left = a.left + a.width / 2 - root.left + 'px';
  el.style.top = a.top + a.height / 2 - root.top + 'px';
  el.style.setProperty('--fx-dx', b.left + b.width / 2 - a.left - a.width / 2 + 'px');
  el.style.setProperty('--fx-dy', b.top + b.height / 2 - a.top - a.height / 2 + 'px');
  el.style.setProperty('--fx-duration', duration + 'ms');
  el.style.setProperty('--fx-delay', delay + 'ms');
  node.append(el);
}
function fxCue(s, node, table, f, e) {
  if (!f.motion || f.eco || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const pot = table.querySelector('.pot');
  if (f.kind === 'deal') {
    const dealt = s.view?.hand?.playerIds ?? Object.keys(s.view?.lastHandSummary?.result?.stacks ?? {});
    const seats = [...table.querySelectorAll('[data-seat]')].filter((n) => dealt.includes(n.dataset.seat));
    seats.forEach((seat, i) => {
      const h = seat.querySelector('.hole-cards'),
        rect = h?.getBoundingClientRect();
      fxFlight(
        node,
        pot,
        rect?.width && rect?.height ? h : seat,
        cardRenderer.renderBack(),
        Math.max(65, f.duration * 0.72),
        i * Math.max(0, (f.duration * 0.24) / Math.max(1, seats.length - 1)),
      );
    });
  }
  if (f.kind === 'chips') {
    const seat = [...table.querySelectorAll('[data-seat]')].find((n) => n.dataset.seat === e.id);
    fxFlight(node, seat, pot, tableRenderer.chipArt(e.paid), Math.max(65, f.duration * 0.86));
  }
}
function fxHand(s) {
  const v = s.view,
    summary = v?.lastHandSummary,
    r = summary?.result;
  if (v?.hand || !r) return;
  const key = v.sessionId + ':' + summary.handNumber,
    fresh = fxLastHand !== key;
  fxLastHand = key;
  const table = $('table'),
    result = $('result');
  // Single-board High only. Split results are highlighted individually in HAND DETAILS.
  if (r.reason === 'showdown' && !r.highEvaluations && !r.boardEvaluations) {
    const boardUsed = (r.boards ?? []).map(() => new Set()),
      holeUsed = new Map();
    const cardKey = (c) => c.rank + { '♠': 's', '♥': 'h', '♦': 'd', '♣': 'c' }[c.suit];
    const award = (payouts, evs, boardIndex) => {
      for (const [id, n] of Object.entries(payouts ?? {})) {
        if (n <= 0) continue;
        const ev = evs?.[id];
        if (!ev?.cards?.length) continue;
        const h = holeUsed.get(id) ?? new Set();
        for (const c of ev.holeCards ?? ev.cards) h.add(cardKey(c));
        holeUsed.set(id, h);
        if (boardUsed[boardIndex])
          for (const c of ev.boardCards ?? ev.cards) boardUsed[boardIndex].add(cardKey(c));
      }
    };
    for (const p of r.potResults) {
      if (p.eligible?.length === 1) continue;
      if (p.boardResults?.length)
        for (const b of p.boardResults) award(b.payouts, r.boardEvaluations?.[b.boardIndex], b.boardIndex);
      else if (Object.hasOwn(p, 'highAmount')) {
        award(p.highPayouts, r.highEvaluations, 0);
        award(p.lowPayouts, r.lowEvaluations, 0);
      } else award(p.payouts, r.evaluations, 0);
    }
    for (const [i, b] of [...table.querySelectorAll('.board-line')].entries())
      for (const card of b.querySelectorAll('[data-card]'))
        if (boardUsed[i]?.has(card.dataset.card)) card.classList.add('fx-used');
    for (const seat of table.querySelectorAll('[data-seat]'))
      for (const card of seat.querySelectorAll('.hole-cards [data-card]'))
        if (holeUsed.get(seat.dataset.seat)?.has(card.dataset.card)) card.classList.add('fx-used');
  }
  if (
    fresh &&
    s.displaySettings?.animation &&
    s.displaySettings?.visualEffects &&
    !s.displaySettings?.batterySaver
  ) {
    table.querySelectorAll('.is-winner').forEach((n) => n.classList.add('fx-win-once'));
    result.querySelector('.hand-winner-banner')?.classList.add('fx-hand-once');
  }
}

function stage(s) {
  const f = s.presentation,
    node = $('presentation-stage'),
    table = $('table'),
    early = !!f && f.kind !== 'result';
  document.documentElement.dataset.eco = String(!!s.displaySettings?.batterySaver);
  document.documentElement.dataset.effects = String(!!s.displaySettings?.visualEffects);
  document.documentElement.dataset.motion = String(!!s.displaySettings?.animation);
  node.hidden = !early;
  table.inert = early;
  table.toggleAttribute('aria-hidden', early);
  for (const id of ['result', 'final', 'history', 'progress']) $(id).hidden = early;
  if (!early) {
    stageBaseKey = null;
    node.innerHTML = '';
    return false;
  }
  const key = s.view?.sessionId + ':' + (s.view?.currentHandNumber ?? s.view?.lastHandSummary?.handNumber);
  if (stageBaseKey !== key) {
    stageBaseKey = key;
    if (lastRenderedView && !lastRenderedView.hand) {
      const base = {
        ...lastRenderedView,
        lastHandSummary: null,
        currentHandNumber: lastRenderedView.completedHands + 1,
        currentBlinds: lastRenderedView.nextBlinds,
        phase: 'READY',
      };
      table.innerHTML = tableRenderer.renderTable(base);
    }
    const status = table.querySelector('.table-status');
    if (status) status.textContent = 'PRESENTING…';
  }
  const e = f.event;
  const cueView =
    s.view?.identityMode === 'mask'
      ? { ...s.view, roster: s.view.roster.map((r) => ({ id: r.id, displayName: r.label, label: r.label })) }
      : s.view;
  node.className = `presentation-stage cue-${f.kind}${e.riverWait ? ' river-wait' : ''}${f.motion ? ' cue-motion' : ''}${f.effects ? ' cue-effects' : ''}${f.eco ? ' cue-eco' : ''}${f.kind === 'chips' && e.allIn ? ' cue-allin-action' : ''}`;
  node.style.setProperty('--cue-ms', f.duration + 'ms');
  node.style.setProperty('--cue-steps', String(Math.max(1, Math.round((f.duration * f.fps) / 1000))));
  let content =
    f.kind === 'allin'
      ? `<strong>${cardRenderer.esc(e.label)}</strong><div class="allin-hands">${Object.entries(e.hands)
          .map(
            ([id, cards]) =>
              `<div><small>${cardRenderer.esc(tableRenderer.playerName(cueView, id))}</small><div class="cue-cards">${cards.map((c) => cardRenderer.renderCard(c)).join('')}</div>${equityLabel(e, id)}</div>`,
          )
          .join(
            '',
          )}</div><div class="allin-boards">${e.boards.map((b, i) => `<div class="cue-board"><small>${e.boards.length > 1 ? 'BOARD ' + (i ? 'B' : 'A') : 'BOARD'}</small><div class="cue-cards">${Array.from({ length: 5 }, (_, j) => (b[j] ? cardRenderer.renderCard(b[j]) : cardRenderer.renderBack())).join('')}</div></div>`).join('')}</div>`
      : f.kind === 'deal'
        ? `<strong>DEALING · ${e.count} CARDS</strong><div class="cue-cards">${Array.from({ length: e.count }, () => cardRenderer.renderBack()).join('')}</div>`
        : f.kind === 'chips'
          ? `<strong>${cardRenderer.esc(tableRenderer.playerName(cueView, e.id))} · ${cardRenderer.esc(e.allIn ? 'ALL-IN' : String(e.action).toUpperCase())}</strong><div class="cue-chip">${(0, tableRenderer.chipArt)(e.paid)}<span>${tableRenderer.chips(e.paid)}</span></div>`
          : `<strong>${cardRenderer.esc(e.street.toUpperCase())}</strong>${e.cardsByBoard.map((b, i) => `<div class="cue-board">${e.cardsByBoard.length > 1 ? `<small>BOARD ${i ? 'B' : 'A'}</small>` : ''}<div class="cue-cards">${b.map((c) => cardRenderer.renderCard(c)).join('')}</div></div>`).join('')}`;
  node.innerHTML = `<div class="cue-panel">${content}${e.equity ? `<small class="equity-caption">PUBLIC EQUITY · 期待ポット獲得率${e.equity.exact ? ' / EXACT' : ' / ≈ APPROX.（0%・100%も未確定）'}</small>` : e.equityPending ? '<small class="equity-caption">PUBLIC EQUITY · 計算中</small>' : e.equityUnavailable ? '<small class="equity-caption">PUBLIC EQUITY · 表示不可</small>' : ''}<small>公開イベントを順番に表示中</small></div>`;
  fxCue(s, node, table, f, e);
  if (f.kind === 'chips' && f.motion && !f.eco) {
    const from = [...table.querySelectorAll('[data-seat]')].find((n) => n.dataset.seat === e.id),
      chip = node.querySelector('.cue-chip');
    if (from && chip) {
      const a = from.getBoundingClientRect(),
        b = chip.getBoundingClientRect();
      node.style.setProperty('--cue-x', Math.round(a.x + a.width / 2 - b.x - b.width / 2) + 'px');
      node.style.setProperty('--cue-y', Math.round(a.y + a.height / 2 - b.y - b.height / 2) + 'px');
    }
  }
  $('actions').innerHTML = '<span class="waiting">PRESENTING…</span>';
  $('pause').disabled = s.paused || !!s.error;
  $('new').disabled = menu.repo.conflict || !!menu.pending || menu.exitRequested;
  $('new').textContent = menu.exitRequested ? 'EXIT REQUESTED' : 'SAVE & EXIT';
  $('speed').value = s.speed;
  $('foldfast').checked = s.fastAfterFold;
  $('effective').textContent = s.effectiveSpeed + (s.displaySettings?.batterySaver ? ' · ECO' : '');
  return true;
}
function render(s) {
  stopHold();
  guard.begin(s.interactionToken);
  snap = s;
  bet.sync(s.view);
  discard.sync(s);
  const v = s.view;
  menu.onRender(s);
  if (
    $('hand-details-dialog').open &&
    (!v ||
      v.hand ||
      s.presentation ||
      s.blocked.length ||
      menu.screen !== 'live' ||
      handDetailsKey(v) !== $('hand-details-dialog').dataset.key)
  )
    closeHandDetails(false);
  try {
    audio.observe(s, menu.screen);
  } catch {}
  $('table-guide').disabled = $('table-settings').disabled = !menu.canOpenLive();
  $('notice').textContent = s.error
    ? 'ERROR: ' + s.error
    : s.notice
      ? '操作を確認してください: ' + s.notice
      : '';
  if (!v) {
    lastRenderedView = null;
    stage(s);
    return;
  }
  if (stage(s)) return;
  lastRenderedView = v;
  $('table').innerHTML = tableRenderer.renderTable(v, { discardSelectable: !!discard.model });
  for (const node of $('table').querySelectorAll('[data-discard-index]')) guard.bind(node);
  $('result').innerHTML = resultRenderer.renderHandResult(v);
  $('actions').innerHTML =
    menu.pending && v.canSave
      ? '<span class="waiting">保存成功後に進行できます。</span>'
      : basicActions.renderActions(s);
  for (const node of $('actions').querySelectorAll('button[data-act],#raise-amount,#mobile-bet-slider'))
    guard.bind(node);
  updateDiscard();
  $('pause').disabled = s.paused || !!s.error;
  $('new').disabled = menu.repo.conflict || !!menu.pending || menu.exitRequested;
  $('new').textContent = menu.exitRequested
    ? 'EXIT REQUESTED'
    : v.phase === 'SESSION_END'
      ? 'HOME'
      : 'SAVE & EXIT';
  $('speed').value = s.speed;
  $('foldfast').checked = s.fastAfterFold;
  $('effective').textContent = s.effectiveSpeed + (s.displaySettings?.batterySaver ? ' · ECO' : '');
  $('result').inert = !!s.presentation;
  $('progress').textContent =
    v.mode === 'FREE_PLAY' ? sessionDisplay.freePlayProgress(v) : sessionDisplay.tournamentProgress(v);
  const a = $('raise-amount');
  if (a) {
    a.value = bet.draft;
    updateAmount();
  }
  const last = s.events.filter((e) => ['action', 'discard_completed'].includes(e.event.type)).slice(-5);
  $('history').textContent = last
    .map(
      ({ event: e }) =>
        `${tableRenderer.playerName(v, e.id)} ${e.type === 'discard_completed' ? 'DISCARD ' + e.count : (e.lastAction ?? e.action)}${e.paid ? ' ' + tableRenderer.chips(e.paid) : ''}`,
    )
    .join('  ·  ');
  $('final').innerHTML = s.result
    ? `<strong>${cardRenderer.esc(modGameBalance.outcomeLabel(s.result.outcome.status))}${s.result.mode !== 'FREE_PLAY' && s.result.outcome.rank != null ? ' · ' + cardRenderer.esc(s.result.outcome.rank) : ''}</strong> · ${s.result.mode === 'FREE_PLAY' ? cardRenderer.esc(sessionDisplay.freePlayLabel(s.result)) + ' · ' : ''}${s.result.completedHands} HANDS · NET ${tableRenderer.chips(s.result.playerStats.netChips)} · ${s.result.seats.map((p) => `${cardRenderer.esc(tableRenderer.playerName(v, p.id))}: ${tableRenderer.chips(p.stack)}${p.rank != null ? ' (#' + p.rank + ')' : ''}`).join(' / ')}`
    : '';
  $('live').classList.toggle('settled', !v.hand && !!v.lastHandSummary);
  fxHand(s);
}
function updateDiscard() {
  const m = discard.model;
  if (!m) return;
  const picked = discard.indices;
  for (const node of $('table').querySelectorAll('[data-discard-index]'))
    node.setAttribute('aria-pressed', String(picked.includes(Number(node.dataset.discardIndex))));
  const count = $('discard-count'),
    btn = $('actions').querySelector('[data-act="discard"]');
  if (count) count.textContent = `${picked.length} / ${m.count}`;
  if (btn) btn.disabled = !discard.ready;
}
function updateAmount() {
  const a = $('raise-amount'),
    btn = $('actions').querySelector('[data-act="raise_to"]');
  if (!a || !btn) return;
  const m = bet.model,
    st = bet.state;
  btn.disabled = !st.valid;
  a.setAttribute('aria-invalid', String(!st.valid));
  btn.textContent = m.verb + (st.valid ? ' ' + tableRenderer.chips(st.target) : '');
  $('bet-additional').textContent = st.valid
    ? `PAY ${tableRenderer.chips(st.additional)} · ${st.bb.toFixed(2)} BB`
    : '金額を確認';
  for (const p of $('actions').querySelectorAll('[data-target]'))
    p.setAttribute('aria-pressed', String(st.valid && Number(p.dataset.target) === st.target));
  const slider = $('mobile-bet-slider');
  if (slider && st.valid) slider.value = String(st.target);
  if (slider) slider.setAttribute('aria-valuetext', st.valid ? String(st.target) : '金額を確認');
}
function applyDraft() {
  const a = $('raise-amount');
  if (a) {
    a.value = bet.draft;
    updateAmount();
  }
}
function nudge(dir, node, lease) {
  if (
    !lease ||
    guard.current(node) !== lease ||
    !canRun() ||
    snap?.paused ||
    snap?.blocked.length ||
    !$('raise-amount')
  )
    return false;
  bet.adjust(dir);
  applyDraft();
  return true;
}
function syncBlock() {
  c.setBlocked('portrait', narrow());
  c.setBlocked('hidden', document.hidden);
}
$('pause').addEventListener('click', () => c.pause());
const actions = $('actions');
function handDetailsKey(v) {
  return v?.sessionId + ':' + v?.lastHandSummary?.handNumber;
}
function closeHandDetails(focus = true) {
  const d = $('hand-details-dialog');
  if (!d.open) return;
  d.close();
  if (focus) actions.querySelector('[data-act="hand-details"]')?.focus({ preventScroll: true });
}
function openHandDetails() {
  const v = snap?.view,
    d = $('hand-details-dialog');
  if (
    !v ||
    v.hand ||
    !v.lastHandSummary?.result ||
    snap.presentation ||
    snap.blocked.length ||
    menu.screen !== 'live' ||
    d.open
  )
    return;
  const html = resultRenderer.renderHandDetails(v);
  if (!html) return;
  $('hand-details-body').innerHTML = html;
  d.dataset.key = handDetailsKey(v);
  try {
    d.showModal();
    d.querySelector('.hd-content').scrollTop = 0;
    $('hand-details-close').focus({ preventScroll: true });
  } catch {}
}
$('hand-details-close').addEventListener('click', () => closeHandDetails());
$('hand-details-back').addEventListener('click', () => closeHandDetails());
$('hand-details-dialog').addEventListener('cancel', (e) => {
  e.preventDefault();
  closeHandDetails();
});
$('hand-details-body').addEventListener('click', (e) => {
  const b = e.target.closest('[data-hd-tab]');
  if (!b) return;
  for (const t of $('hand-details-body').querySelectorAll('[data-hd-tab]'))
    t.setAttribute('aria-pressed', String(t === b));
  for (const g of $('hand-details-body').querySelectorAll('[data-hd-group]'))
    g.dataset.hdActive = String(g.dataset.hdGroup === b.dataset.hdTab);
  $('hand-details-body').querySelector('.hd-content').scrollTop = 0;
});
// Mobile bet selection: draft-only until the existing guarded raise_to action.
function closeBetDialog(restore = true) {
  const d = $('mobile-bet-dialog');
  if (!d?.open) return;
  stopHold();
  guard.cancelPress();
  if (restore && d.dataset.previous !== undefined) {
    bet.input(d.dataset.previous);
    applyDraft();
  }
  d.close();
  const b = actions.querySelector('[data-act="open-bet"]');
  if (b) {
    b.setAttribute('aria-expanded', 'false');
    if (restore) b.focus({ preventScroll: true });
  }
}
actions.addEventListener(
  'cancel',
  (e) => {
    if (e.target.id === 'mobile-bet-dialog') {
      e.preventDefault();
      closeBetDialog();
    }
  },
  true,
);

$('variant').innerHTML = gameVariantConfig.VARIANT_IDS.map(
  (id) => `<option value="${id}">${cardRenderer.esc(gameVariantConfig.getVariant(id).name)}</option>`,
).join('');
$('table').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-discard-index]');
  if (!b || !canRun() || snap?.paused || snap?.blocked.length) return;
  const lease = guard.click(b, e.detail > 0);
  if (lease && discard.toggle(Number(b.dataset.discardIndex), lease.context)) updateDiscard();
});
// Capture the press before the delegated click; a rerender between them cancels it.
document.addEventListener(
  'pointerdown',
  (e) => guard.press(e.target.closest('#actions button[data-act],#table button[data-discard-index]')),
  true,
);
window.addEventListener('pointercancel', () => guard.cancelPress());
actions.addEventListener('input', (e) => {
  if (e.target.id === 'raise-amount' && guard.current(e.target)) {
    bet.input(e.target.value);
    updateAmount();
  } else if (
    e.target.id === 'mobile-bet-slider' &&
    guard.current(e.target) &&
    $('mobile-bet-dialog')?.open &&
    canRun() &&
    !snap?.paused &&
    !snap?.blocked.length
  ) {
    bet.input(e.target.value);
    applyDraft();
  }
});
actions.addEventListener('keydown', (e) => {
  if (e.target.id === 'raise-amount' && e.key === 'Enter') {
    e.preventDefault();
    e.target.blur();
  }
});
actions.addEventListener(
  'wheel',
  (e) => {
    if (e.target.id === 'raise-amount' && document.activeElement === e.target && e.deltaY) {
      e.preventDefault();
      nudge(e.deltaY < 0 ? 1 : -1, e.target, guard.current(e.target));
    }
  },
  { passive: false },
);
actions.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button.nudge');
  const lease = b && guard.current(b);
  if (!b || !lease || b.disabled || e.button !== 0) return;
  e.preventDefault();
  stopHold();
  pointer = e.pointerId;
  try {
    b.setPointerCapture(e.pointerId);
  } catch {}
  hold.start(() => nudge(b.dataset.act === 'plus' ? 1 : -1, b, lease));
});
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
  window.addEventListener(ev, (e) => {
    if (e.pointerId === pointer) stopHold();
  });
window.addEventListener('blur', () => {
  stopHold();
  guard.cancelPress();
});
actions.addEventListener('focusout', stopHold);
actions.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b || b.disabled) return;
  const lease = guard.click(b, e.detail > 0);
  if (!lease) return;
  const act = b.dataset.act,
    t = lease.context;
  if (act === 'hand-details') {
    openHandDetails();
    return;
  }
  if ($('hand-details-dialog').open) return;
  if (act === 'open-bet') {
    const d = $('mobile-bet-dialog');
    if (!d || d.open || !bet.model || !canRun() || snap?.paused || snap?.blocked.length) return;
    d.dataset.previous = bet.draft;
    stopHold();
    try {
      d.showModal();
      b.setAttribute('aria-expanded', 'true');
      d.querySelector('[data-act="cancel-bet"]').focus({ preventScroll: true });
    } catch {}
    return;
  }
  if (act === 'cancel-bet') {
    closeBetDialog();
    return;
  }
  if (act === 'raise_to' && $('mobile-bet-dialog') && !$('mobile-bet-dialog').open) return;
  if (act === 'resume') {
    c.dispatch(t, { type: 'resume' });
    return;
  }
  if (act === 'next') {
    if (e.detail <= 1 && !menu.pending && !menu.repo.conflict) c.dispatch(t, { type: 'next' });
    return;
  }
  if (act === 'result') {
    if (
      !menu.pending &&
      !menu.repo.conflict &&
      c.snapshot.view?.phase === 'SESSION_END' &&
      !c.snapshot.presentation
    )
      menu.showResult(true);
    return;
  }
  if (act === 'new') {
    if (!menu.pending && !menu.repo.conflict) menu.finishExit();
    return;
  }
  if (act === 'minus' || act === 'plus') {
    if (e.detail === 0) nudge(act === 'plus' ? 1 : -1, b, lease);
    return;
  }
  if (b.hasAttribute('data-target')) {
    bet.select(act);
    applyDraft();
    return;
  }
  if (e.detail > 1) return;
  stopHold();
  const action =
    act === 'discard'
      ? discard.action(t)
      : act === 'raise_to'
        ? bet.action()
        : ['fold', 'check', 'call'].includes(act)
          ? { type: act }
          : null;
  if (action) {
    if (act === 'raise_to') closeBetDialog(false);
    b.disabled = true;
    const r = c.dispatch(t, { type: 'player', action });
    if (!r.ok) render(c.snapshot);
  }
});
window.addEventListener('resize', () => {
  stopHold();
  syncBlock();
});
document.addEventListener('visibilitychange', () => {
  stopHold();
  syncBlock();
});

// STEP 8A-3: mobile toolbar adapter. No game-engine or save-schema changes.
const mobileMedia = matchMedia('(orientation:landscape) and (max-width:1000px) and (max-height:540px)');
const mobileDialog = $('mobile-game-menu');
let mobileMenuState = null;
function refreshMobileMenu() {
  const s = c.snapshot;
  $('mobile-menu-open').disabled =
    menu.screen !== 'live' ||
    !s.view ||
    !!s.presentation ||
    !!s.busy ||
    !!menu.exitRequested ||
    !!s.blocked.length;
  if (!mobileMenuState) return;
  $('mobile-menu-speed').value = s.speed;
  $('mobile-menu-foldfast').checked = s.fastAfterFold;
  $('mobile-menu-guide').disabled = $('table-guide').disabled;
  $('mobile-menu-settings').disabled = $('mobile-menu-sound').disabled = $('table-settings').disabled;
  $('mobile-menu-exit').disabled = $('new').disabled;
  $('mobile-menu-exit').textContent = $('new').textContent;
  $('mobile-menu-resume').textContent = mobileMenuState.running ? 'RESUME GAME' : 'BACK TO TABLE';
}
function closeMobileMenu(resume = true) {
  const state = mobileMenuState;
  if (!state) return null;
  mobileMenuState = null;
  $('mobile-menu-open').setAttribute('aria-expanded', 'false');
  if (mobileDialog.open) mobileDialog.close();
  c.setBlocked('mobile-menu', false);
  if (
    resume &&
    state.running &&
    state.sessionId === c.snapshot.view?.sessionId &&
    menu.screen === 'live' &&
    !c.snapshot.blocked.length &&
    !c.snapshot.error &&
    !menu.pending &&
    !menu.repo.conflict &&
    !menu.exitRequested &&
    c.snapshot.view?.phase !== 'SESSION_END'
  )
    c.resume();
  refreshMobileMenu();
  return state;
}
$('mobile-menu-open').onclick = () => {
  if (!mobileMedia.matches || mobileMenuState || $('mobile-menu-open').disabled) return;
  const s = c.snapshot;
  mobileMenuState = { running: !s.paused, sessionId: s.view.sessionId };
  stopHold();
  guard.cancelPress();
  c.setBlocked('mobile-menu', true);
  refreshMobileMenu();
  $('mobile-menu-open').setAttribute('aria-expanded', 'true');
  try {
    mobileDialog.showModal();
    $('mobile-menu-close').focus();
  } catch (e) {
    closeMobileMenu();
  }
};
$('mobile-menu-close').onclick = () => closeMobileMenu();
$('mobile-menu-resume').onclick = () => closeMobileMenu();
mobileDialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  closeMobileMenu();
});
mobileDialog.addEventListener('close', () => {
  if (!mobileDialog.open && mobileMenuState) closeMobileMenu();
});
$('mobile-menu-speed').onchange = (e) => {
  $('speed').value = e.target.value;
  $('speed').dispatchEvent(new Event('change', { bubbles: true }));
  refreshMobileMenu();
};
$('mobile-menu-foldfast').onchange = (e) => {
  $('foldfast').checked = e.target.checked;
  $('foldfast').dispatchEvent(new Event('change', { bubbles: true }));
  refreshMobileMenu();
};
function mobileNavigate(id, sound = false) {
  if (!mobileMenuState || $(id).disabled) return;
  const state = closeMobileMenu(false);
  $(id).click();
  // Transfer the original running/paused state to the existing page navigation.
  if (menu.screen === 'guide' || menu.screen === 'settings') {
    if (menu.pageResume && menu.pageResume.sessionId === state.sessionId)
      menu.pageResume.running = state.running;
    if (sound && menu.screen === 'settings') {
      selectMobileSetting('sound');
      if (!mobileMedia.matches) $('sound-controls').scrollIntoView({ block: 'start' });
    }
  } else if (
    id !== 'new' &&
    state.running &&
    !c.snapshot.blocked.length &&
    menu.screen === 'live' &&
    !menu.pending &&
    !menu.repo.conflict &&
    !c.snapshot.error
  )
    c.resume();
}
$('mobile-menu-guide').onclick = () => mobileNavigate('table-guide');
$('mobile-menu-settings').onclick = () => mobileNavigate('table-settings');
$('mobile-menu-sound').onclick = () => mobileNavigate('table-settings', true);
$('mobile-menu-exit').onclick = () => mobileNavigate('new');
mobileMedia.addEventListener('change', () => {
  closeBetDialog();
  if (!mobileMedia.matches) closeMobileMenu();
  if (menu.screen === 'live') render(c.snapshot);
  refreshMobileMenu();
});
// Original render is synchronous; observe original toolbar state after it settles.
const mobileObserver = new MutationObserver(() => {
  if (mobileMenuState && menu.screen !== 'live') closeMobileMenu(false);
  refreshMobileMenu();
});
for (const id of ['table-guide', 'table-settings', 'new', 'toolbar', 'pause'])
  mobileObserver.observe($(id), {
    attributes: true,
    attributeFilter: ['disabled', 'hidden'],
    childList: id === 'new',
  });
refreshMobileMenu();

syncBlock();
menu.init();
audio.bind();
// STEP 8A-5: responsive page navigation; existing screen and storage controllers retained.
function selectMobileSetting(key) {
  const panel = document.querySelector(`#settings [data-setting-panel="${key}"]`);
  if (!panel) return;
  for (const el of document.querySelectorAll('#settings [data-setting-panel]'))
    el.classList.toggle('mobile-setting-active', el === panel);
  for (const el of document.querySelectorAll('#mobile-settings-nav button'))
    el.setAttribute('aria-pressed', String(el.dataset.mobileSetting === key));
  document.querySelector('.mobile-settings-content').scrollTop = 0;
}
$('mobile-settings-nav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mobile-setting]');
  if (b) selectMobileSetting(b.dataset.mobileSetting);
});
let lastPage = menu.screen;
const pageObserver = new MutationObserver(() => {
  if (lastPage === menu.screen) return;
  lastPage = menu.screen;
  const el = $(lastPage);
  if (el) el.scrollTop = 0;
  for (const id of [
    'records-body',
    'guide-body',
    'players-body',
    'achievements-body',
    'session-history-body',
    'last-result-body',
    'history-result-body',
  ])
    $(id).scrollTop = 0;
});
for (const id of [
  'home',
  'setup',
  'settings',
  'records',
  'guide',
  'players',
  'achievements',
  'session-history',
  'last-result',
  'history-result',
  'live',
  'replace-confirm',
])
  pageObserver.observe($(id), { attributes: true, attributeFilter: ['hidden'] });
const rotateGate = $('mobile-rotate-gate');
function refreshRotateGate() {
  const portrait = narrow();
  document.documentElement.classList.toggle('mobile-portrait', portrait);
  const gateNeeded = portrait && !menu.quickGuide.isOpen;
  if (gateNeeded && !rotateGate.open) {
    try {
      rotateGate.showModal();
    } catch {
      rotateGate.setAttribute('open', '');
    }
  } else if (!gateNeeded && rotateGate.open) {
    try {
      rotateGate.close();
    } catch {
      rotateGate.removeAttribute('open');
    }
  }
}
rotateGate.addEventListener('cancel', (e) => e.preventDefault());
window.addEventListener('resize', refreshRotateGate);
window.addEventListener('quick-guide-closed', refreshRotateGate);
function refreshVisibleHeight() {
  const v = window.visualViewport;
  document.documentElement.style.setProperty(
    '--ccc-visible-height',
    Math.round(v?.height ?? innerHeight) + 'px',
  );
}
window.visualViewport?.addEventListener('resize', refreshVisibleHeight);
window.addEventListener('resize', refreshVisibleHeight);
refreshVisibleHeight();
refreshRotateGate();
