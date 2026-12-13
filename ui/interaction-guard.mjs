export { permitsPlayerAction };
// Render leases: a detached control never acquires the next turn's token.
class InteractionGuard {
  #lease = null;
  #bindings = new WeakMap();
  #gesture = null;
  begin(context) {
    this.#lease = Object.freeze({ context });
    return this.#lease;
  }
  bind(node) {
    if (this.#lease) this.#bindings.set(node, this.#lease);
  }
  current(node) {
    const lease = this.#bindings.get(node);
    return lease && lease === this.#lease ? lease : null;
  }
  press(node) {
    this.#gesture = node ? { node, lease: this.current(node) } : null;
  }
  cancelPress() {
    this.#gesture = null;
  }
  click(node, fromPointer) {
    const lease = this.current(node),
      gesture = this.#gesture;
    this.#gesture = null;
    if (!lease) return null;
    if (fromPointer && (!gesture || gesture.node !== node || gesture.lease !== lease)) return null;
    return lease;
  }
}
export { InteractionGuard };
// The engine still validates amounts and indices.
function permitsPlayerAction(view, action) {
  const h = view?.hand;
  if (view?.phase !== 'HAND_ACTIVE' || h?.actor !== 'player' || !action) return false;
  if (h.phase === 'discard')
    return action.type === 'discard' && h.legalActions.some((a) => a.type === 'discard');
  if (h.phase !== 'betting' || !['fold', 'check', 'call', 'raise_to'].includes(action.type)) return false;
  return h.legalActions.some((a) => a.type === (action.type === 'raise_to' ? 'raise_range' : action.type));
}
