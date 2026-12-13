import { SessionManager } from '../game.mjs';
import { VARIANT_IDS } from '../engine/game-variant-config.mjs';
import { simulate } from './simulate.js';

const [count = '2', start = '20261213', variant = 'ALL', mode = 'FREE_PLAY'] = process.argv.slice(2);
const hands = Number(count);
const seed = Number(start);
if (
  !Number.isSafeInteger(hands) ||
  hands < 1 ||
  !Number.isInteger(seed) ||
  seed < 0 ||
  seed > 0xffffffff ||
  ![...VARIANT_IDS, 'ALL'].includes(variant) ||
  !['FREE_PLAY', 'TOURNAMENT'].includes(mode)
) {
  throw Error(
    'Usage: node benchmark/run.mjs [hands per variant] [uint32 seed] [ALL|' +
      VARIANT_IDS.join('|') +
      '] [FREE_PLAY|TOURNAMENT]',
  );
}
for (const variantId of variant === 'ALL' ? VARIANT_IDS : [variant]) {
  console.log(JSON.stringify(simulate(SessionManager, { variantId, hands, seed, mode })));
}
