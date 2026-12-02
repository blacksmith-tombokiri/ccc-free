/* CCC consent-first analytics; independent of game save data. */
(() => {
  'use strict';
  const KEY = 'ccc.analytics.consent.v1';
  const cfg = window.CCC_ANALYTICS_CONFIG || {};
  const configured = /^phc_[A-Za-z0-9_-]+$/.test(cfg.projectToken || '') && ['https://us.i.posthog.com','https://eu.i.posthog.com'].includes(cfg.apiHost) && location.protocol === 'https:';
  let choice = null, initialized = false, ready = false, pageSent = false, failed = false;
  const $ = id => document.getElementById(id);
  try { const v = localStorage.getItem(KEY); if (v === 'allow' || v === 'deny') choice = v; } catch {}
  const events = new Set(['game_started','game_completed','game_abandoned','tournament_started','tournament_completed','statistics_viewed','player_radar_viewed','rules_viewed','achievements_viewed']);
  const pending = [];
  const allowed = () => configured && choice === 'allow';
  const safeProps = p => {
    const out = {app_name:'ccc',edition:'free',app_version:'1.0'};
    for (const k of ['variant','mode','length']) if (typeof p?.[k] === 'string' && /^[A-Za-z0-9_ -]{1,40}$/.test(p[k])) out[k] = p[k];
    return out;
  };
  function capture(name, p={}) {
    if (!allowed() || failed || !events.has(name)) return;
    const props = safeProps(p);
    if (!ready) { if (pending.length < 30) pending.push([name,props]); return; }
    try { window.posthog.capture(name,props); } catch {}
  }
  function pageview() {
    if (!allowed() || !ready || pageSent) return;
    pageSent = true;
    try { window.posthog.capture('$pageview',safeProps({})); } catch {}
  }
  function status() {
    const toggle = $('analytics-toggle'), label = $('analytics-status');
    if (!toggle || !label) return;
    toggle.disabled = !configured;
    toggle.checked = allowed();
    label.textContent = !configured ? 'アクセス解析は未設定です。データは送信されません。' : failed ? '計測サービスに接続できません。ゲームはそのまま遊べます。' : allowed() ? 'アクセス解析：許可済み' : 'アクセス解析：停止中';
  }
  function start() {
    if (!allowed() || initialized) return;
    initialized = true;
    // Official HTML snippet protocol: queue init, then load the browser SDK.
    const ph = window.posthog = [];
    ph._i = []; ph.__SV = 1; ph.people = [];
    for (const name of ['capture','opt_in_capturing','opt_out_capturing','stopSessionRecording','set_config']) ph[name] = (...args) => ph.push([name,...args]);
    ph.init = (token, options) => ph._i.push([token,options,'posthog']);
    ph.init(cfg.projectToken, {
      api_host:cfg.apiHost, defaults:'2025-05-24', person_profiles:'never',
      autocapture:false, capture_pageview:false, capture_pageleave:false,
      disable_session_recording:true, disable_surveys:true, disable_web_experiments:true,
      capture_exceptions:false, capture_performance:false, capture_web_vitals:false, enable_heatmaps:false, disable_external_dependency_loading:true,
      before_send(event) {
        if (!allowed() || !event || (event.event !== '$pageview' && !events.has(event.event))) return null;
        return {...event,properties:{...event.properties,app_name:'ccc',edition:'free',app_version:'1.0'}};
      },
      advanced_disable_feature_flags:true, advanced_disable_decide:true, opt_in_site_apps:false,
      persistence:'localStorage', respect_dnt:true,
      opt_out_capturing_by_default:true,
      loaded(instance) {
        if (!allowed()) { try{instance.opt_out_capturing();}catch{} return; }
        ready=true; try { instance.opt_in_capturing({captureEventName:false}); } catch {}
        pageview(); for (const [name,props] of pending.splice(0)) capture(name,props);
      }
    });
    const script = document.createElement('script'); script.async=true; script.crossOrigin='anonymous';
    script.src=cfg.apiHost.replace('.i.posthog.com','-assets.i.posthog.com')+'/static/array.js';
    script.onerror=()=>{failed=true;pending.length=0;status();}; document.head.append(script);
  }
  function choose(value) {
    choice=value; try { localStorage.setItem(KEY,value); } catch {}
    if (value==='deny') {
      pending.length=0;
      if (initialized) {try{window.posthog.opt_out_capturing();}catch{}}
    } else if (allowed()) {
      if (!initialized) start();
      else if (ready) {try{window.posthog.opt_in_capturing({captureEventName:false});}catch{} pageview();}
    }
    const dlg=$('analytics-consent'); if(dlg?.open) dlg.close(); status();
  }
  function prompt() {
    if (!configured || choice !== null) return;
    const dlg=$('analytics-consent');
    if (dlg && !dlg.open && !$('audio-terms')?.open && !$('mobile-rotate-gate')?.open) {try{dlg.showModal();}catch{}}
  }
  window.CCCAnalytics = Object.freeze({capture});
  window.addEventListener('DOMContentLoaded',()=>{
    $('analytics-allow').addEventListener('click',()=>choose('allow'));
    $('analytics-deny').addEventListener('click',()=>choose('deny'));
    $('analytics-consent').addEventListener('cancel',e=>{e.preventDefault();choose('deny');});
    $('analytics-toggle').addEventListener('change',e=>choose(e.target.checked?'allow':'deny'));
    $('audio-terms').addEventListener('close',()=>setTimeout(prompt,100));
    $('mobile-rotate-gate').addEventListener('close',()=>setTimeout(prompt,100));
    window.addEventListener('storage',e=>{if(e.key===KEY||e.key===null){const v=e.key===null?'deny':e.newValue==='allow'?'allow':'deny';choice=v;if(v==='deny'){pending.length=0;if(initialized)try{window.posthog.opt_out_capturing();}catch{}}else if(allowed()){if(!initialized)start();else if(ready)try{window.posthog.opt_in_capturing({captureEventName:false});}catch{}}status();}});
    status(); if(allowed())start(); else setTimeout(prompt,250);
  });
})();
