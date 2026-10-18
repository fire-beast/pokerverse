import type { Card } from './cards';
import { cryptoRng, shuffledDeck, type Rng } from './deck';
import { buildPots } from './pots';
import type {
  EngineEvent, EnginePlayer, HandResult, HandState, LegalActions, PhaseHook, PlayerAction, Step, Street,
} from './state';
import { holdem } from './variants/holdem';
import { pineapple } from './variants/pineapple';
import { threeLines } from './variants/threeLines';
import type { GameVariant } from './variants/types';

export class EngineError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code);
  }
}

// ---------------------------------------------------------------- variants

const registry = new Map<string, GameVariant>([holdem, pineapple, threeLines].map((v) => [v.id, v]));

export function registerVariant(v: GameVariant): void {
  registry.set(v.id, v);
}

export function getVariant(id: string): GameVariant {
  const v = registry.get(id);
  if (!v) throw new EngineError('unknown_variant');
  return v;
}

// ---------------------------------------------------------------- helpers

const clone = (s: HandState): HandState => structuredClone(s);
const live = (s: HandState) => s.players.filter((p) => !p.folded);
const playerAt = (s: HandState, seat: number) => {
  const p = s.players.find((x) => x.seat === seat);
  if (!p) throw new EngineError('no_such_player');
  return p;
};

/** First player clockwise strictly after `seat` (wrapping) that matches `pred`. */
function nextAfter(s: HandState, seat: number, pred: (p: EnginePlayer) => boolean): EnginePlayer | undefined {
  const ps = s.players;
  let idx = ps.findIndex((p) => p.seat > seat);
  if (idx === -1) idx = 0;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[(idx + i) % ps.length];
    if (pred(p)) return p;
  }
  return undefined;
}

/** Seats clockwise starting with the first seat left of the button. */
export function oddChipOrder(s: HandState): number[] {
  const after = s.players.filter((p) => p.seat > s.button).map((p) => p.seat);
  const before = s.players.filter((p) => p.seat <= s.button).map((p) => p.seat);
  return [...after, ...before];
}

export function currentStreet(s: HandState): Street {
  return s.streetIndex === 0 ? 'preflop' : getVariant(s.variantId).streets[s.streetIndex - 1].name;
}

/** Next button seat: first seat clockwise after `prev` among `seats`. */
export function nextButtonSeat(seats: number[], prev: number): number {
  const sorted = [...seats].sort((a, b) => a - b);
  if (sorted.length === 0) throw new EngineError('no_seats');
  return sorted.find((x) => x > prev) ?? sorted[0];
}

function commit(p: EnginePlayer, amount: number) {
  const a = Math.min(amount, p.stack);
  p.stack -= a;
  p.bet += a;
  p.total += a;
  if (p.stack === 0) p.allIn = true;
  return a;
}

function needsAction(s: HandState, p: EnginePlayer) {
  return !p.folded && !p.allIn && (!p.acted || p.bet < s.currentBet);
}

function bettingPossible(s: HandState) {
  const able = s.players.filter((p) => !p.folded && !p.allIn);
  if (able.length === 0) return false;
  if (able.length === 1 && able[0].bet >= s.currentBet) return false;
  return true;
}

// ---------------------------------------------------------------- start

export interface StartHandOptions {
  variantId: string;
  handNo: number;
  sb: number;
  bb: number;
  /** Seat of the dealer button; must be one of the players. */
  button: number;
  players: { seat: number; id: string; stack: number }[];
  /** Defaults to a crypto-secure RNG. */
  rng?: Rng;
  /** Pre-arranged deck (tests only). Cards are dealt from index 0. */
  deck?: Card[];
}

