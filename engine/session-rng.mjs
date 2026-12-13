import * as pokerCore from './poker-core.mjs';

export { randomSeed };
export { deriveSeed };
export { stream };
export { shuffledDeck };
export { uniqueId };

export const RNG_VERSION = 'lcg32-v1';
const isUint32 = (x) => Number.isInteger(x) && x >= 0 && x <= 0xffffffff;
export { isUint32 };
function randomSeed() {
  return globalThis.crypto?.getRandomValues
    ? globalThis.crypto.getRandomValues(new Uint32Array(1))[0]
    : Math.floor(Math.random() * 2 ** 32);
}
function deriveSeed(seed, label) {
  let x = seed >>> 0;
  for (const c of label) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return (x ^ (x >>> 15)) >>> 0;
}
function stream(seed) {
  if (!isUint32(seed)) throw new RangeError('Invalid seed');
  let state = seed;
  return {
    next() {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 2 ** 32;
    },
    get state() {
      return state;
    },
  };
}
function shuffledDeck(rng) {
  const deck = pokerCore.createDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
let idCounter = 0;
function uniqueId() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${randomSeed().toString(36)}-${++idCounter}`
  );
}
