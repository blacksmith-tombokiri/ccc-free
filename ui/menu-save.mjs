import * as gameBalance from '../engine/game-balance.mjs';
import * as sessionDisplay from './session-display.mjs';
import * as saveRepository from './save-repository.mjs';
import * as gameVariantConfig from '../engine/game-variant-config.mjs';
import * as playerRecords from './player-records.mjs';
import { seedCareer } from './career-stats.mjs';

const $ = (id) => document.getElementById(id);

const cBlock = (c) => c.setBlocked('storage', true);
class MenuSave {
  constructor(c) {
    this.c = c;
    this.repo = new saveRepository.SaveRepository({
      getItem: (k) => localStorage.getItem(k),
      setItem: (k, v) => localStorage.setItem(k, v),
    });
    this.screen = 'home';
    this.from = 'home';
    this.pending = null;
    this.savedKey = null;
    this.exitRequested = false;
    this.exitQueued = false;
    this.importing = false;
    this.replaceApproval = null;
    this.bind();
  }
  key(v) {
    return v && `${v.sessionId}:${v.lastEventSeq}`;
  }
  label(d) {
    const a = saveRepository.describeData(d);
    return a.variantId
      ? `${gameVariantConfig.getVariant(a.variantId).name} / ${a.mode}${a.mode === 'FREE_PLAY' ? ' / ' + sessionDisplay.freePlayLabel(a) : ''} / ${a.completedHands}${a.mode === 'FREE_PLAY' ? ' / ' + gameBalance.freePlayRules(a.freePlayLength).maxHands : ''} HANDS${a.phase === 'SESSION_END' ? ' / FINISHED' : ''}`
      : '進行中のセーブなし';
  }
  renderHomeSave(d) {
    const a = saveRepository.describeData(d);
    const active = !!a.variantId && a.phase !== 'SESSION_END';
    $('continue-summary').classList.toggle('has-save', active);
    $('home-save-details').hidden = !active;
    $('home-save-empty').hidden = active;
    $('home-save-kicker').textContent = active ? 'SAVED SESSION' : 'CONTINUE';
    $('home-save-game').textContent = active ? gameVariantConfig.getVariant(a.variantId).name : '';
    $('home-save-meta').textContent = active
      ? a.mode === 'FREE_PLAY'
        ? 'FREE PLAY · ' + sessionDisplay.freePlayLabel(a)
        : 'TOURNAMENT'
      : '';
    $('home-save-hands').textContent = active
      ? a.completedHands +
        (a.mode === 'FREE_PLAY' ? ' / ' + gameBalance.freePlayRules(a.freePlayLength).maxHands : '') +
        ' HANDS'
      : '';
  }
  status(msg, error = false) {
    $('save-status').textContent = msg;
    $('save-status').classList.toggle('error', error);
    $('save-recovery').hidden = !this.pending || this.repo.conflict;
  }
  show(screen = this.screen) {
    const previousScreen = this.screen;
    this.screen = screen;
    if (previousScreen !== screen) {
      try {
        const a = window.CCCAnalytics;
        if (screen === 'records') {
          a?.capture('statistics_viewed');
          if ($('records-mode').value === 'TOURNAMENT') a?.capture('player_radar_viewed');
        } else if (screen === 'guide') a?.capture('rules_viewed');
        else if (screen === 'achievements') a?.capture('achievements_viewed');
      } catch {}
    }
    const data = this.repo.data;
    for (const id of [
      'home',
      'replace-confirm',
      'setup',
      'settings',
      'last-result',
      'records',
      'live',
      'guide',
      'players',
      'achievements',
      'session-history',
      'history-result',
    ])
      $(id).hidden = id !== screen;
    $('toolbar').hidden = screen !== 'live';
    $('rotate').hidden = screen !== 'live' || !(innerWidth <= 1000 && innerWidth < innerHeight);
    $('continue').disabled = !this.repo.resumable || this.repo.conflict;
    this.renderHomeSave(data);
    $('last-result-button').disabled = !data.lastResult || this.repo.conflict || !!this.pending;
    $('play').disabled = this.repo.conflict;
    $('replace-yes').disabled = this.repo.conflict || this.repo.invalid;
    $('replace-summary').textContent = this.label(data);
    const st = data.settings;
    $('settings-speed').value = st.gameSpeed;
    $('settings-foldfast').checked = st.fastAfterFold;
    for (const [id, k] of [
      ['settings-animation', 'animation'],
      ['settings-allin', 'allInAnimation'],
      ['settings-equity', 'allInEquity'],
      ['settings-effects', 'visualEffects'],
      ['settings-battery', 'batterySaver'],
    ])
      $(id).checked = st[k];
    $('settings-effective').textContent =
      `実効: ${st.animation ? (st.batterySaver ? '簡易演出・30 FPS目標' : '通常演出・60 FPS目標') : '動きなし'} / EFFECTS ${st.visualEffects && !st.batterySaver ? 'ON' : 'OFF'}${st.batterySaver ? '（省電力優先）' : ''}`;
    $('import-data').disabled = this.from === 'live' || this.repo.conflict || this.importing;
    $('backup-summary').textContent = this.label(data) + (this.pending ? '（最新境界は未保存）' : '');
    $('exit-progress').hidden = screen !== 'live' || !this.exitRequested;
    $('exit-progress').textContent = this.exitRequested
      ? '終了予約済み：現在のハンドを最後までプレイすると、自動保存してHOMEへ戻ります。'
      : '';
    try {
      this.audio?.screen(screen, this.from);
    } catch {}
    this.appUpdate?.refresh();
  }
  showResult(fromLive = false) {
    const d = this.repo.data;
    if (!d.lastResult || this.pending || this.repo.conflict) return;
    const body = $('last-result-body'),
      r = d.lastResult,
      st = d.settings;
    body.innerHTML = playerRecords.renderResult(r, d.records);
    const fresh = fromLive && this.screen === 'live' && this.fxResultId !== r.sessionId;
    if (fresh) this.fxResultId = r.sessionId;
    body.dataset.fxOutcome = r.outcome.status;
    body.classList.toggle(
      'fx-session-once',
      !!(fresh && st.animation && st.visualEffects && !st.batterySaver),
    );
    body.querySelectorAll('.cpu-opponent').forEach((n, i) => {
      n.style.setProperty('--fx-i', i);
      if (r.identityMode === 'mask') n.classList.add('fx-reveal-row');
    });
    body.querySelectorAll('.ach-unlocked .ach-row').forEach((n, i) => n.style.setProperty('--fx-i', i));
    this.show('last-result');
    if (fresh)
      try {
        this.audio?.freshResult(r, !!body.querySelector('.ach-unlocked'));
      } catch {}
  }
  showAchievements(from = 'home') {
    this.achievementFrom = from;
    $('achievements-body').innerHTML = playerRecords.renderAchievements(this.repo.data.records);
    this.show('achievements');
  }
  showRecords() {
    const d = this.repo.data,
      mode = $('records-mode').value;
    $('records-length-row').hidden = mode !== 'FREE_PLAY';
    $('records-body').innerHTML = playerRecords.renderRecords(
      d.records,
      mode,
      $('records-variant').value,
      $('records-length').value,
      d.careerStats ?? seedCareer(d),
    );
    this.show('records');
  }
  showHistory() {
    $('session-history-body').innerHTML = playerRecords.renderHistory(this.repo.data.records);
    this.show('session-history');
    $('history-back').focus();
    window.scrollTo(0, 0);
  }
  showPastResult(id) {
    if (this.screen !== 'session-history') return;
    const html = playerRecords.renderPastResult(this.repo.data.records, id);
    if (!html) return;
    this.historySelected = id;
    $('history-result-body').innerHTML = html;
    this.show('history-result');
    $('history-result-back').focus();
    window.scrollTo(0, 0);
  }
  resultAgain() {
    const r = this.repo.data.lastResult;
    if (!r) return;
    if (this.c.snapshot.view?.phase === 'SESSION_END') this.finishExit();
    this.openPlay({
      variantId: r.variantId,
      mode: r.mode,
      identityMode: r.identityMode,
      freePlayLength: gameBalance.FREE_PLAY_LENGTHS.includes(r.freePlayLength) ? r.freePlayLength : 'NORMAL',
    });
  }
  boundary(s) {
    const v = s.view;
    if (!v?.canSave || this.repo.conflict) return;
    const key = this.key(v);
    if (key === this.savedKey && !this.pending) return;
    try {
      const state = this.c.checkpoint();
      if (!state) return;
      this.pending = { state, result: s.result, key, events: s.events };
      const newCompletion =
        state.phase === 'SESSION_END' && this.repo.data.lastResult?.sessionId !== state.sessionId;
      const r = this.repo.saveCheckpoint(state, s.result, s.events);
      if (!r.ok) {
        this.status('保存できません: ' + r.code + '。以前の正常データは保持されています。', true);
        if (this.repo.conflict) queueMicrotask(() => cBlock(this.c));
        return;
      }
      this.savedKey = key;
      this.pending = null;
      this.status(`保存済み · ${v.completedHands} HANDS${r.historyOmitted ? ' · HAND HISTORY未保存' : ''}${r.logOmitted ? ' · HAND LOG未保存' : ''}`);
      if (newCompletion)
        try {
          const a = window.CCCAnalytics,
            props = { variant: s.result?.variantId, mode: s.result?.mode, length: s.result?.freePlayLength };
          a?.capture('game_completed', props);
          if (props.mode === 'TOURNAMENT') a?.capture('tournament_completed', props);
        } catch {}
    } catch {
      this.status('保存処理に失敗しました。', true);
    }
  }
  onRender(s) {
    if (s.view) {
      this.boundary(s);
      if (this.exitRequested && !this.exitQueued && s.view.canSave && !this.pending && !this.repo.conflict) {
        this.exitQueued = true;
        const key = this.key(s.view);
        queueMicrotask(() => {
          this.exitQueued = false;
          if (
            this.exitRequested &&
            this.key(this.c.snapshot.view) === key &&
            this.screen === 'live' &&
            !this.pending &&
            !this.repo.conflict
          )
            this.finishExit();
        });
      }
    }
    this.show();
  }
  finishExit() {
    this.exitRequested = false;
    this.exitQueued = false;
    this.pending = null;
    this.from = 'home';
    this.show('home');
    this.c.reset();
  }
  replacementKey() {
    return this.repo.resumable ? this.key(this.repo.data.activeSession) : null;
  }
  setupLength() {
    const free = $('mode').value === 'FREE_PLAY';
    $('length-row').hidden = !free;
    $('freeplay-summary').hidden = !free;
    $('freeplay-length').disabled = !free;
    const f = gameBalance.freePlayRules($('freeplay-length').value);
    $('freeplay-summary').textContent =
      `${f.maxHands} HANDS / ${f.initialStack.toLocaleString()} START / ${f.target.toLocaleString()} TARGET${$('variant').value.endsWith('_DBBP') ? ' / ANTE ' + f.bombAnteChips : ''}`;
  }
  openPlay(config = this.repo.data.lastSetup) {
    if (this.screen !== 'home' || this.repo.conflict) return;
    this.replaceApproval = null;
    $('variant').value = config.variantId;
    $('mode').value = config.mode;
    $('identity').value = config.identityMode;
    $('freeplay-length').value = config.freePlayLength;
    this.setupLength();
    this.show(this.repo.resumable ? 'replace-confirm' : 'setup');
  }
  approveReplace() {
    if (this.screen !== 'replace-confirm' || this.repo.conflict || this.repo.invalid) return;
    this.replaceApproval = this.replacementKey();
    this.show('setup');
  }
  cancelPlay() {
    this.replaceApproval = null;
    this.show('home');
  }
  start(guideApproved = false) {
    if (this.screen !== 'setup' || this.repo.conflict) return;
    if (this.repo.resumable && this.replaceApproval !== this.replacementKey()) {
      this.replaceApproval = null;
      this.show('replace-confirm');
      return;
    }
    if (this.repo.invalid || this.repo.conflict) {
      this.status(
        '保存データに問題があります。SETTINGSから有効なバックアップをインポートしてください。',
        true,
      );
      return;
    }
    if (this.quickGuide?.isOpen) return;
    if (!guideApproved && this.quickGuide?.beforeStart($('variant').value, () => this.start(true))) return;
    this.replaceApproval = null;
    const replaced = this.repo.resumable ? this.repo.data.activeSession : null;
    this.pending = null;
    this.savedKey = null;
    this.exitRequested = false;
    this.show('live');
    const r = this.c.newSession({
      mode: $('mode').value,
      identityMode: $('identity').value,
      variantId: $('variant').value,
      ...($('mode').value === 'FREE_PLAY' ? { freePlayLength: $('freeplay-length').value } : {}),
    });
    if (r.ok)
      try {
        const a = window.CCCAnalytics;
        if (replaced)
          a?.capture('game_abandoned', {
            variant: replaced.selector?.variantId,
            mode: replaced.mode,
            length: replaced.freePlayLength,
          });
        const props = {
          variant: $('variant').value,
          mode: $('mode').value,
          length: $('mode').value === 'FREE_PLAY' ? $('freeplay-length').value : undefined,
        };
        a?.capture('game_started', props);
        if (props.mode === 'TOURNAMENT') a?.capture('tournament_started', props);
      } catch {}
    if (r.ok && !this.pending && !this.c.snapshot.paused) this.c.nextHand();
  }
  continueGame() {
    if (!this.repo.resumable || this.repo.conflict) return;
    const state = this.repo.data.activeSession;
    this.pending = null;
    this.savedKey = `${state.sessionId}:${state.lastEventSeq}`;
    this.exitRequested = false;
    this.show('live');
    const r = this.c.restoreSession(state);
    if (!r.ok) {
      this.show('home');
      this.status('再開できませんでした。', true);
      return;
    }
    this.status(`復元済み · ${state.completedHands} HANDS`);
    if (this.c.snapshot.paused && !this.c.snapshot.blocked.length) this.c.resume();
  }
  exitGame() {
    const s = this.c.snapshot,
      v = s.view;
    if (!v || this.pending || this.repo.conflict) return;
    if (v.phase === 'SESSION_END') {
      this.finishExit();
      return;
    }
    if (v.phase === 'ERROR' || s.error) {
      if (confirm('最後の正常セーブを保持してHOMEへ戻りますか？')) this.finishExit();
      return;
    }
    if (this.exitRequested) return;
    // Non-destructive exit request; no native confirmation dialog (may be suppressed).
    this.exitRequested = true;
    const r = this.c.requestSuspend();
    if (!r.ok) {
      this.exitRequested = false;
      this.status('中断要求に失敗しました: ' + r.code, true);
      this.show();
      return;
    }
    if (v.hand && !this.pending) {
      this.status('このハンドの終了後に保存してHOMEへ戻ります。');
      // Explicit exit request resumes ordinary pause, never bypasses external blocks.
      const now = this.c.snapshot;
      if (now.paused && !now.blocked.length) this.c.resume();
    }
    this.show();
  }
  settingsChange(patch) {
    const r = this.repo.saveSettings(patch);
    if (!r.ok) {
      this.status('設定を保存できません: ' + r.code, true);
      if (this.repo.conflict) cBlock(this.c);
      this.show();
      $('speed').value = this.c.snapshot.speed;
      $('foldfast').checked = this.c.snapshot.fastAfterFold;
      return;
    }
    const st = this.repo.data.settings;
    this.c.setSpeed(st.gameSpeed, st.fastAfterFold, st);
    this.show();
  }
  canOpenLive() {
    const s = this.c.snapshot;
    return (
      this.screen === 'live' &&
      s.view &&
      !s.presentation &&
      !s.busy &&
      !s.error &&
      !this.exitRequested &&
      !this.pending &&
      !this.repo.conflict
    );
  }
  blockForPage(reason) {
    this.pageResume = {
      reason,
      sessionId: this.c.snapshot.view?.sessionId,
      running: !this.c.snapshot.paused && !this.c.snapshot.blocked.length,
    };
    this.c.setBlocked(reason, true);
  }
  unblockForPage(reason) {
    const saved = this.pageResume;
    this.pageResume = null;
    this.c.setBlocked(reason, false);
    const s = this.c.snapshot;
    if (
      saved?.reason === reason &&
      saved.running &&
      saved.sessionId === s.view?.sessionId &&
      this.screen === 'live' &&
      !s.blocked.length &&
      !s.error &&
      !this.pending &&
      !this.repo.conflict &&
      !this.exitRequested &&
      s.view?.phase !== 'SESSION_END'
    )
      this.c.resume();
  }
  openSettings(from) {
    if (this.screen !== from || (from === 'live' && !this.canOpenLive())) return;
    this.from = from;
    if (from === 'live') this.blockForPage('settings');
    this.show('settings');
    $('data-message').textContent = '';
  }
  message(msg, error = false) {
    $('data-message').textContent = msg;
    $('data-message').classList.toggle('error', error);
  }
  download(raw) {
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' })),
      a = document.createElement('a');
    const n = new Date(),
      pad = (x) => String(x).padStart(2, '0');
    a.href = url;
    a.download = `CCC-backup-${n.getFullYear()}${pad(n.getMonth() + 1)}${pad(n.getDate())}-${pad(n.getHours())}${pad(n.getMinutes())}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  bind() {
    const c = this.c;
    $('freeplay-length').innerHTML = gameBalance.FREE_PLAY_LENGTHS.map(
      (l) =>
        `<option value="${l}"${l === 'NORMAL' ? ' selected' : ''}>${l} GAME (${gameBalance.freePlayRules(l).maxHands} HANDS)</option>`,
    ).join('');
    for (const id of ['mode', 'variant', 'freeplay-length'])
      $(id).addEventListener('change', () => this.setupLength());
    $('play').onclick = () => this.openPlay();
    $('replace-yes').onclick = () => this.approveReplace();
    $('replace-no').onclick = () => this.cancelPlay();
    $('setup-back').onclick = () => this.cancelPlay();
    $('start').onclick = () => this.start();
    $('continue').onclick = () => this.continueGame();
    $('new').onclick = () => this.exitGame();
    $('home-settings').onclick = () => this.openSettings('home');
    $('table-settings').onclick = () => this.openSettings('live');
    $('settings-back').onclick = () => {
      const from = this.from;
      this.show(from);
      if (from === 'live') this.unblockForPage('settings');
    };
    $('settings-speed').onchange = (e) => this.settingsChange({ gameSpeed: e.target.value });
    $('settings-foldfast').onchange = (e) => this.settingsChange({ fastAfterFold: e.target.checked });
    for (const [id, k] of [
      ['settings-animation', 'animation'],
      ['settings-allin', 'allInAnimation'],
      ['settings-equity', 'allInEquity'],
      ['settings-effects', 'visualEffects'],
      ['settings-battery', 'batterySaver'],
    ])
      $(id).onchange = (e) => this.settingsChange({ [k]: e.target.checked });
    $('speed').onchange = (e) => this.settingsChange({ gameSpeed: e.target.value });
    $('foldfast').onchange = (e) => this.settingsChange({ fastAfterFold: e.target.checked });
    $('retry-save').onclick = () => {
      if (this.pending && !this.repo.conflict) c.setSpeed(c.snapshot.speed, c.snapshot.fastAfterFold);
    };
    $('export-pending').onclick = () => {
      if (!this.pending) return;
      try {
        this.download(
          JSON.stringify(
            saveRepository.checkpointData(this.repo.data, this.pending.state, this.pending.result, this.pending.events),
            null,
            2,
          ),
        );
        this.status('未保存の正常境界データのダウンロードを開始しました。保存は未完了です。', true);
      } catch {
        this.status('書き出しに失敗しました。', true);
      }
    };
    $('leave-unsaved').onclick = () => {
      if (confirm('最新ハンドの保存に失敗しています。最後の保存地点を残してHOMEへ戻りますか？')) {
        this.finishExit();
        this.status('未保存の変更を破棄しました。', true);
      }
    };
    $('export-data').onclick = () => {
      try {
        if (this.repo.invalid || this.repo.conflict) {
          this.message('正常な保存データを読み込めません。', true);
          return;
        }
        this.download(this.repo.export());
        this.message('ダウンロードを開始しました。 ' + this.label(this.repo.data));
      } catch {
        this.message('書き出しに失敗しました。', true);
      }
    };
    $('import-data').onclick = () => {
      if (this.screen === 'settings' && this.from === 'home' && !this.repo.conflict && !this.importing)
        $('import-file').click();
    };
    $('import-file').onchange = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || this.screen !== 'settings' || this.from !== 'home' || this.importing || this.repo.conflict)
        return;
      this.importing = true;
      this.show();
      $('settings-back').disabled = true;
      try {
        if (file.size > saveRepository.MAX_IMPORT_BYTES) throw Error('FILE_TOO_LARGE');
        const raw = await file.text();
        if (this.screen !== 'settings' || this.from !== 'home' || this.repo.conflict) return;
        const d = saveRepository.parseBackup(raw);
        if (
          !confirm(
            'IMPORT DATA\n' +
              this.label(d) +
              '\n既存の全データを置き換えます。必要なら先にEXPORT DATAしてください。続行しますか？',
          )
        )
          return;
        const r = this.repo.import(raw);
        if (!r.ok) throw Error(r.code);
        this.savedKey = null;
        this.pending = null;
        this.exitRequested = false;
        c.reset();
        const st = this.repo.data.settings;
        c.setSpeed(st.gameSpeed, st.fastAfterFold, st);
        this.show('home');
        this.status('データをインポートしました。');
      } catch (e) {
        this.message(
          'インポート失敗: ' +
            ([
              'FILE_TOO_LARGE',
              'INVALID_JSON',
              'INVALID_DATA',
              'INCOMPATIBLE_FORMAT',
              'INVALID_SETTINGS',
              'INCOMPATIBLE_RECORDS',
              'RECORDS_NOT_SUPPORTED',
              'INVALID_RECORDS',
              'INVALID_SESSION',
              'WRITE_FAILED',
              'EXTERNAL_CHANGE',
            ].includes(e.message)
              ? e.message
              : 'READ_FAILED') +
            '。既存データは変更していません。',
          true,
        );
      } finally {
        this.importing = false;
        $('settings-back').disabled = false;
        this.show();
      }
    };
    $('last-result-button').onclick = () => this.showResult();
    $('last-result-back').onclick = () =>
      this.c.snapshot.view?.phase === 'SESSION_END' ? this.finishExit() : this.show('home');
    $('result-again').onclick = () => {
      if (this.c.snapshot.view?.phase === 'SESSION_END') this.finishExit();
      else this.show('home');
      this.resultAgain();
    };
    $('records-variant').innerHTML = gameVariantConfig.VARIANT_IDS.map(
      (id) => `<option value="${id}">${(0, gameVariantConfig.getVariant)(id).name}</option>`,
    ).join('');
    $('records-button').onclick = () => this.showRecords();
    $('records-history').onclick = () => this.showHistory();
    $('history-back').onclick = () => {
      this.showRecords();
      $('records-history').focus();
    };
    $('session-history-body').onclick = (e) => {
      const b = e.target.closest('button[data-history-id]');
      if (b) this.showPastResult(b.dataset.historyId);
    };
    $('history-result-back').onclick = () => {
      this.showHistory();
      [...$('session-history-body').querySelectorAll('button[data-history-id]')]
        .find((b) => b.dataset.historyId === this.historySelected)
        ?.focus();
    };
    $('achievements-button').onclick = () => this.showAchievements('home');
    $('result-achievements').onclick = () => this.showAchievements('last-result');
    $('achievements-back').onclick = () =>
      this.achievementFrom === 'last-result' ? this.showResult() : this.show('home');
    $('result-records').onclick = () => {
      const r = this.repo.data.lastResult;
      if (r) {
        $('records-variant').value = r.variantId;
        $('records-mode').value = r.mode;
        $('records-length').value = r.freePlayLength ?? 'LEGACY';
      }
      this.showRecords();
    };
    for (const id of ['records-mode', 'records-variant', 'records-length'])
      $(id).onchange = () => {
        if (id === 'records-mode' && $('records-mode').value === 'TOURNAMENT')
          try {
            window.CCCAnalytics?.capture('player_radar_viewed');
          } catch {}
        this.showRecords();
      };
    $('records-back').onclick = () =>
      this.c.snapshot.view?.phase === 'SESSION_END' ? this.finishExit() : this.show('home');
    window.addEventListener('storage', (e) => {
      if (e.key === saveRepository.STORAGE_KEY || e.key === null) {
        this.repo.markExternalChange();
        c.setBlocked('storage', true);
        this.status('別のタブでデータが更新されました。進行を停止しました。再読み込みしてください。', true);
        this.show();
      }
    });
  }
  init() {
    const st = this.repo.data.settings;
    this.c.setSpeed(st.gameSpeed, st.fastAfterFold, st);
    this.show();
    if (this.repo.error) this.status('保存データを確認してください: ' + this.repo.error, true);
  }
}
export { MenuSave };
