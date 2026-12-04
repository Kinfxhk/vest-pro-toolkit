// Passive in-page Vest v3 session bridge (MAIN world).
// Injected ONLY after explicit user consent via web_accessible_resources.
//
// SECURITY INVARIANTS:
// - Captures Authorization: Bearer tokens ONLY for https://api-gateway.hz.vestmarkets.com
// - Stores primary and per-account tokens STRICTLY in private closure RAM (never on window,
//   never in storage, never logged, never included in CustomEvent payloads).
// - Only calls allow-listed Vest v3 endpoints on https://api-gateway.hz.vestmarkets.com
(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!root || root.dataset.vptBridgeReady === '1') return;
  root.dataset.vptBridgeReady = '1';

  const GATEWAY_ORIGIN = 'https://api-gateway.hz.vestmarkets.com';
  const ACCOUNT_TOKEN_TTL_MS = 4 * 60 * 1000; // 4 minutes RAM-only TTL

  // Strictly private closure memory — never exposed on window or persisted.
  let primaryBearerToken = null;
  const accountTokenCache = new Map(); // accountId -> { token: string, expiresAt: number }

  const MASTER_ORDER_ROUTES = Object.freeze({
    '/v3/positions/open': 'open',
    '/v3/positions/append': 'append',
    '/v3/positions/reduce': 'reduce',
    '/v3/positions/close': 'close',
    '/v3/positions/cancel-order': 'cancel-order',
  });

  const SENSITIVE_KEYS = /^(?:authorization|token|access_?token|account_?token|refresh_?token|jwt|cookie|set-cookie|secret|api_?key)$/i;

  function parseGatewayUrl(raw) {
    try {
      const urlStr = typeof raw === 'string' ? raw : raw instanceof URL ? raw.href : raw && typeof raw.url === 'string' ? raw.url : '';
      if (!urlStr) return null;
      const u = new URL(urlStr, window.location.origin);
      if (u.origin !== GATEWAY_ORIGIN) return null;
      return u;
    } catch {
      return null;
    }
  }

  function sanitizePayload(val, depth = 0, { maxDepth = 5, maxArray = 50, maxStr = 2000 } = {}) {
    if (val === null || val === undefined || depth > maxDepth) return null;
    if (typeof val === 'string') {
      if (/^\s*Bearer\s+/i.test(val)) return '[REDACTED]';
      return val.length > maxStr ? val.slice(0, maxStr) : val;
    }
    if (typeof val === 'number' || typeof val === 'boolean') return val;
    if (Array.isArray(val)) return val.slice(0, maxArray).map((item) => sanitizePayload(item, depth + 1, { maxDepth, maxArray, maxStr }));
    if (typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (SENSITIVE_KEYS.test(k)) continue;
        out[k] = sanitizePayload(v, depth + 1, { maxDepth, maxArray, maxStr });
      }
      return out;
    }
    return null;
  }

  function parseJsonSafe(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return null;
      try {
        return JSON.parse(trimmed);
      } catch {
        return null;
      }
    }
    if (typeof raw === 'object') return raw;
    return null;
  }

  function extractBearerFromHeaders(headers) {
    if (!headers) return null;
    try {
      if (typeof Headers !== 'undefined' && headers instanceof Headers) {
        const val = headers.get('authorization') || headers.get('Authorization');
        return typeof val === 'string' && /^\s*Bearer\s+\S+/i.test(val) ? val.trim() : null;
      }
      if (Array.isArray(headers)) {
        for (const pair of headers) {
          if (Array.isArray(pair) && typeof pair[0] === 'string' && pair[0].toLowerCase() === 'authorization') {
            const val = String(pair[1] || '').trim();
            if (/^Bearer\s+\S+/i.test(val)) return val;
          }
        }
        return null;
      }
      if (typeof headers === 'object') {
        for (const [k, v] of Object.entries(headers)) {
          if (k.toLowerCase() === 'authorization' && typeof v === 'string' && /^\s*Bearer\s+\S+/i.test(v)) {
            return v.trim();
          }
        }
      }
    } catch {
      /* ignore malformed headers */
    }
    return null;
  }

  function isKnownAccountToken(bearer) {
    const now = Date.now();
    for (const [accId, entry] of accountTokenCache.entries()) {
      if (entry.expiresAt <= now) {
        accountTokenCache.delete(accId);
        continue;
      }
      if (entry.token === bearer) return true;
    }
    return false;
  }

  function captureBearer(bearer, pathname) {
    if (!bearer || typeof bearer !== 'string' || !/^Bearer\s+\S+/i.test(bearer)) return;
    const isPrimaryRoute =
      pathname === '/v3/auth/account-token' ||
      pathname.startsWith('/v3/capital/') ||
      pathname.startsWith('/v3/user-state/') ||
      pathname.startsWith('/v3/auth/');

    if (isPrimaryRoute || !primaryBearerToken || !isKnownAccountToken(bearer)) {
      const wasEmpty = !primaryBearerToken;
      primaryBearerToken = bearer;
      if (wasEmpty) {
        window.dispatchEvent(new CustomEvent('vpt:session-state', { detail: { hasSession: true } }));
      }
    }
  }

  function normalizeBearer(token) {
    if (typeof token !== 'string') return null;
    const trimmed = token.trim();
    if (!trimmed) return null;
    return /^Bearer\s+/i.test(trimmed) ? trimmed : `Bearer ${trimmed}`;
  }

  function extractTokenFromAuthResponse(data) {
    if (!data) return null;
    if (typeof data === 'string') return normalizeBearer(data);
    if (typeof data === 'object') {
      const candidate =
        data.token ||
        data.accessToken ||
        data.accountToken ||
        data.jwt ||
        data.data?.token ||
        data.data?.accessToken ||
        data.data?.jwt;
      return normalizeBearer(candidate);
    }
    return null;
  }

  function emitMasterOrder({ action, pathname, requestBody, responseBody }) {
    window.dispatchEvent(
      new CustomEvent('vpt:master-order', {
        detail: {
          action,
          url: pathname,
          requestBody: sanitizePayload(requestBody),
          responseBody: sanitizePayload(responseBody),
          ts: Date.now(),
        },
      }),
    );
  }

  function scrubErrorMessage(msg) {
    return String(msg || 'Unknown error')
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED]')
      .slice(0, 200);
  }

  // ---- 1. Passive fetch wrapper (strictly scoped to api-gateway.hz.vestmarkets.com) ----
  const origFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
  if (origFetch) {
    window.fetch = function vptPatchedFetch(input, init) {
      const parsed = parseGatewayUrl(input);
      if (!parsed) return origFetch(input, init);

      const method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
      const bearer =
        extractBearerFromHeaders(init && init.headers) ||
        extractBearerFromHeaders(input && typeof input === 'object' ? input.headers : null);
      if (bearer) captureBearer(bearer, parsed.pathname);

      const action = method === 'POST' ? MASTER_ORDER_ROUTES[parsed.pathname] || null : null;
      const reqBody = action || parsed.pathname === '/v3/auth/account-token' ? parseJsonSafe(init && init.body) : null;

      const promise = origFetch(input, init);
      if (action || parsed.pathname === '/v3/auth/account-token') {
        promise
          .then((res) => {
            if (!res || typeof res.clone !== 'function') return;
            res
              .clone()
              .json()
              .then((respJson) => {
                if (parsed.pathname === '/v3/auth/account-token' && reqBody && reqBody.accountId) {
                  const acctTok = extractTokenFromAuthResponse(respJson);
                  if (acctTok) {
                    accountTokenCache.set(String(reqBody.accountId), {
                      token: acctTok,
                      expiresAt: Date.now() + ACCOUNT_TOKEN_TTL_MS,
                    });
                  }
                  return;
                }
                if (action && res.ok) {
                  emitMasterOrder({ action, pathname: parsed.pathname, requestBody: reqBody, responseBody: respJson });
                }
              })
              .catch(() => {
                if (action && res.ok) {
                  emitMasterOrder({ action, pathname: parsed.pathname, requestBody: reqBody, responseBody: null });
                }
              });
          })
          .catch(() => {});
      }
      return promise;
    };
  }

  // ---- 2. Passive XHR wrapper (strictly scoped to api-gateway.hz.vestmarkets.com) ----
  if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
    const xhrMeta = new WeakMap();
    const origOpen = XMLHttpRequest.prototype.open;
    const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
    const origSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function vptPatchedXhrOpen(method, url) {
      const parsed = parseGatewayUrl(url);
      if (parsed) {
        xhrMeta.set(this, { method: String(method || 'GET').toUpperCase(), pathname: parsed.pathname });
      } else {
        xhrMeta.delete(this);
      }
      return origOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.setRequestHeader = function vptPatchedXhrSetHeader(name, value) {
      const meta = xhrMeta.get(this);
      if (meta && typeof name === 'string' && name.toLowerCase() === 'authorization' && typeof value === 'string') {
        const bearer = /^\s*Bearer\s+\S+/i.test(value) ? value.trim() : null;
        if (bearer) captureBearer(bearer, meta.pathname);
      }
      return origSetHeader.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function vptPatchedXhrSend(body) {
      const meta = xhrMeta.get(this);
      if (meta && meta.method === 'POST') {
        const action = MASTER_ORDER_ROUTES[meta.pathname] || null;
        if (action || meta.pathname === '/v3/auth/account-token') {
          const reqBody = parseJsonSafe(body);
          this.addEventListener(
            'load',
            () => {
              if (this.status < 200 || this.status >= 300) return;
              const respJson = parseJsonSafe(this.responseType === '' || this.responseType === 'text' ? this.responseText : this.response);
              if (meta.pathname === '/v3/auth/account-token' && reqBody && reqBody.accountId) {
                const acctTok = extractTokenFromAuthResponse(respJson);
                if (acctTok) {
                  accountTokenCache.set(String(reqBody.accountId), {
                    token: acctTok,
                    expiresAt: Date.now() + ACCOUNT_TOKEN_TTL_MS,
                  });
                }
                return;
              }
              if (action) {
                emitMasterOrder({ action, pathname: meta.pathname, requestBody: reqBody, responseBody: respJson });
              }
            },
            { once: true },
          );
        }
      }
      return origSend.apply(this, arguments);
    };
  }

  // ---- 3. Authenticated Vest v3 request executor (RAM-only token + 4-min per-account JWT cache) ----
  async function getAccountToken(accountId, { forceRefresh = false } = {}) {
    if (!primaryBearerToken) throw new Error('NO_VEST_SESSION');
    if (!accountId) return primaryBearerToken;
    const key = String(accountId);
    const cached = accountTokenCache.get(key);
    if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
      return cached.token;
    }
    if (!origFetch) throw new Error('FETCH_UNAVAILABLE');
    const res = await origFetch(`${GATEWAY_ORIGIN}/v3/auth/account-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: primaryBearerToken,
      },
      body: JSON.stringify({ accountId: key }),
    });
    const text = await res.text();
    const json = parseJsonSafe(text);
    if (!res.ok) {
      throw new Error(`ACCOUNT_TOKEN_HTTP_${res.status}`);
    }
    const bearer = extractTokenFromAuthResponse(json);
    if (!bearer) throw new Error('ACCOUNT_TOKEN_MISSING');
    accountTokenCache.set(key, { token: bearer, expiresAt: Date.now() + ACCOUNT_TOKEN_TTL_MS });
    return bearer;
  }

  // Strict allowlist of Vest v3 operations
  function resolveEndpoint(op, payload) {
    const p = payload && typeof payload === 'object' ? payload : {};
    switch (op) {
      case 'get-active-accounts':
        return { method: 'GET', path: '/v3/capital/accounts/active', useAccountToken: false };
      case 'get-opened-positions':
        return { method: 'GET', path: '/v3/positions/opened', useAccountToken: !!p.accountId };
      case 'get-opened-orders':
        return { method: 'GET', path: '/v3/positions/opened-orders', useAccountToken: !!p.accountId };
      case 'positions-open':
        return { method: 'POST', path: '/v3/positions/open', useAccountToken: !!p.accountId };
      case 'positions-append':
        return { method: 'POST', path: '/v3/positions/append', useAccountToken: !!p.accountId };
      case 'positions-reduce':
        return { method: 'POST', path: '/v3/positions/reduce', useAccountToken: !!p.accountId };
      case 'positions-close':
        return { method: 'POST', path: '/v3/positions/close', useAccountToken: !!p.accountId };
      case 'positions-cancel-order':
        return { method: 'POST', path: '/v3/positions/cancel-order', useAccountToken: !!p.accountId };
      case 'stop-loss-create':
        return { method: 'POST', path: '/v3/positions/stop-loss', useAccountToken: !!p.accountId };
      case 'stop-loss-update':
        return { method: 'PUT', path: '/v3/positions/stop-loss', useAccountToken: !!p.accountId };
      case 'favorites-patch': {
        if (!p.accountId) return null;
        return {
          method: 'PATCH',
          path: `/v3/user-state/accounts/${encodeURIComponent(String(p.accountId))}/favorites`,
          useAccountToken: false,
        };
      }
      case 'chart-state-get': {
        const sym = typeof p.symbol === 'string' ? p.symbol.trim().toUpperCase() : '';
        if (!sym || !/^[A-Z0-9._-]{1,32}$/.test(sym)) return null;
        return {
          method: 'GET',
          path: `/v3/user-state/charts/${encodeURIComponent(sym)}`,
          useAccountToken: false,
          isChartState: true,
        };
      }
      case 'chart-state-put': {
        const sym = typeof p.symbol === 'string' ? p.symbol.trim().toUpperCase() : '';
        if (!sym || !/^[A-Z0-9._-]{1,32}$/.test(sym)) return null;
        return {
          method: 'PUT',
          path: `/v3/user-state/charts/${encodeURIComponent(sym)}`,
          useAccountToken: false,
          isChartState: true,
        };
      }
      default:
        return null;
    }
  }

  function reply(reqId, result) {
    window.dispatchEvent(
      new CustomEvent('vpt:api-response', {
        detail: { reqId, ...result },
      }),
    );
  }

  async function executeApiRequest(reqId, op, payload) {
    if (op === 'session-status') {
      reply(reqId, { ok: true, status: 200, data: { hasSession: !!primaryBearerToken }, error: null });
      return;
    }
    const spec = resolveEndpoint(op, payload);
    if (!spec) {
      reply(reqId, { ok: false, status: 400, data: null, error: 'UNSUPPORTED_OP' });
      return;
    }
    if (!primaryBearerToken) {
      reply(reqId, { ok: false, status: 401, data: null, error: 'NO_VEST_SESSION' });
      return;
    }
    if (!origFetch) {
      reply(reqId, { ok: false, status: 500, data: null, error: 'FETCH_UNAVAILABLE' });
      return;
    }

    const accountId = payload && payload.accountId ? String(payload.accountId) : null;
    const bodyObj = payload && payload.body !== undefined ? payload.body : null;

    const doRequest = async (forceRefresh) => {
      const authHeader = spec.useAccountToken && accountId ? await getAccountToken(accountId, { forceRefresh }) : primaryBearerToken;
      const headers = { Authorization: authHeader };
      const init = { method: spec.method, headers };
      if (bodyObj !== null && spec.method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(bodyObj);
      }
      return origFetch(`${GATEWAY_ORIGIN}${spec.path}`, init);
    };

    try {
      let res = await doRequest(false);
      // Retry once if cached short-lived account JWT just expired
      if (res.status === 401 && spec.useAccountToken && accountId) {
        accountTokenCache.delete(accountId);
        res = await doRequest(true);
      }
      const rawText = await res.text();
      const parsed = parseJsonSafe(rawText);
      const sanitizeOpts = spec.isChartState ? { maxDepth: 12, maxArray: 500, maxStr: 32000 } : undefined;
      const data = parsed !== null ? sanitizePayload(parsed, 0, sanitizeOpts) : rawText ? { raw: scrubErrorMessage(rawText) } : null;
      if (!res.ok) {
        const errMsg = (parsed && (parsed.message || parsed.error)) || `HTTP_${res.status}`;
        reply(reqId, { ok: false, status: res.status, data, error: scrubErrorMessage(errMsg) });
        return;
      }
      reply(reqId, { ok: true, status: res.status, data, error: null });
    } catch (err) {
      reply(reqId, { ok: false, status: 0, data: null, error: scrubErrorMessage(err && err.message ? err.message : err) });
    }
  }

  window.addEventListener('vpt:api-request', (event) => {
    const detail = event && event.detail;
    if (!detail || !detail.reqId || !detail.op) return;
    void executeApiRequest(String(detail.reqId), String(detail.op), detail.payload || {});
  });
})();
