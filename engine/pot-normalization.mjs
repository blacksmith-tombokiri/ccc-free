export { normalizeShowdownPots };
export { mergeDeadUpperPots };
/** Normalize settled contribution tiers into contestable pots before applying odd-chip rules.
 * Adjacent tiers with the same eligible players are one pot. Dead upper tiers (DBBP)
 * flow down to the nearest eligible lower tier, after the existing uncalled refunds.
 * No mutation of inputs and no eligibility expansion. */
function normalizeShowdownPots(pots, { mergeDeadUpper = false } = {}) {
  const merged = [];
  for (const p of pots) {
    if (!Number.isSafeInteger(p.amount) || p.amount <= 0 || !Array.isArray(p.eligible))
      throw new RangeError('Invalid pot tier');
    const last = merged.at(-1);
    if (!p.eligible.length) {
      if (!mergeDeadUpper || !last) throw new Error('Dead pot without eligible lower tier');
      last.amount += p.amount;
    } else if (
      last &&
      last.eligible.length === p.eligible.length &&
      p.eligible.every((id) => last.eligible.includes(id))
    ) {
      last.amount += p.amount;
    } else merged.push({ ...p, eligible: [...p.eligible] });
  }
  return merged;
}
function mergeDeadUpperPots(pots) {
  return normalizeShowdownPots(pots, { mergeDeadUpper: true });
}