export function startHand(opts: StartHandOptions): Step {
  const variant = getVariant(opts.variantId);
  const seats = opts.players.map((p) => p.seat);
  if (opts.players.length < variant.minPlayers) throw new EngineError('not_enough_players');
  if (opts.players.length > variant.maxPlayers) throw new EngineError('too_many_players');
  if (new Set(seats).size !== seats.length) throw new EngineError('duplicate_seat');
  if (!seats.includes(opts.button)) throw new EngineError('bad_button');
  if (opts.players.some((p) => !(p.stack > 0) || !Number.isInteger(p.stack))) throw new EngineError('bad_stack');
  if (!(opts.sb > 0 && opts.bb >= opts.sb)) throw new EngineError('bad_blinds');

  const s: HandState = {
    variantId: variant.id,
    handNo: opts.handNo,
    sb: opts.sb,
    bb: opts.bb,
    button: opts.button,
    sbSeat: -1,
    bbSeat: -1,
    deck: opts.deck ? [...opts.deck] : shuffledDeck(opts.rng ?? cryptoRng),
    boards: Array.from({ length: variant.boards }, () => []),
    players: [...opts.players]
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        seat: p.seat, id: p.id, stack: p.stack, hole: [], bet: 0, total: 0,
        folded: false, allIn: false, acted: false, seenLevel: -1, lastAction: null,
      })),
    streetIndex: 0,
    phase: 'betting',
    toAct: null,
    currentBet: opts.bb,
    minRaise: opts.bb,
    raiseLevel: 0,
    decision: null,
    variantData: {},
    refunds: {},
    result: null,
  };
  const events: EngineEvent[] = [];

  // Blinds. Heads-up: the button posts the small blind.
  if (s.players.length === 2) {
    s.sbSeat = s.button;
    s.bbSeat = nextAfter(s, s.button, () => true)!.seat;
  } else {
    s.sbSeat = nextAfter(s, s.button, () => true)!.seat;
    s.bbSeat = nextAfter(s, s.sbSeat, () => true)!.seat;
  }
  events.push({ type: 'handStart', handNo: s.handNo, button: s.button, sbSeat: s.sbSeat, bbSeat: s.bbSeat });
  for (const [seat, amount, label] of [[s.sbSeat, s.sb, 'SB'], [s.bbSeat, s.bb, 'BB']] as const) {
    const p = playerAt(s, seat);
    const posted = commit(p, amount);
    p.lastAction = p.allIn ? 'All-in' : label;
    events.push({ type: 'blind', seat, amount: posted });
  }

  // Deal hole cards one at a time, starting left of the button.
  const dealOrder = oddChipOrder(s);
  for (let r = 0; r < variant.holeCards; r++) {
    for (const seat of dealOrder) playerAt(s, seat).hole.push(draw(s));
  }

  if (variant.phasesAt('afterDeal').length) enterDecision(s, 'afterDeal', events);
  else startPreflopAction(s, events);
  return { state: s, events };
}

function draw(s: HandState): Card {
  const c = s.deck.shift();
  if (!c) throw new EngineError('deck_empty');
  return c;
}

function startPreflopAction(s: HandState, events: EngineEvent[]) {
  s.phase = 'betting';
  // Preflop action starts left of the big blind (heads-up this is the button/SB).
  proceed(s, events, s.bbSeat);
}

// ---------------------------------------------------------------- flow

/** After any change: hand over, next actor, or close the betting round. */
function proceed(s: HandState, events: EngineEvent[], afterSeat: number) {
  if (live(s).length === 1) return finishByFold(s, events);
  const next = bettingPossible(s) ? nextAfter(s, afterSeat, (p) => needsAction(s, p)) : undefined;
  if (next) {
    s.toAct = next.seat;
    return;
  }
  closeBettingRound(s, events);
}

function refundUncalled(s: HandState, events: EngineEvent[]) {
  const sorted = [...s.players].sort((a, b) => b.bet - a.bet);
  const [top, second] = sorted;
  const diff = top.bet - (second?.bet ?? 0);
  // Chips of a player who folded are dead money, never returned.
  if (diff > 0 && !top.folded) {
    top.bet -= diff;
    top.total -= diff;
    top.stack += diff;
    if (top.stack > 0) top.allIn = false;
    s.refunds[top.seat] = (s.refunds[top.seat] ?? 0) + diff;
    events.push({ type: 'refund', seat: top.seat, amount: diff });
  }
}

function resetStreet(s: HandState) {
  for (const p of s.players) {
    p.bet = 0;
    p.acted = false;
    p.seenLevel = -1;
    if (!p.folded && !p.allIn) p.lastAction = null;
  }
  s.currentBet = 0;
  s.minRaise = s.bb;
  s.raiseLevel = 0;
  s.toAct = null;
}

function closeBettingRound(s: HandState, events: EngineEvent[]) {
  refundUncalled(s, events);
  resetStreet(s);
  const hook = `afterBetting:${currentStreet(s)}` as PhaseHook;
  if (getVariant(s.variantId).phasesAt(hook).length && live(s).length >= 2) return enterDecision(s, hook, events);
  advanceStreet(s, events);
}

function advanceStreet(s: HandState, events: EngineEvent[]) {
  const variant = getVariant(s.variantId);
  if (s.streetIndex >= variant.streets.length) return showdown(s, events);
  s.streetIndex++;
  const street = variant.streets[s.streetIndex - 1];
  for (const board of s.boards) {
    if (variant.burn !== false) draw(s);
    for (let i = 0; i < street.cardsPerBoard; i++) board.push(draw(s));
  }
  events.push({ type: 'street', street: street.name, boards: s.boards.map((b) => [...b]) });
  if (variant.phasesAt(`dealt:${street.name}`).length) return enterDecision(s, `dealt:${street.name}`, events);
  startStreetAction(s, events);
}

