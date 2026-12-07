// Pure risk math for Vest linear USDC perpetuals. No DOM / chrome access.
//
// Contract model (all Vest symbols are linear USDC perps):
//   PnL (USD)        = qty * (exitPrice - entryPrice)   [long]   -> 1 point = qty * $1
//   Required margin  = qty * entryPrice * initMarginRatio   (fundedInitMarginRatio if funded)
//   Leverage changes margin & liquidation price ONLY, never $/point.
//   takerFee is treated as a fraction of notional (0.0004 = 4 bps), charged on entry and exit.

const toNum = (v) => {
  const n = typeof v === 'string' ? parseFloat(v.replace(/,/g, '')) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : NaN;
};

export function normalizeSide(side) {
  if (typeof side !== 'string') return null;
  const s = side.trim().toLowerCase();
  if (s === 'long' || s === 'buy') return 'long';
  if (s === 'short' || s === 'sell') return 'short';
  return null;
}

/** Infer trade side from the stop location: stop below entry => long. */
export function inferSide(entryPrice, stopPrice) {
  const e = toNum(entryPrice);
  const s = toNum(stopPrice);
  if (!Number.isFinite(e) || !Number.isFinite(s) || e === s) return null;
  return s < e ? 'long' : 'short';
}

export function getSizeDecimals(symbolSpec, fallback = 4) {
  const d = toNum(symbolSpec?.sizeDecimals);
  return Number.isInteger(d) && d >= 0 && d <= 12 ? d : fallback;
}

export function getPriceDecimals(symbolSpec, fallback = 2) {
  const d = toNum(symbolSpec?.priceDecimals);
  return Number.isInteger(d) && d >= 0 && d <= 12 ? d : fallback;
}

/** Floor to `decimals` places, tolerant to binary float noise (0.3/0.1 style). */
export function floorToDecimals(value, decimals) {
  const v = toNum(value);
  if (!Number.isFinite(v) || v <= 0) return 0;
  const f = 10 ** decimals;
  const scaled = Math.floor(v * f + 1e-9);
  return Number((scaled / f).toFixed(decimals));
}

export function marginRatioFor(symbolSpec, isFunded) {
  const init = toNum(symbolSpec?.initMarginRatio);
  const funded = toNum(symbolSpec?.fundedInitMarginRatio);
  if (isFunded && Number.isFinite(funded) && funded > 0) return funded;
  return Number.isFinite(init) && init > 0 ? init : NaN;
}

export function takerFeeFor(symbolSpec) {
  const f = toNum(symbolSpec?.takerFee);
  return Number.isFinite(f) && f > 0 ? f : 0;
}

/**
 * @returns {{
 *  valid:boolean, side:('long'|'short'|null), warnings:string[],
 *  priceDelta:number|null, dollarPerPoint:number|null, grossRiskUsd:number|null,
 *  estFeesUsd:number|null, totalRiskUsd:number|null, riskPct:number|null,
 *  requiredMarginUsd:number|null, leverageUsed:number|null, notionalUsd:number|null,
 *  approxLiqPrice:number|null, rewardUsd:number|null, rrRatio:number|null }}
 */
