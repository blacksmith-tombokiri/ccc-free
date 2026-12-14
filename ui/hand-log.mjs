import { getVariant, STREETS } from '../engine/game-variant-config.mjs';

// A versioned event stream linked to the canonical public HAND HISTORY summary.
export const LOG_LIMIT = 30, LOG_BYTES = 768 * 1024, EVENT_LIMIT = 1024;
const bytes = x => new TextEncoder().encode(JSON.stringify(x)).length;
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const keys = (x,ks) => obj(x) && Object.keys(x).length === ks.length && ks.every(k=>Object.hasOwn(x,k));
const nat = n => Number.isSafeInteger(n) && n>=0;
const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const check = ok => {if(!ok)throw Error('INVALID_HAND_LOG');};
const fields = Object.freeze({
  hand_started:['variantId','buttonId','sbId','bbId'],
  forced_bet:['id','label','paid','nominal'], hole_dealt:['countPerPlayer'],
  board_revealed:['street','boards'], betting_round:['street','limit','actor','currentBet'],
  discard_started:['street','count','actor'], discard_completed:['id','count'],
  action:['id','street','action','paid','potBefore','stackBefore','betBefore','target','lastAction','allIn','pot'],
  uncalled_returned:['id','amount'], all_in_reveal:['hands','boards','street','pots','order'],
  showdown:[], hand_completed:[],
});
const card = c=>keys(c,['rank','suit'])&&typeof c.rank==='string'&&/^[2-9TJQKA]$/.test(c.rank)&&['♣','♦','♥','♠'].includes(c.suit);
const cards = a=>Array.isArray(a)&&a.length<=5&&a.every(card);
const sum = a=>a.reduce((n,x)=>n+x,0);
const empty = ()=>({version:1,entries:[]});
function validateEntry(log,hand){
  const s=hand.summary,r=s.result,v=getVariant(r.variantId),ids=Object.keys(r.stacks),stack={...log.startingStacks};
  check(keys(log,['handId','startingStacks','events'])&&log.handId===s.handId&&keys(log.startingStacks,ids)&&ids.every(id=>nat(stack[id])&&stack[id]>0&&stack[id]===r.stacks[id]-r.net[id]));
  const events=log.events;
  check(Array.isArray(events)&&events.length>=3&&events.length<=EVENT_LIMIT&&events[0]?.type==='hand_started'&&events.at(-1)?.type==='hand_completed');
  let pot=0,boards=Array.from({length:v.boardCount},()=>[]),hole=0,show=0,discarded=0,allin=0;
  const refunds=Object.fromEntries(ids.map(id=>[id,0]));
  const member=id=>ids.includes(id), actor=id=>id===null||member(id);
  const idList=a=>Array.isArray(a)&&a.length<=ids.length&&new Set(a).size===a.length&&a.every(member);
  const boardState=a=>Array.isArray(a)&&a.length===v.boardCount&&a.every(cards);
  const pay=(id,n)=>{check(member(id)&&nat(n)&&n<=stack[id]);stack[id]-=n;pot+=n;check(nat(pot));};
  for(let i=0;i<events.length;i++){
    const e=events[i];check(obj(e)&&Object.hasOwn(fields,e.type)&&keys(e,['seq','type',...fields[e.type]])&&e.seq===i+1);
    if(Object.hasOwn(e,'street'))check(STREETS.includes(e.street));
    switch(e.type){
      case 'hand_started':check(i===0&&e.variantId===r.variantId&&e.buttonId===s.buttonId&&e.sbId===s.sbId&&e.bbId===s.bbId);break;
      case 'forced_bet':check(['SB','BB','ANTE'].includes(e.label)&&nat(e.nominal)&&e.paid<=e.nominal);pay(e.id,e.paid);break;
      case 'hole_dealt':check(++hole===1&&e.countPerPlayer===v.holeCards);break;
      case 'board_revealed':check(boardState(e.boards)&&e.boards.every((b,j)=>b.length>=boards[j].length&&eq(b.slice(0,boards[j].length),boards[j])));boards=e.boards;break;
      case 'betting_round':check(e.limit===v.betting[e.street]&&['NL','PL'].includes(e.limit)&&actor(e.actor)&&nat(e.currentBet));break;
      case 'discard_started':check(!!v.discard&&e.count===v.discard.count&&actor(e.actor));break;
      case 'discard_completed':check(!!v.discard&&member(e.id)&&e.count===v.discard.count);if(e.id==='player')discarded+=e.count;break;
      case 'action':check(member(e.id)&&['fold','check','call','raise_to'].includes(e.action)&&[e.paid,e.potBefore,e.stackBefore,e.betBefore,e.target,e.pot].every(nat)&&e.stackBefore===stack[e.id]&&e.potBefore===pot&&typeof e.lastAction==='string'&&e.lastAction.length<=80&&typeof e.allIn==='boolean');pay(e.id,e.paid);check(e.pot===pot);break;
      case 'uncalled_returned':check(member(e.id)&&nat(e.amount)&&e.amount<=pot);stack[e.id]+=e.amount;pot-=e.amount;refunds[e.id]+=e.amount;break;
      case 'all_in_reveal':check(++allin===1&&boardState(e.boards)&&eq(e.boards,boards)&&obj(e.hands)&&idList(Object.keys(e.hands))&&Object.entries(e.hands).every(([id,a])=>cards(a)&&eq(a,s.showdownHands[id]))&&idList(e.order)&&Array.isArray(e.pots)&&e.pots.length<=6&&e.pots.every(p=>keys(p,['amount','eligible'])&&nat(p.amount)&&idList(p.eligible)));break;
      case 'showdown':check(++show===1&&r.reason==='showdown'&&i===events.length-2);break;
      case 'hand_completed':check(i===events.length-1);break;
    }
  }
  check(hole===1&&show===Number(r.reason==='showdown')&&discarded===s.ownDiscards.length&&eq(boards,r.boards)&&pot===r.totalPot&&sum(Object.values(refunds))===sum(Object.values(r.refunds))&&ids.every(id=>refunds[id]===r.refunds[id]&&stack[id]+r.payouts[id]===r.stacks[id]));
}
export function validateHandLog(log,history){
  check(keys(log,['version','entries'])&&log.version===1&&Array.isArray(log.entries)&&log.entries.length<=LOG_LIMIT&&bytes(log)<=LOG_BYTES);
  const byId=new Map((history??[]).map(h=>[h.summary.handId,h])),seen=new Set();
  for(const e of log.entries){const h=byId.get(e?.handId);check(h&&!seen.has(e.handId));validateEntry(e,h);seen.add(e.handId);}
  return log;
}
export function pruneHandLog(log,history){
  if(!log)return;
  const ids=new Set((history??[]).map(h=>h.summary.handId));log.entries=log.entries.filter(e=>ids.has(e.handId));
}
export function appendHandLog(log,history,handId,source){
  const hand=(history??[]).find(h=>h.summary.handId===handId);
  if(!hand||!Array.isArray(source)||log?.entries.some(e=>e.handId===handId))return log;
  const stream=source.filter(e=>e.type==='HAND_EVENT'&&e.handId===handId);
  if(!stream.length)return log;
  check(stream.length<=EVENT_LIMIT);
  const events=stream.map(({runnerSeq,event})=>{
    check(event&&Object.hasOwn(fields,event.type));
    return {seq:runnerSeq,type:event.type,...Object.fromEntries(fields[event.type].map(k=>[k,structuredClone(event[k])]))};
  });
  const r=hand.summary.result,entry={handId,startingStacks:Object.fromEntries(Object.keys(r.stacks).map(id=>[id,r.stacks[id]-r.net[id]])),events};
  validateEntry(entry,hand);
  const next=structuredClone(log??empty());pruneHandLog(next,history);next.entries.push(entry);next.entries=next.entries.slice(-LOG_LIMIT);
  while(next.entries.length&&bytes(next)>LOG_BYTES)next.entries.shift();return next;
}
// Consumer API: summary + public event stream; old summaries may have no log.
export function getHandLog(data,handId){
  const entry=data.handLog?.entries.find(e=>e.handId===handId),hand=data.handHistory?.find(h=>h.summary.handId===handId);
  return entry&&hand?structuredClone({version:1,...entry,hand,initialOwnCards:[...hand.summary.ownHole,...hand.summary.ownDiscards]}):null;
}
