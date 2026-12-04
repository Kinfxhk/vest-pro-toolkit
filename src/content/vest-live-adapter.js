// Vest v3 Live Execution Adapter & Bridge Client.
// Pure ES module (zero top-level DOM/chrome access; 100% unit-testable in Node via injected transport).
//
// SECURITY INVARIANTS:
// - Never reads, persists, or logs Bearer tokens (tokens remain strictly inside vest-page-bridge.js RAM closure).
// - Uses JSON-string CustomEvent payloads (Firefox XrayWrapper safe) authenticated with a one-time 128-bit random nonce.
// - Only targets verified Vest v3 endpoints on https://api-gateway.hz.vestmarkets.com
import { URLS } from '../shared/constants.js';
import { normalizeSide, toNum } from '../shared/risk-math.js';
import { SYMBOL_META, normalizeWatchlistSymbol } from '../shared/watchlist-presets.js';

export const VEST_GATEWAY_ORIGIN = URLS.apiGateway;
const DEFAULT_BRIDGE_TIMEOUT_MS = 15_000;

// Private closure state inside the isolated content-script world.
let activeBridgeNonce = null;

/** Generate a 128-bit random hex nonce using Web Crypto. */
export function generateBridgeNonce(cryptoObj = globalThis.crypto) {
  const bytes = new Uint8Array(16);
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/** Read the current content-script closure nonce (null if bridge not injected / torn down). */
export function getBridgeNonce() {
  return activeBridgeNonce;
}

/** Serialize an event payload to a primitive JSON string (Firefox MV3 XrayWrapper safe). */
export function serializeBridgePayload(payload) {
  return JSON.stringify(payload && typeof payload === 'object' ? payload : {});
}

/** Parse a JSON-string CustomEvent detail safely into a plain object (returns null on failure). */
export function parseBridgePayload(detail) {
  if (typeof detail !== 'string') return null;
  try {
    const parsed = JSON.parse(detail);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Constant-time nonce verification for parsed bridge event payloads. */
export function verifyBridgeNonce(payload, expectedNonce) {
  if (typeof expectedNonce !== 'string' || expectedNonce.length === 0) return false;
  if (!payload || typeof payload !== 'object' || typeof payload.nonce !== 'string') return false;
  if (payload.nonce.length !== expectedNonce.length) return false;
  let diff = 0;
  for (let i = 0; i < expectedNonce.length; i += 1) {
    diff |= expectedNonce.charCodeAt(i) ^ payload.nonce.charCodeAt(i);
  }
  return diff === 0;
}

/** Decode a JWT middle payload segment without signature verification (pure helper). */
export function decodeJwtPayload(bearer) {
  if (typeof bearer !== 'string') return null;
  const raw = bearer.replace(/^\s*Bearer\s+/i, '').trim();
  const parts = raw.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4;
    if (pad === 2) b64 += '==';
    else if (pad === 3) b64 += '=';
    else if (pad === 1) return null;
    if (typeof atob !== 'function') return null;
    const parsed = JSON.parse(atob(b64));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Pure classifier mirroring `vest-page-bridge.js` `captureBearer` isolation rules:
 * - Any JWT whose payload contains accountId / account_id / sub_account_id / subAccountId is a sub-account token.
 * - Primary session tokens are ONLY accepted from /v3/auth/account-token, /v3/capital/accounts/*, or /v3/user-state/*.
 */
export function classifyBearerToken(bearer, pathname) {
  if (typeof bearer !== 'string' || !/^Bearer\s+\S+/i.test(bearer)) {
    return { kind: 'invalid', accountId: null, canUpdatePrimary: false };
  }
  const payload = decodeJwtPayload(bearer);
  const acctCandidate =
    payload && typeof payload === 'object'
      ? payload.accountId ?? payload.account_id ?? payload.sub_account_id ?? payload.subAccountId ?? null
      : null;
  const accountId =
    typeof acctCandidate === 'number' && Number.isFinite(acctCandidate)
      ? String(acctCandidate)
      : typeof acctCandidate === 'string' && acctCandidate.trim()
        ? acctCandidate.trim()
        : null;
  if (accountId) {
    return { kind: 'sub_account', accountId, canUpdatePrimary: false };
  }
  const isPrimaryRoute =
    typeof pathname === 'string' &&
    (pathname === '/v3/auth/account-token' ||
      pathname === '/v3/capital/accounts' ||
      pathname.startsWith('/v3/capital/accounts/') ||
      pathname.startsWith('/v3/user-state/'));
  return {
    kind: isPrimaryRoute ? 'primary' : 'ignored',
    accountId: null,
    canUpdatePrimary: isPrimaryRoute,
  };
}

/**
 * Inject `src/content/vest-page-bridge.js` into the Vest page MAIN world with a one-time 128-bit random nonce.
 * MUST ONLY be called after user consent is verified.
 */
export function injectVestPageBridge({
  doc = globalThis.document,
  runtime = globalThis.chrome?.runtime,
  cryptoObj = globalThis.crypto,
} = {}) {
  if (!doc?.documentElement || !runtime?.getURL) return false;
  if (doc.documentElement.dataset?.vptBridgeInjected === '1' && activeBridgeNonce) return true;

  const nonce = generateBridgeNonce(cryptoObj);
  activeBridgeNonce = nonce;
  doc.documentElement.dataset.vptBridgeInjected = '1';

  const script = doc.createElement('script');
  script.src = runtime.getURL('src/content/vest-page-bridge.js');
  script.async = false;
  script.dataset.vptUi = '1';
  script.dataset.vptNonce = nonce;
  script.addEventListener('load', () => script.remove(), { once: true });
  script.addEventListener(
    'error',
    () => {
      if (doc.documentElement?.dataset) {
        delete doc.documentElement.dataset.vptBridgeInjected;
      }
      if (activeBridgeNonce === nonce) activeBridgeNonce = null;
      script.remove();
    },
    { once: true },
  );
  (doc.head || doc.documentElement).appendChild(script);
  return true;
}

/**
 * Dispatch a nonce-authenticated JSON-string CustomEvent command to the MAIN-world bridge.
 */
export function dispatchBridgeCommand(
  eventName,
  payload = {},
  { target = globalThis.window, nonce = activeBridgeNonce } = {},
) {
  if (!target?.dispatchEvent || typeof globalThis.CustomEvent !== 'function') return false;
  if (typeof nonce !== 'string' || !nonce) return false;
  const serialized = serializeBridgePayload({
    ...(payload && typeof payload === 'object' ? payload : {}),
    nonce,
  });
  target.dispatchEvent(new globalThis.CustomEvent(eventName, { detail: serialized }));
  return true;
}

/**
 * Immediately command the MAIN-world bridge to unhook itself, clear RAM tokens, and disable live execution.
 */
export function dispatchBridgeTeardown({
  target = globalThis.window,
  doc = globalThis.document,
  nonce = activeBridgeNonce,
  reason = 'context_invalidated',
} = {}) {
  const sent = dispatchBridgeCommand('vpt:bridge-teardown', { reason }, { target, nonce });
  if (nonce === activeBridgeNonce) {
    activeBridgeNonce = null;
  }
  try {
    if (doc?.documentElement?.dataset) {
      delete doc.documentElement.dataset.vptBridgeInjected;
    }
  } catch {
    /* ignore */
  }
  return sent;
}

/**
 * Create a JSON-string, nonce-authenticated CustomEvent transport talking to `vest-page-bridge.js`.
 */
export function createBridgeTransport({
  target = globalThis.window,
  timeoutMs = DEFAULT_BRIDGE_TIMEOUT_MS,
  nonce,
  getNonce = () => activeBridgeNonce,
  isContextValid,
} = {}) {
  let seq = 0;
  const pending = new Map();
  let listening = false;
  const hadRuntimeAtCreation = typeof globalThis.chrome !== 'undefined' && Boolean(globalThis.chrome?.runtime?.id);

  const resolveNonce = () => (nonce !== undefined ? nonce : getNonce());

  const checkRuntime = () => {
    if (typeof isContextValid === 'function') return isContextValid() === true;
    if (hadRuntimeAtCreation) return Boolean(globalThis.chrome?.runtime?.id);
    return true;
  };

  const onResponse = (event) => {
    const detail = parseBridgePayload(event?.detail);
    if (!detail?.reqId) return;
    const expectedNonce = resolveNonce();
    if (expectedNonce && !verifyBridgeNonce(detail, expectedNonce)) return;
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
    if (!checkRuntime()) {
      dispatchBridgeTeardown({ target, nonce: resolveNonce(), reason: 'context_invalidated' });
      return { ok: false, status: 0, data: null, error: 'EXTENSION_CONTEXT_INVALIDATED' };
    }
    if (!target?.dispatchEvent || typeof globalThis.CustomEvent !== 'function') {
      return { ok: false, status: 0, data: null, error: 'BRIDGE_UNAVAILABLE' };
    }
    const currentNonce = resolveNonce();
    ensureListener();
    const reqId = `vpt-${Date.now()}-${++seq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(reqId);
        resolve({ ok: false, status: 408, data: null, error: 'BRIDGE_TIMEOUT' });
      }, timeoutMs);
      pending.set(reqId, { resolve, timer });
      const serialized = serializeBridgePayload({
        reqId,
        op: req.op,
        nonce: currentNonce || '',
        payload: {
          accountId: req.accountId ?? undefined,
          symbol: req.symbol ?? undefined,
          body: req.body ?? undefined,
        },
      });
      target.dispatchEvent(
        new globalThis.CustomEvent('vpt:api-request', {
          detail: serialized,
        }),
      );
    });
  };
}

/**
 * Build the exact Vest v3 request descriptor for `placeOrder`.
 * Never hardcodes leverage when omitted — only includes `leverage` if explicitly provided and > 0.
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
  const levNum = leverage !== undefined && leverage !== null && leverage !== '' ? toNum(leverage) : NaN;
  const hasLeverage = Number.isFinite(levNum) && levNum > 0;
  const levField = hasLeverage ? { leverage: String(levNum) } : {};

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
      ...levField,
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
      ...levField,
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
    ...levField,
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
      const hasSession = res.ok === true && res.data?.hasSession === true;
      return {
        hasSession,
        hasPrimarySession: res.ok === true && (res.data?.hasPrimarySession === true || hasSession),
        chartHookAttached: res.ok === true && res.data?.chartHookAttached === true,
        accountLockBlocking: res.ok === true && res.data?.accountLockBlocking === true,
      };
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
 * Create a follower position resolver backed by `liveAdapter.fetchOpenedPositions(accountId)`.
 * Looks up the follower's OWN real open position so Master's positionId is never sent to a Follower.
 */
export function createFollowerPositionResolver(liveAdapter) {
  return async function resolveFollowerPosition({ accountId, symbol, side, action } = {}) {
    if (!liveAdapter?.fetchOpenedPositions || !accountId || !symbol) return null;
    const res = await liveAdapter.fetchOpenedPositions(String(accountId));
    if (!res?.ok || !res.data) return null;
    const rawPositions = unwrapArray(res.data, ['positions', 'items', 'results']);
    const targetSym = normalizeWatchlistSymbol(String(symbol));
    const targetSide = normalizeSide(side);
    const acctStr = String(accountId).trim();

    const matching = [];
    for (const p of rawPositions) {
      if (!p || typeof p !== 'object') continue;
      const pAcc = p.accountId ?? p.account_id ?? p.capitalAccountId ?? null;
      if (pAcc !== null && String(pAcc).trim() !== '' && String(pAcc).trim() !== acctStr) continue;
      const pSym = normalizeWatchlistSymbol(String(p.symbol || ''));
      if (!pSym || pSym !== targetSym) continue;
      const pQty = Math.abs(toNum(p.quantity ?? p.qty ?? p.size)) || 0;
      if (!(pQty > 0)) continue;
      const pId = p.positionId ?? p.id ?? null;
      if (!pId) continue;
      const pSide = normalizeSide(p.side ?? (p.isLong === true ? 'long' : p.isLong === false ? 'short' : ''));
      matching.push({
        positionId: String(pId),
        symbol: pSym,
        side: pSide,
        qty: pQty,
        markPrice: toNum(p.markPrice ?? p.indexPrice),
      });
    }

    if (matching.length === 0) return null;
    if (targetSide) {
      const exact = matching.find((m) => m.side === targetSide);
      if (exact) return exact;
      if (action !== 'close') return null;
    }
    return matching[0];
  };
}

/**
 * Normalize a sanitized `vpt:master-order` event detail (object or JSON string) into a `TradeCopierEngine` master event.
 */
export function normalizeMasterOrderEvent(rawDetail) {
  const detail = typeof rawDetail === 'string' ? parseBridgePayload(rawDetail) : rawDetail;
  if (!detail || typeof detail !== 'object') return null;
  const action = detail.action;
  if (!['open', 'append', 'reduce', 'close'].includes(action)) return null;
  const req = detail.requestBody && typeof detail.requestBody === 'object' ? detail.requestBody : {};
  const resp = detail.responseBody && typeof detail.responseBody === 'object' ? detail.responseBody : {};

  const symbol = typeof (req.symbol || resp.symbol) === 'string' ? String(req.symbol || resp.symbol).trim().toUpperCase() : '';
  if (!symbol) return null;

  let side = normalizeSide(req.side ?? resp.side);
  if (!side && typeof req.isBuy === 'boolean') side = req.isBuy ? 'long' : 'short';
  if (!side && action !== 'close') side = 'long';

  const qty = toNum(req.quantity ?? req.qty ?? resp.quantity ?? resp.qty);
  const price = toNum(req.price ?? req.limitPrice ?? resp.price ?? resp.entryPrice ?? resp.fillPrice ?? resp.avgPrice);
  const currentPrice = toNum(
    detail.currentPrice ??
      resp.markPrice ??
      resp.indexPrice ??
      resp.fillPrice ??
      resp.avgPrice ??
      resp.executionPrice ??
      req.currentPrice ??
      req.markPrice,
  );
  const orderType = String(req.orderType || resp.orderType || 'market').toLowerCase() === 'limit' ? 'limit' : 'market';
  const leverage = toNum(req.leverage ?? resp.leverage);
  const id = String(
    resp.orderId ||
      resp.id ||
      req.clientOrderId ||
      (action === 'open' && resp.positionId ? resp.positionId : `${action}-${resp.positionId || symbol}-${detail.ts || Date.now()}`),
  );
  const rawAcct = detail.accountId ?? req.accountId ?? resp.accountId ?? null;
  const accountId =
    typeof rawAcct === 'number' && Number.isFinite(rawAcct)
      ? String(rawAcct)
      : typeof rawAcct === 'string' && rawAcct.trim()
        ? rawAcct.trim()
        : null;

  return {
    id,
    action,
    symbol,
    side: side || undefined,
    qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
    price: Number.isFinite(price) && price > 0 ? price : undefined,
    ...(Number.isFinite(currentPrice) && currentPrice > 0 ? { currentPrice } : {}),
    orderType,
    leverage: Number.isFinite(leverage) && leverage > 0 ? leverage : undefined,
    timeInForce: req.timeInForce || undefined,
    reduceOnly: action === 'reduce' || action === 'close' || req.reduceOnly === true,
    positionId: req.positionId || resp.positionId || undefined,
    ...(accountId ? { accountId } : {}),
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
