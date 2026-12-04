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

  // ---- 4. Non-Destructive MAIN-World TradingView Chart Visuals Hook (RAM-only, reversible) ----
  const CV_WRAPPED_SYMBOL = Symbol.for('vpt.chartVisuals.wrapped');
  const CV_MAX_TRACKED_LINES = 100;
  const CV_MAX_DISCOVERY_CHECKS = 15;
  const CV_DISCOVERY_INTERVAL_MS = 800;

  const CV_DEFAULTS = Object.freeze({
    markerStyle: 'arrow_price',
    showExecPrice: true,
    execPriceFontSize: 10,
    markerOpacity: 0.85,
    buyColor: '#22c55e',
    sellColor: '#f43f5e',
    positionOpacity: 0.45,
    lineOpacity: 0.55,
    positionPlacement: 'left',
  });

  const CV_VALID_STYLES = ['arrow_price', 'arrow_only', 'mini_dot', 'default_bs', 'hidden'];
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
  const trackedLines = new Set(); // bounded Set of line records
  const customExecutionShapes = [];

  function cvClamp(val, min, max, fallback) {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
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
      showExecPrice: typeof r.showExecPrice === 'boolean' ? r.showExecPrice : CV_DEFAULTS.showExecPrice,
      execPriceFontSize: Math.round(cvClamp(r.execPriceFontSize, 9, 13, CV_DEFAULTS.execPriceFontSize)),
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
    const rawTime = typeof mark.time === 'number' ? mark.time : Number(mark.time);
    const time = Number.isFinite(rawTime) ? rawTime : 0;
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
    const on = cvState.enabled === true;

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
          if (cvState.enabled) {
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
        if (cvState.enabled && cvState.config.positionPlacement === 'left') {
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
      if (!trackedLines.has(rec)) return;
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
    const font = `600 ${cfg.execPriceFontSize}px -apple-system, BlinkMacSystemFont, monospace`;

    try {
      for (const mark of marks) {
        const parsed = cvParseVestMark(mark);
        if (!parsed) continue;
        const baseColor = parsed.side === 'buy' ? cfg.buyColor : cfg.sellColor;
        const arrowColor = cvApplyAlpha(baseColor, cfg.markerOpacity);
        const textColor = cvApplyAlpha(baseColor, textAlpha);
        const text = cfg.markerStyle === 'arrow_price' && cfg.showExecPrice && parsed.formattedPrice
          ? parsed.formattedPrice
          : '';

        const shape = chart.createExecutionShape();
        if (!shape || typeof shape !== 'object') continue;
        if (typeof shape.setDirection === 'function') shape.setDirection(parsed.side);
        if (typeof shape.setTime === 'function') shape.setTime(parsed.time);
        if (parsed.price !== null && typeof shape.setPrice === 'function') shape.setPrice(parsed.price);
        if (typeof shape.setArrowColor === 'function') shape.setArrowColor(arrowColor);
        if (typeof shape.setTextColor === 'function') shape.setTextColor(textColor);
        if (typeof shape.setFont === 'function') shape.setFont(font);
        if (typeof shape.setText === 'function') shape.setText(text);
        if (typeof shape.setArrowHeight === 'function') shape.setArrowHeight(10);
        if (typeof shape.setArrowSpacing === 'function') shape.setArrowSpacing(3);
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
    const out = [];
    for (const mark of marks) {
      const parsed = cvParseVestMark(mark);
      if (!parsed) continue;
      const baseColor = parsed.side === 'buy' ? cfg.buyColor : cfg.sellColor;
      out.push({
        ...mark,
        label: parsed.side === 'buy' ? '▲' : '▼',
        minSize: 16,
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
    return marks.map((mark) => {
      const parsed = cvParseVestMark(mark);
      if (!parsed) return mark;
      const baseColor = parsed.side === 'buy' ? cfg.buyColor : cfg.sellColor;
      const rgba = cvApplyAlpha(baseColor, cfg.markerOpacity);
      return {
        ...mark,
        label: '',
        minSize: 10,
        labelFontColor: rgba,
        color: { border: rgba, background: rgba },
      };
    });
  }

  function processMarksForCallback(rawMarks, onDataCallback) {
    const list = Array.isArray(rawMarks) ? rawMarks : [];
    lastRawMarks = list;
    const cfg = cvState.config;

    if (!cvState.enabled || cfg.markerStyle === 'default_bs') {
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

  function tryAttachTradingView() {
    if (attachedWidget && !attachedChart) {
      getLiveChart();
    }
    if (attachedChart && attachedDatafeed) {
      stopTvDiscovery();
      return true;
    }

    // 1. Scan main window
    scanWindowForTradingView(window);

    // 2. Scan same-origin TradingView iframes (id^="tradingview_")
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
    if (attachedChart && attachedDatafeed) return;
    if (tryAttachTradingView()) return;

    if (!discoveryObserver && typeof MutationObserver === 'function' && document.documentElement) {
      discoveryObserver = new MutationObserver(() => {
        if (tryAttachTradingView()) stopTvDiscovery();
      });
      discoveryObserver.observe(document.documentElement, { childList: true, subtree: true });
    }

    if (!discoveryTimer) {
      discoveryChecks = 0;
      discoveryTimer = setInterval(() => {
        discoveryChecks += 1;
        if (tryAttachTradingView() || discoveryChecks >= CV_MAX_DISCOVERY_CHECKS) {
          stopTvDiscovery();
        }
      }, CV_DISCOVERY_INTERVAL_MS);
    }
  }

  function refreshChartMarkersNow() {
    const chart = getLiveChart();
    const cfg = cvState.config;

    if (!cvState.enabled || cfg.markerStyle === 'default_bs') {
      clearCustomExecutionShapes();
      try {
        if (chart && typeof chart.refreshMarks === 'function') chart.refreshMarks();
      } catch {
        /* ignore */
      }
      return;
    }

    if (chart && typeof chart.refreshMarks === 'function') {
      try {
        chart.refreshMarks();
        return;
      } catch {
        /* fall through to cached marks */
      }
    }

    if (Array.isArray(lastRawMarks)) {
      if (cfg.markerStyle === 'arrow_price' || cfg.markerStyle === 'arrow_only') {
        renderArrowExecutions(chart, lastRawMarks, cfg);
      } else {
        clearCustomExecutionShapes();
      }
    }
  }

  window.addEventListener('vpt:chart-visuals', (event) => {
    const detail = event && event.detail;
    if (!detail || typeof detail !== 'object') return;
    cvState = {
      enabled: detail.enabled === true,
      config: cvNormalizeConfig(detail.config),
    };
    if (!attachedChart || !attachedDatafeed) {
      startTvDiscovery();
    }
    reapplyAllTrackedLines();
    refreshChartMarkersNow();
  });

  window.dispatchEvent(new CustomEvent('vpt:bridge-ready'));
})();
