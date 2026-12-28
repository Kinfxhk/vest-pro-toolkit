// Local-only MCP Bridge client (content-script side).
// Pure ES module at import time (zero top-level DOM / chrome / WebSocket access).
//
// SECURITY INVARIANTS:
// - Connects ONLY when isConsentValid(settings) && settings.mcp?.enabled === true && settings.mcp?.token.
// - Connects STRICTLY to ws://127.0.0.1:<port>/ (never any remote host or 0.0.0.0).
// - Vest Bearer tokens NEVER leave vest-page-bridge.js RAM closure; all Vest calls go through liveAdapter.
// - Trade tools require settings.mcp.allowTrade === true and enforce maxOrderNotionalUsd, Kill-Switch & Account Lock.
import { MAX_FOLLOWERS } from '../shared/constants.js';
import { isConsentValid, isCopierLive, isAutoBeLive, sanitizeCopier, sanitizeFollower } from '../shared/settings.js';
import {
  buildMcpWsUrl,
  isStrictLoopbackWsUrl,
  sanitizeMcpSettings,
  validateMcpOrderRisk,
} from '../shared/mcp-config.js';
import { normalizeSide, toNum } from '../shared/risk-math.js';
import { normalizeWatchlistSymbol } from '../shared/watchlist-presets.js';
import { recordError } from '../shared/error-log.js';
import {
  fetchAllAccountsPositions,
  extractTickerPrices,
  normalizeVestAccountsAndPositions,
  parseVestTitlePrice,
} from './vest-live-adapter.js';
import { readVestActiveAccountFromStorage } from './account-lock.js';

export const MCP_BACKOFF_INITIAL_MS = 1000;
export const MCP_BACKOFF_MAX_MS = 30_000;

export const MCP_TOOL_NAMES = Object.freeze([
  'vest_list_accounts',
  'vest_get_positions',
  'vest_get_copier_config',
  'vest_set_copier_followers',
  'vest_open_order',
  'vest_close_position',
  'vest_flatten_all',
]);

async function fetchSnapshot(liveAdapter, settings) {
  if (!liveAdapter) {
    throw new Error('LIVE_ADAPTER_UNAVAILABLE');
  }
  const [accountsRes, balancesRes, tickerRes] = await Promise.all([
    liveAdapter.fetchActiveAccounts(),
    liveAdapter.fetchAccountBalances?.().catch?.(() => null) ?? Promise.resolve(null),
    liveAdapter.fetchTicker24hr?.().catch?.(() => null) ?? Promise.resolve(null),
  ]);
  if (!accountsRes?.ok || accountsRes.status === 401 || accountsRes.error === 'NO_VEST_SESSION') {
    throw new Error(accountsRes?.error || 'NO_VEST_SESSION');
  }
  const positions = await fetchAllAccountsPositions(liveAdapter, accountsRes.data);
  if (positions.failedAccountIds?.length) throw new Error('incomplete_position_snapshot');
  const livePrices = extractTickerPrices(tickerRes?.ok ? tickerRes.data : null);
  const titlePx = parseVestTitlePrice(globalThis.document?.title || '');
  if (titlePx && titlePx.price > 0 && !livePrices[titlePx.symbol]) {
    livePrices[titlePx.symbol] = titlePx.price;
  }
  const activeAccountId = readVestActiveAccountFromStorage(undefined, undefined, { sessionOnly: true })?.accountId || '';
  const accounts = normalizeVestAccountsAndPositions(
    accountsRes.data,
    positions,
    { ...settings?.copier, strictMasterLock: true },
    {
      livePricesBySymbol: livePrices,
      activeAccountId,
      balancesResp: balancesRes?.ok ? balancesRes.data : null,
    },
  );
  return { accounts, livePrices };
}

/**
 * Pure dispatcher for the 7 MCP tools (unit-testable in Node via injected deps).
 */
