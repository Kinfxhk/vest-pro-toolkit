// Auto Break-Even engine (Phase 2 scaffold). Pure logic: no DOM, no chrome.*, no network.
//
// SAFETY MODEL
//  - Dry-run is the default. The adapter is NEVER called unless config.liveExecution === true.
//  - Per-position `beTriggered` lock: once a position has triggered (or is in flight) it cannot fire again
//    until reset(). Adapter failures release the lock so a retry is possible, up to `maxRetries`.
//  - The adapter is pluggable: modifyStopLossAdapter.modifyStopLoss({ positionId, symbol, side, newStopPrice, dryRun }).
//    Wiring it to Vest's private API (api-gateway.hz.vestmarkets.com) with the in-memory tab session is a Phase 2 task.
import { normalizeSide, roundPrice, toNum, getPriceDecimals, takerFeeFor } from '../shared/risk-math.js';

export const BE_TRIGGERS = Object.freeze(['points', 'r_multiple', 'usd']);

export const DEFAULT_ENGINE_CONFIG = Object.freeze({
  trigger: 'points',
  triggerValue: 20,
  offsetPoints: 0,
  coverFees: true,
  liveExecution: false,
  maxRetries: 3,
});

/** Break-even stop price. Long: entry + offset (+ fees); short: entry - offset (- fees). Rounded in the safe direction. */
export function calcBreakEvenStop({ entryPrice, side, offsetPoints = 0, coverFees = false, takerFee = 0, priceDecimals = 2 }) {
  const entry = toNum(entryPrice);
  const dir = normalizeSide(side);
  if (!(entry > 0) || !dir) return NaN;
  const offset = Number.isFinite(toNum(offsetPoints)) ? toNum(offsetPoints) : 0;
  const feePoints = coverFees ? 2 * Math.max(0, toNum(takerFee) || 0) * entry : 0; // round trip at ~entry price
  const raw = dir === 'long' ? entry + offset + feePoints : entry - offset - feePoints;
  return roundPrice(raw, priceDecimals, dir === 'long' ? 'up' : 'down');
}

/** Dry-run adapter: records the request, never touches the network. */
export function createSimulatedStopAdapter() {
  const calls = [];
  return {
    calls,
    async modifyStopLoss(req) {
      calls.push(req);
      return { ok: true, simulated: true };
    },
  };
}

/** Placeholder until the Vest private API is wired: refuses to act. */
export function createNotWiredStopAdapter() {
  return {
    async modifyStopLoss() {
      throw new Error('Vest stop-loss adapter is not wired in this build');
    },
  };
}

export class AutoBeEngine {
  /**
   * @param {{config?:object, modifyStopLossAdapter?:{modifyStopLoss:Function}|null,
   *          getSymbolSpec?:(symbol:string)=>object|null, logger?:Function, now?:()=>number}} opts
   */
  constructor({ config = {}, modifyStopLossAdapter = null, getSymbolSpec = () => null, logger = () => {}, now = Date.now } = {}) {
    this.adapter = modifyStopLossAdapter;
    this.getSymbolSpec = getSymbolSpec;
    this.logger = logger;
    this.now = now;
    this.triggered = new Set(); // beTriggered lock (done)
    this.inflight = new Set();
    this.failures = new Map();
    this.history = [];
    this.setConfig(config);
  }

  setConfig(config = {}) {
    const c = { ...DEFAULT_ENGINE_CONFIG, ...config };
    if (!BE_TRIGGERS.includes(c.trigger)) throw new Error(`Invalid Auto-BE trigger: ${c.trigger}`);
    this.config = {
      trigger: c.trigger,
      triggerValue: toNum(c.triggerValue),
      offsetPoints: Number.isFinite(toNum(c.offsetPoints)) ? toNum(c.offsetPoints) : 0,
      coverFees: c.coverFees === true,
      liveExecution: c.liveExecution === true,
      maxRetries: Number.isInteger(c.maxRetries) && c.maxRetries > 0 ? c.maxRetries : 3,
    };
  }

  /** Dry-run unless live execution was explicitly enabled. */
  get dryRun() {
    return this.config.liveExecution !== true;
  }

  hasTriggered(positionId) {
    return this.triggered.has(positionId) || this.inflight.has(positionId);
  }

  reset(positionId) {
    this.triggered.delete(positionId);
    this.inflight.delete(positionId);
    this.failures.delete(positionId);
  }

  resetAll() {
    this.triggered.clear();
    this.inflight.clear();
    this.failures.clear();
  }

  /** Forget locks of positions that no longer exist. */
  prune(activePositionIds) {
    const active = new Set(activePositionIds);
    for (const set of [this.triggered, this.inflight]) for (const id of [...set]) if (!active.has(id)) set.delete(id);
    for (const id of [...this.failures.keys()]) if (!active.has(id)) this.failures.delete(id);
  }

