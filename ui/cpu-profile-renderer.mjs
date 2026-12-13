import * as C from '../cpu/cpu-character-catalog.mjs';
import { VARIANT_IDS, getVariant } from '../engine/game-variant-config.mjs';
import { esc } from './card-renderer.mjs';

const names = ['NLH', 'Pineapple', 'Irish', 'PLO4', 'PLO5', 'Big O', 'Courchevel', 'PLO4 DBBP', 'PLO5 DBBP'];
const portrait = (c, kind = 'profiles') =>
  `<span class="cpu-art art-${kind}-${c.id}" role="img" aria-label="${esc(c.name)} portrait"></span>`;
const style = (c) => `--cpu-accent:${c.color};--cpu-bg:${c.background}`;
const fmt = (n) => n.toFixed(1);
const tendency = (c) => `${c.participation.toUpperCase()} / ${c.aggression.toUpperCase()}`;
function list() {
  return (
    '<div class="cpu-catalog">' +
    C.CHARACTERS.map(
      (c) =>
        `<button class="cpu-tile" data-profile-id="${c.id}" style="${style(c)}">${portrait(c)}<strong>${c.name}</strong><small>${tendency(c)}</small></button>`,
    ).join('') +
    '<button id="your-profile" class="your-tile">YOUR PROFILE / PLAYER RECORDS</button></div>'
  );
}
function radar(c) {
  const xy = (i, v) => [
      220 + ((112 * v) / 100) * Math.cos(((i * 40 - 90) * Math.PI) / 180),
      160 + ((112 * v) / 100) * Math.sin(((i * 40 - 90) * Math.PI) / 180),
    ],
    poly = (v) => VARIANT_IDS.map((_, i) => xy(i, v).join(',')).join(' ');
  let b = [20, 40, 60, 80, 100]
    .map((v) => `<polygon points="${poly(v)}" fill="none" stroke="#ffffff" stroke-opacity=".25"/>`)
    .join('');
  b += `<polygon points="${poly(50)}" fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-dasharray="4 4"/>`;
  VARIANT_IDS.forEach((id, i) => {
    const [x, y] = xy(i, 100),
      [lx, ly] = xy(i, 135);
    b += `<line x1="220" y1="160" x2="${x}" y2="${y}" stroke="#ffffff" stroke-opacity=".25"/><text x="${lx}" y="${ly}" text-anchor="middle" fill="#ffffff" font-size="14">${names[i]}</text>`;
  });
  b += `<polygon points="${VARIANT_IDS.map((id, i) => xy(i, c.scores[id]).join(',')).join(' ')}" fill="${c.color}" fill-opacity=".42" stroke="#fff" stroke-width="2"/>`;
  VARIANT_IDS.forEach((id, i) => {
    const [x, y] = xy(i, c.scores[id]);
    b += `<circle cx="${x}" cy="${y}" r="3.5" fill="#fff"/>`;
  });
  return `<svg class="rec-chart" viewBox="0 0 440 340" role="img" aria-label="${c.name}の9種目の順位得点">${b}</svg>`;
}
function detail(c) {
  const values = Object.values(c.scores),
    best = Math.max(...values),
    worst = Math.min(...values),
    extreme = (v) =>
      VARIANT_IDS.filter((id) => c.scores[id] === v)
        .map((id) => getVariant(id).name)
        .join(' / ');
  return `<article class="cpu-detail cpu-profile-layout" style="${style(c)}"><header class="cpu-profile-header">${portrait(c)}<div class="cpu-profile-identity"><h2>${esc(c.name)}</h2><p class="cpu-profile-tendency">${tendency(c)}</p><p class="cpu-profile-description">${esc(c.description)}</p></div></header><section class="rec-section cpu-profile-aptitude"><h2>GAME APTITUDE <span>暫定評価</span></h2>${radar(c)}<div class="rec-grid cpu-profile-extremes"><div><small>BEST GAME</small><b>${esc(extreme(best))}</b><strong>${fmt(best)}</strong></div><div><small>WEAKEST GAME</small><b>${esc(extreme(worst))}</b><strong>${fmt(worst)}</strong></div></div><p class="cpu-note">破線：50点の基準 ／ 第1次検証・全162大会（各種目18大会、各CPU12回出場）。CPUの強さ補正には使用しません。</p></section></article>`;
}
function opponents(roster) {
  return (
    '<div class="cpu-opponents">' +
    roster
      .map((r) => {
        const c = C.publicCharacter(r);
        return `<div class="cpu-opponent"><small>${esc(r.label)}</small>${c ? `<button data-result-profile-seat="${esc(r.id)}" style="${style(c)}">${portrait(c, 'avatars')}<span>${esc(C.publicName(r))} · ${tendency(c)} / PROFILE</span></button>` : `<span>${esc(C.publicName(r))}</span>`}</div>`;
      })
      .join('') +
    '</div>'
  );
}
export { list, detail, opponents };
