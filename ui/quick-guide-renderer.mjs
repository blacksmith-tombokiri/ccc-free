import { esc, renderCard } from './card-renderer.mjs';
const cards = (s, selected=[]) => `<div class="qg-cards">${s.split(' ').map((c,i)=>renderCard({rank:c[0],suit:c[1]},{best:selected.includes(i)})).join('')}</div>`;
const line = (label,s,selected=[]) => `<div class="qg-line"><small>${esc(label)}</small>${cards(s,selected)}</div>`;
const tile = (label,value) => `<div class="qg-tile"><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`;
const tiles = (...a) => `<div class="qg-tiles">${a.join('')}</div>`;
function visual(v) {
  switch(v.type) {
    case 'hole': return line('HOLE CARDS','A♠ K♦ Q♣ J♥ 8♠'.split(' ').slice(0,v.n).join(' '));
    case 'best': return line('HOLE','2♥ 7♣')+line('BOARD / BEST 5','A♠ K♠ Q♠ J♠ T♠',[0,1,2,3,4]);
    case 'exact': return line('HOLE 2','A♠ K♥',[0,1])+line('BOARD 3','Q♥ J♣ T♠',[0,1,2])+'<strong>STRAIGHT</strong>';
    case 'discard': return line('KEEP 2','A♠ K♥',[0,1])+line(`DISCARD ${v.n}`,v.n===1?'7♣':'7♣ 4♦');
    case 'flow': return line(v.early?'FLOP (1 + 2)':'FLOP','Q♥ J♣ T♠',v.early?[0]:[])+`<div class="qg-tiles">${line('TURN','7♠')}${line('RIVER','2♦')}</div>`;
    case 'early': return line('PRE-FLOP','Q♥',[0])+line('FLOP','Q♥ J♣ T♠',[0]);
    case 'pot': return tiles(tile('POT','300'),tile('CALL','100'),tile('MAX RAISE TO','500'));
    case 'limits': return tiles(tile('PRE-FLOP / FLOP','PL'),tile('TURN / RIVER','NL'));
    case 'bomb': return tiles(tile('ALL PLAYERS','ANTE'),tile('PRE-FLOP','NO BET'),tile('FLOP','BET'));
    case 'double': return line('BOARD A','Q♥ J♣ T♠ 3♦ 2♥')+line('BOARD B','9♠ 8♣ 7♦ 6♠ 4♥');
    case 'split': return `<strong>TOTAL POT 1,200</strong>${tiles(...v.labels.map(l=>tile(l,'600')))}`;
    case 'low': return line('BEST LOW / 5-4-3-2-A','A♠ 2♦ 3♣ 4♥ 5♠',[0,1,2,3,4]);
    case 'scoop': return tiles(tile('HIGH','WIN'),tile('LOW','WIN'))+'<strong>SCOOP / 100%</strong>';
    default: throw new RangeError('Unknown visual');
  }
}
export function renderQuickPage(p) {
  return `<div class="qg-visual">${visual(p.visual)}</div><div class="qg-copy"><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p></div>`;
}
