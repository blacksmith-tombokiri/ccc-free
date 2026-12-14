import test from 'node:test';
import assert from 'node:assert/strict';
import { SessionManager } from '../game.mjs';
import { VARIANT_IDS } from '../engine/game-variant-config.mjs';
import { freshStats } from '../engine/session-stats.mjs';
import { freePlayRules } from '../engine/game-balance.mjs';
import { playerAction } from '../benchmark/simulate.js';
import { SaveRepository, emptyData, parseBackup } from '../ui/save-repository.mjs';
import { compact, renderRecords } from '../ui/player-records.mjs';
import { advanceCareer, seedCareer, validateCareer, careerTotals } from '../ui/career-stats.mjs';
const memory=()=>{let raw=null;return {getItem:()=>raw,setItem:(_k,v)=>{raw=v;}};};
const fields=Object.keys(freshStats(0));
const make=(variantId,mode='FREE_PLAY',seed=31)=>new SessionManager({variantId,mode,seed,identityMode:'mask',...(mode==='FREE_PLAY'?{freePlayLength:'NORMAL'}:{})});
function play(s){let r=s.startNextHand();while(r.ok&&r.view.phase==='HAND_ACTIVE'){const {hand,revisionToken}=r.view;r=hand.actor==='player'?s.submitPlayerAction({...revisionToken,action:playerAction(hand)}):s.stepCPU(revisionToken);}assert.ok(r.ok,JSON.stringify(r));return s.exportState();}
const save=(repo,s)=>{const state=s.exportState();assert.equal(repo.saveCheckpoint(state,s.getResult()).ok,true);return state;};
const row=(id,variantId='NLH',mode='FREE_PLAY')=>{const stats={...freshStats(0),hands:90,handsWon:20,showdown:30,showdownWon:15,preflopHands:variantId.endsWith('_DBBP')?0:90,vpipCount:variantId.endsWith('_DBBP')?0:40,pfrCount:variantId.endsWith('_DBBP')?0:10,bettingActions:120,raises:15,netChips:100,peakStack:6000,biggestWin:300,biggestPot:500};return {sessionId:'test-'+id,variantId,mode,length:mode==='FREE_PLAY'?'NORMAL':null,rank:null,status:'FINISHED',hands:stats.hands,stack:freePlayRules('NORMAL').initialStack+100,net:100,at:null,trace:null,stats:fields.map(k=>stats[k]),achievementEvidence:{minStack:null,minBB:null,huHand:null}};};
for(const variantId of VARIANT_IDS)test('checkpoint deltas and mode separation: '+variantId,()=>{
  const storage=memory();let repo=new SaveRepository(storage);const expected={};
  for(const mode of ['FREE_PLAY','TOURNAMENT']){let s=make(variantId,mode);save(repo,s);let a=play(s);save(repo,s);save(repo,s);repo=new SaveRepository(storage);s=SessionManager.restore(repo.data.activeSession);if(a.phase!=='SESSION_END'){a=play(s);save(repo,s);}expected[mode]=a.stats.overall.player;assert.deepEqual(careerTotals(repo.data.careerStats,{variantId,mode}).stats,expected[mode]);}
  assert.equal(careerTotals(repo.data.careerStats).stats.hands,expected.FREE_PLAY.hands+expected.TOURNAMENT.hands);assert.deepEqual(parseBackup(repo.export()).careerStats,repo.data.careerStats);
});
test('migration: full recent rows and only known basic data from old archive',()=>{
  const d=emptyData();d.records.sessionHistory=[row(1)];d.records.archive={ids:[],achievements:{},groups:{'NLH:FREE_PLAY:NORMAL':{counts:[0,22,0],recent:Array.from({length:20},()=>['FINISHED',null,90,freePlayRules('NORMAL').initialStack+100]),best:{}}}};
  const c=seedCareer(d),g=careerTotals(c);assert.equal(g.stats.hands,90);assert.equal(g.stats.handsWon,20);assert.equal(g.legacyHands,1800);assert.equal(g.legacyNet,2000);assert.equal(g.legacyBasicSessions,20);assert.equal(g.legacyMissingSessions,2);
  assert.match(renderRecords(d.records,'FREE_PLAY','NLH','NORMAL',c),/CAREER STATISTICS/);assert.match(renderRecords(d.records,'FREE_PLAY','NLH','NORMAL',c),/1,890/);
});
test('compaction does not remove career totals, maxima are not summed',()=>{
  const d=emptyData();d.records.sessionHistory=Array.from({length:125},(_,i)=>row(i));const c=seedCareer(d);compact(d.records);assert.equal(d.records.sessionHistory.length,100);assert.equal(d.records.archive.ids.length,25);d.careerStats=c;assert.equal(careerTotals(c).stats.hands,125*90);assert.equal(careerTotals(c).stats.peakStack,6000);assert.equal(careerTotals(c).stats.netChips,12500);
  const s=make('NLH'),state=play(s);const next=advanceCareer(d,state);assert.equal(careerTotals(next).stats.hands,125*90+1);assert.equal(careerTotals(next).legacyMissingSessions,0);
});
test('legacy active checkpoint is migrated once and abandoned session remains counted',()=>{
  const store=memory();let repo=new SaveRepository(store);let s=make('NLH');const a=play(s);save(repo,s);const old=JSON.parse(repo.export());delete old.careerStats;assert.equal(repo.import(JSON.stringify(old)).ok,true);assert.equal(careerTotals(seedCareer(repo.data)).stats.hands,1);save(repo,s);assert.equal(careerTotals(repo.data.careerStats).stats.hands,1);s=make('PLO4');play(s);save(repo,s);assert.equal(careerTotals(repo.data.careerStats).stats.hands,2);assert.equal(careerTotals(repo.data.careerStats,{variantId:'NLH'}).stats.netChips,a.stats.overall.player.netChips);
});
test('failed storage write never increments the committed career totals',()=>{
  let raw=null,fail=false;const repo=new SaveRepository({getItem:()=>raw,setItem:(_k,v)=>{if(fail)throw Error('write failed');raw=v;}});const s=make('NLH');save(repo,s);play(s);fail=true;assert.equal(repo.saveCheckpoint(s.exportState(),s.getResult()).ok,false);assert.equal(careerTotals(repo.data.careerStats).stats.hands,0);fail=false;save(repo,s);assert.equal(careerTotals(repo.data.careerStats).stats.hands,1);
});
test('invalid career fields, rates, and unknown variant are rejected',()=>{
  const d=emptyData();d.records.sessionHistory=[row(1)];const c=seedCareer(d);for(const edit of [g=>g.stats.handsWon=91,g=>g.stats.netChips=Infinity,g=>g.legacyMissingSessions=-1,g=>g.stats.vpipCount=100]){const bad=structuredClone(c);edit(bad.groups['NLH:FREE_PLAY']);assert.throws(()=>validateCareer(bad));}const bad=structuredClone(c);bad.groups['FAKE:FREE_PLAY']=bad.groups['NLH:FREE_PLAY'];assert.throws(()=>validateCareer(bad));
});
test('session completion and repeated final save are counted exactly once',()=>{
  const repo=new SaveRepository(memory()),s=make('NLH','TOURNAMENT',42);save(repo,s);let count=0;
  while(s.getView().phase!=='SESSION_END'&&count<300){play(s);save(repo,s);count++;}
  assert.equal(s.getView().phase,'SESSION_END');assert.equal(repo.data.records.sessionHistory.length,1);save(repo,s);assert.equal(careerTotals(repo.data.careerStats).stats.hands,count);assert.deepEqual(careerTotals(repo.data.careerStats).stats,s.exportState().stats.overall.player);
});
test('bounded 18 group storage independent of total hands',()=>{
  const d=emptyData();d.records.sessionHistory=VARIANT_IDS.flatMap((id,i)=>['FREE_PLAY','TOURNAMENT'].map((mode,j)=>row(i*2+j,id,mode)));const c=seedCareer(d);assert.equal(Object.keys(c.groups).length,18);assert.ok(new TextEncoder().encode(JSON.stringify(c)).length<12000);
});
