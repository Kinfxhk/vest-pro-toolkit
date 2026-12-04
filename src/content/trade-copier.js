// Trade Copier engine. Pure logic: no DOM, no chrome.*, no network.
//
// SAFETY MODEL
//  - Dry-run by default: the adapter is NEVER called unless config.liveExecution === true.
//  - Emergency kill-switch blocks every follower order immediately.
//  - Master-only filtering: rejects events originating from enabled follower accounts or non-master accounts.
//  - Independent follower positionId resolution: NEVER forwards Master's positionId to a Follower.
//  - Idempotency: key = masterEventId:followerId:symbol:sideOrAction. Reserved synchronously before any await.
//  - Max slippage guard for market orders: skips when |current - master| / master (in bps) exceeds the limit.
//  - Adapter contract: placeOrder({ accountId, symbol, side, qty, orderType, price, reduceOnly, clientOrderId, action, positionId, leverage }).
import { normalizeSide, floorToDecimals, getSizeDecimals, toNum } from '../shared/risk-math.js';

export const SIZING_MODES = Object.freeze(['fixed', 'multiplier', 'equity_ratio']);

export function slippageBps(masterPrice, currentPrice) {
  const m = toNum(masterPrice);
  const c = toNum(currentPrice);
  if (!(m > 0) || !(c > 0)) return null;
  return (Math.abs(c - m) / m) * 10_000;
}

export function makeIdempotencyKey(event, followerAccountId) {
  const sideOrAction =
    normalizeSide(event?.side) ||
    (typeof event?.action === 'string' && event.action.trim().toLowerCase()) ||
    'close';
  return `${event.id}:${followerAccountId}:${event.symbol}:${sideOrAction}`;
}

/** Follower qty for a master order, floored to sizeDecimals (0 when not computable). */
export function computeFollowerQty({ masterQty, follower, masterEquity, sizeDecimals = 4, maxQty }) {
  const mq = toNum(masterQty);
  if (!(mq > 0) || !follower) return 0;
  let raw;
  switch (follower.sizingMode) {
    case 'fixed':
      raw = toNum(follower.fixedQty);
      break;
    case 'multiplier':
      raw = mq * toNum(follower.multiplier);
      break;
    case 'equity_ratio': {
      const me = toNum(masterEquity);
      const fe = toNum(follower.equity);
      raw = me > 0 && fe > 0 ? mq * (fe / me) : 0;
      break;
    }
    default:
      return 0;
  }
  if (!(raw > 0)) return 0;
  const cap = toNum(maxQty ?? follower.maxQty);
  if (Number.isFinite(cap) && cap > 0) raw = Math.min(raw, cap);
  return floorToDecimals(raw, sizeDecimals);
}

/** Dry-run adapter: records the request, never touches the network. */
export function createSimulatedOrderAdapter() {
  const calls = [];
  return {
    calls,
    async placeOrder(req) {
      calls.push(req);
      return { ok: true, simulated: true };
    },
  };
}

/** Placeholder until the Vest private API is wired: refuses to act. */
export function createNotWiredOrderAdapter() {
  return {
    async placeOrder() {
      throw new Error('Vest order adapter is not wired in this build');
    },
  };
}

