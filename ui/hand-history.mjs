import { VARIANT_IDS, getVariant } from '../engine/game-variant-config.mjs';
import { IDS } from '../engine/session-seating.mjs';
import { publicName } from '../cpu/cpu-character-catalog.mjs';
import { esc, renderCard } from './card-renderer.mjs';
import { chips } from './table-renderer.mjs';
import { renderHandDetails } from './result-renderer.mjs';

export const HISTORY_LIMIT = 30, HISTORY_BYTES = 512 * 1024;
const bytes = v => new TextEncoder().encode(JSON.stringify(v)).length;
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const keys = (x, k) => obj(x) && Object.keys(x).length === k.length && k.every(y => Object.hasOwn(x,y));
const allowed = (x,k) => obj(x) && Object.keys(x).every(y=>k.includes(y));
const nat = n => Number.isSafeInteger(n) && n>=0;
const check = b => {if(!b)throw Error('INVALID_HAND_HISTORY');};
const ids = a => Array.isArray(a)&&a.length<=6&&new Set(a).size===a.length&&a.every(x=>IDS.includes(x));
const cards = (a,n=5) => Array.isArray(a)&&a.length<=n&&a.every(c=>keys(c,['rank','suit'])&&typeof c.rank==='string'&&/^[2-9TJQKA]$/.test(c.rank)&&['♣','♦','♥','♠'].includes(c.suit));
const amounts = (m,signed=false) => allowed(m,IDS)&&Object.values(m).every(n=>signed?Number.isSafeInteger(n):nat(n));
const sum = a=>a.reduce((n,x)=>n+x,0);
const masked = id=>'CPU '+id.slice(3);
const evals = (m,visible) => allowed(m,visible)&&Object.values(m).every(e=>e===null||(allowed(e,['score','category','cards','label','holeCards','boardCards','highLowCard','qualifies','qualifier'])&&Array.isArray(e.score)&&e.score.length<=6&&e.score.every(Number.isSafeInteger)&&typeof e.label==='string'&&e.label.length<=160&&cards(e.cards)&&(!Object.hasOwn(e,'holeCards')||cards(e.holeCards,2))&&(!Object.hasOwn(e,'boardCards')||cards(e.boardCards,3))));
function validateEntry(e){
  check(keys(e,['sessionId','mode','identityMode','summary','roster'])&&typeof e.sessionId==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(e.sessionId)&&['FREE_PLAY','TOURNAMENT'].includes(e.mode)&&['name','mask'].includes(e.identityMode));
  const s=e.summary,r=s?.result;
  check(keys(s,['handId','handNumber','blinds','buttonId','sbId','bbId','ownHole','ownDiscards','showdownHands','result'])&&nat(s.handNumber)&&s.handNumber>0&&s.handId===e.sessionId+':'+s.handNumber&&IDS.includes(s.buttonId)&&[null,...IDS].includes(s.sbId)&&[null,...IDS].includes(s.bbId)&&allowed(s.blinds,['level','smallBlind','bigBlind','antePerPlayer'])&&Object.values(s.blinds).every(nat)&&cards(s.ownHole)&&cards(s.ownDiscards,2));
  check(allowed(r,['reason','variantId','street','board','boards','payouts','evaluations','highEvaluations','lowEvaluations','boardEvaluations','potResults','refunds','totalPot','stacks','net','winners','surviving'])&&VARIANT_IDS.includes(r.variantId)&&['fold','showdown'].includes(r.reason)&&['Pre-Flop','Flop','Turn','River'].includes(r.street)&&nat(r.totalPot)&&cards(r.board)&&Array.isArray(r.boards)&&r.boards.length===getVariant(r.variantId).boardCount&&r.boards.every(a=>cards(a))&&ids(r.surviving)&&ids(r.winners));
  const dealt=Object.keys(r.stacks??{}),visible=r.reason==='showdown'?r.surviving:[];
  check(dealt.includes('player')&&ids(dealt)&&dealt.length>=2&&r.surviving.every(id=>dealt.includes(id))&&r.winners.every(id=>r.surviving.includes(id))&&['stacks','net','payouts','refunds'].every(k=>keys(r[k],dealt)&&amounts(r[k],k==='net'))&&sum(Object.values(r.net))===0&&sum(Object.values(r.payouts))===r.totalPot&&keys(s.showdownHands,visible)&&Object.values(s.showdownHands).every(a=>cards(a)));
  for(const k of ['evaluations','highEvaluations','lowEvaluations'])if(Object.hasOwn(r,k))check(evals(r[k],visible));
  if(Object.hasOwn(r,'boardEvaluations'))check(Array.isArray(r.boardEvaluations)&&r.boardEvaluations.length===2&&r.boardEvaluations.every(m=>evals(m,visible)));
  check(Array.isArray(r.potResults)&&r.potResults.length<=6&&sum(r.potResults.map(p=>p.amount))===r.totalPot);
  for(const p of r.potResults){
    check(allowed(p,['index','name','amount','eligible','winners','payouts','highAmount','lowAmount','highWinners','lowWinners','highPayouts','lowPayouts','hasQualifyingLow','bothWaysWinners','scoopWinner','boardResults','unsplit'])&&nat(p.index)&&typeof p.name==='string'&&/^MAIN POT$|^SIDE POT [0-9]+$/.test(p.name)&&nat(p.amount)&&ids(p.eligible)&&ids(p.winners)&&amounts(p.payouts)&&sum(Object.values(p.payouts))===p.amount);
    for(const k of ['highPayouts','lowPayouts'])if(Object.hasOwn(p,k))check(amounts(p[k]));
    for(const k of ['highAmount','lowAmount'])if(Object.hasOwn(p,k))check(nat(p[k]));
    for(const k of ['highWinners','lowWinners','bothWaysWinners'])if(Object.hasOwn(p,k))check(ids(p[k]));
    for(const k of ['hasQualifyingLow','unsplit'])if(Object.hasOwn(p,k))check(typeof p[k]==='boolean');
    if(Object.hasOwn(p,'scoopWinner'))check([null,...IDS].includes(p.scoopWinner));
    if(Object.hasOwn(p,'boardResults'))check(Array.isArray(p.boardResults)&&p.boardResults.length<=2&&p.boardResults.every(b=>keys(b,['boardIndex','boardId','amount','winners','payouts'])&&[0,1].includes(b.boardIndex)&&b.boardId===(b.boardIndex?'B':'A')&&nat(b.amount)&&ids(b.winners)&&amounts(b.payouts)&&sum(Object.values(b.payouts))===b.amount));
  }
  check(Array.isArray(e.roster)&&e.roster.length<=5&&ids(e.roster.map(x=>x.id))&&e.roster.every(x=>keys(x,['id','displayName'])&&x.id!=='player'&&typeof x.displayName==='string'&&x.displayName.length<=120&&(e.identityMode!=='mask'||x.displayName===masked(x.id))));
}
export function validateHandHistory(list){
  check(Array.isArray(list)&&list.length<=HISTORY_LIMIT&&bytes(list)<=HISTORY_BYTES);
  const seen=new Set();for(const e of list){validateEntry(e);check(!seen.has(e.summary.handId));seen.add(e.summary.handId);}
}
export function appendHandHistory(list, checkpoint, roster){
  const summary=checkpoint.lastHandSummary;
  if(!summary||list.some(e=>e.summary.handId===summary.handId))return list;
  const e={sessionId:checkpoint.sessionId,mode:checkpoint.mode,identityMode:checkpoint.identityMode,summary:structuredClone(summary),roster:roster.map(x=>({id:x.id,displayName:checkpoint.identityMode==='mask'?masked(x.id):publicName(x)||masked(x.id)}))};
  validateEntry(e);
  const next=[...list,e].slice(-HISTORY_LIMIT);while(next.length&&bytes(next)>HISTORY_BYTES)next.shift();return next;
}
const cardLine=cs=>cs.map(c=>renderCard(c,{mini:true})).join('');
const signed=n=>(n>0?'+':'')+chips(n);
const title=e=>getVariant(e.summary.result.variantId).name+' / '+e.mode.replace('_',' ');
export function renderHistoryList(list){
  return list.length?list.slice().reverse().map(e=>{const s=e.summary,r=s.result,n=r.net.player;return `<button type="button" class="hh-row" data-hh-id="${esc(s.handId)}"><span><strong>${esc(title(e))}</strong><small>HAND ${s.handNumber} · ${r.reason==='showdown'?'SHOWDOWN':'UNCONTESTED'}${r.surviving.includes('player')?'':' · FOLDED'}</small></span><span class="hh-cards">${cardLine(s.ownHole)}</span><b class="${n<0?'hd-negative':n>0?'hd-positive':''}">${signed(n)}</b></button>`;}).join(''):'<p class="muted">まだ保存されたハンドはありません。新しくプレイしたハンドから記録します。</p>';
}
export function renderHistoryDetail(e){
  const s=e.summary,r=s.result,html=renderHandDetails({hand:null,lastHandSummary:s,roster:e.roster});
  const extra=`<section class="hd-extra hh-own"><h3>YOUR HAND</h3><div class="hh-cards">${cardLine(s.ownHole)}</div>${s.ownDiscards.length?`<small>DISCARDED</small><div class="hh-cards">${cardLine(s.ownDiscards)}</div>`:''}${r.reason==='fold'?r.boards.map((b,i)=>`<small>${r.boards.length===2?'BOARD '+(i?'B':'A'):'COMMUNITY CARDS'}</small><div class="hh-cards">${cardLine(b)}</div>`).join(''):''}</section>`;
  return html.replace('<div class="hd-content">','<div class="hd-content">'+extra);
}
export class HandHistoryController {
  constructor(menu){
    this.menu=menu;const $=id=>document.getElementById(id);this.dialog=$('hand-history-dialog');this.body=$('hand-history-body');this.heading=$('hand-history-title');this.back=$('hand-history-back');this.meta=$('hand-history-meta');this.selected=null;
    $('records-hand-history').onclick=()=>this.open();$('hand-history-close').onclick=()=>this.close();this.back.onclick=()=>this.list();
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.selected?this.list():this.close();});
    this.dialog.addEventListener('close',()=>{$('records-hand-history').focus({preventScroll:true});});
    this.body.addEventListener('click',e=>{const row=e.target.closest('[data-hh-id]');if(row){this.detail(row.dataset.hhId);return;}const tab=e.target.closest('[data-hd-tab]');if(!tab)return;for(const t of this.body.querySelectorAll('[data-hd-tab]'))t.setAttribute('aria-pressed',String(t===tab));for(const g of this.body.querySelectorAll('[data-hd-group]'))g.dataset.hdActive=String(g.dataset.hdGroup===tab.dataset.hdTab);this.body.querySelector('.hd-content').scrollTop=0;});
  }
  open(){if(this.menu.screen!=='records'||this.dialog.open)return;this.list();this.dialog.showModal();document.getElementById('hand-history-close').focus();}
  list(){const previous=this.selected,list=this.menu.repo.data.handHistory??[];this.selected=null;this.heading.textContent='HAND HISTORY';this.meta.textContent=`LATEST ${list.length} / ${HISTORY_LIMIT} HANDS · ALL GAMES`;this.body.innerHTML='<div class="hd-content">'+renderHistoryList(list)+'</div>';this.back.hidden=true;if(previous)[...this.body.querySelectorAll('[data-hh-id]')].find(x=>x.dataset.hhId===previous)?.focus();}
  detail(id){const e=(this.menu.repo.data.handHistory??[]).find(x=>x.summary.handId===id);if(!e)return;this.selected=id;this.heading.textContent='HAND DETAILS';this.meta.textContent=title(e)+' · HAND '+e.summary.handNumber;this.body.innerHTML=renderHistoryDetail(e);this.back.hidden=false;this.back.focus();}
  close(){if(this.dialog.open)this.dialog.close();}
}