function startStreetAction(s: HandState, events: EngineEvent[]) {
  s.phase = 'betting';
  // Post-flop action starts left of the button.
  proceed(s, events, s.button);
}

function complete(s: HandState, events: EngineEvent[], result: Omit<HandResult, 'refunds'>) {
  const full: HandResult = { ...result, refunds: { ...s.refunds } };
  for (const [seat, amount] of Object.entries(full.payouts)) playerAt(s, Number(seat)).stack += amount;
  for (const p of s.players) p.bet = 0;
  s.phase = 'complete';
  s.toAct = null;
  s.decision = null;
  s.result = full;
  events.push({ type: 'handEnd', result: full });
}

function finishByFold(s: HandState, events: EngineEvent[]) {
  refundUncalled(s, events);
  const winner = live(s)[0];
  const pots = buildPots(s.players.map((p) => ({ seat: p.seat, amount: p.total, folded: p.folded })));
  const total = pots.reduce((a, p) => a + p.amount, 0);
  complete(s, events, {
    endedBy: 'fold',
    pots: pots.map((p) => ({
      amount: p.amount, eligible: [winner.seat], winners: [winner.seat], shares: { [winner.seat]: p.amount }, handName: null,
    })),
    payouts: { [winner.seat]: total },
    shown: {},
  });
}

function showdown(s: HandState, events: EngineEvent[]) {
  const variant = getVariant(s.variantId);
  const contenders = live(s);
  const hands = new Map(contenders.map((p) => [p.seat, variant.evaluate(p.hole, s.boards)]));
  const order = oddChipOrder(s);
  const pots = buildPots(s.players.map((p) => ({ seat: p.seat, amount: p.total, folded: p.folded })));
  const payouts: Record<number, number> = {};
  const potResults = pots.map((pot) => {
    const award = variant.awardPot(
      pot.amount,
      pot.eligible.map((seat) => ({ seat, hands: hands.get(seat)! })),
      order,
    );
    const shares: Record<number, number> = {};
    for (const [seat, amt] of award.shares) {
      shares[seat] = amt;
      payouts[seat] = (payouts[seat] ?? 0) + amt;
    }
    return {
      amount: pot.amount, eligible: pot.eligible, winners: award.winners, shares, handName: award.handName,
      ...(award.lineWinners && { lineWinners: award.lineWinners }),
      ...(award.points && { points: award.points }),
    };
  });
  complete(s, events, {
    endedBy: 'showdown',
    pots: potResults,
    payouts,
    shown: Object.fromEntries(contenders.map((p) => [p.seat, { cards: [...p.hole], hands: hands.get(p.seat)! }])),
  });
}

// ---------------------------------------------------------------- decisions

function enterDecision(s: HandState, hook: PhaseHook, events: EngineEvent[]) {
  const phases = getVariant(s.variantId).phasesAt(hook);
  s.phase = 'decision';
  s.toAct = null;
  s.decision = { hook, phaseIndex: 0, pending: live(s).map((p) => p.seat) };
  events.push({ type: 'decisionStart', phaseId: phases[0].id });
}

function finishDecisionPhase(s: HandState, events: EngineEvent[]) {
  const d = s.decision!;
  const phases = getVariant(s.variantId).phasesAt(d.hook);
  if (d.phaseIndex + 1 < phases.length) {
    d.phaseIndex++;
    d.pending = live(s).map((p) => p.seat);
    events.push({ type: 'decisionStart', phaseId: phases[d.phaseIndex].id });
    return;
  }
  s.decision = null;
  if (d.hook === 'afterDeal') startPreflopAction(s, events);
  else if (d.hook.startsWith('dealt:')) startStreetAction(s, events);
  else advanceStreet(s, events);
}

export function currentDecisionPhase(s: HandState) {
  if (s.phase !== 'decision' || !s.decision) return null;
  return getVariant(s.variantId).phasesAt(s.decision.hook)[s.decision.phaseIndex];
}

export function decide(state: HandState, seat: number, payload: unknown): Step {
  const phase = currentDecisionPhase(state);
  if (!phase || !state.decision!.pending.includes(seat)) throw new EngineError('no_decision_pending');
  const err = phase.validate(state, seat, payload);
  if (err) throw new EngineError(err);
  const s = clone(state);
  const events: EngineEvent[] = [];
  phase.apply(s, seat, payload);
  s.decision!.pending = s.decision!.pending.filter((x) => x !== seat);
  events.push({ type: 'decided', seat, phaseId: phase.id });
  if (s.decision!.pending.length === 0) finishDecisionPhase(s, events);
  return { state: s, events };
}

