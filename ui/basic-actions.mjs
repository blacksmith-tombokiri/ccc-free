import * as discardController from './discard-controller.mjs';
import * as tableRenderer from './table-renderer.mjs';
import * as cardRenderer from './card-renderer.mjs';
import * as betController from './bet-controller.mjs';

export { renderActions };

export const legalRaise = betController.legalRaise;
function renderActions(s) {
  const v = s.view;
  if (!v) return '';
  if (s.error || v.phase === 'ERROR')
    return '<p>処理異常のため停止しました。NEW GAMEでやり直してください。</p>';
  if (s.blocked.length) return '<p>画面を戻してからRESUMEを押してください。</p>';
  if (s.presentation) return '<span class="waiting">PRESENTING…</span>';
  const detail =
    !v.hand && v.lastHandSummary?.result
      ? '<button data-act="hand-details" aria-haspopup="dialog" class="hand-details-open">HAND DETAILS</button>'
      : '';
  if (s.paused) return '<button data-act="resume">RESUME / 再開</button>' + detail;
  if (v.phase === 'SESSION_END') return '<button data-act="result">RESULT ▶</button>' + detail;
  if (v.canStartNextHand)
    return `<button data-act="next">${v.phase === 'READY' ? 'START HAND' : 'NEXT HAND'} ▶</button>` + detail;
  if (v.hand?.actor !== 'player') return '<span class="waiting">CPU THINKING…</span>';
  if (v.hand.phase === 'discard') {
    const d = discardController.discardModel(v);
    return d
      ? `<div class="discard-panel"><strong>捨てるカードを${d.count}枚選択</strong><span id="discard-count" aria-live="polite">0 / ${d.count}</span><button data-act="discard" class="raise" disabled>DISCARD ${d.count}</button></div>`
      : '<p>ディスカード情報を確認できません。</p>';
  }
  const a = v.hand.legalActions,
    m = betController.betModel(v.hand);
  const mobile = matchMedia('(orientation:landscape) and (max-width:1000px) and (max-height:540px)').matches;
  return `<div class="passive">${a
    .filter((x) => ['fold', 'check', 'call'].includes(x.type))
    .map(
      (x) =>
        `<button data-act="${x.type}" class="${x.type === 'fold' ? 'fold' : ''}">${cardRenderer.esc(x.label ?? x.type.toUpperCase())}</button>`,
    )
    .join(
      '',
    )}</div>${m ? `${mobile ? `<button data-act="open-bet" class="raise mobile-bet-open" aria-haspopup="dialog" aria-expanded="false">${m.verb === 'BET' ? 'BET' : 'RAISE'} …</button><dialog id="mobile-bet-dialog" aria-labelledby="mobile-bet-heading"><div class="mobile-bet-heading"><h2 id="mobile-bet-heading">${m.verb === 'BET' ? 'BET AMOUNT' : 'RAISE AMOUNT'}</h2><button data-act="cancel-bet" aria-label="金額調整を閉じる">CANCEL</button></div>` : ''}<div class="bet-panel"><div class="presets" aria-label="ベット額プリセット">${m.presets.map((p) => `<button data-act="${p.id}" data-target="${p.target}" aria-pressed="false" ${p.enabled ? '' : 'disabled'} title="${tableRenderer.chips(p.target)} chips">${cardRenderer.esc(p.label)}</button>`).join('')}</div>${mobile ? `<div class="mobile-bet-range"><span>${tableRenderer.chips(m.range.minTarget)}</span><input id="mobile-bet-slider" type="range" min="${m.range.minTarget}" max="${m.range.maxTarget}" step="1" value="${m.range.minTarget}" aria-label="ストリート累計投入額の調整" ${m.range.minTarget === m.range.maxTarget ? 'disabled' : ''}><span>${tableRenderer.chips(m.range.maxTarget)}</span></div>` : ''}<div class="aggressive"><button class="nudge" data-act="minus" aria-label="0.1BB減らす">−</button><label class="amount"><small>TO</small><input id="raise-amount" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-label="ストリート累計投入額" value="${m.range.minTarget}"></label><button class="nudge" data-act="plus" aria-label="0.1BB増やす">+</button><button class="raise" data-act="raise_to">${m.verb}</button></div><div class="bet-meta"><span class="range-hint">${cardRenderer.esc(m.limit)} ${tableRenderer.chips(m.range.minTarget)}–${tableRenderer.chips(m.range.maxTarget)}</span><span id="bet-additional" aria-live="polite"></span></div></div>${mobile ? '</dialog>' : ''}` : ''}`;
}