function normalizeAccountId(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export class TradeCopierEngine {
  /**
   * @param {{config?:object, adapter?:{placeOrder:Function}|null, getSymbolSpec?:(s:string)=>object|null,
   *          resolveFollowerPosition?:(q:{accountId:string,symbol:string,side?:string,action?:string})=>Promise<object|string|null>|object|string|null,
   *          logger?:Function, now?:()=>number, idempotencyTtlMs?:number}} opts
   * config: { masterAccountId, masterEquity, followers:[{accountId, enabled, sizingMode, fixedQty, multiplier, equity, maxQty?}],
   *           maxSlippageBps (null = off), killSwitch, liveExecution }
   */
  constructor({
    config = {},
    adapter = null,
    getSymbolSpec = () => null,
    resolveFollowerPosition = null,
    logger = () => {},
    now = Date.now,
    idempotencyTtlMs = 86_400_000,
  } = {}) {
    this.adapter = adapter;
    this.getSymbolSpec = getSymbolSpec;
    this.resolveFollowerPosition = resolveFollowerPosition;
    this.logger = logger;
    this.now = now;
    this.ttl = idempotencyTtlMs;
    this.seen = new Map(); // idempotency key -> reserved-at ms
    this.history = [];
    this.config = { masterAccountId: '', followers: [], masterEquity: 0, maxSlippageBps: null, killSwitch: false, liveExecution: false };
    this.setConfig(config);
  }

  setConfig(config = {}) {
    const c = config || {};
    this.config = {
      masterAccountId: normalizeAccountId(c.masterAccountId) || '',
      masterEquity: toNum(c.masterEquity) || 0,
      followers: Array.isArray(c.followers) ? c.followers.map((f) => ({ ...f })) : [],
      maxSlippageBps: c.maxSlippageBps === null || c.maxSlippageBps === undefined ? null : toNum(c.maxSlippageBps),
      killSwitch: c.killSwitch === true,
      liveExecution: c.liveExecution === true,
    };
  }

  get dryRun() {
    return this.config.liveExecution !== true;
  }

  get killed() {
    return this.config.killSwitch === true;
  }

  engageKillSwitch(reason = 'manual') {
    this.config.killSwitch = true;
    this.#record({ status: 'kill_switch_engaged', reason });
  }

  releaseKillSwitch() {
    this.config.killSwitch = false;
    this.#record({ status: 'kill_switch_released' });
  }

  clearIdempotency() {
    this.seen.clear();
  }

  #prune() {
    const cutoff = this.now() - this.ttl;
    for (const [k, at] of this.seen) if (at < cutoff) this.seen.delete(k);
  }

  /**
   * Handle one master order / fill event. Returns one result per follower (or a single rejection entry).
   * event: { id, symbol, side?, qty?, action?, accountId?, price?, orderType?:'market'|'limit', reduceOnly?, currentPrice? }
   */
  async onMasterEvent(event) {
    const action = typeof event?.action === 'string' ? event.action.trim().toLowerCase() : '';
    const isClose = action === 'close';
    const isReduce = action === 'reduce';
    const side = normalizeSide(event?.side);
    const qty = toNum(event?.qty);

    if (!event || event.id === undefined || event.id === '' || typeof event.symbol !== 'string' || !event.symbol.trim()) {
      return [{ status: 'invalid_event' }];
    }
    if (!isClose && !(qty > 0)) {
      return [{ status: 'invalid_event' }];
    }
    if (!isClose && !isReduce && !side) {
      return [{ status: 'invalid_event' }];
    }

    // Master-only filtering: prevent double-sizing from follower-originated, non-master, or unknown-account events
    const eventAccountId = normalizeAccountId(event.accountId);
    const configuredMasterId = normalizeAccountId(this.config.masterAccountId);
    if (configuredMasterId && !eventAccountId) {
      return [
        this.#record({
          masterEventId: event.id,
          status: 'skipped',
          reason: 'unknown_account',
        }),
      ];
    }
    if (eventAccountId) {
      const matchesEnabledFollower = this.config.followers.some(
        (fl) => fl.enabled !== false && normalizeAccountId(fl.accountId) === eventAccountId,
      );
      if (matchesEnabledFollower && eventAccountId !== configuredMasterId) {
        return [
          this.#record({
            masterEventId: event.id,
            accountId: eventAccountId,
            status: 'non_master_account',
            reason: 'non_master_account',
          }),
        ];
      }
      if (configuredMasterId && eventAccountId !== configuredMasterId) {
        return [
          this.#record({
            masterEventId: event.id,
            accountId: eventAccountId,
            status: 'non_master_account',
            reason: 'non_master_account',
          }),
        ];
      }
    }

    this.#prune();
    const normalizedEvent = {
      ...event,
      action: action || undefined,
      side: side || undefined,
      qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
    };

    const results = [];
    for (const follower of this.config.followers) {
      results.push(await this.#copyTo(follower, normalizedEvent));
    }
    return results;
  }

  async #copyTo(follower, event) {
    const base = { followerId: follower.accountId, masterEventId: event.id };
    if (this.killed) return this.#record({ ...base, status: 'kill_switch' });
    if (follower.enabled === false) return { ...base, status: 'follower_disabled' };
    if (follower.paused === true) return { ...base, status: 'follower_paused' };

    const key = makeIdempotencyKey(event, follower.accountId);
    if (this.seen.has(key)) return { ...base, status: 'duplicate', key };

    const action = event.action || '';
    const isClose = action === 'close';
    const orderType = event.orderType === 'limit' ? 'limit' : 'market';

    if (orderType === 'market' && this.config.maxSlippageBps !== null && event.currentPrice !== undefined && event.price !== undefined) {
      const bps = slippageBps(event.price, event.currentPrice);
      if (bps !== null && bps > this.config.maxSlippageBps) {
        return this.#record({ ...base, status: 'slippage_exceeded', bps: Number(bps.toFixed(2)), limitBps: this.config.maxSlippageBps });
      }
    }

    let qty = undefined;
    if (!isClose) {
      const spec = this.getSymbolSpec(event.symbol);
      qty = computeFollowerQty({ masterQty: event.qty, follower, masterEquity: this.config.masterEquity, sizeDecimals: getSizeDecimals(spec) });
      if (!(qty > 0)) return this.#record({ ...base, status: 'qty_zero' });
    }

    // Reserve idempotency key synchronously BEFORE any await (position lookup or adapter call)
    this.seen.set(key, this.now());

    // Independent follower positionId resolution for close / reduce / append.
    // NEVER forward Master's event.positionId to a Follower!
    const needsFollowerPos = action === 'close' || action === 'reduce' || action === 'append';
    let followerPositionId = null;
    let resolvedSide = event.side;
    let effectiveAction = action || undefined;

    if (needsFollowerPos) {
      let resolved = null;
      if (typeof this.resolveFollowerPosition === 'function') {
        try {
          resolved = await this.resolveFollowerPosition({
            accountId: follower.accountId,
            symbol: event.symbol,
            side: event.side,
            action,
          });
        } catch {
          resolved = null;
        }
      }
      if (typeof resolved === 'string' && resolved.trim()) {
        followerPositionId = resolved.trim();
      } else if (resolved && typeof resolved === 'object') {
        const candidateId = resolved.positionId ?? resolved.id ?? null;
        if (candidateId !== null && String(candidateId).trim()) {
          followerPositionId = String(candidateId).trim();
        }
        if (!resolvedSide && resolved.side) {
          resolvedSide = normalizeSide(resolved.side) || undefined;
        }
      }

      if (!followerPositionId) {
        if (action === 'close' || action === 'reduce') {
          this.seen.delete(key);
          return this.#record({ ...base, status: 'no_follower_position', reason: 'no_follower_position' });
        }
        // For 'append' when follower has no existing position yet, fall back to opening a fresh position
        // instead of forwarding Master's positionId.
        effectiveAction = 'open';
      }
    }

    const levNum = event.leverage !== undefined && event.leverage !== null ? toNum(event.leverage) : NaN;
    const hasLeverage = Number.isFinite(levNum) && levNum > 0;

    const order = {
      accountId: follower.accountId,
      symbol: event.symbol,
      ...(resolvedSide ? { side: resolvedSide } : {}),
      ...(qty !== undefined ? { qty } : {}),
      orderType,
      price: orderType === 'limit' ? toNum(event.price) : undefined,
      reduceOnly: isClose || action === 'reduce' || event.reduceOnly === true,
      clientOrderId: key,
      ...(effectiveAction ? { action: effectiveAction } : {}),
      ...(hasLeverage ? { leverage: levNum } : {}),
      ...(event.timeInForce ? { timeInForce: event.timeInForce } : {}),
      ...(followerPositionId ? { positionId: followerPositionId } : {}),
    };

    if (this.dryRun) return this.#record({ ...base, status: 'copied_dry_run', dryRun: true, key, order });

    if (!this.adapter || typeof this.adapter.placeOrder !== 'function') {
      this.seen.delete(key);
      return this.#record({ ...base, status: 'no_adapter' });
    }
    try {
      const res = await this.adapter.placeOrder(order);
      if (res && res.ok === false) throw new Error(res.error || 'adapter rejected the order');
      return this.#record({ ...base, status: 'copied_live', dryRun: false, key, order });
    } catch (err) {
      this.seen.delete(key);
      return this.#record({ ...base, status: 'failed', error: String(err?.message || err), key });
    }
  }

  #record(entry) {
    const e = { at: this.now(), ...entry };
    this.history.push(e);
    if (this.history.length > 200) this.history.shift();
    this.logger(e);
    return e;
  }
}
