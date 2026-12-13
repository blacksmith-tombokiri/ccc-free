import * as handRunner from './hand-runner.mjs';
import * as gameBalance from './game-balance.mjs';
import * as gameVariantConfig from './game-variant-config.mjs';
import * as sessionSeating from './session-seating.mjs';
import * as sessionRng from './session-rng.mjs';
import * as sessionVariantSelector from './session-variant-selector.mjs';
import * as sessionStats from './session-stats.mjs';
import * as sessionSave from './session-save.mjs';

const copy = structuredClone;
const boundary = (p) => ['READY', 'BETWEEN_HANDS', 'SESSION_END'].includes(p);
const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => Object.hasOwn(obj, k)).map((k) => [k, obj[k]]));
const RESULT_KEYS = [
  'reason',
  'variantId',
  'street',
  'board',
  'boards',
  'payouts',
  'evaluations',
  'highEvaluations',
  'lowEvaluations',
  'boardEvaluations',
  'potResults',
  'refunds',
  'totalPot',
  'stacks',
  'net',
  'winners',
  'surviving',
];
const publicResult = (r) => pick(r, RESULT_KEYS);
const EVENT_FIELDS = {
  hand_started: ['variantId', 'buttonId', 'sbId', 'bbId'],
  forced_bet: ['id', 'label', 'paid', 'nominal'],
  hole_dealt: ['countPerPlayer'],
  all_in_reveal: ['hands', 'boards', 'street', 'variantId', 'pots', 'order'],
  board_revealed: ['street', 'cards', 'board', 'boards', 'cardsByBoard'],
  betting_round: ['street', 'limit', 'actor', 'currentBet'],
  discard_started: ['street', 'count', 'actor'],
  discard_completed: ['id', 'count'],
  action: [
    'id',
    'street',
    'action',
    'paid',
    'potBefore',
    'stackBefore',
    'betBefore',
    'target',
    'lastAction',
    'allIn',
    'pot',
  ],
  uncalled_returned: ['id', 'amount'],
  showdown: ['hands', 'evaluations', 'highEvaluations', 'lowEvaluations', 'boardEvaluations'],
  hand_completed: ['result'],
};
export function createSessionManager({ CPUProfileManager, defaultDisplayNames }) {
  return class SessionManager {
    #s;
    #cpu;
    #selector;
    #deck;
    #runner = null;
    #ctx = null;
    #events = [];
    #cursor = 0;
    #generation = sessionRng.uniqueId();
    #suspend = false;
    constructor(options = {}) {
      sessionSave.assert(options && typeof options === 'object' && !Array.isArray(options), 'INVALID_CONFIG');
      sessionSave.assert(
        Object.keys(options).every((k) =>
          ['mode', 'variantId', 'identityMode', 'displayNames', 'seed', 'freePlayLength'].includes(k),
        ),
        'INVALID_CONFIG: unsupported option',
      );
      const {
        mode,
        variantId,
        identityMode,
        displayNames = defaultDisplayNames(),
        seed = sessionRng.randomSeed(),
        freePlayLength,
      } = options;
      sessionSave.assert(
        ['FREE_PLAY', 'TOURNAMENT'].includes(mode) &&
          ['name', 'mask'].includes(identityMode) &&
          sessionRng.isUint32(seed),
        'INVALID_CONFIG',
      );
      sessionSave.assert(
        freePlayLength === undefined ||
          (mode === 'FREE_PLAY' && gameBalance.FREE_PLAY_LENGTHS.includes(freePlayLength)),
        'INVALID_CONFIG: FREE PLAY length',
      );
      const initial = gameBalance.sessionInitialStack({ mode, freePlayLength });
      this.#selector = new sessionVariantSelector.FixedVariant(variantId);
      this.#cpu = new CPUProfileManager({
        cpuIds: sessionSeating.IDS.slice(1),
        seed: sessionRng.deriveSeed(seed, 'cpu'),
        identityMode,
        displayNames,
        policyVersion: 'priority-a-1',
      });
      this.#deck = sessionRng.stream(sessionRng.deriveSeed(seed, 'deck'));
      const button =
        sessionSeating.IDS[Math.floor(sessionRng.stream(sessionRng.deriveSeed(seed, 'button')).next() * 6)];
      this.#s = {
        ...(freePlayLength === undefined
          ? sessionSave.VERSIONS
          : { ...sessionSave.FREE_PLAY_VERSIONS, freePlayLength }),
        sessionId: sessionRng.uniqueId(),
        mode,
        identityMode,
        selector: this.#selector.exportState(),
        phase: 'READY',
        completedHands: 0,
        lastSettledHandId: null,
        nextButtonId: button,
        seats: sessionSeating.initialSeats(initial),
        stats: sessionStats.initialStats(initial),
        refillTotal: 0,
        outcome: null,
        lastHandSummary: null,
        lastEventSeq: 0,
        paused: false,
      };
      this.#emit('SESSION_CREATED');
      this.#emit('CHECKPOINT_READY');
    }
    #emit(type, data = {}, handId = this.#ctx?.handId ?? null) {
      this.#events.push(copy({ seq: ++this.#s.lastEventSeq, type, handId, ...data }));
    }
    #reject(code, message = code) {
      return { ok: false, code, message };
    }
    #ok(from) {
      return { ok: true, view: this.getView(), events: this.eventsSince(from) };
    }
    #error(e) {
      this.#s.phase = 'ERROR';
      this.#emit('ERROR', { code: 'INVARIANT_FAILED' });
      return this.#reject('INVARIANT_FAILED', String(e?.message ?? e));
    }
    #anteOptions() {
      return this.#s.mode === 'FREE_PLAY'
        ? { bombAnteChips: gameBalance.freePlayRules(this.#s.freePlayLength).bombAnteChips }
        : { bombAnteBB: gameBalance.BOMB_ANTE_BB };
    }
    #blinds(variant, count) {
      const b = gameBalance.blindsFor(this.#s.mode, count);
      return {
        ...b,
        antePerPlayer: gameVariantConfig.forcedBetAmounts(variant, { ...b, ...this.#anteOptions() })
          .antePerPlayer,
      };
    }
    #nextVariant() {
      return this.#selector.select({
        completedHands: this.#s.completedHands,
        previousVariantId: this.#s.lastHandSummary?.result.variantId ?? null,
      });
    }
    getView() {
      const s = this.#s,
        active = s.phase === 'HAND_ACTIVE',
        end = s.phase === 'SESSION_END',
        hand = active ? this.#runner.getView('player') : null,
        next = boundary(s.phase) && !end ? this.#nextVariant() : null;
      return copy({
        sessionId: s.sessionId,
        ...(s.freePlayLength === undefined ? {} : { freePlayLength: s.freePlayLength }),
        phase: s.phase,
        mode: s.mode,
        identityMode: s.identityMode,
        completedHands: s.completedHands,
        currentHandNumber: active ? s.completedHands + 1 : null,
        variantId: this.#selector.exportState().variantId,
        currentVariantId: active ? this.#ctx.variantId : (s.lastHandSummary?.result.variantId ?? null),
        nextVariantId: next,
        currentBlinds: active ? this.#ctx.blinds : (s.lastHandSummary?.blinds ?? null),
        nextBlinds: next ? this.#blinds(next, s.completedHands) : null,
        seats: s.seats.map((p) => ({ ...p, stack: hand?.players[p.id]?.stack ?? p.stack })),
        roster: this.#cpu.publicRoster(),
        nextButtonId: s.nextButtonId,
        paused: s.paused,
        suspendRequested: this.#suspend,
        hand,
        lastHandSummary: s.lastHandSummary,
        playerStats: sessionStats.publicStats(s.stats.overall.player, s.mode),
        outcome: s.outcome,
        revisionToken: active
          ? { handId: this.#ctx.handId, revision: this.#runner.revision, generation: this.#generation }
          : null,
        canStartNextHand: !!next && !s.paused,
        canSave: boundary(s.phase),
        lastEventSeq: s.lastEventSeq,
      });
    }
    eventsSince(seq = 0) {
      sessionSave.assert(sessionSave.safeInt(seq), 'Invalid event cursor');
      return copy(this.#events.filter((e) => e.seq > seq));
    }
    #drain() {
      for (const e of this.#runner.eventsSince(this.#cursor)) {
        sessionSave.assert(EVENT_FIELDS[e.type], `Unknown hand event ${e.type}`);
        const data = pick(e, EVENT_FIELDS[e.type]);
        if (e.type === 'hand_completed') data.result = publicResult(e.result);
        this.#emit('HAND_EVENT', { runnerSeq: e.seq, event: { type: e.type, ...data } });
        this.#cursor = e.seq;
      }
    }
    startNextHand() {
      const s = this.#s,
        from = s.lastEventSeq;
      if (s.phase === 'SESSION_END') return this.#reject('SESSION_ENDED');
      if (!['READY', 'BETWEEN_HANDS'].includes(s.phase)) return this.#reject('INVALID_STATE');
      if (s.paused) return this.#reject('PAUSED');
      try {
        const variantId = this.#nextVariant(),
          blinds = this.#blinds(variantId, s.completedHands),
          seats = s.seats.filter((p) => p.stack > 0).map(({ id, stack }) => ({ id, stack })),
          handNumber = s.completedHands + 1,
          handId = `${s.sessionId}:${handNumber}`;
        sessionSave.assert(
          seats.length >= 2 &&
            seats.some((p) => p.id === 'player') &&
            seats.some((p) => p.id === s.nextButtonId),
          'Invalid active seats',
        );
        this.#ctx = {
          handId,
          handNumber,
          variantId,
          blinds,
          starting: Object.fromEntries(seats.map((p) => [p.id, p.stack])),
        };
        if (s.mode === 'TOURNAMENT' && seats.length === 2 && !s.stats.headsUp)
          s.stats.headsUp = {
            handNumber,
            effectiveStackBB: Math.min(...seats.map((p) => p.stack)) / blinds.bigBlind,
          };
        if (s.lastHandSummary && s.lastHandSummary.blinds.level !== blinds.level)
          this.#emit('BLIND_LEVEL_CHANGED', { blinds });
        this.#runner = handRunner.createHand({
          variantId,
          seats,
          buttonId: s.nextButtonId,
          smallBlind: blinds.smallBlind,
          bigBlind: blinds.bigBlind,
          ...this.#anteOptions(),
          deck: sessionRng.shuffledDeck(this.#deck),
        });
        this.#cursor = 0;
        s.phase = 'HAND_ACTIVE';
        this.#emit('HAND_STARTED', { variantId, handNumber, blinds });
        this.#afterAction();
        return this.#ok(from);
      } catch (e) {
        return this.#error(e);
      }
    }
    #token(t, cpu) {
      if (this.#s.phase === 'SESSION_END') return 'SESSION_ENDED';
      if (this.#s.phase !== 'HAND_ACTIVE') return 'INVALID_STATE';
      if (t?.handId !== this.#ctx.handId) return 'STALE_HAND';
      if (t.generation !== this.#generation || t.revision !== this.#runner.revision) return 'STALE_ACTION';
      if (cpu ? this.#runner.actor === 'player' : this.#runner.actor !== 'player')
        return cpu ? 'NOT_CPU_TURN' : 'NOT_PLAYER_TURN';
      return null;
    }
    submitPlayerAction(t) {
      const bad = this.#token(t, false);
      if (bad) return this.#reject(bad);
      const from = this.#s.lastEventSeq;
      try {
        const r = this.#runner.applyAction('player', t.action, { expectedRevision: t.revision });
        if (!r.ok) return this.#reject(r.error === 'INVALID_ACTION' ? 'ILLEGAL_ACTION' : r.error);
        this.#afterAction();
        return this.#ok(from);
      } catch (e) {
        return this.#error(e);
      }
    }
    stepCPU(t) {
      const bad = this.#token(t, true);
      if (bad) return this.#reject(bad);
      const from = this.#s.lastEventSeq;
      try {
        const actor = this.#runner.actor,
          d = this.#cpu.decide(this.#runner.getView(actor)),
          r = this.#runner.applyAction(actor, d.action, { expectedRevision: t.revision });
        sessionSave.assert(r.ok, `CPU action rejected ${r.error}`);
        this.#afterAction();
        return this.#ok(from);
      } catch (e) {
        return this.#error(e);
      }
    }
    #afterAction() {
      this.#drain();
      if (this.#runner.completed) {
        this.#settle();
        return;
      }
      const v = this.#runner.getView('player');
      sessionSave.assert(
        sessionSave.sum(Object.values(v.players).map((p) => p.stack)) + v.pot ===
          gameBalance.sessionInitialStack(this.#s) * sessionSeating.IDS.length + this.#s.refillTotal,
        'Active chip audit failed',
      );
    }
    #settle() {
      const s = this.#s,
        c = this.#ctx,
        r = this.#runner.result,
        v = this.#runner.getView('player'),
        ids = Object.keys(c.starting);
      s.phase = 'HAND_SETTLEMENT';
      sessionSave.assert(
        this.#runner.completed &&
          r.variantId === c.variantId &&
          c.handId !== s.lastSettledHandId &&
          c.handNumber === s.completedHands + 1,
        'Duplicate/invalid settlement',
      );
      for (const k of ['stacks', 'net', 'payouts'])
        sessionSave.assert(sessionSave.sameKeys(r[k], ids), `Invalid result ${k}`);
      for (const id of ids)
        sessionSave.assert(
          sessionSave.safeInt(r.stacks[id]) &&
            sessionSave.safeInt(r.payouts[id]) &&
            r.net[id] === r.stacks[id] - c.starting[id],
          'Invalid result amount',
        );
      sessionSave.assert(
        sessionSave.sum(Object.values(r.net)) === 0 &&
          sessionSave.safeInt(r.totalPot) &&
          sessionSave.sum(Object.values(r.payouts)) === r.totalPot,
        'Payout audit failed',
      );
      const n = copy(s),
        h = ++n.completedHands,
        initial = gameBalance.sessionInitialStack(n);
      for (const p of n.seats) if (Object.hasOwn(r.stacks, p.id)) p.stack = r.stacks[p.id];
      sessionStats.recordHand(n.stats, r, this.#runner.eventsSince(0), c.starting);
      let out = null,
        eliminated = [],
        refilled = [];
      if (n.mode === 'FREE_PLAY') {
        const o = gameBalance.freePlayOutcome(n.seats[0].stack, h, n.freePlayLength);
        if (o.status !== 'CONTINUE') out = o;
        else
          for (const p of n.seats.slice(1))
            if (!p.stack) {
              p.stack = initial;
              p.refillCount++;
              p.refillTotal += initial;
              n.refillTotal += initial;
              refilled.push(p.id);
            }
      } else {
        eliminated = sessionSeating.rankEliminations(n.seats, c.starting, h);
        const hero = n.seats[0];
        if (!hero.stack) out = { status: 'ELIMINATED', rank: hero.rank };
        else if (n.seats.filter((p) => p.stack > 0).length === 1) out = { status: 'CHAMPION', rank: 1 };
      }
      n.nextButtonId = out ? null : sessionSeating.nextButton(n.seats, v);
      n.outcome = out;
      n.phase = out ? 'SESSION_END' : 'BETWEEN_HANDS';
      n.paused = !out && this.#suspend;
      n.lastSettledHandId = c.handId;
      n.lastHandSummary = {
        handId: c.handId,
        handNumber: h,
        blinds: c.blinds,
        buttonId: v.buttonId,
        sbId: v.sbId,
        bbId: v.bbId,
        ownHole: v.players.player.hole,
        ownDiscards: v.ownDiscards,
        showdownHands:
          r.reason === 'showdown'
            ? Object.fromEntries(r.surviving.map((id) => [id, v.players[id].hole]))
            : {},
        result: publicResult(r),
      };
      sessionSave.assert(
        sessionSave.sum(n.seats.map((p) => p.stack)) === initial * sessionSeating.IDS.length + n.refillTotal,
        'Session chip audit failed',
      );
      if (out) this.#cpu.finish();
      this.#s = n;
      this.#emit('HAND_SETTLED', { summary: n.lastHandSummary });
      for (const id of refilled) this.#emit('CPU_REFILLED', { id, amount: initial });
      for (const p of eliminated) this.#emit('PLAYER_ELIMINATED', { id: p.id, rank: p.rank });
      if (out) this.#emit('SESSION_ENDED', { outcome: out, roster: this.#cpu.publicRoster() });
      else if (n.paused) this.#emit('SUSPENDED');
      this.#suspend = false;
      this.#emit('CHECKPOINT_READY');
      this.#runner = null;
      this.#ctx = null;
    }
    requestSuspend() {
      const from = this.#s.lastEventSeq;
      if (this.#s.phase === 'HAND_ACTIVE') {
        this.#suspend = true;
        return this.#ok(from);
      }
      if (!['READY', 'BETWEEN_HANDS'].includes(this.#s.phase)) return this.#reject('INVALID_STATE');
      if (!this.#s.paused) {
        this.#s.paused = true;
        this.#emit('SUSPENDED');
        this.#emit('CHECKPOINT_READY');
      }
      return this.#ok(from);
    }
    resume() {
      const from = this.#s.lastEventSeq;
      if (!['READY', 'BETWEEN_HANDS'].includes(this.#s.phase)) return this.#reject('INVALID_STATE');
      if (this.#s.paused) {
        this.#s.paused = false;
        this.#emit('RESUMED');
      }
      return this.#ok(from);
    }
    getResult() {
      const s = this.#s;
      if (s.phase !== 'SESSION_END') return null;
      return copy({
        sessionId: s.sessionId,
        ...(s.freePlayLength === undefined ? {} : { freePlayLength: s.freePlayLength }),
        mode: s.mode,
        variantId: this.#selector.exportState().variantId,
        identityMode: s.identityMode,
        outcome: s.outcome,
        completedHands: s.completedHands,
        clearAt: s.outcome.status === 'CLEAR' ? s.completedHands : null,
        seats: s.seats,
        roster: this.#cpu.publicRoster(),
        playerStats: sessionStats.publicStats(s.stats.overall.player, s.mode),
        byVariant: Object.fromEntries(
          Object.entries(s.stats.byVariant).map(([id, rows]) => [
            id,
            sessionStats.publicStats(rows.player, s.mode),
          ]),
        ),
        headsUp: s.stats.headsUp,
        eliminatedCount: s.seats.filter((p) => p.eliminatedAt !== null).length,
        refillTotal: s.refillTotal,
      });
    }
    exportState() {
      sessionSave.assert(boundary(this.#s.phase), 'SAVE_NOT_AVAILABLE');
      return copy({ ...this.#s, rng: { deckState: this.#deck.state }, cpuState: this.#cpu.exportState() });
    }
    static restore(input) {
      const { s, selector, cpu } = sessionSave.validateSave(input, CPUProfileManager);
      const manager = new SessionManager({
        mode: s.mode,
        variantId: selector.select(),
        identityMode: s.identityMode,
        seed: 0,
      });
      const deckState = s.rng.deckState;
      manager.#s = s;
      delete manager.#s.cpuState;
      delete manager.#s.rng;
      manager.#selector = selector;
      manager.#cpu = cpu;
      manager.#deck = sessionRng.stream(deckState);
      manager.#events = [];
      return manager;
    }
  };
}
