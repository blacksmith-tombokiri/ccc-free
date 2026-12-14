import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionManager } from '../game.mjs';
import { VARIANT_IDS } from '../engine/game-variant-config.mjs';
import { playerAction } from '../benchmark/simulate.js';
import { SaveRepository, STORAGE_KEY, parseBackup } from '../ui/save-repository.mjs';
import { appendHandHistory, validateHandHistory, renderHistoryList, renderHistoryDetail, HISTORY_LIMIT, HISTORY_BYTES } from '../ui/hand-history.mjs';
const storage=()=>{let raw=null;return {getItem:()=>raw,setItem:(_k,v)=>{raw=v;}};};
function hand(variantId,identityMode='mask',fold=false,mode='FREE_PLAY'){
  const s=new SessionManager({variantId,seed:20261213,mode,freePlayLength:mode==='FREE_PLAY'?'NORMAL':undefined,identityMode});
  let r=s.startNextHand();while(r.ok&&r.view.phase==='HAND_ACTIVE'){
    const {hand,revisionToken}=r.view;
    r=hand.actor==='player'?s.submitPlayerAction({...revisionToken,action:fold&&hand.legalActions.some(x=>x.type==='fold')?{type:'fold'}:playerAction(hand)}):s.stepCPU(revisionToken);
  }assert.equal(r.ok,true);return {checkpoint:s.exportState(),view:r.view,result:s.getResult()};
}
for(const id of VARIANT_IDS)test('actual settled history: '+id,()=>{
 const s=storage(),repo=new SaveRepository(s),h=hand(id);assert.equal(repo.saveCheckpoint(h.checkpoint,h.result).ok,true);const list=repo.data.handHistory;assert.equal(list.length,1);assert.deepEqual(list[0].summary,h.checkpoint.lastHandSummary);assert.ok(list[0].roster.every(x=>/^CPU [1-5]$/.test(x.displayName)&&Object.keys(x).length===2));assert.equal(repo.saveCheckpoint(h.checkpoint,h.result).ok,true);assert.equal(repo.data.handHistory.length,1);assert.deepEqual(new SaveRepository(s).data.handHistory,list);assert.match(renderHistoryList(list),/HAND 1/);assert.match(renderHistoryDetail(list[0]),/YOUR HAND/);const r=list[0].summary.result;if(r.boardEvaluations)assert.match(renderHistoryDetail(list[0]),/BOARD B/);if(r.highEvaluations)assert.match(renderHistoryDetail(list[0]),/HIGH/);
});
test('new sessions, retention, legacy backups, and unsafe nested values',()=>{
 const h=hand('NLH','name'),original=appendHandHistory([],h.checkpoint,h.view.roster);let list=original;for(let i=2;i<=35;i++){const c=structuredClone(h.checkpoint);c.sessionId='test-'+i;c.lastHandSummary.handId=c.sessionId+':1';list=appendHandHistory(list,c,h.view.roster);}assert.equal(list.length,HISTORY_LIMIT);assert.equal(list[0].sessionId,'test-6');validateHandHistory(list);assert.ok(new TextEncoder().encode(JSON.stringify(list)).length<=HISTORY_BYTES);const bad=structuredClone(original);bad[0].summary.result.payouts.player='" onmouseover="alert(1)';assert.throws(()=>validateHandHistory(bad));const dup=[...original,...original];assert.throws(()=>validateHandHistory(dup));const repo=new SaveRepository(storage());assert.equal(repo.saveCheckpoint(h.checkpoint,h.result).ok,true);const raw=JSON.parse(repo.export());delete raw.handHistory;assert.deepEqual(parseBackup(JSON.stringify(raw)),raw);const next=hand('PLO4','name');assert.equal(repo.saveCheckpoint(next.checkpoint,next.result).ok,true);assert.equal(repo.data.handHistory.length,2);
});
test('folded hero and tournament checkpoint',()=>{const h=hand('NLH','mask',true,'TOURNAMENT');const list=appendHandHistory([],h.checkpoint,h.view.roster);validateHandHistory(list);assert.match(renderHistoryList(list),/FOLDED/);assert.match(renderHistoryDetail(list[0]),/YOUR HAND/);assert.equal(list[0].mode,'TOURNAMENT');});
test('quota pressure discards optional history before losing checkpoint',()=>{const h=hand('NLH');let raw=null;const repo=new SaveRepository({getItem:()=>raw,setItem:(_k,v)=>{if(JSON.parse(v).handHistory?.length){const e=Error('quota');e.name='QuotaExceededError';throw e;}raw=v;}});assert.equal(repo.saveCheckpoint(h.checkpoint,h.result).ok,true);assert.equal(repo.data.handHistory.length,0);assert.equal(JSON.parse(raw).activeSession.lastSettledHandId,h.checkpoint.lastSettledHandId);assert.equal(STORAGE_KEY,'ccc.playerData.v1');});

test('qualifying Big O LOW across consecutive hands',()=>{const s=new SessionManager({variantId:'BIG_O',mode:'FREE_PLAY',seed:42,identityMode:'mask',freePlayLength:'NORMAL'});let list=[];for(let k=0;k<2;k++){let r=s.startNextHand();while(r.view.phase==='HAND_ACTIVE'){const {hand,revisionToken}=r.view;r=hand.actor==='player'?s.submitPlayerAction({...revisionToken,action:k===0&&hand.legalActions.some(a=>a.type==='fold')?{type:'fold'}:playerAction(hand)}):s.stepCPU(revisionToken);}list=appendHandHistory(list,s.exportState(),r.view.roster);}assert.equal(list.length,2);assert.ok(Object.values(list[1].summary.result.lowEvaluations).some(e=>e?.qualifies));validateHandHistory(list);});
