import { createEquityWorker } from './resources.mjs';
import { calculate as publicEquity } from './public-equity.mjs';

// Presentation is a consumer of public events, never a poker state machine.
export const PRESENTATION_VERSION = '0.2';
export const TIMINGS = Object.freeze({
  NORMAL: Object.freeze({ deal: 350, chips: 250, street: 400, result: 1500 }),
  FAST: Object.freeze({ deal: 100, chips: 100, street: 150, result: 800 }),
});
class PresentationController {
  #settings = {
    animation: true,
    allInAnimation: true,
    allInEquity: true,
    visualEffects: true,
    batterySaver: false,
  };
  configure(settings) {
    settings = { allInAnimation: true, allInEquity: true, ...settings };
    for (const k of Object.keys(this.#settings))
      if (typeof settings[k] !== 'boolean') throw Error('INVALID_PRESENTATION_SETTING');
    this.#settings = {
      animation: settings.animation,
      allInAnimation: settings.allInAnimation,
      allInEquity: settings.allInEquity,
      visualEffects: settings.visualEffects,
      batterySaver: settings.batterySaver,
    };
  }
  get effective() {
    const { animation, allInAnimation, allInEquity, visualEffects, batterySaver } = this.#settings;
    return {
      animation,
      allInAnimation,
      allInEquity,
      visualEffects: visualEffects && !batterySaver,
      batterySaver,
      fps: animation ? (batterySaver ? 30 : 60) : 0,
    };
  }
  plan(events, speed, { deferEquity = false } = {}) {
    const p = this.effective,
      t = TIMINGS[speed],
      frames = [];
    const add = (kind, event, ms) =>
      frames.push({
        kind,
        event,
        duration: ms,
        motion: p.animation,
        fps: p.fps,
        effects: p.visualEffects,
        eco: p.batterySaver,
      });
    const reveal = events.find((x) => x.type === 'HAND_EVENT' && x.event.type === 'all_in_reveal');
    if (reveal && (!p.animation || !p.allInAnimation)) return [];
    let open = null;
    const equity = () => {
      if (!p.allInEquity) return;
      if (deferEquity) {
        open.equityPending = true;
        return;
      }
      try {
        open.equity = publicEquity(open);
      } catch {
        open.equity = null;
      }
    };
    const allInMs = speed === 'FAST' ? 300 : 800,
      riverMs = speed === 'FAST' ? 500 : 2000;
    for (const envelope of events) {
      if (envelope.type !== 'HAND_EVENT') continue;
      const e = envelope.event;
      if (e.type === 'all_in_reveal') {
        open = {
          hands: structuredClone(e.hands),
          boards: structuredClone(e.boards),
          variantId: e.variantId,
          pots: structuredClone(e.pots),
          order: structuredClone(e.order),
        };
        equity();
        add('allin', { ...structuredClone(open), label: 'ALL-IN SHOWDOWN' }, allInMs);
      } else if (open && e.type === 'board_revealed') {
        if (String(e.street).toLowerCase() === 'river')
          add('allin', { ...structuredClone(open), label: 'RIVER', riverWait: true }, riverMs);
        open.boards = structuredClone(e.boards);
        equity();
        add('allin', { ...structuredClone(open), label: String(e.street).toUpperCase() }, allInMs);
      } else if (e.type === 'hole_dealt' && p.animation) add('deal', { count: e.countPerPlayer }, t.deal);
      else if (e.type === 'action' && e.paid > 0 && p.animation)
        add('chips', { id: e.id, paid: e.paid, action: e.lastAction ?? e.action, allIn: !!e.allIn }, t.chips);
      else if (e.type === 'board_revealed')
        add(
          'street',
          {
            street: e.street,
            cardsByBoard: structuredClone(e.boards ?? e.cardsByBoard ?? [e.board ?? e.cards]),
          },
          t.street,
        );
      // Show settlement only after all preceding events. No private hole cards in frames.
      else if (e.type === 'hand_completed') add('result', { reason: e.result.reason }, t.result);
    }
    return frames;
  }
}
export { PresentationController };
// Worker source is assembled from the existing bundled pure modules; no external files/network.
export const resolveEquities = function (frames, onUpdate) {
  const groups = new Map();
  for (const f of frames)
    if (f.event.equityPending) {
      const { variantId, hands, boards, pots, order } = f.event,
        input = { variantId, hands, boards, pots, order };
      const key = JSON.stringify(input);
      if (!groups.has(key)) groups.set(key, { input, frames: [] });
      groups.get(key).frames.push(f);
    }
  const jobs = [...groups.values()];
  if (!jobs.length) return () => {};
  let worker = null,
    stopped = false;
  const close = () => {
    if (stopped) return;
    stopped = true;
    worker?.terminate();
  };
  const fail = () => {
    for (const job of jobs)
      for (const f of job.frames)
        if (f.event.equityPending) {
          delete f.event.equityPending;
          f.event.equityUnavailable = true;
          onUpdate(f);
        }
    close();
  };
  try {
    worker = createEquityWorker();
    let remaining = jobs.length;
    worker.onmessage = ({ data }) => {
      if (stopped) return;
      const job = jobs[data.id];
      if (!job) return;
      for (const f of job.frames) {
        delete f.event.equityPending;
        if (data.q) f.event.equity = data.q;
        else f.event.equityUnavailable = true;
        onUpdate(f);
      }
      if (--remaining === 0) close();
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    jobs.forEach((job, id) => worker.postMessage({ id, input: job.input }));
  } catch {
    fail();
  }
  return close;
};
