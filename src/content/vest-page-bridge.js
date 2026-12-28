// Passive in-page Vest v3 session bridge (MAIN world).
// Injected ONLY after explicit user consent via web_accessible_resources.
//
// SECURITY INVARIANTS:
// - Captures Authorization: Bearer tokens ONLY for https://api-gateway.hz.vestmarkets.com
// - Stores primary and per-account tokens STRICTLY in private closure RAM (never on window,
//   never persisted, never logged, never included in CustomEvent payloads).
// - Isolates primary session token from sub-account JWTs (never overwrites primary from trading routes).
// - Authenticates every inbound command event via a one-time 128-bit random nonce & JSON-string event bus
//   (Firefox XrayWrapper safe) and supports complete unhook/teardown on extension context invalidation.
// - Only calls allow-listed Vest v3 endpoints on https://api-gateway.hz.vestmarkets.com
(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!root || root.dataset.vptBridgeReady === '1') return;

  // Read one-time random nonce from injected <script data-vpt-nonce="..."> and immediately strip it from the DOM.
  const currentScriptEl = document.currentScript;
  let activeNonce =
    currentScriptEl && currentScriptEl.dataset && typeof currentScriptEl.dataset.vptNonce === 'string'
      ? currentScriptEl.dataset.vptNonce.trim()
      : '';
  if (currentScriptEl) {
    try {
      if (currentScriptEl.dataset) delete currentScriptEl.dataset.vptNonce;
      currentScriptEl.removeAttribute('data-vpt-nonce');
    } catch {
      /* ignore */
    }
  }

  if (!activeNonce) return;
  root.dataset.vptBridgeReady = '1';

  const GATEWAY_ORIGIN = 'https://api-gateway.hz.vestmarkets.com';
  const ACCOUNT_TOKEN_TTL_MS = 4 * 60 * 1000; // 4 minutes RAM-only TTL
  const MAX_CHART_SNAPSHOT_BYTES = 120 * 1024; // 120 KB refuse-not-truncate ceiling
  const FETCH_TIMEOUT_MS = 18000; // Prevent hung origFetch on Wi-Fi blip or OS sleep
  const SILENT_REFRESH_TIMEOUT_MS = 10000; // Bounded timeout for proactive /v3/auth/refresh
  const SILENT_REFRESH_COOLDOWN_MS = 10000; // Cooldown so silent refresh never spams

  // Strictly private closure memory — never exposed on window or persisted.
  let tornDown = false;
  let primaryBearerToken = null;
  let lastObservedSubAccountId = null;
  let silentRefreshInFlight = null;
  let lastSilentRefreshAttemptAt = 0;
  const accountTokenCache = new Map(); // accountId -> { token: string, expiresAt: number }
  const activeRequests = new Set();
  const accountTokenInflight = new Map(); // accountId -> Promise<string>
  let externalAuthRefreshWait = null;
  let primaryProbeInFlight = null;

  let accountLockState = {
    enabled: false,
    lockedAccountId: null,
    currentAccountId: null,
    blockOnMismatch: false,
  };

  const MASTER_ORDER_ROUTES = Object.freeze({
    '/v3/positions/open': 'open',
    '/v3/positions/append': 'append',
    '/v3/positions/reduce': 'reduce',
    '/v3/positions/close': 'close',
    '/v3/positions/cancel-order': 'cancel-order',
  });

  const SENSITIVE_KEYS = /^(?:authorization|token|access_?token|account_?token|refresh_?token|jwt|cookie|set-cookie|secret|api_?key)$/i;

  function utf8ByteLength(str) {
    if (typeof str !== 'string') return 0;
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    return str.length * 2;
  }

  // ---- JSON-string CustomEvent helpers (Firefox XrayWrapper safe) & Nonce authentication ----
  // Outbound events NEVER include `nonce` — nonce is strictly for INBOUND command authentication only.
  function dispatchBridgeEvent(eventName, payload) {
    if (tornDown) return;
    try {
      const clean = payload && typeof payload === 'object' ? { ...payload } : {};
      delete clean.nonce;
      const serialized = JSON.stringify(clean);
      window.dispatchEvent(new CustomEvent(eventName, { detail: serialized }));
    } catch {
      /* ignore serialization errors */
    }
  }

  function parseInboundEvent(event) {
    if (tornDown) return null;
    const raw = event && event.detail;
    if (typeof raw !== 'string') return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  function isValidNonce(parsed) {
    if (tornDown || !activeNonce || typeof activeNonce !== 'string') return false;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.nonce !== 'string') return false;
    if (parsed.nonce.length !== activeNonce.length) return false;
    let diff = 0;
    for (let i = 0; i < activeNonce.length; i += 1) {
      diff |= activeNonce.charCodeAt(i) ^ parsed.nonce.charCodeAt(i);
    }
    return diff === 0;
  }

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

  // Scrub ONLY sensitive keys/tokens without truncating strings or arrays (for chart snapshots).
  function scrubSensitiveNoTruncate(val, depth = 0) {
    if (val === null || val === undefined || depth > 64) return null;
    if (typeof val === 'string') {
      if (/^\s*Bearer\s+\S+/i.test(val)) return '[REDACTED]';
      if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(val.trim())) return '[REDACTED]';
      return val;
    }
    if (typeof val === 'number') return Number.isFinite(val) ? val : null;
    if (typeof val === 'boolean') return val;
    if (Array.isArray(val)) return val.map((item) => scrubSensitiveNoTruncate(item, depth + 1));
    if (typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (SENSITIVE_KEYS.test(k)) continue;
        out[k] = scrubSensitiveNoTruncate(v, depth + 1);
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

  // ---- Primary vs Sub-Account JWT Isolation ----
  function decodeJwtPayload(bearer) {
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
      const bin = atob(b64);
      const parsed = JSON.parse(bin);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  function extractJwtAccountId(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const candidate =
      payload.accountId ??
      payload.account_id ??
      payload.sub_account_id ??
      payload.subAccountId ??
      null;
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return String(candidate);
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    return null;
  }

  function isPrimarySessionPathname(pathname) {
    if (typeof pathname !== 'string') return false;
    return (
      pathname === '/v3/accounts' ||
      pathname.startsWith('/v3/accounts/') ||
      pathname.startsWith('/v3/auth/') ||
      pathname === '/v3/capital/accounts' ||
      pathname.startsWith('/v3/capital/accounts/') ||
      pathname.startsWith('/v3/user-state/')
    );
  }

  function isPrimaryAuthRefreshPathname(pathname) {
    if (typeof pathname !== 'string') return false;
    return (
      pathname === '/v3/auth/refresh' ||
      pathname === '/v3/auth/session' ||
      pathname === '/v3/auth/token' ||
      pathname === '/v3/auth/login'
    );
  }

  function findAccountIdByCachedToken(bearer) {
    if (!bearer) return null;
    const now = Date.now();
    for (const [accId, entry] of accountTokenCache.entries()) {
      if (entry.expiresAt <= now) {
        accountTokenCache.delete(accId);
        continue;
      }
      if (entry.token === bearer) return accId;
    }
    return null;
  }

  function isKnownAccountToken(bearer) {
    return findAccountIdByCachedToken(bearer) !== null;
  }

  function resolveAccountIdFromBearer(bearer) {
    if (!bearer) return null;
    const fromJwt = extractJwtAccountId(decodeJwtPayload(bearer));
    if (fromJwt) return fromJwt;
    return findAccountIdByCachedToken(bearer);
  }

  function captureBearer(bearer, pathname) {
    if (tornDown) return;
    if (!bearer || typeof bearer !== 'string' || !/^Bearer\s+\S+/i.test(bearer)) return;

    // 1. Decode JWT middle payload: if it carries an account-scoped claim, classify as sub-account token.
    //    NEVER overwrite primaryBearerToken with a sub-account token!
    const jwtAccountId = extractJwtAccountId(decodeJwtPayload(bearer));
    if (jwtAccountId) {
      lastObservedSubAccountId = jwtAccountId;
      accountTokenCache.set(jwtAccountId, {
        token: bearer,
        expiresAt: Date.now() + ACCOUNT_TOKEN_TTL_MS,
      });
      return;
    }

    // 2. Never overwrite primaryBearerToken with an already-cached sub-account token.
    if (isKnownAccountToken(bearer)) return;

    // 3. Only accept primaryBearerToken from allow-listed primary session endpoints
    //    (/v3/auth/account-token, /v3/capital/accounts/*, /v3/user-state/*).
    //    NEVER overwrite primaryBearerToken from /v3/positions/* or per-account trading endpoints!
    if (!isPrimarySessionPathname(pathname)) return;

    const wasEmpty = !primaryBearerToken;
    primaryBearerToken = bearer;
    if (wasEmpty) {
      dispatchBridgeEvent('vpt:session-state', {
        hasSession: true,
        hasPrimarySession: true,
      });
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
        data.access_token ||
        data.accountToken ||
        data.jwt ||
        data.data?.token ||
        data.data?.accessToken ||
        data.data?.access_token ||
        data.data?.jwt ||
        data.session?.accessToken ||
        data.session?.token;
      return normalizeBearer(candidate);
    }
    return null;
  }

  function capturePrimaryTokenFromAuthResponse(respJson) {
    if (tornDown) return false;
    const bearer = extractTokenFromAuthResponse(respJson);
    if (!bearer) return false;
    // Strict sub-account guard: sub-account tokens can NEVER overwrite primaryBearerToken.
    if (extractJwtAccountId(decodeJwtPayload(bearer))) return false;
    if (isKnownAccountToken(bearer)) return false;
    primaryBearerToken = bearer;
    dispatchBridgeEvent('vpt:session-state', {
      hasSession: true,
      hasPrimarySession: true,
    });
    return true;
  }

  function normalizeLockId(val) {
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed.slice(0, 64) : null;
  }

  function isLockGatedOrderPathname(pathname) {
    return pathname === '/v3/positions/open' || pathname === '/v3/positions/append';
  }

  function shouldBlockOpenOrderForLock(activeAccountId) {
    if (!accountLockState.enabled || !accountLockState.blockOnMismatch || !accountLockState.lockedAccountId) {
      return false;
    }
    const currentId = normalizeLockId(activeAccountId) || accountLockState.currentAccountId || lastObservedSubAccountId;
    if (!currentId) return true; // Fail-closed when active/request account cannot be resolved
    return currentId !== accountLockState.lockedAccountId;
  }

  function emitMasterOrder({ action, pathname, requestBody, responseBody, accountId }) {
    const payload = {
      action,
      url: pathname,
      requestBody: sanitizePayload(requestBody),
      responseBody: sanitizePayload(responseBody),
      ts: Date.now(),
    };
    const resolvedAcct =
      normalizeLockId(accountId) ||
      normalizeLockId(requestBody && requestBody.accountId) ||
      normalizeLockId(responseBody && responseBody.accountId);
    if (resolvedAcct) payload.accountId = resolvedAcct;
    dispatchBridgeEvent('vpt:master-order', payload);
  }

  function scrubErrorMessage(msg) {
    return String(msg || 'Unknown error')
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED]')
      .slice(0, 200);
  }

  // ---- 1. Passive fetch wrapper (strictly scoped to api-gateway.hz.vestmarkets.com) ----
  const rawOrigFetch = typeof window.fetch === 'function' ? window.fetch : null;
  const origFetch = rawOrigFetch ? rawOrigFetch.bind(window) : null;
  if (origFetch) {
    window.fetch = function vptPatchedFetch(input, init) {
      if (tornDown) return origFetch(input, init);
      const parsed = parseGatewayUrl(input);
      if (!parsed) return origFetch(input, init);

      const method = String((init && init.method) || (input && typeof input === 'object' && input.method) || 'GET').toUpperCase();
      const bearer =
        extractBearerFromHeaders(init && init.headers) ||
        extractBearerFromHeaders(input && typeof input === 'object' ? input.headers : null);
      if (bearer) captureBearer(bearer, parsed.pathname);

      const action = method === 'POST' ? MASTER_ORDER_ROUTES[parsed.pathname] || null : null;
      const syncReqBody = action || parsed.pathname === '/v3/auth/account-token' ? parseJsonSafe(init && init.body) : null;
      const reqAccountId =
        resolveAccountIdFromBearer(bearer) ||
        (syncReqBody && syncReqBody.accountId ? String(syncReqBody.accountId) : null);

      // Account-Lock real order blocking on POST /v3/positions/open and /v3/positions/append
      if (method === 'POST' && isLockGatedOrderPathname(parsed.pathname) && shouldBlockOpenOrderForLock(reqAccountId)) {
        const activeId = normalizeLockId(reqAccountId) || accountLockState.currentAccountId || lastObservedSubAccountId || '';
        dispatchBridgeEvent('vpt:account-lock-blocked', {
          lockedAccountId: accountLockState.lockedAccountId,
          activeAccountId: activeId,
          pathname: parsed.pathname,
        });
        return Promise.reject(
          new Error(
            `VPT_ACCOUNT_LOCK_BLOCKED: Order blocked because active account (${activeId || 'unknown'}) mismatches locked tab account (${accountLockState.lockedAccountId})`,
          ),
        );
      }

      // Support fetch(new Request(...)) where body lives on the Request object rather than init.body
      let reqBodyPromise = Promise.resolve(syncReqBody);
      if (
        syncReqBody === null &&
        (action || parsed.pathname === '/v3/auth/account-token') &&
        input &&
        typeof input === 'object' &&
        typeof input.clone === 'function'
      ) {
        try {
          reqBodyPromise = input
            .clone()
            .text()
            .then((txt) => parseJsonSafe(txt))
            .catch(() => null);
        } catch {
          reqBodyPromise = Promise.resolve(null);
        }
      }

      const promise = origFetch(input, init);
      const isAuthRefresh = isPrimaryAuthRefreshPathname(parsed.pathname);
      if (isAuthRefresh && method === 'POST') {
        const finishExternalRefresh = beginExternalAuthRefreshWait();
        promise
          .then(async (res) => {
            try {
              if (res && res.ok && typeof res.clone === 'function') {
                const json = await res.clone().json().catch(() => null);
                if (json) capturePrimaryTokenFromAuthResponse(json);
              }
            } catch {
              /* capture is best-effort; the existing response handler also records it */
            }
            finishExternalRefresh(!!primaryBearerToken);
          })
          .catch(() => finishExternalRefresh(false));
      }
      if (action || parsed.pathname === '/v3/auth/account-token' || isAuthRefresh) {
        promise
          .then((res) => {
            if (tornDown || !res || typeof res.clone !== 'function') return;
            Promise.all([
              reqBodyPromise,
              res
                .clone()
                .json()
                .catch(() => null),
            ])
              .then(([reqBody, respJson]) => {
                if (tornDown) return;
                if (isAuthRefresh && res.ok) {
                  capturePrimaryTokenFromAuthResponse(respJson);
                  return;
                }
                if (parsed.pathname === '/v3/auth/account-token' && reqBody && reqBody.accountId) {
                  const acctTok = extractTokenFromAuthResponse(respJson);
                  if (acctTok) {
                    const requestedId = String(reqBody.accountId).trim();
                    const jwtAccId = extractJwtAccountId(decodeJwtPayload(acctTok));
                    if (!jwtAccId || String(jwtAccId) === requestedId) {
                      accountTokenCache.set(requestedId, {
                        token: acctTok,
                        expiresAt: Date.now() + ACCOUNT_TOKEN_TTL_MS,
                      });
                    }
                  }
                  return;
                }
                if (action && res.ok) {
                  emitMasterOrder({
                    action,
                    pathname: parsed.pathname,
                    requestBody: reqBody,
                    responseBody: respJson,
                    accountId: reqAccountId,
                  });
                }
              })
              .catch(() => {});
          })
          .catch(() => {});
      }
      return promise;
    };
  }

  // ---- 2. Passive XHR wrapper (strictly scoped to api-gateway.hz.vestmarkets.com) ----
  let origXhrOpen = null;
  let origXhrSetHeader = null;
  let origXhrSend = null;
  if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
    const xhrMeta = new WeakMap();
    origXhrOpen = XMLHttpRequest.prototype.open;
    origXhrSetHeader = XMLHttpRequest.prototype.setRequestHeader;
    origXhrSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function vptPatchedXhrOpen(method, url) {
      if (!tornDown) {
        const parsed = parseGatewayUrl(url);
        if (parsed) {
          xhrMeta.set(this, { method: String(method || 'GET').toUpperCase(), pathname: parsed.pathname, bearer: null });
        } else {
          xhrMeta.delete(this);
        }
      }
      return origXhrOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.setRequestHeader = function vptPatchedXhrSetHeader(name, value) {
      if (!tornDown) {
        const meta = xhrMeta.get(this);
        if (meta && typeof name === 'string' && name.toLowerCase() === 'authorization' && typeof value === 'string') {
          const bearer = /^\s*Bearer\s+\S+/i.test(value) ? value.trim() : null;
          if (bearer) {
            meta.bearer = bearer;
            captureBearer(bearer, meta.pathname);
          }
        }
      }
      return origXhrSetHeader.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function vptPatchedXhrSend(body) {
      if (!tornDown) {
        const meta = xhrMeta.get(this);
        if (meta && isPrimaryAuthRefreshPathname(meta.pathname)) {
          this.addEventListener(
            'load',
            () => {
              if (tornDown) return;
              if (this.status < 200 || this.status >= 300) return;
              const respJson = parseJsonSafe(this.responseType === '' || this.responseType === 'text' ? this.responseText : this.response);
              capturePrimaryTokenFromAuthResponse(respJson);
            },
            { once: true },
          );
        } else if (meta && meta.method === 'POST') {
          const action = MASTER_ORDER_ROUTES[meta.pathname] || null;
          const reqBody = action || meta.pathname === '/v3/auth/account-token' ? parseJsonSafe(body) : null;
          const reqAccountId =
            resolveAccountIdFromBearer(meta.bearer) ||
            (reqBody && reqBody.accountId ? String(reqBody.accountId) : null);

          // Account-Lock real order blocking on POST /v3/positions/open and /v3/positions/append
          if (isLockGatedOrderPathname(meta.pathname) && shouldBlockOpenOrderForLock(reqAccountId)) {
            const activeId = normalizeLockId(reqAccountId) || accountLockState.currentAccountId || lastObservedSubAccountId || '';
            dispatchBridgeEvent('vpt:account-lock-blocked', {
              lockedAccountId: accountLockState.lockedAccountId,
              activeAccountId: activeId,
              pathname: meta.pathname,
            });
            throw new Error(
              `VPT_ACCOUNT_LOCK_BLOCKED: Order blocked because active account (${activeId || 'unknown'}) mismatches locked tab account (${accountLockState.lockedAccountId})`,
            );
          }

          if (action || meta.pathname === '/v3/auth/account-token') {
            this.addEventListener(
              'load',
              () => {
                if (tornDown) return;
                if (this.status < 200 || this.status >= 300) return;
                const respJson = parseJsonSafe(this.responseType === '' || this.responseType === 'text' ? this.responseText : this.response);
                if (meta.pathname === '/v3/auth/account-token' && reqBody && reqBody.accountId) {
                  const acctTok = extractTokenFromAuthResponse(respJson);
                  if (acctTok) {
                    const requestedId = String(reqBody.accountId).trim();
                    const jwtAccId = extractJwtAccountId(decodeJwtPayload(acctTok));
                    if (!jwtAccId || String(jwtAccId) === requestedId) {
                      accountTokenCache.set(requestedId, {
                        token: acctTok,
                        expiresAt: Date.now() + ACCOUNT_TOKEN_TTL_MS,
                      });
                    }
                  }
                  return;
                }
                if (action) {
                  emitMasterOrder({
                    action,
                    pathname: meta.pathname,
                    requestBody: reqBody,
                    responseBody: respJson,
                    accountId: reqAccountId,
                  });
                }
              },
              { once: true },
            );
          }
        }
      }
      return origXhrSend.apply(this, arguments);
    };
  }

  // ---- 3. Authenticated Vest v3 request executor (RAM-only token + 4-min per-account JWT cache) ----
  async function fetchWithTimeout(url, init = {}, timeoutMs = FETCH_TIMEOUT_MS) {
    if (tornDown) throw new Error('BRIDGE_TORN_DOWN');
    if (!origFetch) throw new Error('FETCH_UNAVAILABLE');
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = null;
    let timedOut = false;
    const fetchInit = controller ? { ...init, signal: controller.signal } : { ...init };

    const fetchPromise = origFetch(url, fetchInit);
    if (controller) activeRequests.add(controller);
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        if (controller) {
          try {
            controller.abort();
          } catch {
            /* ignore */
          }
        }
        const err = new Error('REQUEST_TIMEOUT');
        err.name = 'AbortError';
        err.code = 'REQUEST_TIMEOUT';
        reject(err);
      }, timeoutMs);
    });
    // Attach no-op catch handlers so the losing race promise never emits an unhandled rejection
    fetchPromise.catch(() => {});
    timeoutPromise.catch(() => {});

    try {
      return await Promise.race([fetchPromise, timeoutPromise]);
    } catch (err) {
      if (timedOut || (err && (err.name === 'AbortError' || err.code === 'REQUEST_TIMEOUT'))) {
        const timeoutErr = new Error('REQUEST_TIMEOUT');
        timeoutErr.name = 'AbortError';
        timeoutErr.code = 'REQUEST_TIMEOUT';
        throw timeoutErr;
      }
      throw err;
    } finally {
      activeRequests.delete(controller);
      if (timer !== null) clearTimeout(timer);
    }
  }

  function readOptionalRefreshMetadata() {
    const payload = {};
    try {
      if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') return payload;
      const raw = localStorage.getItem('vest-auth-session');
      const parsed = parseJsonSafe(raw);
      if (parsed && typeof parsed === 'object') {
        const src = parsed.state && typeof parsed.state === 'object' ? parsed.state : parsed;
        const refreshTokenId = src.refreshTokenId ?? parsed.refreshTokenId ?? null;
        const deviceKeyId = src.deviceKeyId ?? parsed.deviceKeyId ?? null;
        if (typeof refreshTokenId === 'string' && refreshTokenId.trim()) {
          payload.refreshTokenId = refreshTokenId.trim();
        }
        if (typeof deviceKeyId === 'string' && deviceKeyId.trim()) {
          payload.deviceKeyId = deviceKeyId.trim();
        }
      }
    } catch {
      /* ignore inaccessible storage */
    }
    return payload;
  }

  function beginExternalAuthRefreshWait() {
    let resolveWait = () => {};
    const waiter = new Promise((resolve) => {
      resolveWait = resolve;
    });
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolveWait(ok === true);
    };
    const tracked = waiter.finally(() => {
      if (externalAuthRefreshWait === tracked) externalAuthRefreshWait = null;
    });
    externalAuthRefreshWait = tracked;
    tracked.catch(() => {});
    return finish;
  }

  async function ensurePrimaryBearer(allowSilentRefresh = true) {
    if (tornDown) return false;
    if (primaryBearerToken) return true;
    // Vest's own /v3/auth/refresh is already in flight — share it instead of racing a second POST.
    if (externalAuthRefreshWait) {
      try {
        await externalAuthRefreshWait;
      } catch {
        /* ignore */
      }
      if (primaryBearerToken) return true;
    }
    if (!allowSilentRefresh) return !!primaryBearerToken;
    const refreshed = await trySilentPrimaryRefresh();
    if (primaryBearerToken) return true;
    if (!refreshed && externalAuthRefreshWait) {
      try {
        await externalAuthRefreshWait;
      } catch {
        /* ignore */
      }
    }
    return !!primaryBearerToken;
  }

  async function primarySessionRejected() {
    if (!primaryBearerToken || !origFetch) return !primaryBearerToken;
    if (primaryProbeInFlight) return primaryProbeInFlight;
    const tokenAtProbe = primaryBearerToken;
    primaryProbeInFlight = (async () => {
      try {
        const res = await fetchWithTimeout(`${GATEWAY_ORIGIN}/v3/capital/accounts/active`, {
          method: 'GET',
          headers: { Authorization: tokenAtProbe },
        });
        return res.status === 401 && primaryBearerToken === tokenAtProbe;
      } catch {
        return false;
      } finally {
        primaryProbeInFlight = null;
      }
    })();
    return primaryProbeInFlight;
  }

  async function trySilentPrimaryRefresh() {
    if (tornDown || !origFetch) return false;
    if (silentRefreshInFlight) return silentRefreshInFlight;
    const now = Date.now();
    if (now - lastSilentRefreshAttemptAt < SILENT_REFRESH_COOLDOWN_MS) {
      return false;
    }
    lastSilentRefreshAttemptAt = now;

    silentRefreshInFlight = (async () => {
      try {
        const payload = readOptionalRefreshMetadata();
        const res = await fetchWithTimeout(
          `${GATEWAY_ORIGIN}/v3/auth/refresh`,
          {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
          SILENT_REFRESH_TIMEOUT_MS,
        );
        if (tornDown || !res || !res.ok) return false;
        const text = await res.text();
        const parsed = parseJsonSafe(text);
        return capturePrimaryTokenFromAuthResponse(parsed);
      } catch {
        return false;
      } finally {
        silentRefreshInFlight = null;
      }
    })();

    return silentRefreshInFlight;
  }

  async function getAccountToken(accountId, { forceRefresh = false, allowSilentRefresh = true } = {}) {
    if (tornDown) throw new Error('BRIDGE_TORN_DOWN');
    if (!primaryBearerToken) {
      const ok = allowSilentRefresh ? await ensurePrimaryBearer(true) : false;
      if (!ok || !primaryBearerToken) throw new Error('NO_VEST_SESSION');
    }
    if (!accountId) return primaryBearerToken;
    const key = String(accountId);
    const cached = accountTokenCache.get(key);
    if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
      return cached.token;
    }
    if (!forceRefresh && accountTokenInflight.has(key)) {
      return accountTokenInflight.get(key);
    }
    if (!origFetch) throw new Error('FETCH_UNAVAILABLE');
    const mintPromise = (async () => {
    const res = await fetchWithTimeout(`${GATEWAY_ORIGIN}/v3/auth/account-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: primaryBearerToken,
      },
      body: JSON.stringify({ accountId: key }),
    });
    const text = await res.text();
    if (tornDown) throw new Error('BRIDGE_TORN_DOWN');
    const json = parseJsonSafe(text);
    if (!res.ok) {
      accountTokenCache.delete(key);
      if (res.status === 401 && allowSilentRefresh) {
        const primaryDead = await primarySessionRejected();
        if (primaryDead) {
          primaryBearerToken = null;
          accountTokenCache.clear();
          const refreshed = await trySilentPrimaryRefresh();
          if (refreshed && primaryBearerToken) {
            return getAccountToken(accountId, { forceRefresh: true, allowSilentRefresh: false });
          }
        }
      }
      throw new Error(`ACCOUNT_TOKEN_HTTP_${res.status}`);
    }
    const bearer = extractTokenFromAuthResponse(json);
    if (!bearer) throw new Error('ACCOUNT_TOKEN_MISSING');
    const jwtAccId = extractJwtAccountId(decodeJwtPayload(bearer));
    if (jwtAccId && String(jwtAccId) !== key) {
      accountTokenCache.delete(key);
      const mismatchErr = new Error('ACCOUNT_TOKEN_MISMATCH');
      mismatchErr.status = 409;
      throw mismatchErr;
    }
    accountTokenCache.set(key, { token: bearer, expiresAt: Date.now() + ACCOUNT_TOKEN_TTL_MS });
    return bearer;
    })();
    if (!forceRefresh) accountTokenInflight.set(key, mintPromise);
    try {
      return await mintPromise;
    } finally {
      if (accountTokenInflight.get(key) === mintPromise) accountTokenInflight.delete(key);
    }
  }

  const MUTATING_TRADE_OPS = new Set([
    'positions-open',
    'positions-append',
    'positions-reduce',
    'positions-close',
    'positions-cancel',
    'positions-cancel-order',
    'positions-sl',
    'stop-loss-create',
    'stop-loss-update',
  ]);

  function isMutatingTradeRequest(op, spec) {
    if (MUTATING_TRADE_OPS.has(op)) return true;
    if (!spec || typeof spec !== 'object') return false;
    const method = String(spec.method || 'GET').toUpperCase();
    const path = typeof spec.path === 'string' ? spec.path : '';
    return (method === 'POST' || method === 'PUT' || method === 'DELETE') && path.startsWith('/v3/positions/');
  }

  // Strict allowlist of Vest v3 operations
  function resolveEndpoint(op, payload) {
    const p = payload && typeof payload === 'object' ? payload : {};
    switch (op) {
      case 'get-active-accounts':
        return { method: 'GET', path: '/v3/capital/accounts/active', useAccountToken: false };
      case 'get-accounts-balances':
        return { method: 'GET', path: '/v3/accounts?active=true&limit=500', useAccountToken: false, maxArray: 500 };
      case 'get-opened-positions':
        return { method: 'GET', path: '/v3/positions/opened', useAccountToken: !!p.accountId };
      case 'get-opened-orders':
        return { method: 'GET', path: '/v3/positions/opened-orders', useAccountToken: !!p.accountId };
      case 'get-ticker-24hr':
        return { method: 'GET', path: '/v3/ticker/24hr', useAccountToken: false };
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
    dispatchBridgeEvent('vpt:api-response', { reqId, ...result });
  }

  function getBridgeStatusSnapshot() {
    return {
      hasSession: !!primaryBearerToken,
      hasPrimarySession: !!primaryBearerToken,
      chartHookAttached: !!(attachedChart || attachedDatafeed),
      accountLockBlocking: Boolean(accountLockState.enabled && accountLockState.blockOnMismatch && accountLockState.lockedAccountId),
    };
  }

  async function executeApiRequest(reqId, op, payload) {
    if (tornDown) return;
    if (op === 'session-status' || op === 'bridge-status') {
      reply(reqId, { ok: true, status: 200, data: getBridgeStatusSnapshot(), error: null });
      return;
    }
    const spec = resolveEndpoint(op, payload);
    if (!spec) {
      reply(reqId, { ok: false, status: 400, data: null, error: 'UNSUPPORTED_OP' });
      return;
    }
    if (!origFetch) {
      reply(reqId, { ok: false, status: 500, data: null, error: 'FETCH_UNAVAILABLE' });
      return;
    }
    if (!primaryBearerToken) {
      const ok = await ensurePrimaryBearer(true);
      if (!ok || !primaryBearerToken) {
        reply(reqId, { ok: false, status: 401, data: null, error: 'NO_VEST_SESSION' });
        return;
      }
    }

    const accountId = payload && payload.accountId ? String(payload.accountId) : null;
    const bodyObj = payload && payload.body !== undefined ? payload.body : null;

    let serializedBody = null;
    if (bodyObj !== null && spec.method !== 'GET') {
      try {
        serializedBody = JSON.stringify(bodyObj);
      } catch {
        reply(reqId, { ok: false, status: 400, data: null, error: 'INVALID_BODY' });
        return;
      }
      // Chart Snapshot refuse-not-truncate guard on PUT as well
      if (spec.isChartState && utf8ByteLength(serializedBody) > MAX_CHART_SNAPSHOT_BYTES) {
        reply(reqId, { ok: false, status: 413, data: null, error: 'SNAPSHOT_TOO_LARGE' });
        return;
      }
    }

    const doRequest = async (forceRefresh) => {
      const authHeader = spec.useAccountToken && accountId ? await getAccountToken(accountId, { forceRefresh }) : primaryBearerToken;
      const headers = { Authorization: authHeader };
      const init = { method: spec.method, headers };
      if (serializedBody !== null && spec.method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        init.body = serializedBody;
      }
      return fetchWithTimeout(`${GATEWAY_ORIGIN}${spec.path}`, init);
    };

    try {
      const isMutatingTrade = isMutatingTradeRequest(op, spec);
      let res = await doRequest(false);
      // NEVER auto-retry mutating trade requests after 401 — evict stale token and fail cleanly so no order ever double-fires!
      if (res.status === 401 && isMutatingTrade) {
        if (spec.useAccountToken && accountId) {
          accountTokenCache.delete(accountId);
        } else {
          primaryBearerToken = null;
          accountTokenCache.clear();
        }
        reply(reqId, { ok: false, status: 401, data: null, error: 'AUTH_EXPIRED_NO_RETRY' });
        return;
      }
      // Retry once ONLY for read-only GETs if cached short-lived account JWT just expired
      if (res.status === 401 && spec.method === 'GET' && spec.useAccountToken && accountId) {
        accountTokenCache.delete(accountId);
        res = await doRequest(true);
      }
      // Evict stale primary & sub-account tokens on primary-session 401; attempt silent refresh + 1 retry ONLY for read-only GETs
      if (res.status === 401 && !(spec.useAccountToken && accountId)) {
        primaryBearerToken = null;
        accountTokenCache.clear();
        if (spec.method === 'GET') {
          const refreshed = await trySilentPrimaryRefresh();
          if (refreshed && primaryBearerToken) {
            res = await doRequest(false);
            if (res.status === 401) {
              primaryBearerToken = null;
              accountTokenCache.clear();
            }
          }
        }
      }
      const rawText = await res.text();
      const parsed = parseJsonSafe(rawText);

      // Chart Snapshot refuse-not-truncate: NEVER run 32KB string truncation on /v3/user-state/charts/*!
      if (spec.isChartState) {
        if (!res.ok) {
          const errMsg = (parsed && (parsed.message || parsed.error)) || `HTTP_${res.status}`;
          reply(reqId, { ok: false, status: res.status, data: null, error: scrubErrorMessage(errMsg) });
          return;
        }
        if (utf8ByteLength(rawText) > MAX_CHART_SNAPSHOT_BYTES) {
          reply(reqId, { ok: false, status: 413, data: null, error: 'SNAPSHOT_TOO_LARGE' });
          return;
        }
        const cleanChartData = parsed !== null ? scrubSensitiveNoTruncate(parsed) : null;
        if (cleanChartData !== null) {
          const cleanJson = JSON.stringify(cleanChartData);
          if (utf8ByteLength(cleanJson) > MAX_CHART_SNAPSHOT_BYTES) {
            reply(reqId, { ok: false, status: 413, data: null, error: 'SNAPSHOT_TOO_LARGE' });
            return;
          }
        }
        reply(reqId, { ok: true, status: res.status, data: cleanChartData, error: null });
        return;
      }

      const data =
        parsed !== null
          ? sanitizePayload(parsed, 0, spec.maxArray ? { maxArray: spec.maxArray } : undefined)
          : rawText
            ? { raw: scrubErrorMessage(rawText) }
            : null;
      if (!res.ok) {
        const errMsg = (parsed && (parsed.message || parsed.error)) || `HTTP_${res.status}`;
        reply(reqId, { ok: false, status: res.status, data, error: scrubErrorMessage(errMsg) });
        return;
      }
      reply(reqId, { ok: true, status: res.status, data, error: null });
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.code === 'REQUEST_TIMEOUT' || err.message === 'REQUEST_TIMEOUT')) {
        reply(reqId, { ok: false, status: 408, data: null, error: 'REQUEST_TIMEOUT' });
        return;
      }
      const errMsg = scrubErrorMessage(err && err.message ? err.message : err);
      const status =
        err && typeof err.status === 'number'
          ? err.status
          : errMsg === 'ACCOUNT_TOKEN_MISMATCH'
            ? 409
            : errMsg === 'ACCOUNT_TOKEN_HTTP_401' || errMsg === 'NO_VEST_SESSION'
              ? 401
              : 0;
      reply(reqId, { ok: false, status, data: null, error: errMsg });
    }
  }

  function onApiRequest(event) {
    const detail = parseInboundEvent(event);
    if (!isValidNonce(detail)) return;
    if (!detail.reqId || !detail.op) return;
    void executeApiRequest(String(detail.reqId), String(detail.op), detail.payload || {});
  }

  function onAccountLock(event) {
    const detail = parseInboundEvent(event);
    if (!isValidNonce(detail)) return;
    accountLockState = {
      enabled: detail.enabled === true,
      lockedAccountId: normalizeLockId(detail.lockedAccountId),
      currentAccountId: normalizeLockId(detail.currentAccountId),
      blockOnMismatch: detail.blockOnMismatch === true,
    };
  }

  // ---- 4. Non-Destructive MAIN-World TradingView Chart Visuals Hook (RAM-only, reversible) ----
  const CV_WRAPPED_SYMBOL = Symbol.for('vpt.chartVisuals.wrapped');
  const CV_MAX_TRACKED_LINES = 100;
  const CV_MAX_DISCOVERY_CHECKS = 15;
  const CV_DISCOVERY_INTERVAL_MS = 800;

  const CV_DEFAULTS = Object.freeze({
    markerStyle: 'arrow_price',
    markerSize: 10,
    showExecPrice: true,
    execPriceFontSize: 10,
    execPriceBold: true,
    markerOpacity: 0.85,
    buyColor: '#22c55e',
    sellColor: '#f43f5e',
    positionOpacity: 0.45,
    lineOpacity: 0.55,
    positionPlacement: 'left',
  });

  const CV_VALID_STYLES = [
    'arrow_price',
    'arrow_only',
    'chevron_price',
    'pointer_arrow',
    'hollow_triangle',
    'diamond_price',
    'mini_dot',
    'default_bs',
    'hidden',
  ];
  const CV_STYLE_GLYPHS = Object.freeze({
    chevron_price: Object.freeze({ buy: '⌃', sell: '⌄' }),
    pointer_arrow: Object.freeze({ buy: '↑', sell: '↓' }),
    hollow_triangle: Object.freeze({ buy: '△', sell: '▽' }),
    diamond_price: Object.freeze({ buy: '◆', sell: '◆' }),
  });
  const CV_POSITION_COLOR_SETTERS = [
    'setBodyBackgroundColor',
    'setQuantityBackgroundColor',
    'setBodyBorderColor',
    'setBodyTextColor',
    'setQuantityBorderColor',
    'setQuantityTextColor',
    'setCloseButtonBackgroundColor',
    'setCloseButtonBorderColor',
    'setCloseButtonIconColor',
    'setCancelButtonBackgroundColor',
    'setCancelButtonBorderColor',
    'setCancelButtonIconColor',
    'setReverseButtonBackgroundColor',
    'setReverseButtonBorderColor',
    'setReverseButtonIconColor',
  ];

  let cvState = {
    enabled: false,
    config: { ...CV_DEFAULTS },
  };

  let attachedWidget = null;
  let attachedChart = null;
  let attachedDatafeed = null;
  let discoveryTimer = null;
  let discoveryObserver = null;
  let discoveryChecks = 0;
  let lastRawMarks = null;
  let marksCallbackSeq = 0;
  let marksFallbackTimer = null;
  const trackedLines = new Set(); // bounded Set of line records
  const customExecutionShapes = [];

  function clearMarksFallbackTimer() {
    if (marksFallbackTimer !== null) {
      clearTimeout(marksFallbackTimer);
      marksFallbackTimer = null;
    }
  }

  function isCustomArrowMarkerStyle(style) {
    return style !== 'default_bs' && style !== 'hidden' && style !== 'mini_dot';
  }

  function cvClamp(val, min, max, fallback) {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function cvNormalizeTvTimeSeconds(ts) {
    const n = typeof ts === 'number' ? ts : Number(ts);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
  }

  function cvNormalizeHex(val, fallback) {
    if (typeof val !== 'string') return fallback;
    const s = val.trim();
    const shortM = s.match(/^#([0-9a-fA-F]{3})$/);
    if (shortM) {
      const [r, g, b] = shortM[1].toLowerCase().split('');
      return `#${r}${r}${g}${g}${b}${b}`;
    }
    const longM = s.match(/^#([0-9a-fA-F]{6})$/);
    if (longM) return `#${longM[1].toLowerCase()}`;
    return fallback;
  }

  function cvNormalizeConfig(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    return {
      markerStyle: CV_VALID_STYLES.includes(r.markerStyle) ? r.markerStyle : CV_DEFAULTS.markerStyle,
      markerSize: Math.round(cvClamp(r.markerSize, 6, 24, CV_DEFAULTS.markerSize)),
      showExecPrice: typeof r.showExecPrice === 'boolean' ? r.showExecPrice : CV_DEFAULTS.showExecPrice,
      execPriceFontSize: Math.round(cvClamp(r.execPriceFontSize, 9, 22, CV_DEFAULTS.execPriceFontSize)),
      execPriceBold: typeof r.execPriceBold === 'boolean' ? r.execPriceBold : CV_DEFAULTS.execPriceBold,
      markerOpacity: Number(cvClamp(r.markerOpacity, 0.25, 1.0, CV_DEFAULTS.markerOpacity).toFixed(4)),
      buyColor: cvNormalizeHex(r.buyColor, CV_DEFAULTS.buyColor),
      sellColor: cvNormalizeHex(r.sellColor, CV_DEFAULTS.sellColor),
      positionOpacity: Number(cvClamp(r.positionOpacity, 0.2, 1.0, CV_DEFAULTS.positionOpacity).toFixed(4)),
      lineOpacity: Number(cvClamp(r.lineOpacity, 0.15, 1.0, CV_DEFAULTS.lineOpacity).toFixed(4)),
      positionPlacement: r.positionPlacement === 'default' || r.positionPlacement === 'left'
        ? r.positionPlacement
        : CV_DEFAULTS.positionPlacement,
    };
  }

  function cvApplyAlpha(color, alpha) {
    if (typeof color !== 'string') return '';
    const trimmed = color.trim();
    if (!trimmed) return '';
    const aNum = typeof alpha === 'number' && Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1;
    const aStr = String(Number(aNum.toFixed(4)));

    const hexShort = trimmed.match(/^#([0-9a-fA-F]{3})([0-9a-fA-F])?$/);
    if (hexShort) {
      const [r, g, b] = hexShort[1].split('').map((c) => parseInt(c + c, 16));
      return `rgba(${r}, ${g}, ${b}, ${aStr})`;
    }
    const hexLong = trimmed.match(/^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})?$/);
    if (hexLong) {
      return `rgba(${parseInt(hexLong[1], 16)}, ${parseInt(hexLong[2], 16)}, ${parseInt(hexLong[3], 16)}, ${aStr})`;
    }
    const rgbM = trimmed.match(
      /^rgba?\(\s*([0-9]+(?:\.[0-9]+)?%?)\s*[,\s]\s*([0-9]+(?:\.[0-9]+)?%?)\s*[,\s]\s*([0-9]+(?:\.[0-9]+)?%?)(?:\s*[,/]\s*[^)]+)?\s*\)$/i,
    );
    if (rgbM) {
      const ch = (tok) =>
        tok.endsWith('%')
          ? Math.round(Math.min(255, Math.max(0, (parseFloat(tok.slice(0, -1)) / 100) * 255)))
          : Math.round(Math.min(255, Math.max(0, parseFloat(tok))));
      return `rgba(${ch(rgbM[1])}, ${ch(rgbM[2])}, ${ch(rgbM[3])}, ${aStr})`;
    }
    const oklchM = trimmed.match(/^oklch\(\s*([^/)]+?)(?:\s*\/\s*[^)]+)?\s*\)$/i);
    if (oklchM) {
      const channels = oklchM[1].trim().replace(/\s+/g, ' ');
      if (channels) return `oklch(${channels} / ${aStr})`;
    }
    return trimmed;
  }

  function cvFormatExecPrice(price) {
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return '';
    const decimals = price >= 1000 ? 4 : price >= 1 ? 5 : 8;
    const fixed = price.toFixed(decimals).replace(/(?:\.0+|(\.\d*?[1-9])0+)$/, '$1');
    const [intPart, fracPart] = fixed.split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return fracPart !== undefined ? `${grouped}.${fracPart}` : grouped;
  }

  function cvParseVestMark(mark) {
    if (!mark || typeof mark !== 'object') return null;
    const id = mark.id !== undefined && mark.id !== null ? String(mark.id) : '';
    const time = cvNormalizeTvTimeSeconds(mark.time);
    const label = typeof mark.label === 'string' ? mark.label.trim() : '';
    const textStr = Array.isArray(mark.text)
      ? mark.text.filter((x) => typeof x === 'string').join(' ')
      : typeof mark.text === 'string'
        ? mark.text
        : '';

    let side = null;
    if (/^B(?:UY)?$/i.test(label) || /^L(?:ONG)?$/i.test(label)) side = 'buy';
    else if (/^S(?:ELL|HORT)?$/i.test(label)) side = 'sell';
    else if (typeof mark.side === 'string') {
      const s = mark.side.trim().toLowerCase();
      if (s === 'buy' || s === 'long') side = 'buy';
      else if (s === 'sell' || s === 'short') side = 'sell';
    }
    if (!side && textStr) {
      if (/\b(?:bought|buy|long)\b/i.test(textStr)) side = 'buy';
      else if (/\b(?:sold|sell|short)\b/i.test(textStr)) side = 'sell';
    }
    if (!side) side = 'buy';

    let price = null;
    if (typeof mark.price === 'number' && Number.isFinite(mark.price) && mark.price > 0) {
      price = mark.price;
    } else if (typeof mark.price === 'string' && mark.price.trim()) {
      const n = Number(mark.price.replace(/[$,\s]/g, ''));
      if (Number.isFinite(n) && n > 0) price = n;
    }
    if (price === null && textStr) {
      const numPattern = '([0-9]{1,3}(?:,[0-9]{3})+(?:\\.[0-9]+)?|[0-9]+(?:\\.[0-9]+)?)';
      const patterns = [
        new RegExp(`(?:\\bat\\b|@)\\s*\\$?\\s*${numPattern}`, 'i'),
        new RegExp(`\\$\\s*${numPattern}`),
        new RegExp(`(?:\\bprice\\b|\\bpx\\b)\\s*[:=]?\\s*\\$?\\s*${numPattern}`, 'i'),
      ];
      for (const re of patterns) {
        const m = textStr.match(re);
        if (m && m[1]) {
          const parsed = Number(m[1].replace(/,/g, ''));
          if (Number.isFinite(parsed) && parsed > 0) {
            price = parsed;
            break;
          }
        }
      }
    }

    return {
      id,
      time,
      side,
      price,
      formattedPrice: price !== null ? cvFormatExecPrice(price) : '',
      tooltip: textStr,
    };
  }

  function clearCustomExecutionShapes() {
    while (customExecutionShapes.length > 0) {
      const shape = customExecutionShapes.pop();
      try {
        if (shape && typeof shape.remove === 'function') shape.remove();
      } catch {
        /* ignore already removed shape */
      }
    }
  }

  function getLiveChart() {
    if (attachedWidget) {
      try {
        const c = typeof attachedWidget.activeChart === 'function'
          ? attachedWidget.activeChart()
          : typeof attachedWidget.chart === 'function'
            ? attachedWidget.chart()
            : null;
        if (c && typeof c === 'object') {
          if (c !== attachedChart) {
            attachedChart = c;
            wrapChartInstance(c);
          }
          return c;
        }
      } catch {
        /* widget may not be ready yet */
      }
    }
    return attachedChart;
  }

  function applyVisualsToLineRecord(rec) {
    if (!rec || !rec.line) return;
    const cfg = cvState.config;
    const on = cvState.enabled === true && !tornDown;

    try {
      for (const [method, origColor] of rec.origColors.entries()) {
        const origFn = rec.origSetters.get(method);
        if (typeof origFn !== 'function') continue;
        const opacity = method === 'setLineColor' ? cfg.lineOpacity : cfg.positionOpacity;
        const nextColor = on ? cvApplyAlpha(origColor, opacity) : origColor;
        origFn.call(rec.line, nextColor);
      }
      if (typeof rec.origSetLineLength === 'function') {
        if (on && cfg.positionPlacement === 'left') {
          rec.origSetLineLength.call(rec.line, 82, 'percentage');
        } else if (rec.origLineLength) {
          if (rec.origLineLength.unit !== undefined) {
            rec.origSetLineLength.call(rec.line, rec.origLineLength.val, rec.origLineLength.unit);
          } else {
            rec.origSetLineLength.call(rec.line, rec.origLineLength.val);
          }
        } else {
          rec.origSetLineLength.call(rec.line, 0, 'percentage');
        }
      }
    } catch {
      trackedLines.delete(rec);
    }
  }

  function reapplyAllTrackedLines() {
    for (const rec of [...trackedLines]) {
      applyVisualsToLineRecord(rec);
    }
  }

  function trackTradingViewLine(line) {
    if (!line || typeof line !== 'object' || line[CV_WRAPPED_SYMBOL]) return line;
    line[CV_WRAPPED_SYMBOL] = true;

    const rec = {
      line,
      origColors: new Map(),
      origSetters: new Map(),
      origSetLineLength: typeof line.setLineLength === 'function' ? line.setLineLength : null,
      origLineLength: null,
    };

    if (typeof line.getLineLength === 'function') {
      try {
        const existingLen = line.getLineLength();
        if (typeof existingLen === 'number' && Number.isFinite(existingLen)) {
          rec.origLineLength = { val: existingLen, unit: undefined };
        }
      } catch {
        /* ignore */
      }
    }

    const allColorSetters = [...CV_POSITION_COLOR_SETTERS, 'setLineColor'];
    for (const method of allColorSetters) {
      if (typeof line[method] !== 'function') continue;
      const origFn = line[method];
      rec.origSetters.set(method, origFn);
      line[method] = function vptWrappedLineColor(color) {
        if (typeof color === 'string') {
          rec.origColors.set(method, color);
          if (cvState.enabled && !tornDown) {
            const opacity = method === 'setLineColor' ? cvState.config.lineOpacity : cvState.config.positionOpacity;
            return origFn.call(this, cvApplyAlpha(color, opacity));
          }
        }
        return origFn.apply(this, arguments);
      };
    }

    if (typeof rec.origSetLineLength === 'function') {
      const origLenFn = rec.origSetLineLength;
      line.setLineLength = function vptWrappedSetLineLength(val, unit) {
        rec.origLineLength = { val, unit };
        if (cvState.enabled && !tornDown && cvState.config.positionPlacement === 'left') {
          return origLenFn.call(this, 82, 'percentage');
        }
        return origLenFn.apply(this, arguments);
      };
    }

    if (typeof line.remove === 'function') {
      const origRemove = line.remove;
      line.remove = function vptWrappedLineRemove() {
        trackedLines.delete(rec);
        return origRemove.apply(this, arguments);
      };
    }

    if (trackedLines.size >= CV_MAX_TRACKED_LINES) {
      const oldest = trackedLines.values().next().value;
      if (oldest) trackedLines.delete(oldest);
    }
    trackedLines.add(rec);

    // Apply placement on next microtask so Vest's chained builder calls finish first
    Promise.resolve().then(() => {
      if (tornDown || !trackedLines.has(rec)) return;
      if (cvState.enabled && cvState.config.positionPlacement === 'left' && typeof rec.origSetLineLength === 'function') {
        try {
          rec.origSetLineLength.call(line, 82, 'percentage');
        } catch {
          trackedLines.delete(rec);
        }
      }
    });

    return line;
  }

  function wrapChartInstance(chart) {
    if (!chart || typeof chart !== 'object' || chart[CV_WRAPPED_SYMBOL]) return;
    chart[CV_WRAPPED_SYMBOL] = true;

    for (const method of ['createPositionLine', 'createOrderLine']) {
      if (typeof chart[method] !== 'function') continue;
      const origFn = chart[method];
      chart[method] = function vptWrappedCreateLine() {
        const line = origFn.apply(this, arguments);
        return trackTradingViewLine(line);
      };
    }
  }

  function renderArrowExecutions(chart, marks, cfg) {
    if (!chart || typeof chart.createExecutionShape !== 'function') return false;
    clearCustomExecutionShapes();
    const textAlpha = Math.min(1, Number((cfg.markerOpacity + 0.1).toFixed(4)));
    const weight = cfg.execPriceBold ? 'bold ' : '';
    const font = `${weight}${cfg.execPriceFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    const styleGlyph = CV_STYLE_GLYPHS[cfg.markerStyle] || null;
    const arrowHeight = cfg.markerSize;
    const arrowSpacing = Math.max(2, Math.round(cfg.markerSize * 0.25));

    try {
      for (const mark of marks) {
        const parsed = cvParseVestMark(mark);
        if (!parsed) continue;
        const baseColor = parsed.side === 'buy' ? cfg.buyColor : cfg.sellColor;
        const arrowColor = cvApplyAlpha(baseColor, cfg.markerOpacity);
        const textColor = cvApplyAlpha(baseColor, textAlpha);
        const glyphChar = styleGlyph ? (parsed.side === 'buy' ? styleGlyph.buy : styleGlyph.sell) : '';
        let text = '';
        if (cfg.markerStyle === 'arrow_price') {
          text = cfg.showExecPrice && parsed.formattedPrice ? parsed.formattedPrice : '';
        } else if (styleGlyph) {
          text = cfg.showExecPrice && parsed.formattedPrice ? `${glyphChar} ${parsed.formattedPrice}` : glyphChar;
        }

        const shape = chart.createExecutionShape();
        if (!shape || typeof shape !== 'object') continue;
        if (typeof shape.setDirection === 'function') shape.setDirection(parsed.side);
        if (typeof shape.setTime === 'function') shape.setTime(cvNormalizeTvTimeSeconds(parsed.time));
        if (parsed.price !== null && typeof shape.setPrice === 'function') shape.setPrice(parsed.price);
        if (typeof shape.setArrowColor === 'function') shape.setArrowColor(arrowColor);
        if (typeof shape.setTextColor === 'function') shape.setTextColor(textColor);
        if (typeof shape.setFont === 'function') shape.setFont(font);
        if (typeof shape.setText === 'function') shape.setText(text);
        if (typeof shape.setArrowHeight === 'function') shape.setArrowHeight(arrowHeight);
        if (typeof shape.setArrowSpacing === 'function') shape.setArrowSpacing(arrowSpacing);
        if (parsed.tooltip && typeof shape.setTooltip === 'function') shape.setTooltip(parsed.tooltip);
        customExecutionShapes.push(shape);
      }
      return true;
    } catch {
      clearCustomExecutionShapes();
      return false;
    }
  }

  function buildFallbackArrowMarks(marks, cfg) {
    const textAlpha = Math.min(1, Number((cfg.markerOpacity + 0.1).toFixed(4)));
    const bgAlpha = Math.max(0.15, Number((cfg.markerOpacity * 0.25).toFixed(4)));
    const styleGlyph = CV_STYLE_GLYPHS[cfg.markerStyle] || null;
    const minSize = Math.max(10, cfg.markerSize + 4);
    const out = [];
    for (const mark of marks) {
      const parsed = cvParseVestMark(mark);
      if (!parsed) continue;
      const baseColor = parsed.side === 'buy' ? cfg.buyColor : cfg.sellColor;
      const label = styleGlyph
        ? (parsed.side === 'buy' ? styleGlyph.buy : styleGlyph.sell)
        : (parsed.side === 'buy' ? '▲' : '▼');
      out.push({
        ...mark,
        label,
        minSize,
        labelFontColor: cvApplyAlpha(baseColor, textAlpha),
        color: {
          border: cvApplyAlpha(baseColor, cfg.markerOpacity),
          background: cvApplyAlpha(baseColor, bgAlpha),
        },
      });
    }
    return out;
  }

  function buildMiniDotMarks(marks, cfg) {
    const minSize = Math.max(8, cfg.markerSize);
    return marks.map((mark) => {
      const parsed = cvParseVestMark(mark);
      if (!parsed) return mark;
      const baseColor = parsed.side === 'buy' ? cfg.buyColor : cfg.sellColor;
      const rgba = cvApplyAlpha(baseColor, cfg.markerOpacity);
      return {
        ...mark,
        label: '',
        minSize,
        labelFontColor: rgba,
        color: { border: rgba, background: rgba },
      };
    });
  }

  function processMarksForCallback(rawMarks, onDataCallback) {
    marksCallbackSeq += 1;
    clearMarksFallbackTimer();
    const list = Array.isArray(rawMarks) ? rawMarks : [];
    lastRawMarks = list;
    const cfg = cvState.config;

    if (tornDown || !cvState.enabled || cfg.markerStyle === 'default_bs') {
      clearCustomExecutionShapes();
      onDataCallback(list);
      return;
    }

    if (cfg.markerStyle === 'hidden') {
      clearCustomExecutionShapes();
      onDataCallback([]);
      return;
    }

    if (cfg.markerStyle === 'mini_dot') {
      clearCustomExecutionShapes();
      onDataCallback(buildMiniDotMarks(list, cfg));
      return;
    }

    // 'arrow_price' | 'arrow_only'
    const chart = getLiveChart();
    if (renderArrowExecutions(chart, list, cfg)) {
      onDataCallback([]);
      return;
    }
    // Graceful fallback when createExecutionShape is unavailable
    onDataCallback(buildFallbackArrowMarks(list, cfg));
  }

  function wrapDatafeedInstance(df) {
    if (!df || typeof df !== 'object' || typeof df.getMarks !== 'function' || df[CV_WRAPPED_SYMBOL]) return;
    df[CV_WRAPPED_SYMBOL] = true;
    const origGetMarks = df.getMarks;
    df.getMarks = function vptWrappedGetMarks(symbolInfo, from, to, onDataCallback, resolution) {
      if (typeof onDataCallback !== 'function') {
        return origGetMarks.apply(this, arguments);
      }
      const wrappedCb = (marks) => {
        processMarksForCallback(marks, onDataCallback);
      };
      return origGetMarks.call(this, symbolInfo, from, to, wrappedCb, resolution);
    };
  }

  function isLikelyTvWidget(obj) {
    if (!obj || typeof obj !== 'object') return false;
    try {
      return typeof obj.activeChart === 'function' || (typeof obj.chart === 'function' && typeof obj.onChartReady === 'function');
    } catch {
      return false;
    }
  }

  function isLikelyDatafeed(obj) {
    if (!obj || typeof obj !== 'object') return false;
    try {
      return typeof obj.getMarks === 'function' && (typeof obj.getBars === 'function' || typeof obj.resolveSymbol === 'function');
    } catch {
      return false;
    }
  }

  function inspectCandidateObject(obj) {
    if (!obj || typeof obj !== 'object') return;
    try {
      if (!attachedWidget && isLikelyTvWidget(obj)) {
        attachedWidget = obj;
        const chart = getLiveChart();
        if (chart) {
          wrapChartInstance(chart);
        } else if (typeof obj.onChartReady === 'function') {
          try {
            obj.onChartReady(() => {
              if (tornDown) return;
              const readyChart = getLiveChart();
              if (readyChart) {
                wrapChartInstance(readyChart);
                reapplyAllTrackedLines();
                refreshChartMarkersNow();
              }
            });
          } catch {
            /* ignore */
          }
        }
        if (!attachedDatafeed && obj._options && isLikelyDatafeed(obj._options.datafeed)) {
          attachedDatafeed = obj._options.datafeed;
          wrapDatafeedInstance(attachedDatafeed);
        }
      }
      if (!attachedDatafeed && isLikelyDatafeed(obj)) {
        attachedDatafeed = obj;
        wrapDatafeedInstance(attachedDatafeed);
      }
    } catch {
      /* ignore inaccessible objects */
    }
  }

  function scanWindowForTradingView(win) {
    if (!win) return;
    let keys;
    try {
      keys = Object.keys(win);
    } catch {
      return;
    }
    const maxScan = Math.min(keys.length, 400);
    for (let i = 0; i < maxScan; i += 1) {
      const k = keys[i];
      if (!k || k === 'window' || k === 'self' || k === 'top' || k === 'parent' || k === 'frames' || k === 'document') continue;
      let val;
      try {
        val = win[k];
      } catch {
        continue;
      }
      if (!val || typeof val !== 'object') continue;
      inspectCandidateObject(val);
      if (attachedChart && attachedDatafeed) return;
    }
  }

  function attachDirectVestTradingView() {
    try {
      const iframes = [];
      if (typeof document.querySelector === 'function') {
        const first = document.querySelector('iframe[id^="tradingview_"]');
        if (first) iframes.push(first);
      }
      if (typeof document.querySelectorAll === 'function') {
        for (const frame of document.querySelectorAll('iframe[id^="tradingview_"]')) {
          if (frame && !iframes.includes(frame)) iframes.push(frame);
        }
      }

      for (const tvIframe of iframes) {
        const frameId = typeof tvIframe.id === 'string' ? tvIframe.id.trim() : '';

        // 1a. Verified Vest TradingView datafeed path: window[tvIframe.id]?.datafeed
        if (frameId && !attachedDatafeed) {
          try {
            const tvHost = window[frameId];
            const directDatafeed = tvHost && typeof tvHost === 'object' ? tvHost.datafeed : null;
            if (directDatafeed && typeof directDatafeed === 'object' && typeof directDatafeed.getMarks === 'function') {
              attachedDatafeed = directDatafeed;
              wrapDatafeedInstance(attachedDatafeed);
            }
            if (!attachedWidget && tvHost && typeof tvHost === 'object') {
              inspectCandidateObject(tvHost);
            }
          } catch {
            /* ignore inaccessible host reference */
          }
        }

        // 1b. Verified Vest TradingView chart widget API path: tvIframe.contentWindow?.tradingViewApi
        let cw = null;
        try {
          cw = tvIframe.contentWindow;
          if (cw) void cw.document;
        } catch {
          cw = null;
        }
        if (cw) {
          try {
            const tvApi = cw.tradingViewApi;
            if (tvApi && typeof tvApi === 'object') {
              if (!attachedWidget && isLikelyTvWidget(tvApi)) {
                inspectCandidateObject(tvApi);
              } else if (!attachedChart && typeof tvApi.activeChart === 'function') {
                attachedWidget = tvApi;
                getLiveChart();
              }
              if (!attachedDatafeed && tvApi._options && typeof tvApi._options.datafeed?.getMarks === 'function') {
                attachedDatafeed = tvApi._options.datafeed;
                wrapDatafeedInstance(attachedDatafeed);
              }
            }
          } catch {
            /* ignore inaccessible tradingViewApi */
          }
        }

        if (attachedChart && attachedDatafeed) return true;
      }
    } catch {
      /* ignore DOM errors */
    }
    return Boolean(attachedChart && attachedDatafeed);
  }

  function discoverTradingView() {
    if (tornDown) return false;
    const hadChart = !!attachedChart;
    const hadDatafeed = !!attachedDatafeed;

    if (attachedWidget && !attachedChart) {
      getLiveChart();
    }
    if (attachedChart && attachedDatafeed) {
      stopTvDiscovery();
      return true;
    }

    // 1. Check verified live Vest TradingView paths FIRST before generic fallbacks
    attachDirectVestTradingView();

    // 2. Generic fallback: scan main window if still missing chart or datafeed
    if (!attachedChart || !attachedDatafeed) {
      scanWindowForTradingView(window);
    }

    // 3. Generic fallback: scan same-origin TradingView iframes (id^="tradingview_")
    if (!attachedChart || !attachedDatafeed) {
      try {
        const iframes = document.querySelectorAll('iframe[id^="tradingview_"]');
        for (const frame of iframes) {
          let cw = null;
          try {
            cw = frame.contentWindow;
            // Verify same-origin access cleanly
            void cw.document;
          } catch {
            cw = null;
          }
          if (cw) {
            scanWindowForTradingView(cw);
            if (attachedChart && attachedDatafeed) break;
          }
        }
      } catch {
        /* ignore DOM errors */
      }
    }

    const newlyAttached = (!hadChart && !!attachedChart) || (!hadDatafeed && !!attachedDatafeed);
    if (newlyAttached && cvState.enabled) {
      reapplyAllTrackedLines();
      refreshChartMarkersNow();
    }

    if (attachedChart && attachedDatafeed) {
      stopTvDiscovery();
      return true;
    }
    return false;
  }

  function stopTvDiscovery() {
    if (discoveryTimer) {
      clearInterval(discoveryTimer);
      discoveryTimer = null;
    }
    if (discoveryObserver) {
      discoveryObserver.disconnect();
      discoveryObserver = null;
    }
  }

  function startTvDiscovery() {
    if (tornDown) return;
    if (attachedChart && attachedDatafeed) return;
    if (discoverTradingView()) return;

    if (!discoveryObserver && typeof MutationObserver === 'function' && document.documentElement) {
      discoveryObserver = new MutationObserver(() => {
        if (discoverTradingView()) stopTvDiscovery();
      });
      discoveryObserver.observe(document.documentElement, { childList: true, subtree: true });
    }

    if (!discoveryTimer) {
      discoveryChecks = 0;
      discoveryTimer = setInterval(() => {
        discoveryChecks += 1;
        if (tornDown || discoverTradingView() || discoveryChecks >= CV_MAX_DISCOVERY_CHECKS) {
          stopTvDiscovery();
        }
      }, CV_DISCOVERY_INTERVAL_MS);
    }
  }

  function refreshChartMarkersNow() {
    clearMarksFallbackTimer();
    const chart = getLiveChart();
    const cfg = cvState.config;

    // Always clear previous custom execution shapes AND TradingView cached marks first
    // so rapid style switching never leaves ghost/stacked markers behind.
    clearCustomExecutionShapes();
    if (chart && typeof chart.clearMarks === 'function') {
      try {
        chart.clearMarks();
      } catch {
        /* ignore */
      }
    }

    if (tornDown || !cvState.enabled || cfg.markerStyle === 'default_bs') {
      try {
        if (chart && typeof chart.refreshMarks === 'function') chart.refreshMarks();
      } catch {
        /* ignore */
      }
      return;
    }

    if (chart && typeof chart.refreshMarks === 'function') {
      const seqBefore = marksCallbackSeq;
      try {
        chart.refreshMarks();
        // Safety fallback: if TradingView throttles refreshMarks() without invoking getMarks callback,
        // re-render from lastRawMarks after 350ms so custom arrow/glyph execution markers never vanish.
        if (
          marksCallbackSeq === seqBefore &&
          Array.isArray(lastRawMarks) &&
          lastRawMarks.length > 0 &&
          isCustomArrowMarkerStyle(cfg.markerStyle)
        ) {
          marksFallbackTimer = setTimeout(() => {
            marksFallbackTimer = null;
            if (tornDown || !cvState.enabled) return;
            if (marksCallbackSeq !== seqBefore) return;
            const liveChart = getLiveChart();
            const liveCfg = cvState.config;
            if (
              Array.isArray(lastRawMarks) &&
              lastRawMarks.length > 0 &&
              isCustomArrowMarkerStyle(liveCfg.markerStyle)
            ) {
              renderArrowExecutions(liveChart, lastRawMarks, liveCfg);
            }
          }, 350);
        }
        return;
      } catch {
        /* fall through to cached marks */
      }
    }

    if (Array.isArray(lastRawMarks) && isCustomArrowMarkerStyle(cfg.markerStyle)) {
      renderArrowExecutions(chart, lastRawMarks, cfg);
    }
  }

  function onChartVisuals(event) {
    const detail = parseInboundEvent(event);
    if (!isValidNonce(detail)) return;
    const prevEnabled = cvState.enabled === true;
    const prevCfg = cvState.config || CV_DEFAULTS;
    const nextEnabled = detail.enabled === true;
    const nextCfg = cvNormalizeConfig(detail.config);

    const linesChanged =
      prevEnabled !== nextEnabled ||
      prevCfg.positionOpacity !== nextCfg.positionOpacity ||
      prevCfg.lineOpacity !== nextCfg.lineOpacity ||
      prevCfg.positionPlacement !== nextCfg.positionPlacement;

    const markersChanged =
      prevEnabled !== nextEnabled ||
      prevCfg.markerStyle !== nextCfg.markerStyle ||
      prevCfg.showExecPrice !== nextCfg.showExecPrice ||
      prevCfg.execPriceFontSize !== nextCfg.execPriceFontSize ||
      prevCfg.execPriceBold !== nextCfg.execPriceBold ||
      prevCfg.markerSize !== nextCfg.markerSize ||
      prevCfg.markerOpacity !== nextCfg.markerOpacity ||
      prevCfg.buyColor !== nextCfg.buyColor ||
      prevCfg.sellColor !== nextCfg.sellColor;

    if (!linesChanged && !markersChanged) return;

    cvState = {
      enabled: nextEnabled,
      config: nextCfg,
    };
    if (!attachedChart || !attachedDatafeed) {
      startTvDiscovery();
    }
    if (linesChanged) reapplyAllTrackedLines();
    if (markersChanged) refreshChartMarkersNow();
  }

  // ---- SPA navigation re-attach (popstate + history.pushState / replaceState) ----
  let lastObservedPath = window.location ? window.location.pathname : '';
  const origPushState = window.history && typeof window.history.pushState === 'function' ? window.history.pushState : null;
  const origReplaceState = window.history && typeof window.history.replaceState === 'function' ? window.history.replaceState : null;

  function onSpaNavigate() {
    if (tornDown) return;
    const nextPath = window.location ? window.location.pathname : '';
    if (nextPath === lastObservedPath) return;
    lastObservedPath = nextPath;
    stopTvDiscovery();
    clearMarksFallbackTimer();
    attachedWidget = null;
    attachedChart = null;
    attachedDatafeed = null;
    clearCustomExecutionShapes();
    if (cvState.enabled) {
      startTvDiscovery();
    }
  }

  if (origPushState) {
    window.history.pushState = function vptPatchedPushState() {
      const res = origPushState.apply(this, arguments);
      onSpaNavigate();
      return res;
    };
  }
  if (origReplaceState) {
    window.history.replaceState = function vptPatchedReplaceState() {
      const res = origReplaceState.apply(this, arguments);
      onSpaNavigate();
      return res;
    };
  }

  // ---- 5. Clean Bridge Teardown (extension disabled/reloaded / context invalidated) ----
  function teardownBridge() {
    if (tornDown) return;
    tornDown = true;
    for (const controller of activeRequests) controller.abort();
    activeRequests.clear();
    accountTokenInflight.clear();

    // Clear all RAM-only tokens and state immediately
    primaryBearerToken = null;
    lastObservedSubAccountId = null;
    silentRefreshInFlight = null;
    lastSilentRefreshAttemptAt = 0;
    accountTokenCache.clear();
    accountLockState = { enabled: false, lockedAccountId: null, currentAccountId: null, blockOnMismatch: false };

    // Revert Chart Visuals cleanly
    stopTvDiscovery();
    clearMarksFallbackTimer();
    cvState = { enabled: false, config: { ...CV_DEFAULTS } };
    reapplyAllTrackedLines();
    clearCustomExecutionShapes();
    trackedLines.clear();
    attachedWidget = null;
    attachedChart = null;
    attachedDatafeed = null;

    // Unhook fetch, XHR, and history wrappers
    if (rawOrigFetch) {
      window.fetch = rawOrigFetch;
    }
    if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
      if (origXhrOpen) XMLHttpRequest.prototype.open = origXhrOpen;
      if (origXhrSetHeader) XMLHttpRequest.prototype.setRequestHeader = origXhrSetHeader;
      if (origXhrSend) XMLHttpRequest.prototype.send = origXhrSend;
    }
    if (window.history) {
      if (origPushState) window.history.pushState = origPushState;
      if (origReplaceState) window.history.replaceState = origReplaceState;
    }

    // Remove all listeners
    window.removeEventListener('vpt:api-request', onApiRequest);
    window.removeEventListener('vpt:chart-visuals', onChartVisuals);
    window.removeEventListener('vpt:account-lock', onAccountLock);
    window.removeEventListener('vpt:bridge-teardown', onBridgeTeardown);
    window.removeEventListener('popstate', onSpaNavigate);

    activeNonce = '';
    try {
      delete root.dataset.vptBridgeReady;
    } catch {
      /* ignore */
    }
  }

  function onBridgeTeardown(event) {
    const detail = parseInboundEvent(event);
    if (!isValidNonce(detail)) return;
    teardownBridge();
  }

  window.addEventListener('vpt:api-request', onApiRequest);
  window.addEventListener('vpt:chart-visuals', onChartVisuals);
  window.addEventListener('vpt:account-lock', onAccountLock);
  window.addEventListener('vpt:bridge-teardown', onBridgeTeardown);
  window.addEventListener('popstate', onSpaNavigate);

  dispatchBridgeEvent('vpt:bridge-ready', { ready: true });
})();
