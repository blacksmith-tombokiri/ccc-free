import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { SessionManager } from '../game.mjs';
import { VARIANT_IDS } from '../engine/game-variant-config.mjs';
import { stream, shuffledDeck } from '../engine/session-rng.mjs';
import { parseBackup, STORAGE_KEY } from '../ui/save-repository.mjs';
import { playerAction, simulate } from '../benchmark/simulate.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').trim();
const baseline = read('smoke.jsonl')
  .split('\n')
  .map((line) => JSON.parse(line));
assert.deepEqual(
  baseline.map((row) => row.variantId),
  VARIANT_IDS,
);
for (const expected of baseline) {
  test('786f7c0 events and checkpoint: ' + expected.variantId, () => {
    assert.deepEqual(simulate(SessionManager, expected), expected);
  });
}

test('load an old player backup and match the next checkpoint including RNG states', () => {
  assert.equal(STORAGE_KEY, 'ccc.playerData.v1');
  const raw = read('legacy-save.json');
  const save = parseBackup(raw);
  assert.deepEqual(save, JSON.parse(raw));
  const session = SessionManager.restore(save.activeSession);
  assert.deepEqual(session.exportState(), save.activeSession);
  let step = session.startNextHand();
  while (step.ok && step.view.phase === 'HAND_ACTIVE') {
    const { hand, revisionToken } = step.view;
    step =
      hand.actor === 'player'
        ? session.submitPlayerAction({ ...revisionToken, action: playerAction(hand) })
        : session.stepCPU(revisionToken);
  }
  assert.equal(step.ok, true);
  const digest = createHash('sha256').update(JSON.stringify(session.exportState())).digest('hex');
  assert.equal(digest, 'b729080d3acbba3d7e0e6b7b1019e39e85033e18c1f7c1c08a992890da96f7d4');
});

test('a stale command cannot consume CPU or deck randomness', () => {
  const game = new SessionManager({
    seed: 0,
    mode: 'TOURNAMENT',
    variantId: 'PLO5_DBBP',
    identityMode: 'mask',
  });
  const { view } = game.startNextHand();
  assert.equal(game.stepCPU({ ...view.revisionToken, revision: -1 }).code, 'STALE_ACTION');
  assert.deepEqual(game.getView(), view);
  assert.throws(() => game.exportState(), /SAVE_NOT_AVAILABLE/);
});

test('a restored deck stream produces the identical next 52 distinct cards', () => {
  const rng = stream(0xffffffff);
  shuffledDeck(rng);
  const restored = stream(rng.state);
  const deck = shuffledDeck(rng);
  assert.deepEqual(deck, shuffledDeck(restored));
  assert.equal(new Set(deck.map((c) => c.rank + c.suit)).size, 52);
});
