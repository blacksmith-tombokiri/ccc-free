// Explicit, HOME-only PWA update. Never writes game or preference storage.
const $ = id => document.getElementById(id);
const base = new URL('../', import.meta.url);
export const parseRelease = text => /^const RELEASE = '([0-9]+\.[0-9]+-pwa\.[0-9]+)';$/m.exec(text)?.[1] ?? null;
export const canApplyUpdate = menu => menu.screen === 'settings' && menu.from === 'home' && !menu.pending && !menu.importing && !menu.repo.conflict && !menu.repo.invalid && !menu.exitRequested && !menu.c.snapshot.view;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function request(worker, data, timeout = 5000) {
  return new Promise((resolve,reject) => {
    if (!worker) { reject(Error('No service worker')); return; }
    const channel = new MessageChannel();
    const done = (fn,value) => { clearTimeout(timer); channel.port1.close(); fn(value); };
    const timer = setTimeout(()=>done(reject,Error('Worker response timeout')),timeout);
    channel.port1.onmessage = e => done(resolve,e.data);
    try { worker.postMessage(data,[channel.port2]); } catch(e) { done(reject,e); }
  });
}
export class AppUpdateController {
  constructor(menu) {
    this.menu=menu; this.current=$('ccc-build-version').content; this.latest=null; this.candidate=null; this.busy=false; this.applying=false;
    this.supported=window.isSecureContext && 'serviceWorker' in navigator;
    this.dialog=$('app-update-dialog');
    $('app-update-current').textContent=this.current;
    $('app-update-check').onclick=()=>this.check();
    $('app-update-now').onclick=()=>this.apply();
    $('app-update-reload').onclick=()=>{if(canApplyUpdate(this.menu)) location.reload();};
    this.dialog.addEventListener('cancel',e=>e.preventDefault());
    if(!this.supported) this.status('この環境ではPWA更新を利用できません。');
    this.refresh();
  }
  status(text){$('app-update-status').textContent=text;}
  refresh(){
    const safe=canApplyUpdate(this.menu);
    $('app-update-current').textContent=this.current;
    $('app-update-latest').textContent=this.latest??'—';
    $('app-update-check').disabled=!this.supported||!safe||this.busy||this.applying;
    $('app-update-now').disabled=!this.supported||!safe||this.busy||this.applying||!this.candidate;
    $('app-update-home-only').hidden=safe;
  }
  async registration(){return navigator.serviceWorker.getRegistration(base.href);}
  async check(){
    if(!this.supported||!canApplyUpdate(this.menu)||this.busy||this.applying)return;
    this.busy=true;this.latest=null;this.candidate=null;this.status('更新を確認しています…');this.refresh();
    try {
      const reg=await this.registration();
      if(!reg){this.status('オフライン機能を準備中です。少ししてから再確認してください。');return;}
      // sw.js is deliberately outside the application cache; bypass HTTP cache too.
      const url=new URL('sw.js',base);url.searchParams.set('check',String(Date.now()));
      const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
      try {
        const response=await fetch(url,{cache:'no-store',signal:abort.signal});
        if(!response.ok)throw Error('Version fetch failed');
        this.latest=parseRelease(await response.text());
      } finally {clearTimeout(timer);}
      if(!this.latest)throw Error('Unknown release');
      await reg.update();
      // update() can resolve before the full app shell has finished installing.
      const deadline=Date.now()+30000;
      while(reg.installing && Date.now()<deadline) {await sleep(250);}
      const waiting=reg.waiting;
      if(waiting){
        const v=await request(waiting,{type:'CCC_GET_RELEASE'});
        if(v?.release===this.latest && this.latest!==this.current){this.candidate={worker:waiting,release:v.release,waiting:true};this.status('更新の準備ができました。UPDATE NOWで適用できます。');return;}
      }
      if(this.latest!==this.current){
        const active=navigator.serviceWorker.controller;
        if(active){const v=await request(active,{type:'CCC_GET_RELEASE'}).catch(()=>null);if(v?.release===this.latest){this.candidate={worker:active,release:v.release,waiting:false};this.status('更新済みです。UPDATE NOWで画面を再読み込みします。');return;}}
        this.status('新版の取得中、または準備に失敗しました。オンラインで再確認してください。');
      }else this.status('現在のバージョンは最新版です。');
    } catch {this.status('更新を確認できません。通信状態を確認して再試行してください。');}
    finally {this.busy=false;this.refresh();}
  }
  async apply(){
    if(!this.supported||!canApplyUpdate(this.menu)||this.busy||this.applying||!this.candidate)return;
    const candidate=this.candidate;this.applying=true;this.refresh();
    try{this.dialog.showModal();}catch{this.applying=false;this.refresh();return;}
    $('app-update-dialog-status').textContent='更新を適用しています…';$('app-update-reload').hidden=true;
    let sent=false;
    try {
      const reg=await this.registration();
      if(!reg||!canApplyUpdate(this.menu))throw Error('Unsafe update');
      if(navigator.serviceWorker.controller===candidate.worker && candidate.worker.state==='activated'){location.reload();return;}
      if(!candidate.waiting||reg.waiting!==candidate.worker)throw Error('Update changed');
      const ready=await request(candidate.worker,{type:'CCC_GET_RELEASE'});
      if(ready?.release!==candidate.release||!canApplyUpdate(this.menu))throw Error('Update changed');
      sent=true;
      const reply=await request(candidate.worker,{type:'CCC_ACTIVATE_UPDATE',release:candidate.release},8000);
      if(!reply?.ok){sent=false;this.status(reply?.reason==='other-clients'?'別のCCC画面が開いています。すべて閉じてからUPDATE NOWを押してください。':'更新を適用できませんでした。再確認してください。');this.dialog.close();this.applying=false;this.refresh();return;}
      const deadline=Date.now()+20000;
      while(Date.now()<deadline){if(navigator.serviceWorker.controller===candidate.worker && candidate.worker.state==='activated'){location.reload();return;}await sleep(200);}
      throw Error('Activation timeout');
    }catch{
      if(sent){$('app-update-dialog-status').textContent='更新の完了を確認できません。再読み込みするか、CCCを完全終了して起動してください。';$('app-update-reload').hidden=false;}
      else {this.dialog.close();this.applying=false;this.candidate=null;this.status('更新状態が変わりました。CHECK FOR UPDATEで再確認してください。');this.refresh();}
    }
  }
}