export function calcRiskMetrics({ entryPrice, stopPrice, takeProfitPrice, qty, side, symbolSpec, isFunded = false, accountBalance } = {}) {
  const entry = toNum(entryPrice);
  const stop = toNum(stopPrice);
  const tp = toNum(takeProfitPrice);
  const q = toNum(qty);
  const balance = toNum(accountBalance);
  const warnings = [];

  const out = {
    valid: false,
    side: normalizeSide(side) || inferSide(entry, stop),
    warnings,
    priceDelta: null,
    dollarPerPoint: null,
    grossRiskUsd: null,
    estFeesUsd: null,
    totalRiskUsd: null,
    riskPct: null,
    requiredMarginUsd: null,
    leverageUsed: null,
    notionalUsd: null,
    approxLiqPrice: null,
    rewardUsd: null,
    rrRatio: null,
  };

  if (!(q > 0)) return out;
  out.dollarPerPoint = q; // linear: 1 point = qty * $1

  if (!(entry > 0)) return out;

  // margin & liquidation do not need a stop price
  const ratio = marginRatioFor(symbolSpec, isFunded);
  out.notionalUsd = q * entry;
  if (Number.isFinite(ratio)) {
    out.requiredMarginUsd = q * entry * ratio;
    out.leverageUsed = 1 / ratio;
    const maint = toNum(symbolSpec?.maintMarginRatio);
    if (Number.isFinite(maint) && out.side) {
      const move = ratio - maint;
      const liq = out.side === 'long' ? entry * (1 - move) : entry * (1 + move);
      out.approxLiqPrice = liq > 0 ? liq : null;
    }
  } else {
    warnings.push('no_margin_spec');
  }

  const fee = takerFeeFor(symbolSpec);
  if (!(fee > 0)) warnings.push('no_fee_spec');

  if (Number.isFinite(stop) && stop > 0 && stop !== entry) {
    const wrongSide = (out.side === 'long' && stop > entry) || (out.side === 'short' && stop < entry);
    if (wrongSide) warnings.push('stop_wrong_side');
    out.priceDelta = Math.abs(entry - stop);
    out.grossRiskUsd = q * out.priceDelta;
    out.estFeesUsd = fee * q * entry + fee * q * stop; // entry leg + exit-at-stop leg
    out.totalRiskUsd = out.grossRiskUsd + out.estFeesUsd;
    if (balance > 0) out.riskPct = (out.totalRiskUsd / balance) * 100;
    out.valid = !wrongSide;
  } else if (Number.isFinite(stop) && stop === entry) {
    warnings.push('stop_equals_entry');
  }

  if (Number.isFinite(tp) && tp > 0 && out.side) {
    const wrongTp = (out.side === 'long' && tp <= entry) || (out.side === 'short' && tp >= entry);
    if (wrongTp) {
      warnings.push('tp_wrong_side');
    } else {
      out.rewardUsd = q * Math.abs(tp - entry);
      if (out.grossRiskUsd > 0) out.rrRatio = out.rewardUsd / out.grossRiskUsd;
    }
  }

  return out;
}

/**
 * Largest qty (floored to sizeDecimals) whose stop-loss risk never exceeds maxRiskUsd.
 * Returns 0 when inputs are unusable.
 */
export function calcQtyFromRisk({ entryPrice, stopPrice, maxRiskUsd, symbolSpec, includeFees = true } = {}) {
  const entry = toNum(entryPrice);
  const stop = toNum(stopPrice);
  const maxRisk = toNum(maxRiskUsd);
  if (!(entry > 0) || !(stop > 0) || !(maxRisk > 0)) return 0;
  const delta = Math.abs(entry - stop);
  if (!(delta > 0)) return 0;

  const fee = includeFees ? takerFeeFor(symbolSpec) : 0;
  const perUnit = delta + fee * (entry + stop);
  const decimals = getSizeDecimals(symbolSpec);
  const f = 10 ** decimals;

  let scaled = Math.floor((maxRisk / perUnit) * f + 1e-9);
  // Guard against float noise: never let risk exceed the cap.
  while (scaled > 0 && (scaled / f) * perUnit > maxRisk + 1e-9) scaled -= 1;
  if (scaled <= 0) return 0;
  return Number((scaled / f).toFixed(decimals));
}

/** Round a price to priceDecimals. dir: 'up' | 'down' | 'nearest'. */
export function roundPrice(price, decimals, dir = 'nearest') {
  const p = toNum(price);
  if (!Number.isFinite(p)) return NaN;
  const f = 10 ** decimals;
  const x = p * f;
  let r;
  if (dir === 'up') r = Math.ceil(x - 1e-9);
  else if (dir === 'down') r = Math.floor(x + 1e-9);
  else r = Math.round(x);
  return Number((r / f).toFixed(decimals));
}

/**
 * Resolve a max dollar risk budget from either an explicit dollar amount (`riskUsd`)
 * or a percentage of account balance (`riskPct`, e.g. 1 => 1% of balance).
 */
export function calcRiskBudgetUsd({ accountBalance, riskUsd, riskPct } = {}) {
  const direct = toNum(riskUsd);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const bal = toNum(accountBalance);
  const pct = toNum(riskPct);
  if (Number.isFinite(bal) && bal > 0 && Number.isFinite(pct) && pct > 0) {
    return (bal * pct) / 100;
  }
  return 0;
}

/**
 * Estimate pre-click spread cost and orderbook-walk slippage for a market/taker order.
 * Pure read-only estimator: uses best bid/ask and optional `orderBookLevels` (`[{ price, size }]`
 * or `[[price, size]]` ordered best-first on the book side being crossed).
 */
