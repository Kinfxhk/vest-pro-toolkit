// Vest v3 Live Execution Adapter & Bridge Client.
// Pure ES module (zero top-level DOM/chrome access; 100% unit-testable in Node via injected transport).
//
// SECURITY INVARIANTS:
// - Never reads, stores, or logs Bearer tokens (tokens remain strictly inside vest-page-bridge.js RAM closure).
// - Only targets verified Vest v3 endpoints on https://api-gateway.hz.vestmarkets.com
import { URLS } from '../shared/constants.js';
import { normalizeSide, toNum } from '../shared/risk-math.js';
import { SYMBOL_META, normalizeWatchlistSymbol } from '../shared/watchlist-presets.js';

export const VEST_GATEWAY_ORIGIN = URLS.apiGateway;
const DEFAULT_BRIDGE_TIMEOUT_MS = 15_000;

/**
 * Inject `src/content/vest-page-bridge.js` into the Vest page MAIN world.
 * MUST ONLY be called after user consent is verified.
 */
export function injectVestPageBridge({ doc = globalThis.document, runtime = globalThis.chrome?.runtime } = {}) {
  if (!doc?.documentElement || !runtime?.getURL) return false;
  if (doc.documentElement.dataset?.vptBridgeInjected === '1') return true;
  doc.documentElement.dataset.vptBridgeInjected = '1';
  const script = doc.createElement('script');
  script.src = runtime.getURL('src/content/vest-page-bridge.js');
  script.async = false;
  script.dataset.vptUi = '1';
  script.addEventListener('load', () => script.remove(), { once: true });
  script.addEventListener('error', () => script.remove(), { once: true });
  (doc.head || doc.documentElement).appendChild(script);
  return true;
}

/**
 * Create a CustomEvent-based transport talking to `vest-page-bridge.js` in the page MAIN world.
 */
