import * as sessionManager from '../game.mjs';
import * as interactionGuard from './interaction-guard.mjs';
import { resolveEquities } from './presentation-controller.mjs';

export const PLAY_CONTROLLER_VERSION = '0.4';

const sameToken = (a, b) =>
  !!a && !!b && a.handId === b.handId && a.revision === b.revision && a.generation === b.generation;
const reject = (code) => ({ ok: false, code });
/** No DOM, storage, or poker-rule calculations. One CPU command per timer. */
class PlayController {
  #session = null;
  #timer = null;
  #epoch = 0;
  #busy = false;
  #paused = false;
  #block = new Set();
  #error = null;
  #notice = '';
  #cursor = 0;
  #events = [];
  #folded = false;
  #speed = 'NORMAL';
  #fastAfterFold = true;
  #disposed = false;
  #frames = [];
  #cancelEquity = null;
  constructor({
    onChange = () => {},
    schedule = (fn, ms) => setTimeout(fn, ms),
    cancel = (id) => clearTimeout(id),
    canRun = () => true,
    delays = { NORMAL: 500, FAST: 100 },
    presentation = null,
  } = {}) {
    this.onChange = onChange;
    this.schedule = schedule;
    this.cancel = cancel;
    this.canRun = canRun;
    this.delays = delays;
    this.presentation = presentation;
  }
  get snapshot() {
    const view = this.#session?.getView() ?? null;
    return {
      view,
      interactionToken: this.#context(view),
      paused: this.#paused,
      blocked: [...this.#block],
      busy: this.#busy,
      error: this.#error,
      notice: this.#notice,
      speed: this.#speed,
      fastAfterFold: this.#fastAfterFold,
      effectiveSpeed: this.#folded && this.#fastAfterFold ? 'FAST' : this.#speed,
      presentation: this.#frames[0] ? structuredClone(this.#frames[0]) : null,
      displaySettings: this.presentation?.effective ?? null,
      events: structuredClone(this.#events),
      result: view?.phase === 'SESSION_END' ? this.#session.getResult() : null,
    };
  }
  #context(v) {
    return v
      ? Object.freeze({
          epoch: this.#epoch,
          sessionId: v.sessionId,
          phase: v.phase,
          revisionToken: v.revisionToken ? Object.freeze({ ...v.revisionToken }) : null,
        })
      : null;
  }
  // UI commands require the context captured when the control was rendered.
  dispatch(context, command) {
    const v = this.#session?.getView();
    const now = this.#context(v);
    if (
      !context ||
      !now ||
      context.epoch !== now.epoch ||
      context.sessionId !== now.sessionId ||
      context.phase !== now.phase ||
      ((context.revisionToken || now.revisionToken) && !sameToken(context.revisionToken, now.revisionToken))
    )
      return reject('STALE_INTERACTION');
    if (command?.type === 'next') return this.nextHand();
    if (command?.type === 'resume') {
      if (!this.#paused || this.#block.size || !this.canRun() || this.#error) return reject('UNAVAILABLE');
      this.resume();
      return { ok: true };
    }
    if (command?.type === 'player') {
      if (!interactionGuard.permitsPlayerAction(v, command.action)) return reject('WRONG_ACTION_PHASE');
      return this.playerAction(context.revisionToken, command.action);
    }
    return reject('INVALID_COMMAND');
  }
  #invalidate() {
    try {
      this.sound?.cancelBatch();
    } catch {}
    this.#cancelEquity?.();
    this.#cancelEquity = null;
    this.#frames = [];
    this.#epoch++;
    if (this.#timer !== null) {
      this.cancel(this.#timer);
      this.#timer = null;
    }
  }
  #publish() {
    try {
      this.sound?.frame(this.#frames[0] ?? null);
    } catch {}
    this.onChange(this.snapshot);
  }
  #allowed() {
    return (
      !this.#disposed && !this.#paused && !this.#busy && !this.#error && !this.#block.size && this.canRun()
    );
  }
  #ready() {
    this.#publish();
    this.#arm();
  }
  #arm() {
    if (this.#timer !== null || !this.#allowed() || !this.#session) return;
    if (this.#frames.length) {
      const frame = this.#frames[0],
        epoch = this.#epoch;
      this.#timer = this.schedule(() => {
        if (epoch !== this.#epoch || this.#frames[0] !== frame) return;
        this.#timer = null;
        if (!this.#allowed()) {
          this.#invalidate();
          this.#publish();
          return;
        }
        this.#frames.shift();
        if (!this.#frames.length) this.#epoch++;
        this.#ready();
      }, frame.duration);
      return;
    }
    const v = this.#session.getView();
    if (v.phase !== 'HAND_ACTIVE' || !v.hand?.actor || v.hand.actor === 'player') return;
    const session = this.#session,
      token = v.revisionToken,
      epoch = this.#epoch;
    this.#timer = this.schedule(
      () => {
        if (epoch !== this.#epoch || session !== this.#session) return;
        this.#timer = null;
        if (!this.#allowed()) return;
        const now = session.getView();
        if (!sameToken(token, now.revisionToken) || now.hand?.actor === 'player' || !now.hand?.actor) return;
        this.#run(() => {
          const r = session.stepCPU(token);
          if (!r.ok) this.#error = r.code;
          return r;
        });
      },
      this.delays[this.#folded && this.#fastAfterFold ? 'FAST' : this.#speed],
    );
  }
  #consume(events) {
    for (const e of events) {
      if (e.seq <= this.#cursor) continue;
      this.#cursor = e.seq;
      if (e.type === 'HAND_STARTED') {
        this.#events = [];
        this.#folded = false;
      }
      if (e.type === 'HAND_EVENT') {
        this.#events.push(e);
        if (e.event.type === 'action' && e.event.id === 'player' && e.event.action === 'fold')
          this.#folded = true;
      }
    }
  }
  #run(fn) {
    this.#invalidate();
    this.#busy = true;
    this.#notice = '';
    let res;
    try {
      res = fn();
      if (res.ok) {
        this.#consume(res.events ?? []);
        const v = this.#session.getView();
        if (
          this.presentation &&
          !this.#paused &&
          !this.#block.size &&
          this.canRun() &&
          !v.paused &&
          !v.suspendRequested
        ) {
          this.#frames = this.presentation.plan(
            res.events ?? [],
            this.#folded && this.#fastAfterFold ? 'FAST' : this.#speed,
            { deferEquity: true },
          );
          const epoch = this.#epoch;
          this.#cancelEquity = resolveEquities(this.#frames, (f) => {
            if (epoch === this.#epoch && !this.#busy && this.#frames[0] === f) this.#publish();
          });
        }
        try {
          this.sound?.plan(res.events ?? [], this.#frames);
        } catch {}
      } else {
        this.#notice = res.code;
        if (this.#session?.getView().phase === 'ERROR' || res.code === 'INVARIANT_FAILED')
          this.#error = res.code;
      }
    } catch (e) {
      this.#error = 'CONTROLLER_ERROR';
      res = reject(this.#error);
    } finally {
      this.#busy = false;
    }
    this.#ready();
    return res;
  }
  newSession({ mode = 'FREE_PLAY', identityMode = 'mask', variantId = 'NLH', seed, freePlayLength } = {}) {
    if (this.#disposed || this.#busy) return reject('UNAVAILABLE');
    this.#invalidate();
    try {
      this.#session = new sessionManager.SessionManager({
        mode,
        variantId,
        identityMode,
        ...(freePlayLength === undefined ? {} : { freePlayLength }),
        ...(seed === undefined ? {} : { seed }),
      });
    } catch (e) {
      this.#error = 'INVALID_CONFIG';
      this.#ready();
      return reject(this.#error);
    }
    this.#cursor = this.#session.getView().lastEventSeq;
    this.#events = [];
    this.#folded = false;
    this.#paused = this.#block.size > 0;
    this.#error = null;
    this.#notice = '';
    this.#ready();
    return { ok: true };
  }
  checkpoint() {
    const v = this.#session?.getView();
    return v?.canSave ? this.#session.exportState() : null;
  }
  restoreSession(state) {
    if (this.#disposed || this.#busy) return reject('UNAVAILABLE');
    let session;
    try {
      session = sessionManager.SessionManager.restore(state);
    } catch {
      return reject('INVALID_SAVE');
    }
    this.#invalidate();
    this.#session = session;
    const v = session.getView();
    this.#cursor = v.lastEventSeq;
    this.#events = [];
    this.#folded = false;
    this.#paused = v.paused || this.#block.size > 0;
    this.#error = null;
    this.#notice = '';
    this.#ready();
    return { ok: true };
  }
  requestSuspend() {
    if (this.#disposed || this.#busy || !this.#session || this.#error) return reject('UNAVAILABLE');
    return this.#run(() => this.#session.requestSuspend());
  }
  nextHand() {
    if (this.#frames.length || !this.#allowed() || !this.#session) return reject('UNAVAILABLE');
    const v = this.#session.getView();
    if (!v.canStartNextHand) return reject('INVALID_STATE');
    return this.#run(() => this.#session.startNextHand());
  }
  playerAction(token, action) {
    if (this.#frames.length || !this.#allowed() || !this.#session) return reject('UNAVAILABLE');
    const v = this.#session.getView();
    if (v.hand?.actor !== 'player' || !sameToken(token, v.revisionToken)) return reject('STALE_ACTION');
    return this.#run(() => this.#session.submitPlayerAction({ ...token, action }));
  }
  pause() {
    if (this.#disposed) return;
    this.#paused = true;
    this.#invalidate();
    this.#ready();
  }
  resume() {
    if (this.#disposed || this.#block.size || !this.canRun() || this.#error) return;
    this.#paused = false;
    this.#invalidate();
    if (this.#session?.getView().paused) return this.#run(() => this.#session.resume());
    this.#ready();
  }
  setBlocked(reason, active) {
    if (this.#disposed) return;
    const had = this.#block.has(reason);
    if (had === !!active) return;
    if (active) {
      this.#block.add(reason);
      this.#paused = true;
    } else this.#block.delete(reason);
    this.#invalidate();
    this.#ready();
  }
  setSpeed(speed, fastAfterFold = this.#fastAfterFold, settings = null) {
    if (!['NORMAL', 'FAST'].includes(speed) || typeof fastAfterFold !== 'boolean')
      return reject('INVALID_SETTING');
    if (settings && this.presentation) {
      try {
        this.presentation.configure(settings);
      } catch {
        return reject('INVALID_SETTING');
      }
    }
    this.#speed = speed;
    this.#fastAfterFold = fastAfterFold;
    this.#invalidate();
    this.#ready();
    return { ok: true };
  }
  reset() {
    if (this.#disposed || this.#busy) return reject('UNAVAILABLE');
    this.#invalidate();
    this.#session = null;
    this.#cursor = 0;
    this.#events = [];
    this.#error = null;
    this.#notice = '';
    this.#folded = false;
    this.#paused = this.#block.size > 0;
    this.#ready();
    return { ok: true };
  }
  dispose() {
    this.#disposed = true;
    this.#invalidate();
    this.#session = null;
  }
}
export { PlayController };