  /** Pure evaluation of a position at a mark price. Does not change any state. */
  evaluate(position, markPrice) {
    const side = normalizeSide(position?.side);
    const entry = toNum(position?.entryPrice);
    const qty = toNum(position?.qty);
    const mark = toNum(markPrice);
    if (!position || position.id === undefined || position.id === null || position.id === '') return { ok: false, reason: 'missing_position_id' };
    if (!side) return { ok: false, reason: 'invalid_side' };
    if (!(entry > 0)) return { ok: false, reason: 'invalid_entry' };
    if (!(qty > 0)) return { ok: false, reason: 'invalid_qty' };
    if (!(mark > 0)) return { ok: false, reason: 'invalid_mark_price' };
    const { trigger, triggerValue } = this.config;
    if (!(triggerValue > 0)) return { ok: false, reason: 'invalid_trigger_value' };

    const profitPoints = side === 'long' ? mark - entry : entry - mark;
    const profitUsd = profitPoints * qty;
    let rMultiple = null;
    const refStop = toNum(position.initialStopPrice ?? position.stopPrice);
    if (Number.isFinite(refStop) && refStop > 0 && refStop !== entry) rMultiple = profitPoints / Math.abs(entry - refStop);
    if (trigger === 'r_multiple' && rMultiple === null) return { ok: false, reason: 'r_multiple_needs_initial_stop' };

    const current = trigger === 'points' ? profitPoints : trigger === 'usd' ? profitUsd : rMultiple;
    const reached = current >= triggerValue;

    const spec = this.getSymbolSpec(position.symbol) || position.symbolSpec || null;
    const newStop = calcBreakEvenStop({
      entryPrice: entry,
      side,
      offsetPoints: this.config.offsetPoints,
      coverFees: this.config.coverFees,
      takerFee: spec ? takerFeeFor(spec) : toNum(position.takerFee) || 0,
      priceDecimals: getPriceDecimals(spec, 2),
    });
    return { ok: true, side, profitPoints, profitUsd, rMultiple, current, progress: current / triggerValue, reached, newStop };
  }

  async onPriceTick(position, markPrice) {
    const id = position?.id;
    if (id !== undefined && this.hasTriggered(id)) return { status: 'already_triggered', positionId: id };
    if (id !== undefined && (this.failures.get(id) || 0) >= this.config.maxRetries) return { status: 'failed_permanently', positionId: id };

    const ev = this.evaluate(position, markPrice);
    if (!ev.ok) return { status: 'invalid', reason: ev.reason, positionId: id };
    if (!ev.reached) return { status: 'not_reached', progress: ev.progress, positionId: id, ...pick(ev) };

    const mark = toNum(markPrice);
    const currentStop = toNum(position.stopPrice);
    const long = ev.side === 'long';
    // A break-even stop on the wrong side of the market would trigger instantly: do not act, do not lock.
    if ((long && ev.newStop >= mark) || (!long && ev.newStop <= mark)) return { status: 'price_through', positionId: id, newStop: ev.newStop, ...pick(ev) };
    // Existing stop already at/after break-even: nothing to do, lock.
    if (Number.isFinite(currentStop) && ((long && currentStop >= ev.newStop) || (!long && currentStop <= ev.newStop))) {
      this.triggered.add(id);
      return { status: 'stop_already_better', positionId: id, newStop: ev.newStop };
    }

    this.inflight.add(id); // acquire lock BEFORE any await: dedupes concurrent ticks
    const req = {
      positionId: id,
      symbol: position.symbol,
      side: ev.side,
      newStopPrice: ev.newStop,
      ...(position.accountId ? { accountId: position.accountId } : {}),
      ...(position.stopLossId ? { stopLossId: position.stopLossId } : {}),
      ...(position.qty ? { quantity: position.qty } : {}),
    };

    if (this.dryRun) {
      this.inflight.delete(id);
      this.triggered.add(id);
      return this.#record({ status: 'triggered_dry_run', dryRun: true, ...req, ...pick(ev) });
    }
    if (!this.adapter || typeof this.adapter.modifyStopLoss !== 'function') {
      this.inflight.delete(id);
      return { status: 'no_adapter', positionId: id };
    }
    try {
      const res = await this.adapter.modifyStopLoss({ ...req, dryRun: false });
      if (res && res.ok === false) throw new Error(res.error || 'adapter rejected the request');
      this.inflight.delete(id);
      this.triggered.add(id);
      return this.#record({ status: 'triggered_live', dryRun: false, ...req, ...pick(ev) });
    } catch (err) {
      this.inflight.delete(id); // release so a retry is possible
      const attempts = (this.failures.get(id) || 0) + 1;
      this.failures.set(id, attempts);
      return this.#record({ status: 'failed', error: String(err?.message || err), attempts, ...req });
    }
  }

  /** Evaluate many positions against a { [symbol]: markPrice } map. */
  async processTicks(positions, priceBySymbol) {
    this.prune(positions.map((p) => p.id));
    const out = [];
    for (const p of positions) {
      const price = priceBySymbol?.[p.symbol];
      if (price === undefined) continue;
      out.push(await this.onPriceTick(p, price));
    }
    return out;
  }

  #record(entry) {
    const e = { at: this.now(), ...entry };
    this.history.push(e);
    if (this.history.length > 200) this.history.shift();
    this.logger(e);
    return e;
  }
}

function pick(ev) {
  return { profitPoints: ev.profitPoints, profitUsd: ev.profitUsd, rMultiple: ev.rMultiple };
}
