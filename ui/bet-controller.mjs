export { legalRaise };
export { betModel };
// CCC BetController 0.1 / betting UI 0.3. Pure selection, no rule mutation.
export const BET_CONTROLLER_VERSION = '0.1';
export const BET_UI_VERSION = '0.3';
export const HOLD_TIMING = Object.freeze({ initial: 350, normal: 120, fast: 60, accelerateAt: 1000 });
function legalRaise(range, value) {
  const s = String(value);
  return (
    !!range &&
    /^[0-9]+$/.test(s) &&
    Number.isSafeInteger(Number(s)) &&
    Number(s) >= range.minTarget &&
    Number(s) <= range.maxTarget
  );
}
function betModel(hand) {
  if (!hand || hand.actor !== 'player' || (hand.phase && hand.phase !== 'betting')) return null;
  const range = hand.legalActions?.find((a) => a.type === 'raise_range');
  if (!range) return null;
  const contribution = hand.players.player.streetContribution;
  const pre =
    hand.street === 'Pre-Flop' &&
    !hand.actionHistory.some(
      (a) => a.type === 'action' && a.street === 'Pre-Flop' && a.action === 'raise_to',
    );
  const kind = pre ? 'pre-open' : range.opening ? 'post-open' : 'raise';
  const specs =
    kind === 'pre-open'
      ? [
          ['2BB', 2 * hand.bigBlind],
          ['2.5BB', 2.5 * hand.bigBlind],
          ['3BB', 3 * hand.bigBlind],
          ['4BB', 4 * hand.bigBlind],
        ]
      : kind === 'post-open'
        ? [
            ['⅓ POT', contribution + hand.pot / 3],
            ['½ POT', contribution + hand.pot / 2],
            ['⅔ POT', contribution + (hand.pot * 2) / 3],
          ]
        : [
            ['2.5×', 2.5 * hand.currentBet],
            ['3×', 3 * hand.currentBet],
            ['4×', 4 * hand.currentBet],
          ];
  const presets = [
    { id: 'min', label: 'MIN', target: range.minTarget },
    ...specs.map(([label, target], i) => ({ id: 'p' + i, label, target: Math.round(target) })),
    { id: 'max', label: range.allInTarget === range.maxTarget ? 'ALL-IN' : 'MAX', target: range.maxTarget },
  ].map((p) => ({ ...p, enabled: legalRaise(range, p.target) }));
  return {
    range,
    kind,
    verb: range.opening ? 'BET' : 'RAISE TO',
    presets,
    step: Math.max(1, Math.round(hand.bigBlind / 10)),
    bigBlind: hand.bigBlind,
    contribution,
    limit: hand.limit,
  };
}
class BetController {
  #key = null;
  #model = null;
  #draft = '';
  get model() {
    return this.#model;
  }
  get draft() {
    return this.#draft;
  }
  sync(view) {
    const m = betModel(view?.hand),
      key =
        m && view.revisionToken
          ? JSON.stringify([view.sessionId, view.phase, view.hand.phase, view.revisionToken])
          : null;
    if (!key || key !== this.#key) this.#draft = m ? String(m.range.minTarget) : '';
    this.#key = key;
    this.#model = key ? m : null;
    return this.state;
  }
  get state() {
    const m = this.#model,
      valid = legalRaise(m?.range, this.#draft),
      target = valid ? Number(this.#draft) : null;
    return {
      draft: this.#draft,
      valid,
      target,
      additional: valid ? target - m.contribution : null,
      bb: valid ? target / m.bigBlind : null,
    };
  }
  input(value) {
    if (this.#model) this.#draft = String(value);
    return this.state;
  }
  select(id) {
    const p = this.#model?.presets.find((p) => p.id === id);
    if (p?.enabled) this.#draft = String(p.target);
    return this.state;
  }
  adjust(direction) {
    const m = this.#model;
    if (!m || ![-1, 1].includes(direction)) return this.state;
    const s = this.#draft;
    const n = /^[0-9]+$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : m.range.minTarget;
    this.#draft = String(Math.max(m.range.minTarget, Math.min(m.range.maxTarget, n + direction * m.step)));
    return this.state;
  }
  action() {
    return this.state.valid ? { type: 'raise_to', target: this.state.target } : null;
  }
}
export { BetController };
/** Cancellable single timer. First step immediate; no rule action. */
class HoldRepeater {
  #timer = null;
  #epoch = 0;
  constructor({
    schedule = (fn, ms) => setTimeout(fn, ms),
    cancel = (id) => clearTimeout(id),
    now = () => performance.now(),
    timing = HOLD_TIMING,
  } = {}) {
    Object.assign(this, { schedule, cancel, now, timing });
  }
  stop() {
    this.#epoch++;
    if (this.#timer !== null) this.cancel(this.#timer);
    this.#timer = null;
  }
  start(step) {
    this.stop();
    const epoch = this.#epoch,
      start = this.now();
    const tick = () => {
      if (epoch !== this.#epoch) return;
      this.#timer = null;
      if (step() === false) {
        this.stop();
        return;
      }
      if (epoch !== this.#epoch) return;
      this.#timer = this.schedule(
        tick,
        this.now() - start >= this.timing.accelerateAt ? this.timing.fast : this.timing.normal,
      );
    };
    if (step() === false || epoch !== this.#epoch) return;
    this.#timer = this.schedule(tick, this.timing.initial);
  }
}
export { HoldRepeater };
