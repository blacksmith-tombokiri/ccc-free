import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { SessionManager } from '../game.mjs';
import { simulate } from './simulate.js';

const lines = readFileSync(new URL('./baseline-786f7c0.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n');
for (const line of lines) {
  const expected = JSON.parse(line);
  const actual = simulate(SessionManager, expected);
  assert.deepEqual(actual, expected);
  console.log('OK', actual.mode, actual.variantId, actual.hands, actual.sha256);
}
