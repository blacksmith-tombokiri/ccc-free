import * as C from '../cpu/cpu-character-catalog.mjs';
import * as R from './cpu-profile-renderer.mjs';
const $ = (id) => document.getElementById(id);
class CPUProfileController {
  constructor(menu) {
    this.menu = menu;
    this.from = null;
    this.selected = null;
    this.trigger = null;
    $('players-button').onclick = () => this.openList();
    $('players-back').onclick = () => this.close();
    $('players-body').addEventListener('click', (e) => {
      if (menu.screen !== 'players') return;
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'your-profile' && this.from === 'home' && !this.selected) {
        this.from = null;
        this.trigger = null;
        $('records-mode').value = 'TOURNAMENT';
        menu.showRecords();
        return;
      }
      if (this.from === 'home' && !this.selected && b.dataset.profileId) {
        const c = C.byId(b.dataset.profileId);
        if (c) {
          this.selected = c.id;
          this.draw();
        }
      }
    });
    $('table').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-profile-seat]');
      if (b) this.openSeat('live', b.dataset.profileSeat, b);
    });
    $('last-result-body').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-result-profile-seat]');
      if (b) this.openSeat('last-result', b.dataset.resultProfileSeat, b);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.screen === 'players') {
        e.preventDefault();
        this.close();
      }
    });
  }
  draw() {
    const c = C.byId(this.selected);
    $('players-title').textContent = c ? 'CPU PROFILE' : 'PLAYERS';
    $('players-body').innerHTML = c ? R.detail(c) : R.list();
    $('players-body').scrollTop = 0;
    $('players-back').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  openList() {
    if (this.menu.screen !== 'home' || this.from !== null) return;
    this.from = 'home';
    this.selected = null;
    this.trigger = $('players-button');
    this.menu.show('players');
    this.draw();
  }
  openSeat(from, id, trigger) {
    const m = this.menu,
      s = m.c.snapshot;
    if (m.screen !== from || this.from !== null) return;
    if (
      from === 'live' &&
      (s.presentation || s.busy || !s.view || m.exitRequested || m.pending || m.repo.conflict)
    )
      return;
    const roster = from === 'live' ? s.view.roster : m.repo.data.lastResult?.roster;
    const c = C.publicCharacter(roster?.find((r) => r.id === id));
    if (!c) return;
    this.from = from;
    this.selected = c.id;
    this.trigger = trigger;
    m.show('players');
    if (from === 'live') m.blockForPage('profile');
    this.draw();
  }
  close() {
    const m = this.menu;
    if (m.screen !== 'players' || this.from === null) return;
    if (this.from === 'home' && this.selected) {
      const id = this.selected;
      this.selected = null;
      this.draw();
      $('players-body').querySelector(`[data-profile-id="${id}"]`)?.focus();
      return;
    }
    const from = this.from,
      trigger = this.trigger;
    this.from = null;
    this.selected = null;
    this.trigger = null;
    m.show(from);
    if (from === 'live') {
      m.unblockForPage('profile');
      $('table').querySelector(`[data-profile-seat="${trigger?.dataset.profileSeat}"]`)?.focus();
    } else trigger?.focus();
  }
}
export { CPUProfileController };