export function createBridgeTransport({ target = globalThis.window, timeoutMs = DEFAULT_BRIDGE_TIMEOUT_MS } = {}) {
  let seq = 0;
  const pending = new Map();
  let listening = false;

  const onResponse = (event) => {
    const detail = event?.detail;
    if (!detail?.reqId) return;
    const entry = pending.get(detail.reqId);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(detail.reqId);
    entry.resolve({
      ok: detail.ok === true,
      status: typeof detail.status === 'number' ? detail.status : 0,
      data: detail.data ?? null,
      error: detail.error ?? null,
    });
  };

  function ensureListener() {
    if (listening || !target?.addEventListener) return;
    target.addEventListener('vpt:api-response', onResponse);
    listening = true;
  }

  return async function bridgeTransport(req) {
    if (!target?.dispatchEvent || typeof globalThis.CustomEvent !== 'function') {
      return { ok: false, status: 0, data: null, error: 'BRIDGE_UNAVAILABLE' };
    }
    ensureListener();
    const reqId = `vpt-${Date.now()}-${++seq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(reqId);
        resolve({ ok: false, status: 408, data: null, error: 'BRIDGE_TIMEOUT' });
      }, timeoutMs);
      pending.set(reqId, { resolve, timer });
      target.dispatchEvent(
        new globalThis.CustomEvent('vpt:api-request', {
          detail: {
            reqId,
            op: req.op,
            payload: {
              accountId: req.accountId ?? undefined,
              symbol: req.symbol ?? undefined,
              body: req.body ?? undefined,
            },
          },
        }),
      );
    });
  };
}

/**
 * Build the exact Vest v3 request descriptor for `placeOrder`.
 */
export function buildPlaceOrderRequest({
  accountId,
  symbol,
  side,
  qty,
  orderType = 'market',
  price,
  leverage,
  timeInForce,
  reduceOnly = false,
  positionId,
  action,
} = {}) {
  const sym = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
  if (!sym) throw new Error('symbol is required');

  const normOrderType = String(orderType || 'market').toLowerCase() === 'limit' ? 'limit' : 'market';
  const resolvedAction =
    action === 'open' || action === 'append' || action === 'reduce' || action === 'close'
      ? action
      : reduceOnly === true && positionId
        ? 'reduce'
        : 'open';

  const hasPrice = price !== undefined && price !== null && price !== '' && Number.isFinite(toNum(price)) && toNum(price) > 0;
  const levStr = String(leverage && toNum(leverage) > 0 ? toNum(leverage) : 20);

  if (resolvedAction === 'close') {
    if (!positionId) throw new Error('positionId is required for close');
    const body = {
      positionId: String(positionId),
      symbol: sym,
      orderType: normOrderType,
      ...(hasPrice ? { limitPrice: String(price) } : {}),
    };
    return { op: 'positions-close', method: 'POST', path: '/v3/positions/close', accountId: accountId ? String(accountId) : undefined, body };
  }

  const numQty = toNum(qty);
  if (!(numQty > 0)) throw new Error('qty must be positive');

  if (resolvedAction === 'reduce') {
    if (!positionId) throw new Error('positionId is required for reduce');
    const body = {
      positionId: String(positionId),
      symbol: sym,
      orderType: normOrderType,
      quantity: String(qty),
      leverage: levStr,
      reduceOnly: true,
      ...(hasPrice ? { price: String(price) } : {}),
    };
    return { op: 'positions-reduce', method: 'POST', path: '/v3/positions/reduce', accountId: accountId ? String(accountId) : undefined, body };
  }

  const normSide = normalizeSide(side);
  if (!normSide) throw new Error('valid side (long/short) is required');

  if (resolvedAction === 'append') {
    if (!positionId) throw new Error('positionId is required for append');
    const body = {
      symbol: sym,
      positionId: String(positionId),
      isBuy: normSide === 'long',
      orderType: normOrderType,
      quantity: String(qty),
      leverage: levStr,
      ...(hasPrice ? { price: String(price) } : {}),
    };
    return { op: 'positions-append', method: 'POST', path: '/v3/positions/append', accountId: accountId ? String(accountId) : undefined, body };
  }

  // Default: 'open'
  const body = {
    symbol: sym,
    side: normSide,
    orderType: normOrderType,
    quantity: String(qty),
    leverage: levStr,
    ...(hasPrice ? { price: String(price) } : {}),
    ...(timeInForce ? { timeInForce: String(timeInForce) } : {}),
  };
  return { op: 'positions-open', method: 'POST', path: '/v3/positions/open', accountId: accountId ? String(accountId) : undefined, body };
}

/**
 * Build the exact Vest v3 request descriptor for `modifyStopLoss` (PUT if stopLossId exists, else POST).
 */
export function buildModifyStopLossRequest({
  accountId,
  positionId,
  stopLossId,
  newStopPrice,
  executionType = 'market',
  quantity,
} = {}) {
  if (!positionId) throw new Error('positionId is required');
  const stopNum = toNum(newStopPrice);
  if (!(stopNum > 0)) throw new Error('newStopPrice must be positive');

  const execType = String(executionType || 'market').toLowerCase() === 'limit' ? 'limit' : 'market';
  const hasQty = quantity !== undefined && quantity !== null && quantity !== '' && toNum(quantity) > 0;
  const hasStopLossId = stopLossId !== undefined && stopLossId !== null && String(stopLossId).trim() !== '';

  if (hasStopLossId) {
    const body = {
      positionId: String(positionId),
      stopLossId: String(stopLossId),
      executionType: execType,
      triggerPrice: String(newStopPrice),
      ...(hasQty ? { quantity: String(quantity) } : {}),
    };
    return { op: 'stop-loss-update', method: 'PUT', path: '/v3/positions/stop-loss', accountId: accountId ? String(accountId) : undefined, body };
  }

  const body = {
    positionId: String(positionId),
    executionType: execType,
    triggerPrice: String(newStopPrice),
    ...(hasQty ? { quantity: String(quantity) } : {}),
  };
  return { op: 'stop-loss-create', method: 'POST', path: '/v3/positions/stop-loss', accountId: accountId ? String(accountId) : undefined, body };
}

/**
 * Build the exact Vest v3 request descriptor for `syncOfficialFavorites`.
 */
export function buildSyncOfficialFavoritesRequest({ accountId, add = [], remove = [] } = {}) {
  if (!accountId || !String(accountId).trim()) throw new Error('accountId is required');
  const id = String(accountId).trim();
  const cleanList = (arr) =>
    Array.isArray(arr)
      ? [...new Set(arr.map((s) => (typeof s === 'string' ? s.trim().toUpperCase() : '')).filter(Boolean))]
      : [];
  return {
    op: 'favorites-patch',
    method: 'PATCH',
    path: `/v3/user-state/accounts/${encodeURIComponent(id)}/favorites`,
    accountId: id,
    body: {
      add: cleanList(add),
      remove: cleanList(remove),
    },
  };
}

/**
 * Build the exact Vest v3 request descriptor for `fetchChartState`
 * (`GET /v3/user-state/charts/{symbol}`).
 */
export function buildFetchChartStateRequest(symbol) {
  const sym = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
  if (!sym) throw new Error('symbol is required');
  return {
    op: 'chart-state-get',
    method: 'GET',
    path: `/v3/user-state/charts/${encodeURIComponent(sym)}`,
    symbol: sym,
  };
}

/**
 * Build the exact Vest v3 request descriptor for `saveChartState`
 * (`PUT /v3/user-state/charts/{symbol}`).
 */
export function buildSaveChartStateRequest(symbol, { layout, drawings } = {}) {
  const sym = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
  if (!sym) throw new Error('symbol is required');
  const body = {};
  if (layout !== undefined) body.layout = layout;
  if (drawings !== undefined) body.drawings = drawings;
  return {
    op: 'chart-state-put',
    method: 'PUT',
    path: `/v3/user-state/charts/${encodeURIComponent(sym)}`,
    symbol: sym,
    body,
  };
}

/**
 * Create the Vest v3 Live Adapter backed by the page bridge or an injected `transport(req)` function.
 */
export function createVestLiveAdapter({ transport } = {}) {
  const send = typeof transport === 'function' ? transport : createBridgeTransport();

  async function call(req) {
    const res = await send(req);
    if (!res || typeof res !== 'object') {
      return { ok: false, status: 0, data: null, error: 'EMPTY_RESPONSE' };
    }
    return res;
  }

  return {
    async getSessionStatus() {
      const res = await call({ op: 'session-status', method: 'GET', path: '/session-status' });
      return { hasSession: res.ok === true && res.data?.hasSession === true };
    },

    async fetchActiveAccounts() {
      return call({
        op: 'get-active-accounts',
        method: 'GET',
        path: '/v3/capital/accounts/active',
      });
    },

    async fetchOpenedPositions(accountId) {
      return call({
        op: 'get-opened-positions',
        method: 'GET',
        path: '/v3/positions/opened',
        accountId: accountId ? String(accountId) : undefined,
      });
    },

    async fetchOpenedOrders(accountId) {
      return call({
        op: 'get-opened-orders',
        method: 'GET',
        path: '/v3/positions/opened-orders',
        accountId: accountId ? String(accountId) : undefined,
      });
    },

    async placeOrder(params) {
      const req = buildPlaceOrderRequest(params);
      return call(req);
    },

    async modifyStopLoss(params) {
      const req = buildModifyStopLossRequest(params);
      return call(req);
    },

    async syncOfficialFavorites(params) {
      const req = buildSyncOfficialFavoritesRequest(params);
      return call(req);
    },

    async fetchChartState(symbol) {
      const req = buildFetchChartStateRequest(symbol);
      return call(req);
    },

    async saveChartState(symbol, state = {}) {
      const req = buildSaveChartStateRequest(symbol, state);
      return call(req);
    },
  };
}

/** Adapter wrapper for `TradeCopierEngine` backed by `createVestLiveAdapter`. */
export function createVestLiveOrderAdapter(liveAdapter) {
  return {
    async placeOrder(req) {
      if (!liveAdapter) return { ok: false, error: 'LIVE_ADAPTER_MISSING' };
      return liveAdapter.placeOrder(req);
    },
  };
}

/** Adapter wrapper for `AutoBeEngine` backed by `createVestLiveAdapter`. */
export function createVestLiveStopAdapter(liveAdapter) {
  return {
    async modifyStopLoss(req) {
      if (!liveAdapter) return { ok: false, error: 'LIVE_ADAPTER_MISSING' };
      return liveAdapter.modifyStopLoss(req);
    },
  };
}

/**
 * Normalize a sanitized `vpt:master-order` event detail into a `TradeCopierEngine` master event.
 */
export function normalizeMasterOrderEvent(detail) {
  if (!detail || typeof detail !== 'object') return null;
  const action = detail.action;
  if (!['open', 'append', 'reduce', 'close'].includes(action)) return null;
  const req = detail.requestBody && typeof detail.requestBody === 'object' ? detail.requestBody : {};
  const resp = detail.responseBody && typeof detail.responseBody === 'object' ? detail.responseBody : {};

  const symbol = typeof (req.symbol || resp.symbol) === 'string' ? String(req.symbol || resp.symbol).trim().toUpperCase() : '';
  if (!symbol) return null;

  let side = normalizeSide(req.side ?? resp.side);
  if (!side && typeof req.isBuy === 'boolean') side = req.isBuy ? 'long' : 'short';
  if (!side && action === 'close') side = 'long'; // placeholder when closing by positionId

  const qty = toNum(req.quantity ?? req.qty ?? resp.quantity ?? resp.qty);
  const price = toNum(req.price ?? req.limitPrice ?? resp.price ?? resp.entryPrice);
  const orderType = String(req.orderType || resp.orderType || 'market').toLowerCase() === 'limit' ? 'limit' : 'market';
  const leverage = toNum(req.leverage ?? resp.leverage);
  const id = String(resp.orderId || resp.id || resp.positionId || req.clientOrderId || `${action}-${symbol}-${detail.ts || Date.now()}`);

  return {
    id,
    action,
    symbol,
    side: side || 'long',
    qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
    price: Number.isFinite(price) && price > 0 ? price : undefined,
    orderType,
    leverage: Number.isFinite(leverage) && leverage > 0 ? leverage : undefined,
    timeInForce: req.timeInForce || undefined,
    reduceOnly: action === 'reduce' || action === 'close' || req.reduceOnly === true,
    positionId: req.positionId || resp.positionId || undefined,
  };
}

function unwrapArray(resp, keys) {
  if (Array.isArray(resp)) return resp;
  if (!resp || typeof resp !== 'object') return [];
  for (const k of keys) {
    if (Array.isArray(resp[k])) return resp[k];
    if (resp.data && Array.isArray(resp.data[k])) return resp.data[k];
  }
  if (Array.isArray(resp.data)) return resp.data;
  return [];
}

/**
 * Normalize Vest `/v3/capital/accounts/active` and `/v3/positions/opened` payloads
 * into Copy Monitor rows while preserving per-account guard settings.
 */
export function normalizeVestAccountsAndPositions(accountsResp, positionsResp, copierSettings = {}) {
  const rawAccounts = unwrapArray(accountsResp, ['accounts', 'items', 'results']);
  const rawPositions = unwrapArray(positionsResp, ['positions', 'items', 'results']);
  const followers = Array.isArray(copierSettings?.followers) ? copierSettings.followers : [];
  const followerMap = new Map(followers.map((f) => [String(f.accountId), f]));
  const masterId = copierSettings?.masterAccountId ? String(copierSettings.masterAccountId) : '';

  const posByAccount = new Map();
  for (const p of rawPositions) {
    if (!p || typeof p !== 'object') continue;
    const accId = String(p.accountId ?? p.account_id ?? p.capitalAccountId ?? masterId ?? '');
    if (!accId) continue;
    if (!posByAccount.has(accId)) posByAccount.set(accId, []);
    posByAccount.get(accId).push(p);
  }

  const out = [];
  const seenAccountIds = new Set();

  rawAccounts.forEach((acc, idx) => {
    if (!acc || typeof acc !== 'object') return;
    const accountId = String(acc.accountId ?? acc.id ?? acc.account_id ?? `account-${idx + 1}`);
    seenAccountIds.add(accountId);
    const fCfg = followerMap.get(accountId);
    const isMaster = masterId ? accountId === masterId : idx === 0;
    const positions = posByAccount.get(accountId) || [];
    const primaryPos = positions[0] || null;
    const canonSym = primaryPos?.symbol ? normalizeWatchlistSymbol(String(primaryPos.symbol)) : '';
    const displaySymbol = canonSym ? SYMBOL_META[canonSym]?.shortAlias || canonSym : '';
    const side = primaryPos ? normalizeSide(primaryPos.side ?? (primaryPos.isLong === true ? 'long' : primaryPos.isLong === false ? 'short' : '')) || 'flat' : 'flat';
    const qty = primaryPos ? Math.abs(toNum(primaryPos.quantity ?? primaryPos.qty ?? primaryPos.size)) || 0 : 0;
    const entryPrice = primaryPos ? toNum(primaryPos.entryPrice ?? primaryPos.avgEntryPrice) : NaN;
    const markPrice = primaryPos ? toNum(primaryPos.markPrice ?? primaryPos.indexPrice) : NaN;
    const stopPrice = primaryPos ? toNum(primaryPos.stopLossPrice ?? primaryPos.stopLoss?.triggerPrice ?? primaryPos.slPrice) : NaN;
    const stopLossId = primaryPos?.stopLossId ?? primaryPos?.stopLoss?.id ?? primaryPos?.stopLoss?.stopLossId ?? null;
    const positionId = primaryPos?.positionId ?? primaryPos?.id ?? null;
    const totalUpnl = positions.reduce((sum, p) => {
      const v = toNum(p.unrealizedPnl ?? p.uPnl ?? p.unrealizedPnlUsd);
      return sum + (Number.isFinite(v) ? v : 0);
    }, 0);
    const dailyRealized = toNum(acc.dailyRealizedPnl ?? acc.dailyPnl ?? acc.realizedPnlToday);

    out.push({
      accountId,
      name: String(acc.name || acc.label || acc.accountName || acc.nickname || accountId),
      role: isMaster ? 'master' : 'follower',
      symbol: canonSym,
      displaySymbol,
      side: qty > 0 ? side : 'flat',
      qty,
      positionId: positionId ? String(positionId) : null,
      stopLossId: stopLossId ? String(stopLossId) : null,
      entryPrice: Number.isFinite(entryPrice) && entryPrice > 0 ? entryPrice : null,
      markPrice: Number.isFinite(markPrice) && markPrice > 0 ? markPrice : null,
      stopPrice: Number.isFinite(stopPrice) && stopPrice > 0 ? stopPrice : null,
      unrealizedPnlUsd: totalUpnl,
      dailyRealizedPnlUsd: Number.isFinite(dailyRealized) ? dailyRealized : 0,
      beApplied:
        Number.isFinite(stopPrice) &&
        Number.isFinite(entryPrice) &&
        qty > 0 &&
        ((side === 'long' && stopPrice >= entryPrice) || (side === 'short' && stopPrice <= entryPrice)),
      paused: fCfg ? fCfg.paused === true || fCfg.enabled === false : false,
      maxDailyLossUsd: fCfg ? Math.max(0, toNum(fCfg.maxDailyLossUsd) || 0) : 0,
      dailyProfitLockUsd: fCfg ? Math.max(0, toNum(fCfg.dailyProfitLockUsd) || 0) : 0,
      openPositions: positions.map((p) => ({
        id: String(p.positionId ?? p.id ?? `${accountId}:${p.symbol}`),
        positionId: String(p.positionId ?? p.id ?? ''),
        accountId,
        symbol: normalizeWatchlistSymbol(String(p.symbol || '')),
        side: normalizeSide(p.side ?? (p.isLong === true ? 'long' : p.isLong === false ? 'short' : '')),
        qty: Math.abs(toNum(p.quantity ?? p.qty ?? p.size)) || 0,
        entryPrice: toNum(p.entryPrice ?? p.avgEntryPrice),
        markPrice: toNum(p.markPrice ?? p.indexPrice),
        stopPrice: toNum(p.stopLossPrice ?? p.stopLoss?.triggerPrice ?? p.slPrice),
        stopLossId: p.stopLossId ?? p.stopLoss?.id ?? p.stopLoss?.stopLossId ?? null,
      })),
    });
  });

  return out;
}
