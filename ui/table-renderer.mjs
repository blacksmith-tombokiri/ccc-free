import * as gameVariantConfig from '../engine/game-variant-config.mjs';
import * as gameBalance from '../engine/game-balance.mjs';
import * as sessionDisplay from './session-display.mjs';
import * as cardRenderer from './card-renderer.mjs';
import * as modCpuCharacterCatalog from '../cpu/cpu-character-catalog.mjs';

export { playerName };
export { handPositions };
export { tableModel };
export { renderSeat };
export { renderTable };
export { chipArt };
function chipArt(amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0) return '';
  let rest = amount;
  const parts = [];
  for (const n of [10000, 5000, 1000, 500, 100, 25, 5, 1]) {
    const count = Math.floor(rest / n);
    if (count) {
      parts.push([n, count]);
      rest %= n;
    }
  }
  return `<span class="chip-art" aria-hidden="true" title="${parts.map(([n, c]) => `${n} × ${c}`).join(' + ')}">${parts
    .slice(0, 3)
    .map(([n]) => `<span class="chip" data-denom="${n}"></span>`)
    .join('')}</span>`;
}

const chips = (n) => (Number.isSafeInteger(n) ? n.toLocaleString('en-US') : '–');
export { chips };
function playerName(view, id) {
  if (id === 'player') return 'YOU';
  const r = view.roster.find((p) => p.id === id);
  return modCpuCharacterCatalog.publicName(r) || id;
}
const classes = [
  'seat-you',
  'seat-left-bottom',
  'seat-left-top',
  'seat-top',
  'seat-right-top',
  'seat-right-bottom',
];
// Positions belong to the dealt seats, not current stack or fold status.
function handPositions(ids, source) {
  const labels = Object.fromEntries(ids.map((id) => [id, []]));
  if (!source || !ids.includes(source.buttonId)) return labels;
  const add = (id, label) => {
    if (Object.hasOwn(labels, id)) labels[id].push(label);
  };
  add(source.buttonId, 'BTN');
  add(source.sbId, 'SB');
  add(source.bbId, 'BB');
  // Bomb pots have no blinds or preflop betting.
  if (!ids.includes(source.bbId)) return labels;
  const others = [];
  let i = (ids.indexOf(source.bbId) + 1) % ids.length;
  while (ids[i] !== source.buttonId) {
    if (![source.sbId, source.bbId].includes(ids[i])) others.push(ids[i]);
    i = (i + 1) % ids.length;
  }
  const names = others.length ? ['UTG', 'HJ', 'CO'].slice(-others.length) : [];
  others.forEach((id, j) => add(id, names[j]));
  return labels;
}
function tableModel(v) {
  const h = v.hand,
    s = v.lastHandSummary,
    r = !h ? s?.result : null,
    source = h || s;
  const variant = gameVariantConfig.getVariant(h?.variantId || r?.variantId || v.variantId);
  const boards = h?.boards || r?.boards || Array.from({ length: variant.boardCount }, () => []);
  const dealtIds = v.seats
    .filter((p) => (h ? h.playerIds.includes(p.id) : r && Object.hasOwn(r.stacks, p.id)))
    .map((p) => p.id);
  const positions = handPositions(dealtIds, source);
  const seats = v.seats.map((p) => {
    const live = h?.players[p.id],
      dealt = !!live || !!(r && Object.hasOwn(r.stacks, p.id));
    const hole = live
      ? p.id === 'player'
        ? live.hole
        : live.hole.map(() => null)
      : r
        ? p.id === 'player'
          ? s.ownHole
          : r.reason === 'showdown'
            ? s.showdownHands[p.id] || []
            : []
        : [];
    const out = p.eliminatedAt !== null,
      status = live?.status || (out ? 'out' : r && dealt && !r.surviving.includes(p.id) ? 'folded' : '');
    const roster = v.roster.find((x) => x.id === p.id);
    return {
      id: p.id,
      index: p.index,
      name: playerName(v, p.id),
      personality: roster?.personality,
      character: modCpuCharacterCatalog.publicCharacter(roster),
      stack: live?.stack ?? r?.stacks[p.id] ?? p.stack,
      nextStack: p.stack,
      refilled: !!r && p.stack > (r.stacks[p.id] ?? p.stack),
      rank: p.rank,
      out,
      dealt,
      hole,
      status,
      acting: h?.actor === p.id,
      action: live?.lastAction || '',
      bet: live?.streetContribution ?? 0,
      payout: r?.payouts[p.id] ?? 0,
      positions: positions[p.id] ?? [],
    };
  });
  return {
    variant,
    boards,
    seats,
    pot: h?.pot ?? r?.totalPot ?? 0,
    street: h?.street ?? r?.street ?? 'READY',
    limit: h?.limit ?? variant.betting[r?.street] ?? null,
    blinds: v.currentBlinds || v.nextBlinds,
    number: v.currentHandNumber ?? s?.handNumber ?? 0,
    settled: !!r,
    result: r,
    actor: h?.actor,
    mode: v.mode,
    phase: v.phase,
    completedHands: v.completedHands,
  };
}
function renderSeat(p, selectable = false, revealed = false) {
  const state = p.out
    ? 'OUT'
    : p.status === 'folded'
      ? 'FOLD'
      : p.status === 'allin'
        ? 'ALL-IN'
        : p.acting
          ? 'ACTING'
          : '';
  const role = p.id === 'player' ? ' is-you' : '';
  const avatar =
    p.id === 'player'
      ? ''
      : `<span class="seat-avatar art-avatars-${p.character?.id || 'mask'}" role="img" aria-label="${p.character ? (0, cardRenderer.esc)(p.name) + ' portrait' : 'Anonymous player'}"></span>`;
  const personality = p.personality ? `${p.personality.participation} / ${p.personality.aggression}` : '';
  const nameMarkup = p.character
    ? `<button class="seat-profile" data-profile-seat="${p.id}" aria-label="${(0, cardRenderer.esc)(p.name)} PROFILE" style="--cpu-accent:${p.character.color}">${(0, cardRenderer.esc)(p.name)}</button>`
    : (0, cardRenderer.esc)(p.name);
  const cards = p.hole
    .map((c, i) =>
      selectable
        ? `<button type="button" class="discard-card" data-discard-index="${i}" aria-pressed="false" aria-label="捨て札選択 ${cardRenderer.esc(c.rank)} ${cardRenderer.esc(c.suit)}">${cardRenderer.renderCard(c)}</button>`
        : cardRenderer.renderCard(c, { hidden: c === null }),
    )
    .join('');
  return `<section data-seat="${cardRenderer.esc(p.id)}" class="poker-seat ${classes[p.index]}${role}${revealed ? ' sd-revealed' : ''}${p.acting ? ' is-acting' : ''}${p.status === 'folded' ? ' is-folded' : ''}${p.payout ? ' is-winner' : ''}${p.out ? ' is-out' : ''}"><div class="seat-heading">${avatar}<div class="seat-info"><div class="seat-name">${nameMarkup} ${p.positions.map((x) => (x === 'BTN' ? '<span class="dealer-marker" role="img" aria-label="BTN / DEALER" title="BTN / DEALER"></span>' : `<span class="position-badge">${x}</span>`)).join('')}</div><div class="personality">${cardRenderer.esc(personality)}</div><div class="seat-stack">${chips(p.stack)}${p.rank != null ? ` · #${p.rank}` : ''}</div></div></div><div class="hole-cards">${cards}</div><div class="seat-action">${cardRenderer.esc(state)}${p.action && p.action.toUpperCase() !== state ? ' · ' + cardRenderer.esc(p.action) : ''}${p.bet ? ' · ' + chipArt(p.bet) + chips(p.bet) : ''}${p.payout ? ' · +' + chips(p.payout) : ''}</div>${p.refilled ? `<div class="refill">REFILL → ${chips(p.nextStack)}</div>` : ''}</section>`;
}
// Shared double-board presentation; board order and card renderer stay unchanged.
function renderBoardPlate(index) {
  const letter = index === 1 ? 'B' : 'A';
  return `<span class="board-id-plate board-id-${letter.toLowerCase()}" role="img" aria-label="BOARD ${letter}">${letter}</span>`;
}
export { renderBoardPlate };
function renderBoardLine(board, index, dual) {
  const label = dual ? renderBoardPlate(index) : '<small>BOARD</small>';
  return `<div class="board-line${dual ? ' double-board-line' : ''}">${label}<div class="board-cards">${Array.from({ length: 5 }, (_, j) => cardRenderer.renderCard(board[j] ?? null)).join('')}</div></div>`;
}
function renderTable(v, { discardSelectable = false } = {}) {
  const m = tableModel(v),
    b = m.blinds,
    hero = m.seats.find((p) => p.id === 'player');
  const showdown = m.settled && m.result?.reason === 'showdown';
  const revealed = p => !!(showdown && m.result.surviving.includes(p.id) && p.hole.length && p.hole.every(Boolean));
  const seat = p => renderSeat(p, discardSelectable && p.id === 'player', revealed(p));
  const sides = [[2,1,'left'],[4,5,'right']];
  const wrapped = showdown ? sides.filter(([top,bottom]) => m.seats.some(p => (p.index===top || p.index===bottom) && revealed(p))) : [];
  const sideIndices = new Set(wrapped.flatMap(([top,bottom]) => [top,bottom]));
  const seatsHtml = wrapped.length ? m.seats.filter(p=>!sideIndices.has(p.index)).map(seat).join('') + wrapped.map(([top,bottom,label])=>`<div data-sd-side="${label}">${[top,bottom].map(i=>m.seats.find(p=>p.index===i)).filter(Boolean).map(seat).join('')}</div>`).join('') : m.seats.map(seat).join('');
  const info = b
    ? b.antePerPlayer
      ? `ANTE ${chips(b.antePerPlayer)} · BB基準 ${chips(b.bigBlind)}`
      : `${chips(b.smallBlind)} / ${chips(b.bigBlind)}`
    : '';
  const f = m.mode === 'FREE_PLAY' ? gameBalance.freePlayRules(v.freePlayLength) : null;
  const mode = f ? `TARGET ${chips(f.target)}` : sessionDisplay.tournamentProgress(v);
  return `<header class="hud"><div><small>CCC / ${cardRenderer.esc(m.mode.replace('_', ' '))}${f ? ' / ' + cardRenderer.esc(sessionDisplay.freePlayLabel(v)) : ''}</small><strong>${cardRenderer.esc(m.variant.name)}</strong></div><div class="hud-right"><span>HAND ${m.number}${m.mode === 'FREE_PLAY' ? ` / ${f.maxHands}` : ''}</span><span>${info} · ${mode}</span></div></header><div class="poker-table${m.variant.boardCount === 2 ? ' double-board' : ''}${showdown ? ' sd-layout' : ''}">${seatsHtml}<div class="table-center"><div class="pot"><small>${m.settled ? 'POT AWARDED' : 'TOTAL POT'}</small>${chipArt(m.pot)}<strong>${chips(m.pot)}</strong></div>${m.boards.map((board, i) => renderBoardLine(board, i, m.variant.boardCount === 2)).join('')}<div class="street">${cardRenderer.esc(m.street.toUpperCase())} ${v.hand?.phase === 'discard' ? '· DISCARD' : ''} ${m.limit ? '· ' + (m.limit === 'PL' ? 'POT LIMIT' : 'NO LIMIT') : ''}</div></div></div><div class="table-status">${m.settled ? 'HAND RESULT' : m.actor === 'player' ? 'YOUR TURN' : m.actor ? cardRenderer.esc(playerName(v, m.actor)) + ' TURN' : 'READY'} <span class="hd-stack"> · STACK ${chips(hero.stack)}</span>${m.settled && m.result ? `<span class="hd-quick"> · ${m.result.potResults.some((p) => p.scoopWinner) ? 'SCOOP · ' : ''}${m.result.winners.length > 1 ? 'MULTIPLE WINNERS' : (0, cardRenderer.esc)(playerName(v, m.result.winners[0])) + ' WINS'} · PAYOUT ${(0, chips)(m.result.payouts.player)} · NET ${m.result.net.player > 0 ? '+' : ''}${(0, chips)(m.result.net.player)}</span>` : ''}</div>`;
}
