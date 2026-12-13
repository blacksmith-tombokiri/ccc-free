import * as G from './guide-content.mjs';
import { render } from './guide-renderer.mjs';
import { esc } from './card-renderer.mjs';

const $ = (id) => document.getElementById(id);
class GuideController {
  constructor(menu) {
    this.menu = menu;
    this.from = null;
    this.category = 'basic';
    $('guide-variant').innerHTML = G.VARIANT_IDS.map(
      (id) => `<option value="${id}">${esc(G.getVariant(id).name)}</option>`,
    ).join('');
    for (const b of document.querySelectorAll('[data-guide-category]'))
      b.onclick = () => {
        this.category = b.dataset.guideCategory;
        this.draw(true);
      };
    $('guide-variant').onchange = () => this.draw();
    $('guide-back').onclick = () => this.close();
    $('guide-quick').onclick = () => {
      if (menu.screen === 'guide' && this.category === 'variants') menu.quickGuide.open($('guide-variant').value);
    };
    $('home-guide').onclick = () => this.open('home', 'basic');
    $('setup-guide').onclick = () => this.open('setup', 'variants', $('variant').value);
    $('table-guide').onclick = () =>
      this.open(
        'live',
        'variants',
        menu.c.snapshot.view?.currentVariantId ??
          menu.c.snapshot.view?.nextVariantId ??
          menu.c.snapshot.view?.variantId,
      );
    $('records-guide').onclick = () => this.open('records', 'modes');
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.menu.screen === 'guide' && !menu.quickGuide.isOpen) {
        e.preventDefault();
        this.close();
      }
    });
  }
  draw(top = false) {
    $('guide-variant-row').hidden = this.category !== 'variants';
    $('guide-quick').hidden = this.category !== 'variants';
    for (const b of document.querySelectorAll('[data-guide-category]'))
      b.setAttribute('aria-pressed', String(b.dataset.guideCategory === this.category));
    $('guide-body').innerHTML = render(this.category, $('guide-variant').value);
    if (top) window.scrollTo(0, 0);
  }
  open(from, category, id) {
    const m = this.menu;
    if (m.screen !== from || this.from !== null) return;
    const s = m.c.snapshot;
    if (
      from === 'live' &&
      (s.presentation || s.busy || m.exitRequested || m.pending || m.repo.conflict || !s.view)
    )
      return;
    this.from = from;
    this.category = category;
    if (G.VARIANT_IDS.includes(id)) $('guide-variant').value = id;
    this.draw(true);
    m.show('guide');
    if (from === 'live') m.blockForPage('guide');
    $('guide-back').focus();
    window.scrollTo(0, 0);
  }
  close() {
    if (this.menu.screen !== 'guide' || this.from === null) return;
    const from = this.from;
    this.from = null;
    this.menu.show(from);
    if (from === 'live') this.menu.unblockForPage('guide');
    $(
      { home: 'home-guide', setup: 'setup-guide', live: 'table-guide', records: 'records-guide' }[from],
    ).focus();
  }
}
export { GuideController };
