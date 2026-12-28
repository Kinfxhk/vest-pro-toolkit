// Vest v3 Live Execution Adapter & Bridge Client.
// Pure ES module (zero top-level DOM/chrome access; 100% unit-testable in Node via injected transport).
//
// SECURITY INVARIANTS:
// - Never reads, persists, or logs Bearer tokens (tokens remain strictly inside vest-page-bridge.js RAM closure).
// - Uses JSON-string CustomEvent payloads (Firefox XrayWrapper safe) authenticated with a one-time 128-bit random nonce.
// - Only targets verified Vest v3 endpoints on https://api-gateway.hz.vestmarkets.com
import { URLS, MAX_FOLLOWERS } from '../shared/constants.js';
import { normalizeSide, toNum } from '../shared/risk-math.js';
import { SYMBOL_META, normalizeWatchlistSymbol } from '../shared/watchlist-presets.js';

export const VEST_GATEWAY_ORIGIN = URLS.apiGateway;
const DEFAULT_BRIDGE_TIMEOUT_MS = 20_000;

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
    (pathname === '/v3/accounts' ||
      pathname.startsWith('/v3/accounts/') ||
      pathname.startsWith('/v3/auth/') ||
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
  script.addEventListener('load', () => {
    // A slow script may finish loading after the user has withdrawn consent.
    if (activeBridgeNonce !== nonce) dispatchBridgeCommand('vpt:bridge-teardown', { reason: 'consent_revoked' }, { nonce });
    script.remove();
  }, { once: true });
  script.addEventListener(
    'error',
    () => {
      if (activeBridgeNonce === nonce && doc.documentElement?.dataset) {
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

  function onTeardown(event) {
    const detail = parseBridgePayload(event?.detail);
    if (!detail?.nonce || detail.nonce !== resolveNonce()) return;
    target.removeEventListener?.('vpt:api-response', onResponse);
    target.removeEventListener?.('vpt:bridge-teardown', onTeardown);
    listening = false;
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, status: 0, data: null, error: 'BRIDGE_TORN_DOWN' });
    }
    pending.clear();
  }

  function ensureListener() {
    if (listening || !target?.addEventListener) return;
    target.addEventListener('vpt:api-response', onResponse);
    target.addEventListener('vpt:bridge-teardown', onTeardown);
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
    if (!currentNonce) return { ok: false, status: 0, data: null, error: 'BRIDGE_UNAVAILABLE' };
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
  clientOrderId,
} = {}) {
  const sym = typeof symbol === 'string' ? symbol.trim().toUpperCase() : '';
  if (!sym) throw new Error('symbol is required');

  const normOrderType = typeof orderType === 'string' ? orderType.toLowerCase() : '';
  const resolvedAction = action === undefined ? (reduceOnly ? 'reduce' : 'open') : action;
  if (!['open', 'append', 'reduce', 'close'].includes(resolvedAction)) {
    throw new Error('invalid order action');
  }
  if (reduceOnly && !positionId) throw new Error('reduceOnly requires a position');
  if (positionId !== undefined && positionId !== null && !String(positionId).trim()) throw new Error('invalid positionId');

  const hasPrice = price !== undefined && price !== null && price !== '' && Number.isFinite(toNum(price)) && toNum(price) > 0;
  if (!['market', 'limit'].includes(normOrderType)) throw new Error('invalid order type');
  if (normOrderType === 'limit' && !hasPrice) throw new Error('positive limit price is required');
  if (reduceOnly && !['reduce', 'close'].includes(resolvedAction)) throw new Error('reduceOnly requires a position');
  const levNum = leverage !== undefined && leverage !== null && leverage !== '' ? toNum(leverage) : NaN;
  const hasLeverage = Number.isFinite(levNum) && levNum > 0;
  const levField = hasLeverage ? { leverage: String(levNum) } : {};
  const cleanClientOrderId =
    typeof clientOrderId === 'string' && clientOrderId.trim()
      ? clientOrderId.trim().replace(/[^A-Za-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 48)
      : '';
  const clientOrderField = cleanClientOrderId ? { clientOrderId: cleanClientOrderId } : {};

  if (resolvedAction === 'close') {
    if (!positionId) throw new Error('positionId is required for close');
    const body = {
      positionId: String(positionId),
      symbol: sym,
      orderType: normOrderType,
      ...clientOrderField,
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
      ...clientOrderField,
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
      ...clientOrderField,
      ...(hasPrice ? { price: String(price) } : {}),
    };
    return { op: 'positions-append', method: 'POST', path: '/v3/positions/append', accountId: accountId ? String(accountId) : undefined, body };
  }

  // Default: 'open' (Vest v3 requires timeInForce: 'IOC' or 'FOK' for market orders)
  const resolvedTif = timeInForce ? String(timeInForce) : normOrderType === 'market' ? 'IOC' : undefined;
  const body = {
    symbol: sym,
    side: normSide,
    orderType: normOrderType,
    quantity: String(qty),
    ...levField,
    ...clientOrderField,
    ...(hasPrice ? { price: String(price) } : {}),
    ...(resolvedTif ? { timeInForce: resolvedTif } : {}),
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
  const send = typeof transport === 'function' ? transport : createBridgeTransport({ nonce: activeBridgeNonce });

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

    async fetchAccountBalances() {
      return call({
        op: 'get-accounts-balances',
        method: 'GET',
        path: '/v3/accounts?active=true&limit=500',
      });
    },

    async fetchOpenedPositions(accountId) {
      const id = accountId !== undefined && accountId !== null && String(accountId).trim() ? String(accountId).trim() : undefined;
      return call({
        op: 'get-opened-positions',
        method: 'GET',
        path: '/v3/positions/opened',
        accountId: id,
      });
    },

    async fetchOpenedOrders(accountId) {
      const id = accountId !== undefined && accountId !== null && String(accountId).trim() ? String(accountId).trim() : undefined;
      return call({
        op: 'get-opened-orders',
        method: 'GET',
        path: '/v3/positions/opened-orders',
        accountId: id,
      });
    },

    async fetchTicker24hr() {
      return call({
        op: 'get-ticker-24hr',
        method: 'GET',
        path: '/v3/ticker/24hr',
      });
    },

    async placeOrder(params) {
      const req = buildPlaceOrderRequest(params);
      const res = await call(req);
      if (res.ok && res.data && typeof res.data === 'object') {
        const d = res.data.order && typeof res.data.order === 'object' ? res.data.order : res.data;
        const rawStatus = typeof d.status === 'string' ? d.status.trim().toLowerCase() : '';
        const rawFilled =
          d.filledQty !== undefined
            ? d.filledQty
            : d.filledQuantity !== undefined
              ? d.filledQuantity
              : d.executedQty !== undefined
                ? d.executedQty
                : undefined;
        const filledQty =
          typeof rawFilled === 'number' && Number.isFinite(rawFilled)
            ? rawFilled
            : typeof rawFilled === 'string' && rawFilled.trim() !== '' && Number.isFinite(Number(rawFilled))
              ? Number(rawFilled)
              : undefined;
        if (
          rawStatus === 'canceled' ||
          rawStatus === 'cancelled' ||
          rawStatus === 'rejected' ||
          (filledQty === 0 && req.body.orderType === 'market')
        ) {
          return {
            ...res,
            ok: false,
            status: 'unfilled_ioc',
            error: rawStatus || 'unfilled_ioc',
          };
        }
      }
      return res;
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
      const pQty = Math.abs(toNum(p.quantity ?? p.size ?? p.qty ?? p.amount)) || 0;
      if (!(pQty > 0)) continue;
      const pId = p.positionId ?? p.id ?? p.position_id ?? null;
      if (!pId) continue;
      const pSide = normalizeSide(p.side ?? (p.isLong === true ? 'long' : p.isLong === false ? 'short' : ''));
      matching.push({
        positionId: String(pId),
        symbol: pSym,
        side: pSide,
        qty: pQty,
        entryPrice: toNum(p.openPrice ?? p.entryPrice ?? p.avgEntryPrice ?? p.entry_price),
        markPrice: toNum(p.markPrice ?? p.indexPrice),
      });
    }

    if (matching.length === 0) return null;
    if (targetSide) {
      const exact = matching.find((m) => m.side === targetSide);
      return exact || null;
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
  if (!side && typeof resp.isBuy === 'boolean') side = resp.isBuy ? 'long' : 'short';
  // NEVER default missing side to 'long' on open/append — reject ambiguous side to prevent wrong-direction fills.
  if (!side && (action === 'open' || action === 'append')) return null;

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

const UUID_LIKE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SHORT_ALIAS_TO_CANONICAL = Object.freeze(
  Object.fromEntries(
    Object.entries(SYMBOL_META)
      .filter(([, meta]) => meta?.shortAlias)
      .map(([canon, meta]) => [meta.shortAlias.toUpperCase(), canon]),
  ),
);

export function resolveCanonicalPriceSymbol(token) {
  if (typeof token !== 'string') return '';
  const clean = token.trim().toUpperCase();
  if (!clean) return '';
  const direct = normalizeWatchlistSymbol(clean);
  if (SYMBOL_META[direct]) return direct;
  if (SHORT_ALIAS_TO_CANONICAL[clean]) return SHORT_ALIAS_TO_CANONICAL[clean];
  if (clean.endsWith('-PERP')) return direct;
  const withPerp = `${clean}-PERP`;
  if (SYMBOL_META[withPerp]) return withPerp;
  const withUsdPerp = `${clean}-USD-PERP`;
  if (SYMBOL_META[withUsdPerp]) return withUsdPerp;
  return withPerp;
}

/**
 * Parse live price and symbol from Vest's `document.title`, e.g. `"$50,393.35 | BTC | Vest Markets"`.
 * Pure helper (unit-testable in Node).
 */
export function parseVestTitlePrice(title) {
  if (typeof title !== 'string' || !title.trim()) return null;
  const m = title.match(/^\s*\$?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?)\s*\|\s*([A-Za-z0-9._/-]+)\b/);
  if (!m) return null;
  const price = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(price) || !(price > 0)) return null;
  const rawSymbol = m[2].trim().toUpperCase();
  if (!rawSymbol || rawSymbol === 'VEST') return null;
  return {
    symbol: resolveCanonicalPriceSymbol(rawSymbol),
    rawSymbol,
    price,
  };
}

/**
 * Extract a `{ [symbol]: price }` map from a Vest `/v3/ticker/24hr` response payload.
 * Pure helper (unit-testable in Node).
 */
export function extractTickerPrices(tickerResp) {
  const prices = {};
  if (!tickerResp || typeof tickerResp !== 'object') return prices;
  const items = unwrapArray(tickerResp, ['tickers', 'items', 'results', 'prices']);
  if (items.length > 0) {
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const rawSym = typeof item.symbol === 'string' ? item.symbol.trim().toUpperCase() : '';
      if (!rawSym) continue;
      const px = toNum(item.markPrice ?? item.lastPrice ?? item.price ?? item.indexPrice ?? item.close);
      if (Number.isFinite(px) && px > 0) {
        const canon = resolveCanonicalPriceSymbol(rawSym) || normalizeWatchlistSymbol(rawSym);
        prices[canon] = px;
        if (canon !== rawSym) prices[rawSym] = px;
      }
    }
    return prices;
  }
  for (const [k, v] of Object.entries(tickerResp)) {
    if (typeof k !== 'string' || !k.trim()) continue;
    const px =
      typeof v === 'number' || typeof v === 'string'
        ? toNum(v)
        : v && typeof v === 'object'
          ? toNum(v.markPrice ?? v.lastPrice ?? v.price ?? v.indexPrice ?? v.close)
          : NaN;
    if (Number.isFinite(px) && px > 0) {
      const canon = resolveCanonicalPriceSymbol(k) || normalizeWatchlistSymbol(k);
      prices[canon] = px;
      if (canon !== k.trim().toUpperCase()) prices[k.trim().toUpperCase()] = px;
    }
  }
  return prices;
}

function lookupLivePrice(livePrices, rawSymbol, canonSym) {
  if (!livePrices || typeof livePrices !== 'object') return NaN;
  const readKey = (k) => {
    if (!k) return NaN;
    const raw = livePrices instanceof Map ? livePrices.get(k) : livePrices[k];
    const n = toNum(raw);
    return Number.isFinite(n) && n > 0 ? n : NaN;
  };
  const candidates = [];
  const pushUnique = (k) => {
    if (!k || candidates.includes(k)) return;
    candidates.push(k);
  };
  const upperRaw = typeof rawSymbol === 'string' ? rawSymbol.trim().toUpperCase() : '';
  const normalizedCanon = normalizeWatchlistSymbol(canonSym || upperRaw);
  const resolvedCanon = normalizedCanon ? resolveCanonicalPriceSymbol(normalizedCanon) : '';
  const resolvedRaw = upperRaw ? resolveCanonicalPriceSymbol(upperRaw) : '';
  pushUnique(resolvedCanon);
  pushUnique(normalizedCanon);
  pushUnique(typeof canonSym === 'string' ? canonSym.trim().toUpperCase() : '');
  pushUnique(upperRaw);
  pushUnique(resolvedRaw);
  const metaKey = resolvedCanon && SYMBOL_META[resolvedCanon] ? resolvedCanon : normalizedCanon;
  const alias = metaKey && SYMBOL_META[metaKey]?.shortAlias ? SYMBOL_META[metaKey].shortAlias.toUpperCase() : '';
  if (alias) pushUnique(alias);
  const route = metaKey && SYMBOL_META[metaKey]?.tradeRoute ? SYMBOL_META[metaKey].tradeRoute.toUpperCase() : '';
  if (route) pushUnique(route);
  const base = (resolvedCanon || normalizedCanon || upperRaw).split('-')[0];
  if (base) pushUnique(base);
  for (const key of candidates) {
    const px = readKey(key);
    if (Number.isFinite(px) && px > 0) return px;
  }
  // Map keys may still be Vest UI slugs (NAS100-PERP) while the position is canonical (NDX-USD-PERP).
  const target = resolvedCanon || normalizedCanon;
  if (!target) return NaN;
  const entries = livePrices instanceof Map ? livePrices.entries() : Object.entries(livePrices);
  for (const [k, v] of entries) {
    if (typeof k !== 'string' || !k.trim()) continue;
    const keyCanon = resolveCanonicalPriceSymbol(k);
    if (keyCanon !== target && normalizeWatchlistSymbol(k) !== target) continue;
    const n = toNum(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return NaN;
}

function shortenVestPlanName(planName) {
  if (typeof planName !== 'string') return '';
  let s = planName.trim();
  if (!s) return '';
  s = s.replace(/^vest\s+capital\s+/i, '');
  s = s.replace(/\s*\|\s*\$?[0-9,]+(?:\.[0-9]+)?\s*[kKmM]?\s*$/, '').trim();
  if (!s) return '';
  if (/^instant(?:\s+funded)?$/i.test(s)) return 'Instant';
  if (/^(?:2|two)[-\s]?step/i.test(s)) return '2-Step';
  if (/^(?:1|one)[-\s]?step/i.test(s)) return '1-Step';
  if (/^evaluation$|^eval$/i.test(s)) return 'Eval';
  if (/^funded$/i.test(s)) return 'Funded';
  const words = s.split(/\s+/).filter(Boolean);
  const compact = words.slice(0, 2).join(' ');
  return compact.length > 16 ? compact.slice(0, 16).trim() : compact;
}

function formatCompactCapital(rawCapital) {
  const cap = toNum(rawCapital);
  if (!Number.isFinite(cap) || !(cap > 0)) return '';
  if (cap >= 1000 && cap % 1000 === 0) return `$${cap / 1000}K`;
  return `$${Math.round(cap).toLocaleString('en-US')}`;
}

/**
 * Format a Vest `/v3/capital/accounts/active` account into a compact, human-readable label,
 * e.g. `Account 15 ($500)` (1-based: Vest API `attempt_index` is 0-based) instead of a raw 36-char UUID.
 */
export function formatVestAccountLabel(acc) {
  if (!acc || typeof acc !== 'object') return 'Account';
  const id = String(acc.accountId ?? acc.id ?? acc.account_id ?? '').trim();
  const explicitName = [acc.name, acc.label, acc.accountName, acc.nickname].find(
    (v) => typeof v === 'string' && v.trim() && !UUID_LIKE_RE.test(v.trim()),
  );
  const hasPlanMeta =
    typeof (acc.plan_name ?? acc.planName) === 'string' && (acc.plan_name ?? acc.planName).trim().length > 0;
  const rawAttempt = acc.attempt_index ?? acc.attemptIndex;
  const attemptNum =
    rawAttempt !== undefined && rawAttempt !== null && rawAttempt !== '' ? Number(rawAttempt) : NaN;
  const hasAttempt = Number.isFinite(attemptNum) && attemptNum >= 0;
  const capStr = formatCompactCapital(acc.initial_capital ?? acc.initialCapital);

  if (explicitName && !hasPlanMeta && !hasAttempt && !capStr) {
    return explicitName.trim();
  }

  if (hasAttempt) {
    const displayNum = Math.trunc(attemptNum) + 1;
    return capStr ? `Account ${displayNum} (${capStr})` : `Account ${displayNum}`;
  }

  const parts = [];
  const planShort = shortenVestPlanName(acc.plan_name ?? acc.planName);
  if (planShort) parts.push(planShort);
  if (capStr) parts.push(capStr);

  const shortId = id.length >= 4 ? id.slice(0, 4) : id;
  if (parts.length > 0) {
    return parts.join(' ');
  }
  if (explicitName) return explicitName.trim();
  return shortId ? `Account (${shortId})` : 'Account';
}

/**
 * Map an async function across `items` with a strict upper bound on concurrent in-flight promises.
 * Preserves input order. Pure helper (unit-testable in Node).
 */
export async function mapWithConcurrency(items, limit, fn) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  const concurrency = Math.max(1, Math.min(Math.floor(Number(limit) || 1), list.length));
  const results = new Array(list.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < list.length) {
      const idx = nextIdx;
      nextIdx += 1;
      results[idx] = await fn(list[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results;
}

/**
 * Fetch opened positions across up to `maxAccounts` active Vest accounts with bounded concurrency (default 6),
 * tagging every returned position with its originating `accountId`.
 */
export async function fetchAllAccountsPositions(
  liveAdapter,
  accountsResp,
  { maxAccounts = MAX_FOLLOWERS + 1, concurrency = 6, onProgress } = {},
) {
  const attachFailed = (arr, failed) => {
    Object.defineProperty(arr, 'failedAccountIds', {
      value: failed,
      enumerable: false,
      configurable: true,
    });
    return arr;
  };
  if (!liveAdapter?.fetchOpenedPositions) return attachFailed([], []);
  const rawAccounts = unwrapArray(accountsResp, ['accounts', 'items', 'results']);
  const seen = new Set();
  const accountIds = [];
  for (const acc of rawAccounts) {
    if (!acc || typeof acc !== 'object') continue;
    const id = String(acc.accountId ?? acc.id ?? acc.account_id ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    accountIds.push(id);
    if (accountIds.length >= maxAccounts) break;
  }

  if (accountIds.length === 0) {
    const res = await liveAdapter.fetchOpenedPositions();
    const list = res?.ok && res.data ? unwrapArray(res.data, ['positions', 'items', 'results']) : [];
    return attachFailed(list, []);
  }

  const settled = await mapWithConcurrency(accountIds, concurrency, async (id) => {
    try {
      const value = await liveAdapter.fetchOpenedPositions(id);
      if (typeof onProgress === 'function') {
        try { onProgress(id); } catch { /* progress must never fail the poll */ }
      }
      return { status: 'fulfilled', value };
    } catch (reason) {
      if (typeof onProgress === 'function') {
        try { onProgress(id); } catch { /* ignore */ }
      }
      return { status: 'rejected', reason };
    }
  });
  const merged = [];
  const failedAccountIds = [];
  settled.forEach((entry, idx) => {
    const fallbackAccountId = accountIds[idx];
    if (entry.status !== 'fulfilled') {
      failedAccountIds.push(fallbackAccountId);
      return;
    }
    const res = entry.value;
    if (!res?.ok || !res.data) {
      failedAccountIds.push(fallbackAccountId);
      return;
    }
    const list = unwrapArray(res.data, ['positions', 'items', 'results']);
    for (const p of list) {
      if (!p || typeof p !== 'object') continue;
      const taggedAccId = p.accountId ?? p.account_id ?? p.capitalAccountId ?? fallbackAccountId;
      merged.push({
        ...p,
        accountId: String(taggedAccId || fallbackAccountId),
      });
    }
  });
  return attachFailed(merged, failedAccountIds);
}

/**
 * Fetch opened (pending limit) orders across up to `maxAccounts` active Vest accounts with bounded concurrency,
 * tagging every returned order with its originating `accountId`. Gracefully degrades to `[]` if unavailable.
 */
export async function fetchAllAccountsOpenOrders(
  liveAdapter,
  accountsResp,
  { maxAccounts = MAX_FOLLOWERS + 1, concurrency = 6, onProgress } = {},
) {
  const fetchFn =
    typeof liveAdapter?.fetchOpenOrders === 'function'
      ? (id) => liveAdapter.fetchOpenOrders(id)
      : typeof liveAdapter?.fetchOpenedOrders === 'function'
        ? (id) => liveAdapter.fetchOpenedOrders(id)
        : null;
  if (!fetchFn) return [];
  const rawAccounts = unwrapArray(accountsResp, ['accounts', 'items', 'results']);
  const seen = new Set();
  const accountIds = [];
  for (const acc of rawAccounts) {
    if (!acc || typeof acc !== 'object') continue;
    const id = String(acc.accountId ?? acc.id ?? acc.account_id ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    accountIds.push(id);
    if (accountIds.length >= maxAccounts) break;
  }

  if (accountIds.length === 0) {
    try {
      const res = await fetchFn();
      return res?.ok && res.data ? unwrapArray(res.data, ['orders', 'items', 'results']) : [];
    } catch {
      return [];
    }
  }

  const settled = await mapWithConcurrency(accountIds, concurrency, async (id) => {
    try {
      const value = await fetchFn(id);
      if (typeof onProgress === 'function') {
        try { onProgress(id); } catch { /* ignore */ }
      }
      return { status: 'fulfilled', value };
    } catch (reason) {
      if (typeof onProgress === 'function') {
        try { onProgress(id); } catch { /* ignore */ }
      }
      return { status: 'rejected', reason };
    }
  });
  const merged = [];
  settled.forEach((entry, idx) => {
    if (entry.status !== 'fulfilled') return;
    const res = entry.value;
    if (!res?.ok || !res.data) return;
    const list = unwrapArray(res.data, ['orders', 'items', 'results']);
    const fallbackAccountId = accountIds[idx];
    for (const o of list) {
      if (!o || typeof o !== 'object') continue;
      const taggedAccId = o.accountId ?? o.account_id ?? o.capitalAccountId ?? fallbackAccountId;
      merged.push({
        ...o,
        accountId: String(taggedAccId || fallbackAccountId),
      });
    }
  });
  return merged;
}

/**
 * Normalize optional open-orders collateral input into a `Map<accountId, number>` of locked margin USD.
 * Accepts a Map, `{ [accountId]: number }`, an array of order objects, or a `{ orders: [...] }` payload.
 * Reduce-only orders are ignored so TP/SL orders never inflate locked collateral.
 */
export function extractOpenOrdersCollateral(openOrdersInput, defaultAccountId = '') {
  const byAccount = new Map();
  if (!openOrdersInput) return byAccount;
  if (openOrdersInput instanceof Map) {
    for (const [k, v] of openOrdersInput.entries()) {
      const id = String(k ?? '').trim();
      const c = toNum(v);
      if (id && Number.isFinite(c) && c > 0) {
        byAccount.set(id, (byAccount.get(id) || 0) + c);
      }
    }
    return byAccount;
  }
  const ordersList = Array.isArray(openOrdersInput)
    ? openOrdersInput
    : openOrdersInput &&
        typeof openOrdersInput === 'object' &&
        (Array.isArray(openOrdersInput.orders) ||
          Array.isArray(openOrdersInput.items) ||
          Array.isArray(openOrdersInput.results) ||
          Array.isArray(openOrdersInput.data))
      ? unwrapArray(openOrdersInput, ['orders', 'items', 'results'])
      : null;

  if (ordersList !== null) {
    for (const o of ordersList) {
      if (!o || typeof o !== 'object') continue;
      if (o.reduceOnly === true || o.reduce_only === true) continue;
      const accId = String(o.accountId ?? o.account_id ?? o.capitalAccountId ?? defaultAccountId ?? '').trim();
      if (!accId) continue;
      const c = toNum(o.collateral ?? o.initialMargin ?? o.initial_margin ?? o.margin ?? o.lockedCollateral);
      if (Number.isFinite(c) && c > 0) {
        byAccount.set(accId, (byAccount.get(accId) || 0) + c);
      }
    }
    return byAccount;
  }

  if (typeof openOrdersInput === 'object') {
    for (const [k, v] of Object.entries(openOrdersInput)) {
      const id = String(k ?? '').trim();
      const c = toNum(v);
      if (id && Number.isFinite(c) && c > 0) {
        byAccount.set(id, (byAccount.get(id) || 0) + c);
      }
    }
  }
  return byAccount;
}

/**
 * Build a Trade Copier settings patch from real Vest `/v3/capital/accounts/active` accounts:
 * sets the current active account as Master and populates all other accounts as Followers.
 */
export function buildSyncedCopierAccountsPatch(accountsResp, { activeAccountId = '', currentCopier = {} } = {}) {
  const rawAccounts = unwrapArray(accountsResp, ['accounts', 'items', 'results']);
  const valid = [];
  const seen = new Set();
  for (const acc of rawAccounts) {
    if (!acc || typeof acc !== 'object') continue;
    const id = String(acc.accountId ?? acc.id ?? acc.account_id ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    valid.push({ id, raw: acc, label: formatVestAccountLabel(acc) });
  }
  if (valid.length === 0) return null;

  const activeClean = typeof activeAccountId === 'string' ? activeAccountId.trim() : '';
  const existingMasterRaw = typeof currentCopier?.masterAccountId === 'string' ? currentCopier.masterAccountId.trim() : '';
  const hasConfiguredMaster = Boolean(existingMasterRaw) && existingMasterRaw.toLowerCase() !== 'master';
  const preservedMasterEntry = hasConfiguredMaster ? valid.find((a) => a.id === existingMasterRaw) || null : null;
  const masterMissing = hasConfiguredMaster && !preservedMasterEntry;

  // NEVER silently overwrite an already-configured Master account with activeAccountId or valid[0].
  // If the configured Master is missing from the returned list, keep masterAccountId intact and flag masterMissing.
  const masterEntry = preservedMasterEntry
    ? preservedMasterEntry
    : masterMissing
      ? { id: existingMasterRaw, raw: {}, label: existingMasterRaw }
      : (activeClean && valid.find((a) => a.id === activeClean)) || valid[0];
  const existingFollowers = Array.isArray(currentCopier?.followers) ? currentCopier.followers : [];
  const existingMap = new Map(existingFollowers.map((f) => [String(f.accountId), f]));

  const masterCap = toNum(
    masterEntry.raw.initial_capital ?? masterEntry.raw.initialCapital ?? masterEntry.raw.equity ?? masterEntry.raw.balance,
  );
  const masterEquity =
    Number.isFinite(masterCap) && masterCap > 0
      ? masterCap
      : toNum(currentCopier?.masterEquity) > 0
        ? toNum(currentCopier.masterEquity)
        : 10000;

  const followers = valid
    .filter((entry) => entry.id !== masterEntry.id)
    .slice(0, MAX_FOLLOWERS)
    .map((entry) => {
      const prev = existingMap.get(entry.id);
      const eq = toNum(entry.raw.initial_capital ?? entry.raw.initialCapital ?? entry.raw.equity ?? entry.raw.balance);
      return {
        accountId: entry.id,
        label: entry.label,
        enabled: prev ? prev.enabled === true : false,
        paused: prev?.paused === true,
        sizingMode: 'multiplier',
        fixedQty: prev && toNum(prev.fixedQty) >= 0 ? toNum(prev.fixedQty) : 0.1,
        multiplier: 1,
        equity: Number.isFinite(eq) && eq > 0 ? eq : 10000,
        maxDailyLossUsd: prev && toNum(prev.maxDailyLossUsd) >= 0 ? toNum(prev.maxDailyLossUsd) : 0,
        dailyProfitLockUsd: prev && toNum(prev.dailyProfitLockUsd) >= 0 ? toNum(prev.dailyProfitLockUsd) : 0,
      };
    });

  return {
    masterAccountId: masterEntry.id,
    masterLabel: masterEntry.label,
    masterEquity,
    followers,
    totalAccounts: valid.length,
    masterPreserved: hasConfiguredMaster,
    masterMissing,
  };
}

function computePositionUnrealizedPnl(p, { entryPrice, markPrice, qty, side }) {
  const canComputeFromMarks =
    Number.isFinite(markPrice) &&
    markPrice > 0 &&
    Number.isFinite(entryPrice) &&
    entryPrice > 0 &&
    qty > 0 &&
    (side === 'long' || side === 'short');

  const explicitRaw = p.unrealizedPnl ?? p.uPnl ?? p.unrealizedPnlUsd;
  const hasExplicit = explicitRaw !== undefined && explicitRaw !== null && String(explicitRaw).trim() !== '';
  if (hasExplicit) {
    const v = toNum(explicitRaw);
    // Vest `/v3/positions/opened` often returns unrealizedPnl: 0 / "0" while entry/mark are live.
    // Trust a non-zero explicit value, or a literal 0 only when mark/entry cannot recompute it.
    if (Number.isFinite(v) && (v !== 0 || !canComputeFromMarks)) return v;
  }

  const pnlRaw = p.pnl;
  const pnlNum = pnlRaw !== undefined && pnlRaw !== null && String(pnlRaw).trim() !== '' ? toNum(pnlRaw) : NaN;
  const isZeroOrMissingPnl = !Number.isFinite(pnlNum) || pnlNum === 0;

  if (isZeroOrMissingPnl && canComputeFromMarks) {
    return (markPrice - entryPrice) * qty * (side === 'long' ? 1 : -1);
  }

  return Number.isFinite(pnlNum) ? pnlNum : 0;
}

/**
 * Normalize Vest `/v3/capital/accounts/active` and `/v3/positions/opened` payloads
 * into Copy Monitor rows while preserving per-account guard settings, human-readable names,
 * auto-detected Master account, and live mark-price uPnL computation.
 */
export function normalizeVestAccountsAndPositions(
  accountsResp,
  positionsResp,
  copierSettings = {},
  livePricesOrOpts = null,
  extraOpts = null,
) {
  const rawAccounts = unwrapArray(accountsResp, ['accounts', 'items', 'results']);
  const rawPositions = unwrapArray(positionsResp, ['positions', 'items', 'results']);
  const followers = Array.isArray(copierSettings?.followers) ? copierSettings.followers : [];
  const followerMap = new Map(followers.map((f) => [String(f.accountId), f]));

  let livePricesBySymbol = null;
  let activeAccountId = typeof copierSettings?.activeAccountId === 'string' ? copierSettings.activeAccountId.trim() : '';
  let balancesResp = null;
  let openOrdersCollateral = null;
  if (livePricesOrOpts && typeof livePricesOrOpts === 'object') {
    const looksLikeOptions =
      !(livePricesOrOpts instanceof Map) &&
      ('livePricesBySymbol' in livePricesOrOpts ||
        'activeAccountId' in livePricesOrOpts ||
        'balancesResp' in livePricesOrOpts ||
        'openOrdersCollateral' in livePricesOrOpts);
    if (looksLikeOptions) {
      livePricesBySymbol = livePricesOrOpts.livePricesBySymbol || null;
      if (typeof livePricesOrOpts.activeAccountId === 'string' && livePricesOrOpts.activeAccountId.trim()) {
        activeAccountId = livePricesOrOpts.activeAccountId.trim();
      }
      if (livePricesOrOpts.balancesResp !== undefined) {
        balancesResp = livePricesOrOpts.balancesResp;
      }
      if (livePricesOrOpts.openOrdersCollateral !== undefined) {
        openOrdersCollateral = livePricesOrOpts.openOrdersCollateral;
      }
    } else {
      livePricesBySymbol = livePricesOrOpts;
    }
  }
  if (extraOpts && typeof extraOpts === 'object') {
    if (extraOpts.livePricesBySymbol) livePricesBySymbol = extraOpts.livePricesBySymbol;
    if (typeof extraOpts.activeAccountId === 'string' && extraOpts.activeAccountId.trim()) {
      activeAccountId = extraOpts.activeAccountId.trim();
    }
    if (extraOpts.balancesResp !== undefined) {
      balancesResp = extraOpts.balancesResp;
    }
    if (extraOpts.openOrdersCollateral !== undefined) {
      openOrdersCollateral = extraOpts.openOrdersCollateral;
    }
  }

  const rawBalances = unwrapArray(balancesResp, ['accounts', 'items', 'results']);
  const balanceByAccount = new Map();
  for (const b of rawBalances) {
    if (!b || typeof b !== 'object') continue;
    const bId = String(b.account_id ?? b.accountId ?? b.id ?? '').trim();
    if (bId) balanceByAccount.set(bId, b);
  }

  const accountIdSet = new Set(
    rawAccounts
      .filter((a) => a && typeof a === 'object')
      .map((a, idx) => String(a.accountId ?? a.id ?? a.account_id ?? `account-${idx + 1}`)),
  );
  const configuredMasterId = typeof copierSettings?.masterAccountId === 'string' ? copierSettings.masterAccountId.trim() : '';
  const isDefaultMaster = !configuredMasterId || configuredMasterId === 'master';
  const strictMasterLock = copierSettings?.strictMasterLock === true;
  const effectiveMasterId = !isDefaultMaster
    ? configuredMasterId
    : activeAccountId && accountIdSet.has(activeAccountId)
      ? activeAccountId
      : '';

  const posByAccount = new Map();
  for (const p of rawPositions) {
    if (!p || typeof p !== 'object') continue;
    const accId = String(p.accountId ?? p.account_id ?? p.capitalAccountId ?? effectiveMasterId ?? '');
    if (!accId) continue;
    if (!posByAccount.has(accId)) posByAccount.set(accId, []);
    posByAccount.get(accId).push(p);
  }

  const openOrdersCollateralByAccount = extractOpenOrdersCollateral(openOrdersCollateral, effectiveMasterId);

  const out = [];

  rawAccounts.forEach((acc, idx) => {
    if (!acc || typeof acc !== 'object') return;
    const accountId = String(acc.accountId ?? acc.id ?? acc.account_id ?? `account-${idx + 1}`);
    const fCfg = followerMap.get(accountId);
    const isMaster = effectiveMasterId ? accountId === effectiveMasterId : strictMasterLock ? false : idx === 0;
    const positions = posByAccount.get(accountId) || [];

    const normalizedPositions = positions.map((p) => {
      const canonSym = normalizeWatchlistSymbol(String(p.symbol || ''));
      const side = normalizeSide(p.side ?? (p.isLong === true ? 'long' : p.isLong === false ? 'short' : ''));
      const qty = Math.abs(toNum(p.quantity ?? p.size ?? p.qty ?? p.amount)) || 0;
      const entryPrice = toNum(p.openPrice ?? p.entryPrice ?? p.avgEntryPrice ?? p.entry_price);
      const rawMark = toNum(p.markPrice ?? p.indexPrice);
      const liveMark = lookupLivePrice(livePricesBySymbol, p.symbol, canonSym);
      const markPrice = Number.isFinite(rawMark) && rawMark > 0 ? rawMark : liveMark;
      const stopPrice = toNum(p.stopLossPrice ?? p.stopLoss?.triggerPrice ?? p.slPrice);
      const stopLossId = p.stopLossId ?? p.stopLoss?.id ?? p.stopLoss?.stopLossId ?? null;
      const positionId = p.positionId ?? p.id ?? p.position_id ?? null;
      const unrealizedPnlUsd = computePositionUnrealizedPnl(p, { entryPrice, markPrice, qty, side });
      return {
        id: String(positionId ?? `${accountId}:${p.symbol}`),
        positionId: positionId ? String(positionId) : '',
        accountId,
        symbol: canonSym,
        side,
        qty,
        entryPrice,
        markPrice,
        stopPrice,
        stopLossId: stopLossId ? String(stopLossId) : null,
        unrealizedPnlUsd,
      };
    });

    const primaryPos = normalizedPositions[0] || null;
    const canonSym = primaryPos?.symbol || '';
    const displaySymbol = canonSym ? SYMBOL_META[canonSym]?.shortAlias || canonSym : '';
    const side = primaryPos?.side || 'flat';
    const qty = primaryPos ? primaryPos.qty : 0;
    const entryPrice = primaryPos ? primaryPos.entryPrice : NaN;
    const markPrice = primaryPos ? primaryPos.markPrice : NaN;
    const stopPrice = primaryPos ? primaryPos.stopPrice : NaN;
    const stopLossId = primaryPos?.stopLossId ?? null;
    const positionId = primaryPos?.positionId || null;
    const totalUpnl = normalizedPositions.reduce((sum, p) => sum + (Number.isFinite(p.unrealizedPnlUsd) ? p.unrealizedPnlUsd : 0), 0);
    const balRec = balanceByAccount.get(accountId) || null;
    const rawInitCap = toNum(acc.initial_capital ?? acc.initialCapital ?? balRec?.initial_capital ?? balRec?.initialCapital);
    const initialCapital = Number.isFinite(rawInitCap) && rawInitCap > 0 ? rawInitCap : 0;

    let serverBalSource = null;
    let rawServerBal;
    if (balRec !== null) {
      for (const field of ['amount', 'balance', 'availableBalance', 'walletBalance']) {
        const v = balRec[field];
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          rawServerBal = v;
          serverBalSource = field;
          break;
        }
      }
    }
    const hasServerBalance = rawServerBal !== undefined && Number.isFinite(toNum(rawServerBal));
    const serverBalNum = hasServerBalance ? toNum(rawServerBal) : NaN;
    const rawCollateral =
      balRec !== null &&
      balRec.collateral !== undefined &&
      balRec.collateral !== null &&
      String(balRec.collateral).trim() !== ''
        ? toNum(balRec.collateral)
        : 0;
    const balCollateralNum = Number.isFinite(rawCollateral) && rawCollateral > 0 ? rawCollateral : 0;
    // Vest `/v3/accounts` returns available `amount` (with open position & limit order `collateral` deducted).
    // Never add collateral on top of `walletBalance`, and never let `balRec.collateral > 0` short-circuit away
    // `openOrdersCollateral` so open limit order margin lock is never miscounted as realized loss!
    const positionsCollateralNum = positions.reduce((sum, p) => {
      const c = toNum(p?.collateral ?? p?.initialMargin ?? p?.margin);
      return sum + (Number.isFinite(c) && c > 0 ? c : 0);
    }, 0);
    const openOrdersCollatNum = openOrdersCollateralByAccount.get(accountId) || 0;
    let collateralNum = 0;
    if (serverBalSource !== 'walletBalance') {
      if (positions.length > 0 && positionsCollateralNum === 0 && balCollateralNum > 0) {
        collateralNum = balCollateralNum + openOrdersCollatNum;
      } else {
        collateralNum = Math.max(balCollateralNum, positionsCollateralNum + openOrdersCollatNum);
      }
    }
    const accFallbackBal = toNum(acc.amount ?? acc.balance ?? acc.availableBalance ?? acc.walletBalance);
    const rawBalanceUsd = hasServerBalance
      ? serverBalNum + collateralNum
      : initialCapital > 0
        ? initialCapital
        : Number.isFinite(accFallbackBal)
          ? accFallbackBal
          : 0;
    const balanceUsd = Number(rawBalanceUsd.toFixed(8));
    const equityUsd = Number((balanceUsd + totalUpnl).toFixed(8));

    const rawDailyReset = toNum(
      balRec?.daily_reset_balance ??
        balRec?.dailyResetBalance ??
        acc.daily_reset_balance ??
        acc.dailyResetBalance,
    );
    const dailyResetBalance = Number.isFinite(rawDailyReset) && rawDailyReset > 0 ? rawDailyReset : 0;
    const explicitDailyRealized = toNum(acc.dailyRealizedPnl ?? acc.dailyPnl ?? acc.realizedPnlToday);
    const realizedBaseline = dailyResetBalance || initialCapital;
    const realizedPnlUsd =
      hasServerBalance && initialCapital > 0
        ? Number((balanceUsd - realizedBaseline).toFixed(8))
        : Number.isFinite(explicitDailyRealized)
          ? explicitDailyRealized
          : 0;
    const displayName = formatVestAccountLabel(acc);

    out.push({
      accountId,
      name: displayName,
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
      initialCapital,
      balanceUsd,
      equityUsd,
      realizedPnlUsd,
      unrealizedPnlUsd: totalUpnl,
      dailyRealizedPnlUsd: realizedPnlUsd,
      beApplied:
        Number.isFinite(stopPrice) &&
        Number.isFinite(entryPrice) &&
        qty > 0 &&
        ((side === 'long' && stopPrice >= entryPrice) || (side === 'short' && stopPrice <= entryPrice)),
      enabled: isMaster ? true : fCfg ? fCfg.enabled === true : false,
      paused: fCfg ? fCfg.paused === true : false,
      maxDailyLossUsd: fCfg ? Math.max(0, toNum(fCfg.maxDailyLossUsd) || 0) : 0,
      dailyProfitLockUsd: fCfg ? Math.max(0, toNum(fCfg.dailyProfitLockUsd) || 0) : 0,
      openPositions: normalizedPositions,
    });
  });

  return out;
}