export function estimateSpreadAndSlippage({ bid, ask, qty, side, orderBookLevels } = {}) {
  const b = toNum(bid);
  const a = toNum(ask);
  const q = toNum(qty);
  const normSide = normalizeSide(side);

  const out = {
    valid: false,
    midPrice: null,
    spreadPoints: null,
    spreadBps: null,
    spreadCostUsd: null,
    estFillPrice: null,
    slippagePoints: null,
    slippageBps: null,
    slippageCostUsd: null,
    totalImpactUsd: null,
    bookExhausted: false,
  };

  if (!(b > 0) || !(a > 0) || a < b) return out;
  const mid = (b + a) / 2;
  const spreadPts = a - b;
  out.midPrice = mid;
  out.spreadPoints = spreadPts;
  out.spreadBps = (spreadPts / mid) * 10_000;

  if (!(q > 0) || !normSide) {
    out.valid = true;
    return out;
  }

  const topOfBook = normSide === 'long' ? a : b;
  let estFill = topOfBook;
  let exhausted = false;

  if (Array.isArray(orderBookLevels) && orderBookLevels.length > 0) {
    let remaining = q;
    let notional = 0;
    let filled = 0;
    let lastPrice = topOfBook;

    for (const lvl of orderBookLevels) {
      const p = toNum(Array.isArray(lvl) ? lvl[0] : lvl?.price);
      const sz = toNum(Array.isArray(lvl) ? lvl[1] : lvl?.size);
      if (!(p > 0) || !(sz > 0)) continue;
      lastPrice = p;
      const take = Math.min(remaining, sz);
      notional += take * p;
      filled += take;
      remaining -= take;
      if (remaining <= 1e-12) break;
    }

    if (filled > 0) {
      if (remaining > 1e-12) {
        exhausted = true;
        notional += remaining * lastPrice;
        filled += remaining;
      }
      estFill = notional / filled;
    }
  }

  const rawSlip = normSide === 'long' ? estFill - topOfBook : topOfBook - estFill;
  const slipPts = Math.max(0, rawSlip);
  const halfSpreadCost = (spreadPts / 2) * q;
  const slipCost = slipPts * q;

  out.valid = true;
  out.estFillPrice = estFill;
  out.spreadCostUsd = halfSpreadCost;
  out.slippagePoints = slipPts;
  out.slippageBps = topOfBook > 0 ? (slipPts / topOfBook) * 10_000 : 0;
  out.slippageCostUsd = slipCost;
  out.totalImpactUsd = halfSpreadCost + slipCost;
  out.bookExhausted = exhausted;
  return out;
}

/**
 * Pre-click "What-If" trade preview combining standard risk metrics with estimated fill impact.
 * Uses `estFillPrice` (when bid/ask is available) to compute effective worst-case stop risk and net R:R.
 */
export function calcWhatIfPreview({
  entryPrice,
  stopPrice,
  takeProfitPrice,
  qty,
  side,
  bid,
  ask,
  orderBookLevels,
  symbolSpec,
  isFunded = false,
  accountBalance,
} = {}) {
  const normSide = normalizeSide(side) || inferSide(entryPrice, stopPrice);
  const impact = estimateSpreadAndSlippage({ bid, ask, qty, side: normSide, orderBookLevels });
  const effectiveEntry = impact.valid && impact.estFillPrice > 0 ? impact.estFillPrice : entryPrice;
  const metrics = calcRiskMetrics({
    entryPrice: effectiveEntry,
    stopPrice,
    takeProfitPrice,
    qty,
    side: normSide,
    symbolSpec,
    isFunded,
    accountBalance,
  });

  const netRewardUsd =
    typeof metrics.rewardUsd === 'number' && typeof metrics.estFeesUsd === 'number'
      ? Math.max(0, metrics.rewardUsd - metrics.estFeesUsd)
      : metrics.rewardUsd;
  const effectiveRr =
    typeof netRewardUsd === 'number' && typeof metrics.totalRiskUsd === 'number' && metrics.totalRiskUsd > 0
      ? netRewardUsd / metrics.totalRiskUsd
      : null;

  return {
    ...metrics,
    effectiveEntryPrice: toNum(effectiveEntry) || null,
    impact,
    netRewardUsd,
    effectiveRr,
  };
}

export { toNum };
