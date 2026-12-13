import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {parseRelease,canApplyUpdate,AppUpdateController} from '../ui/app-update.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const scope='https://example.org/ccc-free/';
test('build label, cached app and service worker release are synchronized',()=>{
 const version=parseRelease(read('sw.js'));assert.ok(version);assert.match(read('index.html'),new RegExp('id="ccc-build-version"[^>]*content="'+version.replaceAll('.','\\.')+'"'));assert.match(read('sw.js'),/'ui\/app-update.mjs'/);assert.equal(parseRelease('bad'),null);
});
const menu=()=>({screen:'settings',from:'home',pending:null,importing:false,repo:{conflict:false,invalid:false},exitRequested:false,c:{snapshot:{view:null}}});
test('update only in HOME settings, including saved sessions; block live, pending, conflicts and imports',()=>{
 const m=menu();m.repo.resumable=true;assert.equal(canApplyUpdate(m),true);for(const [key,val] of [['screen','home'],['from','live'],['pending',{}],['importing',true],['exitRequested',true]]){assert.equal(canApplyUpdate({...m,[key]:val}),false,key);}assert.equal(canApplyUpdate({...m,repo:{conflict:true}}),false);assert.equal(canApplyUpdate({...m,repo:{invalid:true}}),false);assert.equal(canApplyUpdate({...m,c:{snapshot:{view:{}}}}),false);
});
function worker(clients){const handlers={};let skips=0;const self={registration:{scope},addEventListener:(type,fn)=>handlers[type]=fn,clients:{matchAll:async()=>clients},skipWaiting:async()=>{skips++;}};runInNewContext(read('sw.js'),{self,URL});return {get skips(){return skips;},async send(data,source={id:'a',url:scope}){let response,task;handlers.message({data,source,ports:[{postMessage:r=>response=r}],waitUntil:p=>task=p});await task;return response;}};}
test('worker reports release and only accepts explicit activation of matching version',async()=>{const w=worker([{id:'a',url:scope}]),release=parseRelease(read('sw.js'));assert.equal((await w.send({type:'CCC_GET_RELEASE'})).release,release);await w.send({type:'CCC_ACTIVATE_UPDATE',release:'wrong'});assert.equal(w.skips,0);assert.equal((await w.send({type:'CCC_ACTIVATE_UPDATE',release})).ok,true);assert.equal(w.skips,1);});
test('worker refuses activation while another CCC window exists; other app is unaffected',async()=>{const release=parseRelease(read('sw.js')),a={id:'a',url:scope},other={id:'b',url:scope+'?tab=2'};let w=worker([a,other]);assert.equal((await w.send({type:'CCC_ACTIVATE_UPDATE',release})).reason,'other-clients');assert.equal(w.skips,0);w=worker([a,{id:'z',url:'https://example.org/other/'}]);assert.equal(await w.send({type:'CCC_ACTIVATE_UPDATE',release},{id:'z',url:'https://example.org/other/'}),undefined);assert.equal(w.skips,0);assert.equal((await w.send({type:'CCC_ACTIVATE_UPDATE',release})).ok,true);});
function fakeDom(){const nodes=new Map();const get=id=>{if(!nodes.has(id))nodes.set(id,{content:'1.0-pwa.9',open:false,hidden:false,disabled:false,textContent:'',addEventListener(){},showModal(){this.open=true;},close(){this.open=false;}});return nodes.get(id);};globalThis.document={getElementById:get};globalThis.window={isSecureContext:true};return get;}
function mockNavigator(value){Object.defineProperty(globalThis,'navigator',{value,configurable:true});}
test('UI checks current version, refuses live updates, and preserves storage on reload',async()=>{
 const get=fakeDom(),m=menu();let updates=0,reloads=0;const sw={state:'activated',postMessage(data,ports){ports[0].postMessage({release:'1.0-pwa.10'});}};const reg={waiting:null,installing:null,update:async()=>{updates++;}};mockNavigator({serviceWorker:{getRegistration:async()=>reg,controller:sw}});globalThis.fetch=async()=>({ok:true,text:async()=>"const RELEASE = '1.0-pwa.10';"});globalThis.location={reload:()=>{reloads++;}};const q=new AppUpdateController(m);m.from='live';await q.check();assert.equal(updates,0);m.from='home';await q.check();assert.equal(q.latest,'1.0-pwa.10');assert.equal(get('app-update-now').disabled,false);m.pending={};await q.apply();assert.equal(reloads,0);m.pending=null;await q.apply();assert.equal(reloads,1);
});
