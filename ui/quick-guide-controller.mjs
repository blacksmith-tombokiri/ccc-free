import { QUICK_GUIDE_IDS, getQuickGuide } from './quick-guide-content.mjs';
import { renderQuickPage } from './quick-guide-renderer.mjs';
const $ = id => document.getElementById(id);
export const QUICK_GUIDE_KEY = 'ccc-free:quick-guide:v1';
export function createQuickGuidePrefs(storage) {
  let state={auto:true,seen:[]};
  const load=()=>{try { const raw=storage()?.getItem(QUICK_GUIDE_KEY); if(raw===null) state={auto:true,seen:[]}; else if(raw){const d=JSON.parse(raw);if(typeof d.auto==='boolean'&&Array.isArray(d.seen))state={auto:d.auto,seen:QUICK_GUIDE_IDS.filter(id=>d.seen.includes(id))};} }catch{} return {auto:state.auto,seen:[...state.seen]};};
  const save=d=>{state=d;try{storage()?.setItem(QUICK_GUIDE_KEY,JSON.stringify(d));}catch{} return {auto:d.auto,seen:[...d.seen]};};
  // Keep an in-memory fallback when persistence is unavailable.
  load();
  return {read:()=>({auto:state.auto,seen:[...state.seen]}),reload:load,setAuto:auto=>save({...state,auto:!!auto}),mark:id=>QUICK_GUIDE_IDS.includes(id)&&save({...state,seen:QUICK_GUIDE_IDS.filter(x=>x===id||state.seen.includes(x))}),reset:()=>save({...state,seen:[]}),shouldShow:id=>QUICK_GUIDE_IDS.includes(id)&&state.auto&&!state.seen.includes(id)};
}
export class QuickGuideController {
  constructor(menu) {
    this.menu=menu; this.dialog=$('quick-guide-dialog'); this.prefs=createQuickGuidePrefs(()=>window.localStorage); this.current=null;
    $('qg-next').onclick=()=>this.move(1);
    $('qg-back').onclick=()=>this.move(-1);
    $('qg-skip').onclick=()=>this.finish(true);
    $('qg-close').onclick=()=>this.cancel();
    $('qg-pages').onclick=e=>{const b=e.target.closest('[data-qg-page]');if(b&&this.current){this.current.page=Number(b.dataset.qgPage);this.draw();$('qg-pages').querySelector(`[data-qg-page="${this.current.page}"]`)?.focus();}};
    this.dialog.addEventListener('cancel',e=>{e.preventDefault();this.cancel();});
    this.dialog.addEventListener('close',()=>{if(!this.dialog.open&&this.current)this.cancel();});
    $('quick-guide-auto').onchange=e=>{this.prefs.setAuto(e.target.checked);this.refresh();};
    $('quick-guide-reset').onclick=()=>{this.prefs.reset();this.refresh();};
    window.addEventListener('storage',e=>{if(e.key===QUICK_GUIDE_KEY||e.key===null){this.prefs.reload();this.refresh();}});
    this.refresh();
  }
  get isOpen(){return this.dialog.open;}
  refresh(){const s=this.prefs.read();$('quick-guide-auto').checked=s.auto;$('quick-guide-progress').textContent=`${s.seen.length} / ${QUICK_GUIDE_IDS.length} · SKIP含む`;$('quick-guide-status-list').replaceChildren(...QUICK_GUIDE_IDS.map(id=>{const el=document.createElement('span');el.textContent=(s.seen.includes(id)?'✓ ':'○ ')+getQuickGuide(id).name;el.dataset.seen=String(s.seen.includes(id));return el;}));}
  beforeStart(id,resume){if(this.isOpen)return true;if(!this.prefs.shouldShow(id))return false;return this.open(id,resume);}
  open(id,resume=null){
    if(this.isOpen||!QUICK_GUIDE_IDS.includes(id))return false;
    this.current={id,guide:getQuickGuide(id),page:0,resume,focus:document.activeElement};this.draw();
    try{this.dialog.showModal();}catch{this.current=null;return false;}
    $('qg-next').focus();return true;
  }
  draw(){const c=this.current;if(!c)return;const n=c.guide.pages.length;$('qg-variant').textContent=c.guide.name;$('qg-count').textContent=`${c.page+1} / ${n}`;$('qg-body').innerHTML=renderQuickPage(c.guide.pages[c.page]);$('qg-back').disabled=c.page===0;$('qg-skip').hidden=!c.resume;$('qg-next').textContent=c.page===n-1?(c.resume?'START GAME':'DONE'):'NEXT';$('qg-pages').innerHTML=c.guide.pages.map((_,i)=>`<button type="button" data-qg-page="${i}" aria-label="Page ${i+1}" aria-current="${i===c.page?'step':'false'}">${i+1}</button>`).join('');}
  move(delta){const c=this.current;if(!c)return;const next=c.page+delta;if(next>=c.guide.pages.length){this.finish(true);return;}c.page=Math.max(0,next);this.draw();}
  finish(mark){const c=this.current;if(!c)return;if(mark)this.prefs.mark(c.id);this.refresh();this.dismiss(c);c.resume?.();}
  cancel(){const c=this.current;if(c)this.dismiss(c);}
  dismiss(c){this.current=null;if(this.dialog.open)this.dialog.close();window.dispatchEvent(new Event('quick-guide-closed'));c.focus?.focus?.({preventScroll:true});}
}