// ---------------------------------------------------------------- betting

export function legalActions(s: HandState, seat: number): LegalActions | null {
  if (s.phase !== 'betting' || s.toAct !== seat) return null;
  const p = playerAt(s, seat);
  const toCall = Math.max(0, s.currentBet - p.bet);
  const allTo = p.bet + p.stack;
  const othersAble = s.players.some((o) => o !== p && !o.folded && !o.allIn);
  const canRaise = othersAble && (!p.acted || p.seenLevel < s.raiseLevel) && allTo > s.currentBet;
  let maxRaiseTo = allTo;
  if (getVariant(s.variantId).betting === 'pot-limit') {
    const pot = s.players.reduce((a, x) => a + x.total, 0);
    maxRaiseTo = Math.min(allTo, s.currentBet + pot + toCall);
  }
  const minRaiseTo = Math.min(s.currentBet + s.minRaise, maxRaiseTo);
  return {
    canFold: true,
    canCheck: toCall === 0,
    canCall: toCall > 0,
    callAmount: Math.min(toCall, p.stack),
    canRaise,
    minRaiseTo,
    maxRaiseTo,
    isBet: s.currentBet === 0,
  };
}

function raiseTo(s: HandState, p: EnginePlayer, to: number) {
  const isBet = s.currentBet === 0;
  const inc = to - s.currentBet;
  if (inc >= s.minRaise) {
    s.minRaise = inc;
    s.raiseLevel++;
  }
  s.currentBet = Math.max(s.currentBet, to);
  commit(p, to - p.bet);
  p.lastAction = p.allIn ? 'All-in' : isBet ? 'Bet' : 'Raise';
}

export function act(state: HandState, seat: number, action: PlayerAction): Step {
  const legal = legalActions(state, seat);
  if (!legal) throw new EngineError('not_your_turn');
  const s = clone(state);
  const p = playerAt(s, seat);
  const events: EngineEvent[] = [];

  switch (action.type) {
    case 'fold':
      p.folded = true;
      p.lastAction = 'Fold';
      break;
    case 'check':
      if (!legal.canCheck) throw new EngineError('cannot_check');
      p.lastAction = 'Check';
      break;
    case 'call':
      if (!legal.canCall) throw new EngineError('cannot_call');
      commit(p, legal.callAmount);
      p.lastAction = p.allIn ? 'All-in' : 'Call';
      break;
    case 'bet':
    case 'raise': {
      if (!legal.canRaise) throw new EngineError('cannot_raise');
      const to = action.amount;
      if (!Number.isInteger(to) || to < legal.minRaiseTo || to > legal.maxRaiseTo) throw new EngineError('bad_amount');
      raiseTo(s, p, to);
      break;
    }
    case 'allin': {
      if (legal.canRaise) raiseTo(s, p, legal.maxRaiseTo);
      else if (legal.canCall) {
        commit(p, legal.callAmount);
        p.lastAction = p.allIn ? 'All-in' : 'Call';
      } else throw new EngineError('cannot_allin');
      break;
    }
    default:
      throw new EngineError('bad_action');
  }
  p.acted = true;
  p.seenLevel = s.raiseLevel;
  events.push({ type: 'action', seat, action: p.lastAction!, amount: p.bet });
  proceed(s, events, seat);
  return { state: s, events };
}

/** Folds a player out of turn (leaving the table / disconnect timeout). No-op if already out. */
export function forceFold(state: HandState, seat: number): Step {
  const s = clone(state);
  const events: EngineEvent[] = [];
  const p = playerAt(s, seat);
  if (p.folded || s.phase === 'complete') return { state: s, events };
  p.folded = true;
  p.lastAction = 'Fold';
  events.push({ type: 'action', seat, action: 'Fold', amount: p.bet });
  if (s.phase === 'betting') {
    if (s.toAct === seat || live(s).length === 1) proceed(s, events, seat);
  } else if (s.phase === 'decision') {
    s.decision!.pending = s.decision!.pending.filter((x) => x !== seat);
    if (live(s).length === 1) finishByFold(s, events);
    else if (s.decision!.pending.length === 0) finishDecisionPhase(s, events);
  }
  return { state: s, events };
}

/** Called when a player's timer runs out: check if possible, otherwise fold (or auto-decide). */
export function timeoutAction(state: HandState, seat: number): Step {
  if (state.phase === 'decision') {
    const phase = currentDecisionPhase(state)!;
    return decide(state, seat, phase.autoResolve(state, seat));
  }
  const legal = legalActions(state, seat);
  if (!legal) throw new EngineError('not_your_turn');
  return act(state, seat, legal.canCheck ? { type: 'check' } : { type: 'fold' });
}