export async function handleMcpToolCall(name, args = {}, deps = {}) {
  const {
    getSettings,
    saveSettings,
    liveAdapter = null,
    getHasSession = () => false,
    getAccountLock = () => null,
    getCopyMonitor = () => null,
  } = deps;

  const settings = typeof getSettings === 'function' ? getSettings() : null;
  if (!isConsentValid(settings)) {
    return { ok: false, error: 'consent_required' };
  }
  const mcpCfg = sanitizeMcpSettings(settings?.mcp);
  if (!mcpCfg.enabled || settings?.features?.mcpBridge !== true) {
    return { ok: false, error: 'mcp_bridge_disabled' };
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return { ok: false, error: 'invalid_arguments' };
  const safeArgs = args;
  for (const key of ['accountId', 'positionId', 'symbol', 'masterAccountId']) {
    if (key in args && (typeof args[key] !== 'string' || !args[key].trim())) return { ok: false, error: 'invalid_arguments' };
  }

  // Re-read the gates after every asynchronous lookup and before each leg.
  function writeError(accountId, requireTarget = false) {
    const current = getSettings();
    if (!isConsentValid(current)) return 'consent_required';
    const cfg = sanitizeMcpSettings(current.mcp);
    if (!cfg.enabled || !current.features?.mcpBridge || cfg.token !== mcpCfg.token) return 'mcp_bridge_disabled';
    if (!cfg.allowTrade) return 'trade_disabled';
    if (!isCopierLive(current) && !isAutoBeLive(current)) return 'dry_run';
    if (current.copier?.killSwitch) return 'kill_switch_active';
    const lock = getAccountLock?.()?.getState?.();
    if (lock?.locked && (lock.mismatch || (requireTarget && !accountId) || (accountId && String(lock.lockedAccountId) !== accountId))) {
      return 'account_lock_mismatch';
    }
    return null;
  }

  if (['vest_set_copier_followers', 'vest_open_order', 'vest_close_position', 'vest_flatten_all'].includes(name)) {
    const error = writeError(safeArgs.accountId?.trim());
    if (error) return { ok: false, error };
    if (args.orderType !== undefined && !['market', 'limit'].includes(args.orderType)) return { ok: false, error: 'invalid_order_type' };
    if (args.orderType === 'limit' && !(Number.isFinite(args.price) && args.price > 0)) return { ok: false, error: 'invalid_limit_price' };
  }

  if (name === 'vest_get_copier_config') {
    const copier = sanitizeCopier(settings?.copier);
    return {
      ok: true,
      data: {
        executionMode: settings?.executionMode || 'dry_run',
        copier,
        mcp: {
          allowTrade: mcpCfg.allowTrade,
          maxOrderNotionalUsd: mcpCfg.maxOrderNotionalUsd,
        },
      },
    };
  }

  if (name === 'vest_set_copier_followers') {
    if (typeof saveSettings !== 'function') {
      return { ok: false, error: 'save_settings_unavailable' };
    }
    const curCopier = sanitizeCopier(settings?.copier);
    let nextMaster = curCopier.masterAccountId;
    if (typeof safeArgs.masterAccountId === 'string' && safeArgs.masterAccountId.trim()) {
      nextMaster = safeArgs.masterAccountId.trim().slice(0, 64);
    }
    const nextKillSwitch =
      typeof safeArgs.killSwitch === 'boolean' ? safeArgs.killSwitch : curCopier.killSwitch;

    let nextFollowers = curCopier.followers.map((f, i) => sanitizeFollower(f, i));
    if (Array.isArray(safeArgs.followers)) {
      if (safeArgs.replace === true) {
        nextFollowers = safeArgs.followers.slice(0, MAX_FOLLOWERS).map((f, i) => sanitizeFollower(f, i));
      } else {
        const byId = new Map(nextFollowers.map((f) => [String(f.accountId), { ...f }]));
        for (const patchItem of safeArgs.followers) {
          if (!patchItem || typeof patchItem !== 'object') continue;
          const accId = typeof patchItem.accountId === 'string' ? patchItem.accountId.trim() : '';
          if (!accId) continue;
          const prev = byId.get(accId);
          if (prev) {
            byId.set(accId, sanitizeFollower({ ...prev, ...patchItem, accountId: accId }));
          } else if (byId.size < MAX_FOLLOWERS) {
            byId.set(accId, sanitizeFollower({ ...patchItem, accountId: accId }, byId.size));
          }
        }
        nextFollowers = [...byId.values()];
      }
    }

    const explicitMaster = typeof safeArgs.masterAccountId === 'string' && safeArgs.masterAccountId.trim().length > 0;
    const nextCopier = sanitizeCopier({
      ...curCopier,
      masterAccountId: nextMaster,
      killSwitch: nextKillSwitch,
      followers: nextFollowers,
    });
    await saveSettings({
      copier: {
        ...(explicitMaster ? { masterAccountId: nextMaster, _explicitMasterChange: true } : {}),
        ...(typeof safeArgs.killSwitch === 'boolean' ? { killSwitch: nextKillSwitch } : {}),
        ...(Array.isArray(safeArgs.followers) ? { followers: nextCopier.followers } : {}),
      },
    });
    return { ok: true, data: { copier: nextCopier } };
  }

  if (name === 'vest_list_accounts') {
    try {
      const { accounts } = await fetchSnapshot(liveAdapter, settings);
      return {
        ok: true,
        data: {
          hasSession: getHasSession() === true || accounts.length > 0,
          count: accounts.length,
          accounts: accounts.map((a) => ({
            accountId: a.accountId,
            name: a.name,
            role: a.role,
            initialCapital: a.initialCapital,
            balanceUsd: a.balanceUsd,
            equityUsd: a.equityUsd,
            realizedPnlUsd: a.realizedPnlUsd,
            unrealizedPnlUsd: a.unrealizedPnlUsd,
            paused: a.paused,
            openPositionCount: Array.isArray(a.openPositions) ? a.openPositions.length : 0,
          })),
        },
      };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }

  if (name === 'vest_get_positions') {
    try {
      const { accounts } = await fetchSnapshot(liveAdapter, settings);
      const filterAcct =
        typeof safeArgs.accountId === 'string' && safeArgs.accountId.trim() ? safeArgs.accountId.trim() : null;
      const filtered = filterAcct ? accounts.filter((a) => a.accountId === filterAcct) : accounts;
      const positions = [];
      let totalUnrealizedPnlUsd = 0;
      for (const acc of filtered) {
        for (const p of acc.openPositions || []) {
          const upnl = Number.isFinite(p.unrealizedPnlUsd) ? p.unrealizedPnlUsd : 0;
          totalUnrealizedPnlUsd += upnl;
          positions.push({
            accountId: acc.accountId,
            accountName: acc.name,
            role: acc.role,
            positionId: p.positionId,
            symbol: p.symbol,
            side: p.side,
            qty: p.qty,
            entryPrice: Number.isFinite(p.entryPrice) ? p.entryPrice : null,
            markPrice: Number.isFinite(p.markPrice) ? p.markPrice : null,
            stopPrice: Number.isFinite(p.stopPrice) ? p.stopPrice : null,
            unrealizedPnlUsd: Number(upnl.toFixed(6)),
          });
        }
      }
      return {
        ok: true,
        data: {
          count: positions.length,
          totalUnrealizedPnlUsd: Number(totalUnrealizedPnlUsd.toFixed(6)),
          positions,
        },
      };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }

  if (name === 'vest_open_order') {
    const symbol = typeof safeArgs.symbol === 'string' ? normalizeWatchlistSymbol(safeArgs.symbol) : '';
    const side = normalizeSide(safeArgs.side);
    const qty = safeArgs.qty;
    const orderType = safeArgs.orderType ?? 'market';
    const price = orderType === 'limit' ? safeArgs.price : undefined;
    const leverage = toNum(safeArgs.leverage);
    const accountId = safeArgs.accountId?.trim() || getAccountLock?.()?.getState?.()?.lockedAccountId;
    if (!symbol) return { ok: false, error: 'invalid_symbol' };
    if (!side) return { ok: false, error: 'invalid_side' };
    if (!Number.isFinite(qty) || qty <= 0) return { ok: false, error: 'invalid_qty' };

    // Caller-supplied notional or reference prices must never lower the cap check.
    let refPrice = price;
    if (orderType === 'market') {
      try {
        const ticker = await liveAdapter?.fetchTicker24hr?.();
        refPrice = extractTickerPrices(ticker?.ok ? ticker.data : null)[symbol];
      } catch {
        return { ok: false, error: 'price_unavailable' };
      }
    }
    if (!(refPrice > 0)) return { ok: false, error: 'price_unavailable' };
    const error = writeError(accountId, true);
    if (error) return { ok: false, error };
    const notionalUsd = Math.max(qty * refPrice, safeArgs.notionalUsd ?? 0);
    const gate = validateMcpOrderRisk({
      notionalUsd,
      allowTrade: true,
      maxOrderNotionalUsd: sanitizeMcpSettings(getSettings().mcp).maxOrderNotionalUsd,
    });
    if (!gate.allowed) return { ok: false, error: gate.reason };
    if (!liveAdapter?.placeOrder) return { ok: false, error: 'live_adapter_unavailable' };

    try {
      const res = await liveAdapter.placeOrder({
        accountId,
        symbol,
        side,
        qty,
        orderType,
        price: Number.isFinite(price) && price > 0 ? price : undefined,
        leverage: Number.isFinite(leverage) && leverage > 0 ? leverage : undefined,
        timeInForce: typeof safeArgs.timeInForce === 'string' ? safeArgs.timeInForce : undefined,
        action: 'open',
      });
      getCopyMonitor?.()?.refreshNow?.();
      if (!res?.ok) return { ok: false, error: res?.error || `HTTP ${res?.status || 0}`, data: res?.data ?? null };
      return { ok: true, data: { notionalUsd: Number(notionalUsd.toFixed(4)), result: res.data ?? null } };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }

  if (name === 'vest_close_position') {
    if (!liveAdapter?.placeOrder) {
      return { ok: false, error: 'live_adapter_unavailable' };
    }
    const symbol = typeof safeArgs.symbol === 'string' ? normalizeWatchlistSymbol(safeArgs.symbol) : '';
    if (!symbol && !safeArgs.positionId) return { ok: false, error: 'position_required' };
    try {
      const { accounts } = await fetchSnapshot(liveAdapter, settings);
      const matches = accounts.flatMap((acc) => {
        if (safeArgs.accountId && acc.accountId !== safeArgs.accountId.trim()) return [];
        return acc.openPositions.filter((pos) => pos.positionId && pos.symbol &&
          (!symbol || normalizeWatchlistSymbol(pos.symbol) === symbol) &&
          (!safeArgs.positionId || String(pos.positionId) === safeArgs.positionId.trim()))
          .map((pos) => ({ accountId: acc.accountId, positionId: pos.positionId, resolvedSymbol: pos.symbol }));
      });
      if (matches.length !== 1) return { ok: false, error: matches.length ? 'ambiguous_position' : 'position_not_found' };
      const { accountId, positionId, resolvedSymbol } = matches[0];
      const error = writeError(accountId);
      if (error) return { ok: false, error };
      const res = await liveAdapter.placeOrder({
        accountId,
        symbol: resolvedSymbol,
        positionId,
        orderType: safeArgs.orderType ?? 'market',
        price: safeArgs.orderType === 'limit' ? safeArgs.price : undefined,
        action: 'close',
      });
      getCopyMonitor?.()?.refreshNow?.();
      if (!res?.ok) return { ok: false, error: res?.error || `HTTP ${res?.status || 0}`, data: res?.data ?? null };
      return { ok: true, data: { accountId: accountId || null, symbol: resolvedSymbol, positionId, result: res.data ?? null } };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }

  if (name === 'vest_flatten_all') {
    if (!liveAdapter?.placeOrder) {
      return { ok: false, error: 'live_adapter_unavailable' };
    }
    const filterAcct =
      typeof safeArgs.accountId === 'string' && safeArgs.accountId.trim() ? safeArgs.accountId.trim() : null;
    const filterSym =
      typeof safeArgs.symbol === 'string' && safeArgs.symbol.trim() ? normalizeWatchlistSymbol(safeArgs.symbol) : null;

    try {
      const { accounts } = await fetchSnapshot(liveAdapter, settings);
      const targets = [];
      for (const acc of accounts) {
        if (filterAcct && acc.accountId !== filterAcct) continue;
        for (const p of acc.openPositions || []) {
          if (filterSym && p.symbol !== filterSym) continue;
          if (!p.positionId || !p.symbol) continue;
          targets.push({ accountId: acc.accountId, symbol: p.symbol, positionId: p.positionId });
        }
      }
      for (const item of targets) {
        const error = writeError(item.accountId);
        if (error) return { ok: false, error };
      }
      const results = [];
      for (const item of targets) {
        const error = writeError(item.accountId);
        if (error) return { ok: false, error, data: { results } };
        try {
          const res = await liveAdapter.placeOrder({
            accountId: item.accountId,
            symbol: item.symbol,
            positionId: item.positionId,
            orderType: 'market',
            action: 'close',
          });
          results.push({ ...item, ok: res?.ok === true, error: res?.ok ? null : res?.error || `HTTP ${res?.status || 0}` });
        } catch (err) {
          results.push({ ...item, ok: false, error: String(err?.message || err) });
        }
      }
      getCopyMonitor?.()?.refreshNow?.();
      return {
        ok: results.every((r) => r.ok),
        data: {
          attempted: results.length,
          closed: results.filter((r) => r.ok).length,
          failed: results.filter((r) => !r.ok).length,
          results,
        },
      };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }

  return { ok: false, error: `unknown_tool:${String(name)}` };
}

/**
 * Create the local-only WebSocket MCP bridge client inside the Vest content script.
 */
export function createMcpBridge({
  getSettings,
  saveSettings,
  liveAdapter = null,
  getHasSession = () => false,
  getAccountLock = () => null,
  getCopyMonitor = () => null,
  WebSocketImpl = undefined,
  setTimeoutFn = (...args) => globalThis.setTimeout(...args),
  clearTimeoutFn = (id) => globalThis.clearTimeout(id),
  onStatusChange = () => {},
  onError = (err) => recordError('mcp-bridge', err),
} = {}) {
  let ws = null;
  let activeUrl = null;
  let status = 'disconnected'; // 'disconnected' | 'connecting' | 'connected'
  let shouldRun = false;
  let reconnectTimer = null;
  let backoffMs = MCP_BACKOFF_INITIAL_MS;

  function setStatus(next) {
    if (status === next) return;
    status = next;
    try {
      onStatusChange(status);
    } catch {
      /* ignore listener errors */
    }
  }

  function clearReconnect() {
    if (reconnectTimer !== null) {
      clearTimeoutFn(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function closeSocket() {
    const sock = ws;
    ws = null;
    activeUrl = null;
    if (sock) {
      try {
        sock.onopen = null;
        sock.onmessage = null;
        sock.onerror = null;
        sock.onclose = null;
        sock.close?.();
      } catch {
        /* ignore close errors */
      }
    }
  }

  function scheduleReconnect() {
    if (!shouldRun || reconnectTimer !== null) return;
    const wait = backoffMs;
    backoffMs = Math.min(MCP_BACKOFF_MAX_MS, backoffMs * 2);
    reconnectTimer = setTimeoutFn(() => {
      reconnectTimer = null;
      if (shouldRun) connectNow();
    }, wait);
  }

  function resolveTargetUrl() {
    const s = typeof getSettings === 'function' ? getSettings() : null;
    if (!isConsentValid(s)) return null;
    const mcpCfg = sanitizeMcpSettings(s?.mcp);
    if (!mcpCfg.enabled || s?.features?.mcpBridge !== true || !mcpCfg.token) return null;
    return buildMcpWsUrl({ port: mcpCfg.port, token: mcpCfg.token });
  }

  function connectNow() {
    clearReconnect();
    const url = resolveTargetUrl();
    if (!url || !isStrictLoopbackWsUrl(url)) {
      shouldRun = false;
      closeSocket();
      setStatus('disconnected');
      return;
    }
    const WsCtor = WebSocketImpl || globalThis.WebSocket;
    if (typeof WsCtor !== 'function') {
      setStatus('disconnected');
      return;
    }
    if (ws && activeUrl === url && (status === 'connecting' || status === 'connected')) {
      return;
    }
    closeSocket();
    activeUrl = url;
    setStatus('connecting');
    try {
      // Keep secrets out of browser connection errors and console URL logs.
      const endpoint = new URL(url);
      const token = endpoint.searchParams.get('token');
      endpoint.search = '';
      const sock = new WsCtor(endpoint.href, ['vpt', 'vpt-token.' + token]);
      ws = sock;
      sock.onopen = () => {
        if (ws !== sock) return;
        backoffMs = MCP_BACKOFF_INITIAL_MS;
        setStatus('connected');
      };
      sock.onmessage = async (event) => {
        if (ws !== sock) return;
        let msg = null;
        try {
          msg = JSON.parse(String(event?.data ?? ''));
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'ping') {
          try {
            sock.send?.(JSON.stringify({ type: 'pong', ts: Date.now() }));
          } catch {
            /* ignore */
          }
          return;
        }
        if (msg.type === 'tool_call' && msg.id && typeof msg.name === 'string') {
          const result = await handleMcpToolCall(msg.name, msg.arguments, {
            getSettings: () => ws === sock && shouldRun ? getSettings() : null,
            saveSettings,
            liveAdapter,
            getHasSession,
            getAccountLock,
            getCopyMonitor,
          }).catch(() => ({ ok: false, error: 'tool_call_failed' }));
          if (ws === sock) {
            try {
              sock.send?.(
                JSON.stringify({
                  type: 'tool_result',
                  id: msg.id,
                  ok: result.ok === true,
                  data: result.data ?? null,
                  error: result.error ?? null,
                }),
              );
            } catch {
              /* ignore */
            }
          }
        }
      };
      sock.onerror = () => {
        // Error is followed by onclose; avoid noisy logs when local MCP server is simply not running yet.
      };
      sock.onclose = (event) => {
        if (ws !== sock) return;
        if (event?.code === 1013) backoffMs = MCP_BACKOFF_MAX_MS;
        ws = null;
        activeUrl = null;
        setStatus('disconnected');
        if (shouldRun) scheduleReconnect();
      };
    } catch (err) {
      ws = null;
      activeUrl = null;
      setStatus('disconnected');
      void onError(err);
      if (shouldRun) scheduleReconnect();
    }
  }

  return {
    sync() {
      const url = resolveTargetUrl();
      if (!url) {
        shouldRun = false;
        clearReconnect();
        closeSocket();
        setStatus('disconnected');
        return;
      }
      shouldRun = true;
      if ((activeUrl && activeUrl !== url) || (!ws && reconnectTimer === null)) {
        backoffMs = MCP_BACKOFF_INITIAL_MS;
        connectNow();
      }
    },
    stop() {
      shouldRun = false;
      clearReconnect();
      closeSocket();
      setStatus('disconnected');
    },
    getStatus() {
      return status;
    },
  };
}
