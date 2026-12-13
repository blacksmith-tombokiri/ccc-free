import * as gameVariantConfig from './game-variant-config.mjs';

export { restoreSelector };

class FixedVariant {
  #id;
  constructor(id) {
    gameVariantConfig.getVariant(id);
    this.#id = id;
  }
  select() {
    return this.#id;
  }
  exportState() {
    return { type: 'fixed', variantId: this.#id };
  }
}
export { FixedVariant };
function restoreSelector(s) {
  if (s?.type !== 'fixed') throw new RangeError('Unsupported selector');
  return new FixedVariant(s.variantId);
}
