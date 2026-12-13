import * as E from './poker-core.mjs';
import * as potNormalization from './pot-normalization.mjs';
import * as gameVariantConfig from './game-variant-config.mjs';

export { createHand };
/** CCC HandRunner v0.4.2 — single-hand state machine for nine community-card variants.
 * No DOM, CPU, session, storage or network dependencies.
 * Uses approved balance defaults; settlement normalization is isolated.
 */

export const HAND_RUNNER_VERSION = '0.4.2';
export const SUPPORTED_VARIANTS = Object.freeze([
  'NLH',
  'PLO4',
  'PLO5',
  'BIG_O',
  'COURCHEVEL',
  'CRAZY_PINEAPPLE',
  'IRISH',
  'PLO4_DBBP',
  'PLO5_DBBP',
]);
const clone = (value) => structuredClone(value);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const key = E.cardText;
const isChips = (n) => Number.isSafeInteger(n) && n > 0;
const MAX_TABLE_CHIPS = Math.floor(Number.MAX_SAFE_INTEGER / 4);
function checkDeck(deck) {
  const valid = new Set(E.createDeck().map(key));
  if (
    !Array.isArray(deck) ||
    deck.length !== 52 ||
    deck.some((c) => !c || !E.RANKS.includes(c.rank) || !E.SUITS.includes(c.suit) || !valid.has(key(c))) ||
    new Set(deck.map(key)).size !== 52
  )
    throw new RangeError('deck must be a unique standard 52-card deck');
  return deck.map((c) => ({ rank: c.rank, suit: c.suit }));
}
function validSeatId(id) {
  return typeof id === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(id) && !(id in Object.prototype);
}
class HandRunner {
  #state;
  #variant;
  #plan;
  #cursor = 0;
  #events = [];
  #revision = 0;
  constructor({
    variantId = 'NLH',
    seats,
    buttonId,
    smallBlind = gameVariantConfig.SESSION_DEFAULTS.smallBlind,
    bigBlind = gameVariantConfig.SESSION_DEFAULTS.bigBlind,
    bombAnteBB,
    bombAnteChips,
    deck,
  } = {}) {
    if (!SUPPORTED_VARIANTS.includes(variantId))
      throw new RangeError(`HandRunner v0.4 does not support ${variantId}`);
    const v = (this.#variant = gameVariantConfig.getVariant(variantId));
    if (!Array.isArray(seats) || seats.length < v.minPlayers || seats.length > v.maxPlayers)
      throw new RangeError('Expected 2–6 funded seats');
    if (seats.some((p) => !p || !validSeatId(p.id) || !isChips(p.stack)))
      throw new RangeError('Each seat must have a valid ID and positive integer stack');
    const ids = seats.map((p) => p.id);
    if (new Set(ids).size !== ids.length) throw new RangeError('Duplicate seat ID');
    if (!ids.includes(buttonId)) throw new RangeError('buttonId must be a seated player');
    const forced = gameVariantConfig.forcedBetAmounts(variantId, {
      smallBlind,
      bigBlind,
      bombAnteBB,
      bombAnteChips,
    });
    const initialTotal = sum(seats.map((p) => p.stack));
    if (initialTotal > MAX_TABLE_CHIPS || bigBlind > MAX_TABLE_CHIPS)
      throw new RangeError('Chip total or blind exceeds safe range');
    const bomb = forced.kind === 'bomb_ante';
    const sbId = bomb ? null : ids.length === 2 ? buttonId : E.nextSeat(ids, buttonId),
      bbId = bomb ? null : E.nextSeat(ids, sbId);
    const boards = Array.from({ length: v.boardCount }, () => []);
    this.#plan = gameVariantConfig.getHandPlan(variantId);
    this.#state = {
      variantId,
      playerIds: ids,
      buttonId,
      sbId,
      bbId,
      forced,
      initialTotal,
      deck: deck === undefined ? E.shuffleDeck() : checkDeck(deck),
      burn: [],
      discarded: [],
      board: boards[0],
      boards,
      street: 'Pre-Flop',
      limit: null,
      phase: 'opening',
      currentBet: 0,
      minimumBet: bigBlind,
      lastFullRaiseSize: bigBlind,
      actor: null,
      pending: new Set(),
      raiseAllowed: {},
      completed: false,
      result: null,
      players: Object.fromEntries(
        seats.map(({ id, stack }) => [
          id,
          {
            id,
            startingStack: stack,
            stack,
            status: 'active',
            hole: [],
            ownDiscards: [],
            streetContribution: 0,
            totalContribution: 0,
            lastAction: '',
          },
        ]),
      ),
    };
    this.#emit('hand_started', { variantId, buttonId, sbId, bbId });
    this.#advance();
    this.#assertInvariants();
  }
  #emit(type, data = {}) {
    this.#events.push({ seq: this.#events.length + 1, type, ...clone(data) });
  }
  get completed() {
    return this.#state.completed;
  }
  get actor() {
    return this.#state.actor;
  }
  get revision() {
    return this.#revision;
  }
  get result() {
    return clone(this.#state.result);
  }
  /** Public information plus the viewer's own cards. No undealt deck or burns. */
  getView(viewerId = null) {
    const s = this.#state;
    if (viewerId !== null && !s.playerIds.includes(viewerId)) throw new RangeError('Unknown viewer');
    const players = Object.fromEntries(
      s.playerIds.map((id) => {
        const { ownDiscards, ...p } = s.players[id],
          visible =
            id === viewerId || (s.completed && s.result.reason === 'showdown' && p.status !== 'folded');
        return [id, { ...p, hole: visible ? p.hole : p.hole.map(() => null) }];
      }),
    );
    return clone({
      variantId: s.variantId,
      playerIds: s.playerIds,
      buttonId: s.buttonId,
      sbId: s.sbId,
      bbId: s.bbId,
      smallBlind: s.forced.smallBlind,
      bigBlind: s.forced.minimumBet,
      antePerPlayer: s.forced.antePerPlayer,
      board: s.board,
      boards: s.boards,
      street: s.street,
      limit: s.limit,
      phase: s.phase,
      currentBet: s.currentBet,
      minimumBet: s.minimumBet,
      lastFullRaiseSize: s.lastFullRaiseSize,
      actor: s.actor,
      pending: [...s.pending],
      completed: s.completed,
      revision: this.#revision,
      pot: s.completed ? 0 : E.totalPotContributions(s, s.playerIds),
      players,
      ownDiscards: viewerId === null ? [] : s.players[viewerId].ownDiscards,
      actionHistory: this.#events.filter((e) =>
        ['action', 'forced_bet', 'board_revealed', 'betting_round', 'discard_completed'].includes(e.type),
      ),
      legalActions: viewerId === s.actor ? this.legalActions(viewerId) : [],
      result: s.result,
    });
  }
  /** Append-only public event stream, cursor = last received sequence number (0 = beginning). */
  eventsSince(seq = 0) {
    if (!Number.isSafeInteger(seq) || seq < 0) throw new RangeError('Invalid event cursor');
    return clone(this.#events.slice(seq));
  }
  #maximum(id) {
    const s = this.#state;
    return s.limit === 'PL' ? E.potLimitMaximumTarget(s, id, s.playerIds) : null;
  }
  legalActions(id = this.actor) {
    const s = this.#state;
    if (s.completed || id === null || id !== s.actor) return [];
    if (s.phase === 'discard')
      return [{ type: 'discard', count: this.#variant.discard.count, holeCount: s.players[id].hole.length }];
    if (s.phase !== 'betting') return [];
    const p = s.players[id],
      max = this.#maximum(id);
    return clone(
      E.legalNoLimitCoreActions(s, id, { maximumTarget: max }).flatMap((a) => {
        if (a.type !== 'raise_range') return [a];
        // No dry-side-pot raises. A cap below the full minimum is legal only if it is a real all-in.
        if (
          E.actionablePlayerIds(s, s.playerIds).length < 2 ||
          (a.shortAllInOnly && a.maxTarget !== p.streetContribution + p.stack)
        )
          return [];
        return [
          {
            ...a,
            minTarget: a.shortAllInOnly ? a.maxTarget : a.minTarget,
            allInTarget:
              p.streetContribution + p.stack <= a.maxTarget ? p.streetContribution + p.stack : null,
          },
        ];
      }),
    );
  }
  /** target = total chips contributed on this street, NOT added chips or raise increment. */
  applyAction(id, action, { expectedRevision } = {}) {
    const reject = (error) => ({ ok: false, error, revision: this.#revision });
    const s = this.#state;
    if (s.completed) return reject('HAND_COMPLETE');
    if (expectedRevision !== undefined && expectedRevision !== this.#revision) return reject('STALE_ACTION');
    if (id === null || id !== s.actor) return reject('NOT_ACTOR');
    if (!action || typeof action !== 'object') return reject('INVALID_ACTION');
    if (s.phase === 'discard') {
      if (action.type !== 'discard') return reject('ILLEGAL_ACTION');
      const p = s.players[id],
        indices = action.indices,
        count = this.#variant.discard.count;
      if (
        !Array.isArray(indices) ||
        indices.length !== count ||
        new Set(indices).size !== count ||
        Array.from(indices).some((i) => !Number.isSafeInteger(i) || i < 0 || i >= p.hole.length)
      )
        return reject('INVALID_DISCARD');
      const startSeq = this.#events.length,
        chosen = new Set(indices);
      const discarded = p.hole.filter((_, i) => chosen.has(i));
      s.discarded.push(...discarded);
      p.ownDiscards.push(...discarded);
      p.hole = p.hole.filter((_, i) => !chosen.has(i));
      s.pending.delete(id);
      this.#revision++;
      this.#emit('discard_completed', { id, count });
      s.actor =
        E.clockwiseOrder(s.playerIds, E.nextSeat(s.playerIds, id)).find((pid) => s.pending.has(pid)) ?? null;
      if (s.actor === null) this.#advance();
      this.#assertInvariants();
      return {
        ok: true,
        revision: this.#revision,
        completed: s.completed,
        actor: s.actor,
        events: this.eventsSince(startSeq),
      };
    }
    if (s.phase !== 'betting') return reject('NOT_ACTOR');
    const legal = this.legalActions(id);
    if (action.type === 'raise_to') {
      const r = legal.find((a) => a.type === 'raise_range');
      if (
        !r ||
        !Number.isSafeInteger(action.target) ||
        action.target < r.minTarget ||
        action.target > r.maxTarget
      )
        return reject('ILLEGAL_AMOUNT');
    } else if (!['fold', 'check', 'call'].includes(action.type) || !legal.some((a) => a.type === action.type))
      return reject('ILLEGAL_ACTION');
    const startSeq = this.#events.length,
      p = s.players[id],
      before = p.stack,
      street = s.street,
      potBefore = E.totalPotContributions(s, s.playerIds),
      betBefore = s.currentBet;
    const accepted = E.applyNoLimitAction(s, id, action, {
      playerIds: s.playerIds,
      maximumTarget: this.#maximum(id),
    });
    if (!accepted.ok) return reject('CORE_REJECTED');
    this.#revision++;
    this.#emit('action', {
      id,
      street,
      action: action.type,
      paid: before - p.stack,
      potBefore,
      stackBefore: before,
      betBefore,
      target: p.streetContribution,
      lastAction: p.lastAction,
      allIn: p.status === 'allin',
      pot: E.totalPotContributions(s, s.playerIds),
    });
    this.#normalize();
    if (!s.completed && s.actor === null) this.#advance();
    this.#assertInvariants();
    return {
      ok: true,
      revision: this.#revision,
      completed: s.completed,
      actor: s.actor,
      events: this.eventsSince(startSeq),
    };
  }
  #normalize() {
    const s = this.#state,
      ids = s.playerIds,
      alive = E.activePlayerIds(s, ids),
      can = E.actionablePlayerIds(s, ids);
    if (alive.length === 1) {
      this.#finish('fold');
      return;
    }
    s.pending = new Set([...s.pending].filter((id) => can.includes(id)));
    if (can.length <= 1) {
      s.pending.clear();
      s.actor = null;
      if (can.length === 1) {
        const id = can[0],
          p = s.players[id];
        // A lone funded player still has to answer a real unmatched wager.
        // A nominal BB owed only to an already-all-in short blind is not collectible.
        const actualToMatch = Math.max(
          0,
          ...alive.filter((x) => x !== id).map((x) => s.players[x].streetContribution),
        );
        s.currentBet = Math.max(p.streetContribution, actualToMatch);
        s.raiseAllowed[id] = false;
        if (p.streetContribution < actualToMatch) {
          s.pending.add(id);
          s.actor = id;
        }
      }
      return;
    }
    if (!s.pending.has(s.actor)) s.actor = E.firstPendingFrom(s, ids, s.actor ?? E.nextSeat(ids, s.buttonId));
  }
  #allInRevealSent = false;
  #maybeAllInReveal() {
    const s = this.#state,
      ids = s.playerIds;
    if (this.#allInRevealSent || s.completed || s.actor !== null || s.pending.size) return;
    const remaining = this.#plan.slice(this.#cursor);
    if (
      !remaining.some((x) => x.type === 'deal_board') ||
      remaining.some((x) => ['discard', 'forced_bets', 'deal_hole'].includes(x.type))
    )
      return;
    const alive = E.activePlayerIds(s, ids),
      funded = E.actionablePlayerIds(s, ids);
    if (alive.length < 2 || funded.length > 1 || alive.some((id) => !s.players[id].hole.length)) return;
    if (
      funded.length === 1 &&
      s.players[funded[0]].streetContribution <
        Math.max(0, ...alive.map((id) => s.players[id].streetContribution))
    )
      return;
    this.#allInRevealSent = true;
    this.#emit('all_in_reveal', {
      hands: Object.fromEntries(alive.map((id) => [id, s.players[id].hole])),
      boards: s.boards,
      street: s.street,
      variantId: s.variantId,
      pots: potNormalization
        .normalizeShowdownPots(E.previewPots(s, ids), { mergeDeadUpper: this.#variant.boardCount === 2 })
        .map(({ amount, eligible }) => ({ amount, eligible })),
      order: E.clockwiseOrder(ids, E.nextSeat(ids, s.buttonId)),
    });
  }
  #advance() {
    const s = this.#state,
      ids = s.playerIds;
    while (!s.completed && this.#cursor < this.#plan.length) {
      this.#maybeAllInReveal();
      const step = this.#plan[this.#cursor++];
      switch (step.type) {
        case 'forced_bets': {
          if (step.kind === 'bomb_ante') {
            for (const id of E.clockwiseOrder(ids, E.nextSeat(ids, s.buttonId))) {
              const paid = E.payChips(s, id, s.forced.antePerPlayer);
              s.players[id].streetContribution = 0; // ante is dead money, not a live flop bet
              s.players[id].lastAction = `ANTE ${paid}`;
              this.#emit('forced_bet', { id, label: 'ANTE', paid, nominal: s.forced.antePerPlayer });
            }
            break;
          }
          if (step.kind !== 'blinds') throw new Error('Unsupported opening');
          for (const [id, amount, label] of [
            [s.sbId, s.forced.smallBlind, 'SB'],
            [s.bbId, s.forced.bigBlind, 'BB'],
          ]) {
            const paid = E.postForcedBet(s, id, amount, label);
            this.#emit('forced_bet', { id, label, paid, nominal: amount });
          }
          // Use nominal short-blind convention already implemented in HEIGHTEN PL core.
          s.potLimitNominalBlindContributions = {
            [s.sbId]: s.forced.smallBlind,
            [s.bbId]: s.forced.bigBlind,
          };
          break;
        }
        case 'deal_hole':
          E.dealRoundRobin(s, E.clockwiseOrder(ids, E.nextSeat(ids, s.buttonId)), step.count);
          this.#emit('hole_dealt', { countPerPlayer: step.count });
          break;
        case 'burn':
          for (let i = 0; i < step.count; i++) E.burnCard(s);
          break;
        case 'deal_board': {
          for (const board of s.boards) for (let i = 0; i < step.countPerBoard; i++) board.push(s.deck.pop());
          s.street = step.street;
          this.#emit('board_revealed', {
            street: s.street,
            cards: s.board.slice(-step.countPerBoard),
            board: s.board.slice(),
            boards: s.boards,
            cardsByBoard: s.boards.map((b) => b.slice(-step.countPerBoard)),
          });
          break;
        }
        case 'betting': {
          const pre = step.street === 'Pre-Flop';
          s.limit = step.limit;
          s.phase = 'betting';
          E.beginNoLimitRound(s, {
            playerIds: ids,
            street: step.street,
            minimumBet: s.forced.minimumBet,
            openingActor: pre ? E.nextSeat(ids, s.bbId) : E.nextSeat(ids, s.buttonId),
            currentBet: pre ? s.forced.bigBlind : 0,
            lastFullRaiseSize: s.forced.minimumBet,
            resetStreetContributions: !pre,
          });
          this.#normalize();
          if (s.completed) return;
          this.#emit('betting_round', {
            street: s.street,
            limit: s.limit,
            actor: s.actor,
            currentBet: s.currentBet,
          });
          if (s.actor !== null) return;
          break;
        }
        case 'discard': {
          s.phase = 'discard';
          s.limit = null;
          const order = E.clockwiseOrder(ids, E.nextSeat(ids, s.buttonId));
          s.pending = new Set(order.filter((id) => s.players[id].status !== 'folded'));
          s.actor = [...s.pending][0] ?? null;
          this.#emit('discard_started', { street: s.street, count: step.count, actor: s.actor });
          if (s.actor !== null) return;
          break;
        }
        case 'showdown':
          this.#finish('showdown');
          return;
        default:
          throw new Error(`Unsupported hand plan step: ${step.type}`);
      }
    }
    if (!s.completed) throw new Error('Hand plan exhausted without settlement');
  }
  #finish(reason) {
    const s = this.#state,
      ids = s.playerIds;
    if (s.completed) throw new Error('Duplicate settlement');
    const surviving = E.activePlayerIds(s, ids);
    if (reason === 'fold' && surviving.length !== 1) throw new Error('Invalid fold result');
    const preRefund = Object.fromEntries(ids.map((id) => [id, s.players[id].totalContribution]));
    let pots = E.buildPotsAndReturnUncalled(s, ids);
    // Bomb antes can create a dead upper tier when deeper stacks fold to
    // all-in short stacks. Keep that money in the nearest eligible lower pot.
    if (reason === 'showdown') {
      pots = potNormalization.normalizeShowdownPots(pots, { mergeDeadUpper: this.#variant.boardCount === 2 });
    }
    const refunds = Object.fromEntries(
      ids.map((id) => [id, preRefund[id] - s.players[id].totalContribution]),
    );
    // Core returns uncalled amounts from total contribution; keep street totals consistent too.
    for (const id of ids) {
      const n = refunds[id];
      if (n) {
        s.players[id].streetContribution = Math.max(0, s.players[id].streetContribution - n);
        this.#emit('uncalled_returned', { id, amount: n });
      }
    }
    if (reason === 'showdown' && pots.some((p) => p.eligible.length === 0))
      throw new Error('Pot with no eligible showdown player');
    const oddOrder = E.clockwiseOrder(ids, E.nextSeat(ids, s.buttonId));
    // Evaluate each surviving hand only once. Fold wins never evaluate private cards.
    const evals = Object.fromEntries(
      reason === 'showdown'
        ? surviving.map((id) => [
            id,
            gameVariantConfig.evaluateVariantShowdown(s.variantId, s.players[id].hole, s.boards),
          ])
        : [],
    );
    const order = (w) => oddOrder.filter((id) => w.includes(id));
    let awarded;
    if (this.#variant.showdown.split === 'hi_lo') {
      const hiLo = E.awardHiLoPots({
        state: s,
        playerIds: ids,
        pots,
        surviving,
        reason,
        evaluateHighPlayer: (id) => evals[id].high[0],
        evaluateLowPlayer: (id) => evals[id].low,
        highOddChipOrder: order,
        lowOddChipOrder: order,
        splitOddTo: this.#variant.showdown.oddSplitTo,
      });
      // Keep the v0.1 common high evaluation and pot summary fields for consumers.
      awarded = {
        ...hiLo,
        evaluations: hiLo.highEvaluations,
        potResults: hiLo.potResults.map((p) => {
          const payouts = Object.fromEntries(ids.map((id) => [id, p.highPayouts[id] + p.lowPayouts[id]]));
          return {
            ...p,
            payouts,
            winners: ids.filter((id) => p.highWinners.includes(id) || p.lowWinners.includes(id)),
          };
        }),
      };
    } else if (this.#variant.showdown.split === 'double_high') {
      awarded = awardDoubleBoard({
        state: s,
        ids,
        pots,
        surviving,
        reason,
        evals,
        order,
        oddSplitTo: this.#variant.showdown.oddSplitTo,
      });
    } else {
      awarded = E.awardHighPots({
        state: s,
        playerIds: ids,
        pots,
        surviving,
        reason,
        evaluatePlayer: (id) => evals[id].high[0],
        compare: E.compareScores,
        oddChipOrder: order,
      });
    }
    const stacks = Object.fromEntries(ids.map((id) => [id, s.players[id].stack]));
    const net = Object.fromEntries(ids.map((id) => [id, stacks[id] - s.players[id].startingStack]));
    const totalPot = sum(pots.map((p) => p.amount));
    if (sum(Object.values(awarded.payouts)) !== totalPot) throw new Error('Payout sum mismatch');
    s.result = {
      reason,
      variantId: s.variantId,
      street: s.street,
      board: s.board.slice(),
      boards: clone(s.boards),
      ...awarded,
      refunds,
      totalPot,
      stacks,
      net,
      winners: ids.filter((id) => awarded.payouts[id] > 0),
      surviving,
    };
    s.completed = true;
    s.phase = 'complete';
    s.actor = null;
    s.pending.clear();
    s.currentBet = 0;
    if (reason === 'showdown')
      this.#emit('showdown', {
        hands: Object.fromEntries(surviving.map((id) => [id, s.players[id].hole])),
        evaluations: awarded.evaluations,
        ...(this.#variant.showdown.split === 'hi_lo'
          ? { highEvaluations: awarded.highEvaluations, lowEvaluations: awarded.lowEvaluations }
          : {}),
        ...(this.#variant.boardCount === 2 ? { boardEvaluations: awarded.boardEvaluations } : {}),
      });
    this.#emit('hand_completed', { result: s.result });
  }
  #assertInvariants() {
    const s = this.#state,
      ps = s.playerIds.map((id) => s.players[id]);
    const cards = [...s.deck, ...s.burn, ...s.discarded, ...s.boards.flat(), ...ps.flatMap((p) => p.hole)];
    if (cards.length !== 52 || new Set(cards.map(key)).size !== 52)
      throw new Error('Card conservation failed');
    if (
      ps.some(
        (p) =>
          [p.stack, p.totalContribution, p.streetContribution].some(
            (n) => !Number.isSafeInteger(n) || n < 0,
          ) || p.streetContribution > p.totalContribution,
      )
    )
      throw new Error('Invalid chip state');
    const total = sum(ps.map((p) => p.stack + (s.completed ? 0 : p.totalContribution)));
    if (total !== s.initialTotal) throw new Error('Chip conservation failed');
    if (
      !s.completed &&
      (!s.actor ||
        !s.pending.has(s.actor) ||
        (s.phase === 'discard'
          ? s.players[s.actor].status === 'folded'
          : s.players[s.actor].status !== 'active'))
    )
      throw new Error('Invalid actor');
    if (s.boards.some((b) => b.length !== s.board.length)) throw new Error('Board length mismatch');
    if (s.phase === 'discard') {
      if (s.board.length !== 3) throw new Error('Discard must occur on flop');
      for (const p of ps.filter((p) => p.status !== 'folded')) {
        if (p.hole.length !== (s.pending.has(p.id) ? this.#variant.holeCards : this.#variant.finalHoleCards))
          throw new Error('Discard card count mismatch');
      }
    }
  }
}
export { HandRunner };
// A single shared pot is split independently at EACH pot tier; no board-specific wagers.
function awardDoubleBoard({ state, ids, pots, surviving, reason, evals, order, oddSplitTo }) {
  const zeros = () => Object.fromEntries(ids.map((id) => [id, 0]));
  const boardEvaluations = [0, 1].map((i) =>
    Object.fromEntries(reason === 'showdown' ? surviving.map((id) => [id, evals[id].high[i]]) : []),
  );
  if (reason === 'fold') {
    const a = E.awardHighPots({
      state,
      playerIds: ids,
      pots,
      surviving,
      reason,
      compare: E.compareScores,
      oddChipOrder: order,
    });
    return {
      ...a,
      boardEvaluations,
      potResults: a.potResults.map((p) => ({ ...p, boardResults: [], scoopWinner: null, unsplit: true })),
    };
  }
  const payouts = zeros();
  const potResults = pots.map((pot, index) => {
    const first = oddSplitTo === 'board_a' ? Math.ceil(pot.amount / 2) : Math.floor(pot.amount / 2);
    const combined = zeros();
    const boardResults = [first, pot.amount - first].map((amount, i) => {
      const result = E.awardHighPots({
        state,
        playerIds: ids,
        pots: [{ amount, eligible: pot.eligible }],
        surviving,
        reason,
        evaluatePlayer: (id) => boardEvaluations[i][id],
        compare: E.compareScores,
        oddChipOrder: order,
      }).potResults[0];
      for (const id of ids) {
        combined[id] += result.payouts[id];
        payouts[id] += result.payouts[id];
      }
      return {
        boardIndex: i,
        boardId: i === 0 ? 'A' : 'B',
        amount,
        winners: result.winners,
        payouts: result.payouts,
      };
    });
    const [a, b] = boardResults;
    const scoopWinner =
      a.winners.length === 1 && b.winners.length === 1 && a.winners[0] === b.winners[0] ? a.winners[0] : null;
    return {
      index,
      name: index === 0 ? 'MAIN POT' : `SIDE POT ${index}`,
      amount: pot.amount,
      eligible: pot.eligible.slice(),
      winners: ids.filter((id) => combined[id] > 0),
      payouts: combined,
      boardResults,
      scoopWinner,
      unsplit: false,
    };
  });
  return { payouts, evaluations: boardEvaluations[0], boardEvaluations, potResults };
}
function createHand(options) {
  return new HandRunner(options);
}
