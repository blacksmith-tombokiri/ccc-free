export { renderCard };
export { bestFiveHtml };
// Adapted from HEIGHTEN v1.4.9 lines 6040–6045, 6060–6066.
// Explicit back/empty distinction: null in a hole array is hidden, not undealt.
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export { esc };
const suits = { '♠': 'spade', '♥': 'heart', '♦': 'diamond', '♣': 'club' };
function renderCard(card, { hidden = false, mini = false, best = false } = {}) {
  const extra = (mini ? ' card-best-mini' : '') + (best ? ' card-best' : '');
  if (hidden)
    return `<span class="card card-back${extra}" data-card="back" role="img" aria-label="Hidden card"><span class="card-fallback">◆</span></span>`;
  if (card == null)
    return `<span class="card card-empty${extra}" data-card="empty" aria-hidden="true"></span>`;
  if (!/^[2-9TJQKA]$/.test(card.rank) || !Object.hasOwn(suits, card.suit)) throw Error('Invalid public card');
  const rank = card.rank === 'T' ? '10' : card.rank;
  return `<span class="card card-suit-${suits[card.suit]}${/[♥♦]/.test(card.suit) ? ' card-red' : ''}${extra}" data-card="${card.rank}${{ '♠': 's', '♥': 'h', '♦': 'd', '♣': 'c' }[card.suit]}" role="img" aria-label="${rank} ${suits[card.suit]}"><span class="card-fallback">${rank}${card.suit}</span></span>`;
}
const renderBack = () => renderCard(null, { hidden: true });
export { renderBack };
function bestFiveHtml(ev) {
  if (!ev?.cards?.length) return '';
  const group = (label, cards) =>
    `<div class="best-group"><small>${label}</small><div class="card-row">${cards.map((c) => renderCard(c, { mini: true, best: true })).join('')}</div></div>`;
  return `<div class="best-five">${ev.holeCards?.length === 2 && ev.boardCards?.length === 3 ? group('HOLE 2', ev.holeCards) + group('BOARD 3', ev.boardCards) : group('BEST 5', ev.cards)}</div>`;
}
