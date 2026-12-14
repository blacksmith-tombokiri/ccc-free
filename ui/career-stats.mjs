import { VARIANT_IDS } from '../engine/game-variant-config.mjs';
import { freshStats } from '../engine/session-stats.mjs';
import { freePlayRules, SESSION_DEFAULTS } from '../engine/game-balance.mjs';

// Independent of bounded session/hand history. Only committed checkpoints count.
const MODES = ['FREE_PLAY', 'TOURNAMENT'];
const FIELDS = Object.keys(freshStats(0));
const MAX = new Set(['biggestWin','biggestPot','peakStack']);
const nat = n => Number.isSafeInteger(n) && n >= 0;
const exact = (x,ks) => x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === ks.length && ks.every(k=>Object.hasOwn(x,k));
const check = ok => { if(!ok) throw Error('INVALID_CAREER_STATS'); };
const group = () => ({stats:freshStats(0),legacyHands:0,legacyNet:0,legacyBasicSessions:0,legacyMissingSessions:0});
const empty = () => ({version:1,groups:{}});
const key = (variant,mode) => {check(VARIANT_IDS.includes(variant)&&MODES.includes(mode));return variant+':'+mode;};
const get = (c,variant,mode) => c.groups[key(variant,mode)] ??= group();
function validStats(s){
  check(exact(s,FIELDS)&&FIELDS.every(k=>k==='netChips'?Number.isSafeInteger(s[k]):nat(s[k])));
  check(s.handsWon<=s.hands&&s.showdown<=s.hands&&s.showdownWon<=Math.min(s.showdown,s.handsWon)&&s.preflopHands<=s.hands&&s.pfrCount<=s.vpipCount&&s.vpipCount<=s.preflopHands&&s.raises<=s.bettingActions&&s.splitScoopPots<=s.fullPotWins);
}
export function validateCareer(c){
  check(exact(c,['version','groups'])&&c.version===1&&c.groups&&typeof c.groups==='object'&&!Array.isArray(c.groups)&&Object.keys(c.groups).length<=18);
  for(const [k,g] of Object.entries(c.groups)){
    const [variant,mode,...rest]=k.split(':');check(!rest.length&&key(variant,mode)===k&&exact(g,Object.keys(group())));
    validStats(g.stats);check(nat(g.legacyHands)&&Number.isSafeInteger(g.legacyNet)&&nat(g.legacyBasicSessions)&&nat(g.legacyMissingSessions)&&g.legacyHands>=g.legacyBasicSessions);
    check(nat(g.stats.hands+g.legacyHands)&&Number.isSafeInteger(g.stats.netChips+g.legacyNet));
    if(variant.endsWith('_DBBP'))check(g.stats.preflopHands===0);
  }
  for(const mode of MODES) {const g=careerTotals(c,{mode});validStats(g.stats);check(nat(g.legacyHands)&&Number.isSafeInteger(g.legacyNet)&&nat(g.stats.hands+g.legacyHands)&&Number.isSafeInteger(g.stats.netChips+g.legacyNet)&&nat(g.legacyBasicSessions)&&nat(g.legacyMissingSessions));}
  const all=careerTotals(c);validStats(all.stats);check(nat(all.stats.hands+all.legacyHands)&&nat(all.legacyBasicSessions)&&nat(all.legacyMissingSessions));
  return c;
}
function add(s,next,prev=freshStats(0)){
  validStats(next);validStats(prev);
  for(const k of FIELDS){
    if(MAX.has(k)){check(next[k]>=prev[k]);s[k]=Math.max(s[k],next[k]);}
    else {const delta=next[k]-prev[k];check(Number.isSafeInteger(delta)&&(k==='netChips'||delta>=0));s[k]+=delta;}
  }
  validStats(s);
}
const fromRow = a => Object.fromEntries(FIELDS.map((k,i)=>[k,a.stats[i]]));
const fromSession = s => s.stats.overall.player;
// Legacy archive retains only recent basic session data, not detailed counters.
// Keep coverage separate; do not infer wins or rate denominators from missing data.
export function seedCareer(data){
  const c=empty(),r=data.records;
  for(const a of r.sessionHistory) add(get(c,a.variantId,a.mode).stats,fromRow(a));
  for(const [k,a] of Object.entries(r.archive?.groups??{})){
    const [variant,mode,length]=k.split(':'),g=get(c,variant,mode);
    const initial=mode==='FREE_PLAY'?freePlayRules(length).initialStack:SESSION_DEFAULTS.startingStackBB*SESSION_DEFAULTS.bigBlind;
    g.legacyBasicSessions+=a.recent.length;
    g.legacyMissingSessions+=a.counts.reduce((n,x)=>n+x,0)-a.recent.length;
    for(const [, ,hands,stack] of a.recent){g.legacyHands+=hands;g.legacyNet+=stack-initial;}
  }
  const s=data.activeSession;
  if(s&&s.phase!=='SESSION_END'&&s.completedHands) add(get(c,s.selector.variantId,s.mode).stats,fromSession(s));
  return validateCareer(c);
}
export function advanceCareer(data,checkpoint){
  const c=structuredClone(data.careerStats??seedCareer(data)),old=data.activeSession;
  if(old?.sessionId===checkpoint.sessionId){
    check(old.mode===checkpoint.mode&&old.selector.variantId===checkpoint.selector.variantId&&checkpoint.completedHands>=old.completedHands);
    if(checkpoint.completedHands===old.completedHands){check(FIELDS.every(k=>fromSession(old)[k]===fromSession(checkpoint)[k]));return c;}
    add(get(c,checkpoint.selector.variantId,checkpoint.mode).stats,fromSession(checkpoint),fromSession(old));
  }else if(checkpoint.completedHands){
    // A previously completed session must never be counted again.
    check(!data.records.sessionHistory.some(a=>a.sessionId===checkpoint.sessionId)&&!data.records.archive?.ids.includes(checkpoint.sessionId));
    add(get(c,checkpoint.selector.variantId,checkpoint.mode).stats,fromSession(checkpoint));
  }
  return validateCareer(c);
}
export function careerTotals(c,{variantId,mode}={}){
  const out=group();
  for(const [k,g] of Object.entries(c.groups)){
    const [v,m]=k.split(':');if((variantId&&v!==variantId)||(mode&&m!==mode))continue;
    for(const f of FIELDS)out.stats[f]=MAX.has(f)?Math.max(out.stats[f],g.stats[f]):out.stats[f]+g.stats[f];
    for(const f of ['legacyHands','legacyNet','legacyBasicSessions','legacyMissingSessions'])out[f]+=g[f];
  }
  return out;
}
