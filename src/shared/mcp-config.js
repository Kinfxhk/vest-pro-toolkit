// Pure Local MCP Bridge configuration, token generation, loopback URL validation & hard-risk gate.
// Zero top-level DOM / chrome / network access (100% unit-testable in Node).

export const MCP_LOOPBACK_HOST = '127.0.0.1';
export const DEFAULT_MCP_PORT = 39123;
export const MCP_MIN_PORT = 1024;
export const MCP_MAX_PORT = 65535;
export const DEFAULT_MCP_MAX_ORDER_NOTIONAL_USD = 100;
export const DEFAULT_MCP_SERVER_PATH = 'mcp/vest-mcp-server.mjs';

export const DEFAULT_MCP_SETTINGS = Object.freeze({
  enabled: false,
  port: DEFAULT_MCP_PORT,
  token: '',
  allowTrade: false,
  maxOrderNotionalUsd: DEFAULT_MCP_MAX_ORDER_NOTIONAL_USD,
});

export function sanitizeMcpPort(raw) {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return DEFAULT_MCP_PORT;
  const i = Math.floor(n);
  if (i < MCP_MIN_PORT || i > MCP_MAX_PORT) return DEFAULT_MCP_PORT;
  return i;
}

export function sanitizeMcpToken(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return /^[a-zA-Z0-9_-]{8,128}$/.test(trimmed) ? trimmed : '';
}

export function sanitizeMcpSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const maxNotional =
    typeof r.maxOrderNotionalUsd === 'number' && Number.isFinite(r.maxOrderNotionalUsd) && r.maxOrderNotionalUsd >= 0
      ? Math.min(10_000_000, r.maxOrderNotionalUsd)
      : DEFAULT_MCP_MAX_ORDER_NOTIONAL_USD;
  return {
    enabled: r.enabled === true,
    port: sanitizeMcpPort(r.port),
    token: sanitizeMcpToken(r.token),
    allowTrade: r.allowTrade === true,
    maxOrderNotionalUsd: maxNotional,
  };
}

/** Generate a 32-character lowercase random hex token (128-bit entropy). */
export function generateMcpToken(cryptoObj = globalThis.crypto) {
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

/**
 * Strictly validate that a WebSocket URL targets ONLY local loopback `ws://127.0.0.1:<port>/...`.
 * Rejects `0.0.0.0`, `localhost`, LAN IPs, remote hosts, and non-ws protocols.
 */
export function isStrictLoopbackWsUrl(url) {
  if (typeof url !== 'string' || !url.startsWith(`ws://${MCP_LOOPBACK_HOST}:`)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'ws:') return false;
    if (parsed.hostname !== MCP_LOOPBACK_HOST) return false;
    const portNum = Number(parsed.port);
    if (!Number.isInteger(portNum) || portNum < MCP_MIN_PORT || portNum > MCP_MAX_PORT) return false;
    return true;
  } catch {
    return false;
  }
}

/** Build a strictly validated `ws://127.0.0.1:<port>/?token=...` URL (or null if token is missing/invalid). */
export function buildMcpWsUrl({ port = DEFAULT_MCP_PORT, token = '' } = {}) {
  const cleanToken = sanitizeMcpToken(token);
  if (!cleanToken) return null;
  const cleanPort = sanitizeMcpPort(port);
  const url = `ws://${MCP_LOOPBACK_HOST}:${cleanPort}/?token=${encodeURIComponent(cleanToken)}`;
  return isStrictLoopbackWsUrl(url) ? url : null;
}

/**
 * Build ready-to-paste `mcpServers` JSON config for Claude Desktop / Cursor / Hermes.
 */
export function buildMcpClientConfigJson({
  serverPath = DEFAULT_MCP_SERVER_PATH,
  port = DEFAULT_MCP_PORT,
  token = '',
} = {}) {
  const cleanPath =
    typeof serverPath === 'string' && serverPath.trim() ? serverPath.trim() : DEFAULT_MCP_SERVER_PATH;
  const cleanPort = sanitizeMcpPort(port);
  const cleanToken = sanitizeMcpToken(token) || '<GENERATE_TOKEN_IN_EXTENSION>';
  return JSON.stringify(
    {
      mcpServers: {
        'vest-pro-toolkit': {
          command: 'node',
          args: [cleanPath],
          env: {
            VPT_MCP_PORT: String(cleanPort),
            VPT_MCP_TOKEN: cleanToken,
          },
        },
      },
    },
    null,
    2,
  );
}

/**
 * Pure hard-risk gate enforced before any AI/MCP order execution.
 * Blocks when allowTrade is false, killSwitch is active, Account Lock mismatches,
 * notionalUsd is invalid/non-positive, or notionalUsd exceeds maxOrderNotionalUsd.
 */
export function validateMcpOrderRisk({
  notionalUsd,
  allowTrade = false,
  maxOrderNotionalUsd = DEFAULT_MCP_MAX_ORDER_NOTIONAL_USD,
  killSwitch = false,
  accountLockMismatch = false,
} = {}) {
  if (allowTrade !== true) {
    return { allowed: false, reason: 'trade_disabled' };
  }
  if (killSwitch === true) {
    return { allowed: false, reason: 'kill_switch_active' };
  }
  if (accountLockMismatch === true) {
    return { allowed: false, reason: 'account_lock_mismatch' };
  }
  const notional = typeof notionalUsd === 'number' ? notionalUsd : Number(notionalUsd);
  if (!Number.isFinite(notional) || !(notional > 0)) {
    return { allowed: false, reason: 'invalid_notional' };
  }
  const cap = typeof maxOrderNotionalUsd === 'number' ? maxOrderNotionalUsd : Number(maxOrderNotionalUsd);
  if (!Number.isFinite(cap) || !(cap > 0)) {
    return { allowed: false, reason: 'invalid_max_notional' };
  }
  if (notional > cap) {
    return { allowed: false, reason: 'exceeds_max_notional' };
  }
  return { allowed: true, reason: null };
}
