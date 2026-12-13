import * as cardRenderer from './card-renderer.mjs';
import * as tableRenderer from './table-renderer.mjs';

export { renderHandResult };

function winners(v, payouts, evs = {}) {
  return Object.entries(payouts ?? {})
    .filter(([, n]) => n > 0)
    .map(
      ([id, n]) =>
        `<div class="award-row" data-winner="${cardRenderer.esc(id)}" data-payout="${n}"><div><strong>${cardRenderer.esc(tableRenderer.playerName(v, id))}</strong> ${cardRenderer.esc(evs[id]?.label ?? '')}</div><b>+${tableRenderer.chips(n)}</b></div>${cardRenderer.bestFiveHtml(evs[id])}`,
    )
    .join('');
}
function renderHandResult(v) {
  const r = v.lastHandSummary?.result;
  if (v.hand || !r) return '';
  const net = r.net.player;
  const scoopLine =
    r.reason === 'showdown'
      ? r.potResults
          .filter((p) => p.scoopWinner)
          .map(
            (p) =>
              `<span class="fx-scoop-label">SCOOP · ${cardRenderer.esc(p.name)} · ${cardRenderer.esc(tableRenderer.playerName(v, p.scoopWinner))}</span>`,
          )
          .join('')
      : '';
  return `<section class="hand-winner-banner"><div class="winner-kicker">${r.reason === 'fold' ? 'UNCONTESTED' : 'SHOWDOWN'} · POT ${tableRenderer.chips(r.totalPot)}</div><h2>${r.winners.length > 1 ? 'MULTIPLE WINNERS' : cardRenderer.esc(tableRenderer.playerName(v, r.winners[0])) + ' WINS'}</h2><p>YOUR PAYOUT ${tableRenderer.chips(r.payouts.player)} · NET ${net > 0 ? '+' : ''}${tableRenderer.chips(net)}</p>${scoopLine ? `<div class="fx-scoop-list">${scoopLine}</div>` : ''}</section>`;
}
export { renderHandDetails };
// Display explanation only: winner identity comes exclusively from the engine.
function sdReason(winner, loser, low=false) {
    if (!winner || !loser) return low && winner && !loser ? 'No Qualifying Low' : 'Evaluation unavailable';
    const a=winner.score,b=loser.score;
    if(!Array.isArray(a)||!Array.isArray(b))return `${winner.label} beats ${loser.label}`;
    const i=a.findIndex((n,j)=>n!==b[j]);
    if(i<0 && a.length===b.length)return 'Identical Hand / Split Pot';
    if(low)return `Better Low (${winner.label} vs ${loser.label})`;
    if(i===0)return `${winner.label} beats ${loser.label}`;
    const category=winner.category ?? a[0];
    if(category===4)return 'Higher Straight';
    if(category===8)return 'Higher Straight Flush';
    if(category===5)return 'Higher Flush';
    if(category===6)return i===1?'Higher Three of a Kind in Full House':'Higher Pair in Full House';
    if(category===7)return i===1?'Higher Four of a Kind':'Higher Kicker';
    if(category===3)return i===1?'Higher Three of a Kind':'Higher Kicker';
    if(category===2)return i<=2?'Higher Two Pair':'Higher Kicker';
    if(category===1)return i===1?'Higher Pair':'Higher Kicker';
    return i===1?'Higher Card':'Higher Kicker';
}
function renderHandDetails(v) {
    const summary=v.lastHandSummary,r=summary?.result;
    if(v.hand||!r)return '';
    const esc=cardRenderer.esc, chips=tableRenderer.chips, best=cardRenderer.bestFiveHtml;
    const name=id=>esc(tableRenderer.playerName(v,id));
    const cards=cs=>(cs??[]).map(c=>cardRenderer.renderCard(c,{mini:true})).join('');
    const show=r.reason==='showdown';
    const groups=show&&r.boardEvaluations?r.boardEvaluations.map((ev,i)=>({key:'board'+i,title:'BOARD '+(i?'B':'A'),plate:tableRenderer.renderBoardPlate(i),ev,index:i})):show&&r.highEvaluations?[{key:'high',title:'HIGH',ev:r.highEvaluations,index:0},{key:'low',title:'LOW',ev:r.lowEvaluations,index:0}]:[{key:'main',title:show?'BEST HAND':'UNCONTESTED',ev:r.evaluations,index:0}];
    const scoop=r.potResults.filter(p=>show&&p.scoopWinner).map(p=>`<span class="hd-scoop">SCOOP · ${esc(p.name)} · ${name(p.scoopWinner)}</span>`).join('');
    const potHeading=(p,n)=>`<h4 class="hd-pot-heading">${esc(p.name)} <span>${chips(n)}</span></h4>`;
    const note=t=>`<p class="hd-note">${esc(t)}</p>`;
    const reasonLine=t=>`<p data-sd-reason>${t}</p>`;
    const reasons=(p,ids,ev,low)=>{
      if(!show)return reasonLine('Uncontested / All other players folded');
      if(p.eligible.length<=1)return reasonLine('Only eligible player / No hand comparison');
      if(!ids?.length)return '';
      const w=ids[0];
      let html=ids.length>1?reasonLine(`${ids.map(name).join(' / ')}: Identical Hand / Split Pot`):'';
      for(const id of p.eligible.filter(id=>!ids.includes(id)))html+=reasonLine(`${name(w)} vs ${name(id)}: ${esc(sdReason(ev?.[w],ev?.[id],low))}`);
      return html;
    };
    const award=(p,pay,ev,n,ids,low=false)=>potHeading(p,n)+winners(v,pay,show&&p.eligible.length>1?ev:undefined)+reasons(p,ids,ev,low);
    const slice=(p,g)=>{
      if(g.key.startsWith('board')){const b=p.boardResults?.find(b=>b.boardIndex===g.index);return b?{pay:b.payouts,n:b.amount,ids:b.winners}:null;}
      if(g.key==='high'||g.key==='low'){if(!Object.hasOwn(p,'highAmount'))return null;const low=g.key==='low';return {pay:low?p.lowPayouts:p.highPayouts,n:low?p.lowAmount:p.highAmount,ids:low?p.lowWinners:p.highWinners};}
      return {pay:p.payouts,n:p.amount,ids:p.winners};
    };
    const groupsHtml=groups.map((g,i)=>{
      const pieces=r.potResults.map(p=>({p,s:slice(p,g)})).filter(x=>x.s);
      const paid=pieces.map(({p,s})=>{
        if(g.key==='low'&&s.n===0)return potHeading(p,0)+note(p.eligible.length===1?'Only eligible player / No split':p.hasQualifyingLow?'LOW payout 0 chips':'No Qualifying Low / HIGH takes the pot');
        if(s.n===0)return potHeading(p,0)+note('Payout 0 chips');
        return award(p,s.pay,g.ev,s.n,s.ids,g.key==='low');
      }).join('');
      const publicHands=show?r.surviving.map(id=>{
        const hole=summary.showdownHands?.[id]??(id==='player'?summary.ownHole:[]),ev=g.ev?.[id];
        if(!hole?.length)return '';
        const payout=pieces.reduce((n,{s})=>n+(s.pay?.[id]??0),0);
        const won=pieces.some(({s})=>s.n>0&&s.ids?.includes(id));
        return `<article data-sd-player data-sd-winner="${won}"><header><strong>${name(id)}${won?' · WINNER':''}</strong><b>+${chips(payout)}</b></header><div data-sd-holes>${cards(hole)}</div><p>${esc(ev?.label??(g.key==='low'?'No Qualifying Low':'Evaluation unavailable'))}</p>${best(ev)}</article>`;
      }).join(''):'';
      const board=show?`<div data-sd-board aria-label="Community cards">${cards(r.boards?.[g.index])}</div>`:'';
      return `<section class="hd-board" data-hd-group="${g.key}" data-hd-active="${i===0}"><h3>${g.plate||''}${g.title}</h3>${board}<div class="hd-compare">${show?`<div class="hd-own" data-sd-public><h4>PUBLIC HANDS</h4>${publicHands||note('No public hands')}</div>`:''}<div class="hd-winners"><h4>${show?'WINNING HAND / POT DISTRIBUTION':'WINNER'}</h4>${paid||note('No payout in this group')}</div></div></section>`;
    }).join('');
    const unsplit=groups.length>1?r.potResults.filter(p=>r.boardEvaluations?!p.boardResults?.length:!Object.hasOwn(p,'highAmount')).map(p=>award(p,p.payouts,undefined,p.amount,p.winners)).join(''):'';
    const refunds=Object.entries(r.refunds??{}).filter(([,n])=>n>0).map(([id,n])=>`<div class="refund">RETURNED · ${name(id)} ${chips(n)}</div>`).join('');
    const net=r.net.player;
    return `<div class="hd-summary"><div><small>${show?'SHOWDOWN':'UNCONTESTED'} · TOTAL POT</small><strong>${chips(r.totalPot)}</strong></div><div><small>YOUR PAYOUT</small><strong>${chips(r.payouts.player)}</strong></div><div><small>NET RESULT</small><strong class="${net<0?'hd-negative':net>0?'hd-positive':''}">${net>0?'+':''}${chips(net)}</strong></div></div>${scoop?`<div class="hd-scoops">${scoop}</div>`:''}${groups.length>1?`<nav class="hd-tabs" aria-label="比較するボード">${groups.map((g,i)=>`<button type="button" data-hd-tab="${g.key}" aria-pressed="${i===0}">${g.title}</button>`).join('')}</nav>`:''}<div class="hd-content">${groupsHtml}${unsplit?`<section class="hd-extra"><h3>UNSPLIT POTS</h3>${unsplit}</section>`:''}${refunds?`<section class="hd-extra">${refunds}</section>`:''}</div>`;
}
