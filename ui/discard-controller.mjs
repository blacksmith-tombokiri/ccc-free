export { discardModel };
export const DISCARD_CONTROLLER_VERSION = '0.1';
function discardModel(v) {
  const h = v?.hand;
  if (v?.phase !== 'HAND_ACTIVE' || h?.actor !== 'player' || h.phase !== 'discard') return null;
  const d = h.legalActions.find((a) => a.type === 'discard');
  if (
    !d ||
    !Number.isInteger(d.count) ||
    d.count < 1 ||
    d.holeCount !== h.players.player.hole.length ||
    d.count > d.holeCount ||
    h.players.player.hole.some((c) => !c)
  )
    return null;
  return { count: d.count, holeCount: d.holeCount };
}
const key = (t) =>
  t
    ? JSON.stringify([
        t.sessionId,
        t.phase,
        t.epoch,
        t.revisionToken?.handId,
        t.revisionToken?.revision,
        t.revisionToken?.generation,
      ])
    : null;
class DiscardController {
  #model = null;
  #key = null;
  #indices = new Set();
  sync(s) {
    const m =
      !s?.presentation && !s?.paused && !s?.blocked?.length && !s?.error ? discardModel(s?.view) : null;
    const k = m ? key(s.interactionToken) : null;
    if (k !== this.#key || !m) this.#indices.clear();
    this.#key = k;
    this.#model = m && k ? m : null;
  }
  get model() {
    return this.#model ? { ...this.#model } : null;
  }
  get indices() {
    return [...this.#indices].sort((a, b) => a - b);
  }
  get ready() {
    return !!this.#model && this.#indices.size === this.#model.count;
  }
  toggle(i, t) {
    if (
      !this.#model ||
      key(t) !== this.#key ||
      !Number.isSafeInteger(i) ||
      i < 0 ||
      i >= this.#model.holeCount
    )
      return false;
    if (this.#indices.has(i)) {
      this.#indices.delete(i);
      return true;
    }
    if (this.#indices.size === this.#model.count) return false;
    this.#indices.add(i);
    return true;
  }
  action(t) {
    return this.ready && key(t) === this.#key ? { type: 'discard', indices: this.indices } : null;
  }
}
export { DiscardController };
