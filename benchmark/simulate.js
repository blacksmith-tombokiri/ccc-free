'use strict';
const { createHash } = require('node:crypto');

// Deterministic human seat. Never consume a value from the deck or CPU streams.
function playerAction(hand) {
  const discard = hand.legalActions.find((a) => a.type === 'discard');
  if (discard) return { type: 'discard', indices: Array.from({ length: discard.count }, (_, i) => i) };
  const action = hand.legalActions.find((a) => a.type === 'check' || a.type === 'call');
  if (!action) throw Error('No check/call available');
  return { type: action.type };
}

function simulate(SessionManager, { seed, hands, variantId, mode = 'FREE_PLAY' }) {
  const hash = createHash('sha256');
  let sessions = 0,
    decisions = 0,
    showdowns = 0;
  const actions = {};
  let session, view;
  for (let i = 0; i < hands; i++) {
    if (!view || view.phase === 'SESSION_END') {
      const options = { variantId, identityMode: 'name', mode, seed: (seed + sessions++) >>> 0 };
      if (mode === 'FREE_PLAY') options.freePlayLength = 'NORMAL';
      session = new SessionManager(options);
      view = session.getView();
    }
    const events = [];
    function accept(step) {
      if (!step.ok) throw Error(variantId + ' hand ' + (i + 1) + ' ' + JSON.stringify(step));
      view = step.view;
      events.push(...step.events);
    }
    accept(session.startNextHand());
    while (view.phase === 'HAND_ACTIVE') {
      const token = view.revisionToken;
      if (view.hand.actor === 'player') {
        accept(session.submitPlayerAction({ ...token, action: playerAction(view.hand) }));
      } else {
        decisions++;
        accept(session.stepCPU(token));
      }
    }
    for (const { event } of events) {
      if (event?.type === 'showdown') showdowns++;
      if (event?.type === 'action' && event.id !== 'player') {
        actions[event.action] = (actions[event.action] || 0) + 1;
      }
    }
    // A UUID is generated independently of the game seed and prefixes all hand IDs.
    const trace = JSON.stringify([events, session.exportState()]).replaceAll(view.sessionId, '<session>');
    hash.update(trace + '\n');
  }
  return {
    variantId,
    mode,
    seed,
    hands,
    sessions,
    decisions,
    showdowns,
    actions,
    sha256: hash.digest('hex'),
  };
}
module.exports = { simulate, playerAction };
