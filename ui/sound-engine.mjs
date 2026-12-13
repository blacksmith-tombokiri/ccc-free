import { readAudio } from './resources.mjs';

// STEP 6D: independent, fail-silent audio. No game rule or save-data mutation.
const PACK = {
  key: 'qNjaV/47QubeLAlMFuyf4bBJH74zkVfzc/LLy6Va0Fc=',
  assets: {
    entrance: { iv: 'kqCRuroN5fCs4vSi', path: '../assets/audio/bgm/entrance.enc' },
    play1: { iv: '7XL21+/aDTxZxTMW', path: '../assets/audio/bgm/play1.enc' },
    play2: { iv: '9VmzCdnBYTAUFkC9', path: '../assets/audio/bgm/play2.enc' },
    result: { iv: 'oDMOPgHVPKc8dSC+', path: '../assets/audio/bgm/result.enc' },
    deal: { path: '../assets/audio/se/deal.ogg' },
    flip: { path: '../assets/audio/se/flip.ogg' },
    discard: { path: '../assets/audio/se/discard.ogg' },
    check: { path: '../assets/audio/se/check.ogg' },
    bet: { path: '../assets/audio/se/bet.ogg' },
    allin: { path: '../assets/audio/se/allin.ogg' },
    pot: { path: '../assets/audio/se/pot.ogg' },
    scoop: { path: '../assets/audio/se/scoop.ogg' },
    select: { path: '../assets/audio/se/select.ogg' },
    confirm: { path: '../assets/audio/se/confirm.ogg' },
    back: { path: '../assets/audio/se/back.ogg' },
    turn: { path: '../assets/audio/se/turn.ogg' },
    blind: { path: '../assets/audio/se/blind.ogg' },
    eliminated: { path: '../assets/audio/se/eliminated.ogg' },
    clear: { path: '../assets/audio/jingles/clear.ogg' },
    complete: { path: '../assets/audio/jingles/complete.ogg' },
    over: { path: '../assets/audio/jingles/over.ogg' },
    champion: { path: '../assets/audio/jingles/champion.ogg' },
    achievement: { path: '../assets/audio/jingles/achievement.ogg' },
  },
};
const BGM = new Set(['entrance', 'play1', 'play2', 'result']);
const JINGLES = {
  CLEAR: 'clear',
  FINISHED: 'complete',
  GAME_OVER: 'over',
  CHAMPION: 'champion',
  ELIMINATED: 'over',
};
const label = {
  entrance: 'Code.241',
  play1: 'Retro-romantica',
  play2: 'Friday Cocktail',
  result: 'Night Cruise',
};
const defaults = { bgm: 35, se: 70, mode: 'both', mute: false };
const $ = (id) => document.getElementById(id);
const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};
const bytes = (s) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
const clamp = (v, f) => (Number.isFinite(+v) ? Math.min(100, Math.max(0, +v)) : f);
function cueGroups(events, frames, priorReveal = false) {
  const groups = Array.from({ length: frames.length + 1 }, () => []);
  let i = 0,
    revealed = priorReveal,
    eliminated = false;
  const put = (id, delay = 0) => groups[i].push({ id, delay });
  const match = (kind, test = () => true) => {
    if (frames[i]?.kind === kind && test(frames[i].event)) {
      i++;
      return true;
    }
    return false;
  };
  for (const x of events) {
    if (x.type === 'HAND_STARTED') {
      revealed = false;
      continue;
    }
    if (x.type === 'BLIND_LEVEL_CHANGED') {
      put('blind');
      continue;
    }
    if (x.type === 'PLAYER_ELIMINATED' && x.id !== 'player') {
      eliminated = true;
      continue;
    }
    if (x.type !== 'HAND_EVENT') continue;
    const e = x.event;
    if (e.type === 'hole_dealt') {
      put('deal');
      match('deal');
    } else if (e.type === 'action') {
      if (e.action === 'fold') put('discard');
      else if (e.action === 'check') put('check');
      else if (e.paid > 0) {
        put(e.allIn ? 'allin' : 'bet');
        match('chips', (f) => f.id === e.id);
      }
    } else if (e.type === 'discard_completed') put('discard');
    else if (e.type === 'all_in_reveal') {
      if (!revealed) put('flip');
      revealed = true;
      match('allin', (f) => f.label === 'ALL-IN SHOWDOWN');
    } else if (e.type === 'board_revealed') {
      if (frames[i]?.kind === 'allin' && frames[i].event.riverWait) i++;
      put('flip');
      if (!match('street')) match('allin', (f) => !f.riverWait);
    } else if (e.type === 'showdown') {
      if (!revealed) {
        put('flip');
        revealed = true;
      }
    } else if (e.type === 'hand_completed') {
      put('pot');
      if (e.result?.reason === 'showdown' && e.result.potResults?.some((p) => p.scoopWinner))
        put('scoop', 1140);
      match('result');
    }
  }
  if (eliminated) {
    const k = Math.max(0, i - 1);
    groups[k].push({ id: 'eliminated', delay: 220 });
  }
  return { groups, revealed };
}
class SoundEngine {
  constructor() {
    let saved = {};
    try {
      saved = JSON.parse(read('ccc.sound.v1') || '{}') || {};
    } catch {}
    this.settings = {
      bgm: clamp(saved.bgm, 35),
      se: clamp(saved.se, 70),
      mode: ['both', 'one', 'two'].includes(saved.mode) ? saved.mode : 'both',
      mute: !!saved.mute,
    };
    this.accepted = read('ccc.audioTerms.20261201') === 'yes';
    this.ctx = null;
    this.key = null;
    this.buffers = new Map();
    this.loading = new Map();
    this.scene = 'entrance';
    this.track = null;
    this.music = null;
    this.generation = 0;
    this.effectEpoch = 0;
    this.effects = new Set();
    this.jingleGeneration = 0;
    this.jingleNodes = [];
    this.lastEffect = new Map();
    this.batch = null;
    this.revealed = false;
    this.lastTurn = null;
    this.lastSession = null;
    this.ready = false;
    this.error = '';
    this.resultId = null;
    this.resultMusicGate = false;
    this.uiBound = false;
  }
  status() {
    const node = $('sound-status');
    if (node)
      node.textContent =
        this.error ||
        (!this.ctx
          ? '操作するとサウンドが有効になります。'
          : this.settings.mute
            ? 'MUTED'
            : this.ctx.state !== 'running'
              ? 'サウンドを再開するには画面を操作してください。'
              : this.track
                ? 'NOW PLAYING · ' + label[this.track]
                : 'SOUND READY');
    const b = $('sound-toggle');
    if (b) {
      b.textContent = this.settings.mute
        ? 'SOUND OFF'
        : this.ctx?.state === 'running'
          ? 'SOUND ON'
          : 'ENABLE SOUND';
      b.setAttribute('aria-pressed', String(!!this.ctx && !this.settings.mute));
    }
  }
  apply(patch) {
    const prev = this.settings.mode;
    Object.assign(this.settings, patch);
    write('ccc.sound.v1', JSON.stringify(this.settings));
    this.volumes();
    if (this.settings.mute) {
      this.stopJingles();
      this.stopEffects();
      this.resultMusicGate = false;
    }
    if (this.scene === 'play' && prev !== this.settings.mode) {
      this.changeTrack(this.settings.mode === 'two' ? 'play2' : 'play1', true);
    } else if (!this.music && this.ready) this.syncMusic();
    this.syncControls();
    this.status();
  }
  volumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.bgmGain.gain.setTargetAtTime(this.settings.mute ? 0 : this.settings.bgm / 100, t, 0.035);
    this.seGain.gain.setTargetAtTime(this.settings.mute ? 0 : this.settings.se / 100, t, 0.025);
  }
  async unlock() {
    if (!this.accepted || document.hidden) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) throw Error('Web Audio API unavailable');
        this.ctx = new AC();
        this.bgmGain = this.ctx.createGain();
        this.duck = this.ctx.createGain();
        this.seGain = this.ctx.createGain();
        this.bgmGain.connect(this.duck);
        this.duck.connect(this.ctx.destination);
        this.seGain.connect(this.ctx.destination);
        this.volumes();
        this.ctx.onstatechange = () => this.status();
      }
      if (this.ctx.state !== 'running') await this.ctx.resume();
      if (this.ctx.state !== 'running') return;
      if (!this.ready) {
        this.ready = true;
        this.syncMusic();
        Promise.allSettled(
          Object.keys(PACK.assets)
            .filter((k) => !BGM.has(k))
            .map((k) => this.load(k)),
        );
      } else this.syncMusic();
      this.status();
    } catch (e) {
      this.error = 'サウンドを開始できません。この端末では無音でプレイできます。';
      this.status();
    }
  }
  async load(id) {
    if (this.buffers.has(id)) return this.buffers.get(id);
    if (this.loading.has(id)) return this.loading.get(id);
    const promise = (async () => {
      const a = PACK.assets[id];
      if (!a) throw Error('unknown audio');
      let raw = await readAudio(a.path);
      if (a.iv) {
        if (!globalThis.crypto?.subtle) throw Error('secure Web Crypto unavailable');
        this.key ??= crypto.subtle.importKey('raw', bytes(PACK.key), { name: 'AES-GCM' }, false, ['decrypt']);
        raw = await crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: bytes(a.iv), additionalData: new TextEncoder().encode(id) },
          await this.key,
          raw,
        );
      }

      const b = await this.ctx.decodeAudioData(raw);
      this.buffers.set(id, b);
      return b;
    })();
    this.loading.set(id, promise);
    try {
      return await promise;
    } finally {
      this.loading.delete(id);
    }
  }
  prune() {
    for (const id of BGM)
      if (
        id !== this.track &&
        id !== this.pendingTrack &&
        !(this.scene === 'play' && this.settings.mode === 'both' && (id === 'play1' || id === 'play2'))
      )
        this.buffers.delete(id);
  }
  fadeStop(node, duration = 0.65) {
    if (!node) return;
    try {
      const t = this.ctx.currentTime;
      node.g.gain.cancelScheduledValues(t);
      node.g.gain.setTargetAtTime(0, t, duration / 4);
      node.s.onended = () => {
        try {
          node.s.disconnect();
          node.g.disconnect();
        } catch {}
      };
      node.s.stop(t + duration);
    } catch {}
  }
  async changeTrack(id, force = false) {
    if (!this.ready || !this.ctx || document.hidden || this.resultMusicGate) return;
    if (!force && (this.pendingTrack === id || (this.track === id && this.music))) return;
    const token = ++this.generation;
    this.pendingTrack = id;
    try {
      const b = await this.load(id);
      if (token !== this.generation || document.hidden || this.resultMusicGate) {
        if (token !== this.generation) this.prune();
        return;
      }
      const ctx = this.ctx,
        t = ctx.currentTime,
        old = this.music;
      const s = ctx.createBufferSource(),
        g = ctx.createGain();
      s.buffer = b;
      s.loop = !(this.scene === 'play' && this.settings.mode === 'both');
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.7);
      s.connect(g);
      g.connect(this.bgmGain);
      const node = { s, g, id };
      this.music = node;
      this.track = id;
      this.pendingTrack = null;
      s.onended = () => {
        if (this.music !== node) return;
        this.music = null;
        try {
          s.disconnect();
          g.disconnect();
        } catch {}
        if (this.scene === 'play' && this.settings.mode === 'both')
          this.changeTrack(id === 'play1' ? 'play2' : 'play1', true);
        else this.syncMusic();
      };
      s.start();
      this.fadeStop(old);
      this.prune();
      this.error = '';
      this.status();
      if (this.scene === 'play' && this.settings.mode === 'both')
        this.load(id === 'play1' ? 'play2' : 'play1')
          .then(() => this.prune())
          .catch(() => {});
    } catch (e) {
      if (token === this.generation) {
        this.pendingTrack = null;
        this.error = 'BGMの再生に失敗しました。SEとゲームは継続できます。';
        this.status();
      }
    }
  }
  syncMusic() {
    if (!this.ready || this.resultMusicGate || document.hidden) return;
    const id =
      this.scene === 'play'
        ? this.settings.mode === 'two'
          ? 'play2'
          : this.settings.mode === 'one'
            ? 'play1'
            : ['play1', 'play2'].includes(this.pendingTrack)
              ? this.pendingTrack
              : ['play1', 'play2'].includes(this.track)
                ? this.track
                : 'play1'
        : this.scene === 'result'
          ? 'result'
          : 'entrance';
    this.changeTrack(id);
  }
  setScene(scene, hold = false) {
    if (scene === this.scene && !hold) {
      this.syncMusic();
      return;
    }
    if (scene !== this.scene) {
      this.scene = scene;
      this.stopEffects();
      this.stopJingles();
      this.generation++;
      this.pendingTrack = null;
      this.resultMusicGate = hold;
    }
    if (hold) {
      this.generation++;
      this.pendingTrack = null;
      this.resultMusicGate = true;
      this.fadeStop(this.music);
      this.music = null;
      this.track = null;
    } else {
      this.resultMusicGate = false;
      this.syncMusic();
    }
    this.status();
  }
  screen(screen, from, fresh = false) {
    const scene =
      screen === 'live'
        ? 'play'
        : screen === 'last-result'
          ? 'result'
          : screen === 'settings' && from === 'live'
            ? 'play'
            : screen === 'guide' || screen === 'players'
              ? this.scene
              : 'entrance';
    this.setScene(scene, fresh);
  }
  stopEffects() {
    this.effectEpoch++;
    for (const x of this.effects) {
      try {
        x.stop();
      } catch {}
    }
    this.effects.clear();
    this.lastEffect.clear();
  }
  async effect(id, delay = 0) {
    if (!this.ready || this.settings.mute || document.hidden || this.ctx?.state !== 'running') return;
    const ctx = this.ctx,
      gen = this.effectEpoch;
    const stamp = ctx.currentTime + delay / 1000;
    const last = this.lastEffect.get(id);
    if (last !== undefined && Math.abs(stamp - last) < (id === 'check' ? 0.36 : 0.1)) return;
    this.lastEffect.set(id, stamp);
    try {
      const b = await this.load(id);
      if (gen !== this.effectEpoch || document.hidden || this.settings.mute || ctx.state !== 'running')
        return;
      if (this.effects.size >= 5) {
        const first = this.effects.values().next().value;
        try {
          first.stop();
        } catch {}
        this.effects.delete(first);
      }
      const s = ctx.createBufferSource(),
        g = ctx.createGain();
      s.buffer = b;
      g.gain.value =
        {
          select: 0.55,
          back: 0.55,
          confirm: 0.7,
          turn: 0.65,
          blind: 0.7,
          eliminated: 0.7,
          allin: 1,
          pot: 0.85,
          scoop: 0.85,
        }[id] ?? 0.8;
      s.connect(g);
      g.connect(this.seGain);
      this.effects.add(s);
      s.onended = () => {
        this.effects.delete(s);
        s.disconnect();
        g.disconnect();
      };
      s.start(Math.max(ctx.currentTime, stamp));
    } catch {}
  }
  cancelBatch() {
    this.batch = null;
  }
  plan(events, frames) {
    const x = cueGroups(events, frames, this.revealed);
    this.revealed = x.revealed;
    this.batch = { frames: frames.slice(), groups: x.groups, played: new Set() };
  }
  frame(frame) {
    const b = this.batch;
    if (!b) return;
    const index = frame ? b.frames.indexOf(frame) : b.frames.length;
    if (index < 0 || b.played.has(index)) return;
    b.played.add(index);
    let stagger = 0;
    for (const cue of b.groups[index]) {
      this.effect(cue.id, cue.delay + stagger);
      if (!cue.delay) stagger += 75;
    }
    if (!frame) this.batch = null;
  }
  observe(s, screen) {
    const suspended = !!(s.paused || s.blocked.length || s.error);
    if (suspended && !this.wasSuspended) this.stopEffects();
    this.wasSuspended = suspended;
    const v = s.view;
    if (!v || v.sessionId !== this.lastSession) {
      this.lastSession = v?.sessionId ?? null;
      this.lastTurn = null;
      this.revealed = false;
    }
    if (
      screen !== 'live' ||
      s.paused ||
      s.blocked.length ||
      s.error ||
      s.presentation ||
      s.busy ||
      !v ||
      v.hand?.actor !== 'player'
    )
      return;
    const k = JSON.stringify(v.revisionToken);
    if (k === this.lastTurn) return;
    this.lastTurn = k;
    this.effect('turn', 80);
  }
  stopJingles() {
    this.jingleGeneration++;
    for (const n of this.jingleNodes) {
      try {
        n.stop();
      } catch {}
    }
    this.jingleNodes = [];
    if (this.duck && this.ctx) this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.08);
  }
  async freshResult(r, ach) {
    if (!r || this.resultId === r.sessionId) return;
    this.resultId = r.sessionId;
    this.setScene('result', true);
    this.stopEffects();
    this.stopJingles();
    const token = this.jingleGeneration,
      finish = () => {
        if (this.jingleGeneration !== token || this.scene !== 'result') return;
        this.resultMusicGate = false;
        this.syncMusic();
      };
    if (!this.ready || this.settings.mute || document.hidden) {
      finish();
      return;
    }
    try {
      const ids = [JINGLES[r.outcome.status], ...(ach ? ['achievement'] : [])].filter(Boolean),
        buffers = await Promise.all(ids.map((id) => this.load(id)));
      if (
        this.jingleGeneration !== token ||
        this.scene !== 'result' ||
        document.hidden ||
        this.settings.mute
      ) {
        finish();
        return;
      }
      let t = this.ctx.currentTime + 0.05;
      for (const [i, b] of buffers.entries()) {
        const s = this.ctx.createBufferSource();
        s.buffer = b;
        s.connect(this.seGain);
        this.jingleNodes.push(s);
        s.onended = () => {
          try {
            s.disconnect();
          } catch {}
          this.jingleNodes = this.jingleNodes.filter((n) => n !== s);
          if (i === buffers.length - 1) finish();
        };
        s.start(t);
        t += b.duration + 0.12;
      }
      if (!buffers.length) finish();
    } catch {
      finish();
    }
  }
  syncControls() {
    if (!$('sound-bgm')) return;
    $('sound-bgm').value = this.settings.bgm;
    $('sound-se').value = this.settings.se;
    $('sound-bgm-value').textContent = this.settings.bgm + '%';
    $('sound-se-value').textContent = this.settings.se + '%';
    $('sound-mode').value = this.settings.mode;
    $('sound-mute').checked = this.settings.mute;
  }
  bind() {
    if (this.uiBound) return;
    this.uiBound = true;
    this.syncControls();
    this.status();
    const dialog = $('audio-terms');
    if (!this.accepted) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute('open', '');
      }
    }
    dialog.addEventListener('cancel', (e) => e.preventDefault());
    for (const [id, muted] of [
      ['audio-accept', false],
      ['audio-silent', true],
    ])
      $(id).addEventListener('click', () => {
        this.accepted = true;
        write('ccc.audioTerms.20261201', 'yes');
        this.apply({ mute: muted });
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute('open');
        }
        this.unlock();
      });
    $('sound-toggle').addEventListener('click', () => {
      if (!this.accepted) return;
      if (!this.ctx || this.ctx.state !== 'running') {
        this.apply({ mute: false });
        this.unlock();
      } else this.apply({ mute: !this.settings.mute });
    });
    $('sound-bgm').addEventListener('input', (e) => this.apply({ bgm: clamp(e.target.value, 35) }));
    $('sound-se').addEventListener('input', (e) => this.apply({ se: clamp(e.target.value, 70) }));
    $('sound-mode').addEventListener('change', (e) => this.apply({ mode: e.target.value }));
    $('sound-mute').addEventListener('change', (e) => this.apply({ mute: e.target.checked }));
    $('sound-reset').addEventListener('click', () => this.apply({ ...defaults }));
    const gesture = () => {
      if (this.accepted && (!this.ready || this.ctx?.state !== 'running')) this.unlock();
    };
    document.addEventListener('pointerdown', gesture, true);
    document.addEventListener('keydown', gesture, true);
    document.addEventListener(
      'click',
      (e) => {
        const b = e.target.closest('button');
        if (
          !b ||
          b.disabled ||
          b.closest('#audio-terms') ||
          b.id === 'sound-toggle' ||
          b.id === 'sound-reset' ||
          b.closest('#actions,#table')
        )
          return;
        const name = b.id || '';
        queueMicrotask(() =>
          this.effect(
            /back|cancel|replace-no/.test(name)
              ? 'back'
              : /^(start|continue|replace-yes|result-again|play)$/.test(name)
                ? 'confirm'
                : 'select',
          ),
        );
      },
      true,
    );
    document.addEventListener('change', (e) => {
      if (e.target.matches('select:not(#sound-mode),input[type=checkbox]:not(#sound-mute)'))
        this.effect('select');
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.stopEffects();
        this.stopJingles();
        this.resultMusicGate = false;
        this.ctx.suspend().catch(() => {});
      } else if (this.accepted) {
        this.ctx
          .resume()
          .then(() => this.syncMusic())
          .catch(() => {});
      }
    });
  }
}
export { SoundEngine, cueGroups, JINGLES };
