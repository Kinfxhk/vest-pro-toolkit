// Local PII-scrubbed error log (ring buffer in chrome.storage.local, max 50 entries).
// Pure at import time: zero telemetry, zero network requests, no top-level DOM/chrome access.
// Strictly filters global errors to extension frames only and guards against re-entrancy / write loops.

export const ERROR_LOG_KEY = 'vpt_error_log';
export const MAX_ERROR_LOG_ENTRIES = 50;
export const MAX_ERROR_MESSAGE_LEN = 200;
export const MAX_ERROR_SOURCE_LEN = 120;
export const RATE_LIMIT_MAX = 10;
export const RATE_LIMIT_WINDOW_MS = 10_000;

const INTERNAL_PATH_RE = /(?:^|[\\/\s(@])((?:src\/(?:content|shared|popup)\/[A-Za-z0-9_.-]+\.js|src\/background\.js))/i;
const EXT_PROTO_RE = /\b(?:chrome|moz)-extension:\/\/[^\s)'"<>]+/i;
const EXT_FRAME_LINE_RE = /(?:chrome|moz)-extension:\/\/|src\/(?:content|shared|popup)\/[A-Za-z0-9_.-]+\.js|src\/background\.js/i;

// Internal anti-loop guards (rate limit + re-entrancy)
let isWriting = false;
let writeTimestamps = [];
const installedTargets = new WeakMap();

/** Reset internal rate-limit and re-entrancy guards (intended for unit tests). */
export function resetErrorLogGuards() {
  isWriting = false;
  writeTimestamps = [];
}

/**
 * Scrub PII and sensitive trading/auth tokens from arbitrary text before storing.
 * Redacts: URL query strings (?...), Bearer tokens, JWTs, emails, 0x hex addresses,
 * long opaque tokens (24+ alnum/_/- chars), and long digit sequences (6+ digits).
 */
export function scrubErrorText(input, maxLen = MAX_ERROR_MESSAGE_LEN) {
  if (input === null || input === undefined) return '';
  let text = String(input).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!text) return '';

  // 1. Strip URL query strings (?...)
  text = text.replace(/\?[^\s"'<>)\]]+/g, '[REDACTED]');
  // 2. Bearer tokens
  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, '[REDACTED]');
  // 3. JWTs (header.payload[.sig])
  text = text.replace(/\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}(?:\.[A-Za-z0-9_-]+)?\b/g, '[REDACTED]');
  // 4. Email addresses
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED]');
  // 5. 0x hex addresses / hashes
  text = text.replace(/\b0x[0-9a-fA-F]{6,}\b/g, '[REDACTED]');
  // 6. Long opaque tokens (24+ alnum/_/- chars, optional :suffix e.g. DeepL :fx)
  text = text.replace(/[A-Za-z0-9_-]{24,}(?::[A-Za-z0-9_-]{1,8})?/g, '[REDACTED]');
  // 7. Long digit sequences (6+ digits: account IDs, balances, order IDs, phone numbers)
  text = text.replace(/\d{6,}/g, '[REDACTED]');

  const limit = Number.isFinite(maxLen) && maxLen > 0 ? Math.floor(maxLen) : MAX_ERROR_MESSAGE_LEN;
  if (text.length > limit) {
    text = `${text.slice(0, Math.max(0, limit - 1))}…`;
  }
  return text;
}

function sanitizeModuleName(mod) {
  const s = typeof mod === 'string' ? mod.trim().toLowerCase() : '';
  const cleaned = s.replace(/[^a-z0-9._-]/g, '').slice(0, 32);
  return cleaned || 'unknown';
}

function sanitizeErrorType(type) {
  const s = typeof type === 'string' ? type.trim() : '';
  const cleaned = s.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 40);
  return cleaned || 'Error';
}

function formatFrameLocation(rawLoc) {
  if (typeof rawLoc !== 'string' || !rawLoc.trim()) return '';
  let loc = rawLoc.trim();
  // Remove trailing ')' or trailing whitespace
  loc = loc.replace(/[)\]]+$/, '');
  // Extract line number (ignore column if present)
  let line = '';
  const lineMatch = loc.match(/:(\d+)(?::\d+)?$/);
  if (lineMatch) {
    line = lineMatch[1];
    loc = loc.slice(0, lineMatch.index);
  }
  // Strip query string / hash from URL
  loc = loc.split(/[?#]/)[0];

  // Prefer canonical toolkit relative path (strips extension UUID/origin cleanly)
  const internalMatch = loc.match(/(src\/(?:content|shared|popup)\/[A-Za-z0-9_.-]+\.js|src\/background\.js)/i);
  if (internalMatch) {
    const base = internalMatch[1];
    return scrubErrorText(line ? `${base}:${line}` : base, MAX_ERROR_SOURCE_LEN);
  }

  // Fallback for other extension URLs: strip protocol+extension-id prefix
  const extStripped = loc.replace(/^(?:chrome|moz)-extension:\/\/[^/]+\//i, '');
  const compact = extStripped.split('/').slice(-2).join('/');
  return scrubErrorText(line ? `${compact}:${line}` : compact, MAX_ERROR_SOURCE_LEN);
}

/**
 * Return true ONLY if the error/event filename or stack references chrome-extension://,
 * moz-extension://, or internal toolkit module paths. Rejects Vest website / third-party errors.
 */
export function isExtensionError(input) {
  if (!input) return false;
  const candidates = [];
  if (typeof input === 'string') {
    candidates.push(input);
  } else if (typeof input === 'object') {
    if (typeof input.filename === 'string') candidates.push(input.filename);
    if (typeof input.source === 'string') candidates.push(input.source);
    if (typeof input.stack === 'string') candidates.push(input.stack);
    if (input.error && typeof input.error === 'object') {
      if (typeof input.error.stack === 'string') candidates.push(input.error.stack);
      if (typeof input.error.fileName === 'string') candidates.push(input.error.fileName);
    }
    if (typeof input.fileName === 'string') candidates.push(input.fileName);
  }
  return candidates.some((s) => EXT_PROTO_RE.test(s) || INTERNAL_PATH_RE.test(s));
}

/** Extract the first extension-frame file:line (max 120 chars, scrubbed). */
export function extractExtensionSource(input) {
  if (!input) return '';
  if (typeof input === 'string') {
    return EXT_FRAME_LINE_RE.test(input) ? formatFrameLocation(input) : '';
  }
  if (typeof input !== 'object') return '';

  const stack =
    (typeof input.stack === 'string' && input.stack) ||
    (typeof input.error?.stack === 'string' && input.error.stack) ||
    '';

  if (stack) {
    const lines = stack.split(/\r?\n/);
    for (const rawLine of lines) {
      if (!EXT_FRAME_LINE_RE.test(rawLine)) continue;
      const urlMatch = rawLine.match(/((?:chrome|moz)-extension:\/\/[^\s)'"<>]+)/i);
      if (urlMatch) return formatFrameLocation(urlMatch[1]);
      const pathMatch = rawLine.match(/((?:src\/(?:content|shared|popup)\/[A-Za-z0-9_.-]+\.js|src\/background\.js)(?::\d+(?::\d+)?)?)/i);
      if (pathMatch) return formatFrameLocation(pathMatch[1]);
    }
  }

  const filename = input.filename || input.fileName || input.error?.fileName || input.source || '';
  if (typeof filename === 'string' && EXT_FRAME_LINE_RE.test(filename)) {
    const lineno = Number.isInteger(input.lineno) && input.lineno > 0 ? input.lineno : null;
    const withLine = lineno && !/:\d+$/.test(filename) ? `${filename}:${lineno}` : filename;
    return formatFrameLocation(withLine);
  }

  return '';
}

/**
 * Sanitize an entry to the strict 5-key non-PII schema: { ts, module, type, message, source }.
 */
export function sanitizeErrorEntry(raw, { now = () => Date.now() } = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let ts;
  if (typeof src.ts === 'string' && !Number.isNaN(Date.parse(src.ts))) {
    ts = new Date(Date.parse(src.ts)).toISOString();
  } else {
    ts = new Date(now()).toISOString();
  }
  const module = sanitizeModuleName(src.module);
  const type = sanitizeErrorType(src.type || src.name);
  const message = scrubErrorText(src.message ?? '', MAX_ERROR_MESSAGE_LEN);
  const source = typeof src.source === 'string'
    ? (EXT_FRAME_LINE_RE.test(src.source) ? formatFrameLocation(src.source) : scrubErrorText(src.source, MAX_ERROR_SOURCE_LEN))
    : '';
  return { ts, module, type, message, source };
}

function getStorageArea(area) {
  if (area) return area;
  return globalThis.chrome?.storage?.local || null;
}

function normalizeErrorPayload(moduleName, err, { defaultType = 'Error', now = () => Date.now() } = {}) {
  let type = defaultType;
  let rawMessage = '';
  let source = '';

  if (err && typeof err === 'object') {
    type = err.name || err.type || defaultType;
    rawMessage = err.message ?? (typeof err.reason === 'string' ? err.reason : String(err));
    source = extractExtensionSource(err);
  } else if (err !== undefined && err !== null) {
    rawMessage = String(err);
  }

  return sanitizeErrorEntry(
    {
      ts: new Date(now()).toISOString(),
      module: moduleName,
      type,
      message: rawMessage,
      source,
    },
    { now },
  );
}

/**
 * Append a scrubbed error entry to the 50-entry FIFO ring buffer in chrome.storage.local.
 * Protected by both a rate limit (max 10 writes / 10s) and a re-entrancy guard.
 * Never throws.
 */
export async function recordError(
  moduleName,
  err,
  { area, now = () => Date.now(), defaultType = 'Error', requireExtensionFrame = false } = {},
) {
  if (isWriting) return { recorded: false, reason: 'reentrant' };
  if (requireExtensionFrame && !isExtensionError(err)) {
    return { recorded: false, reason: 'non_extension_error' };
  }

  const tsMs = now();
  writeTimestamps = writeTimestamps.filter((t) => tsMs - t < RATE_LIMIT_WINDOW_MS && t <= tsMs);
  if (writeTimestamps.length >= RATE_LIMIT_MAX) {
    return { recorded: false, reason: 'rate_limited' };
  }

  const storage = getStorageArea(area);
  if (!storage || typeof storage.get !== 'function' || typeof storage.set !== 'function') {
    return { recorded: false, reason: 'no_storage' };
  }

  const entry = normalizeErrorPayload(moduleName, err, { defaultType, now: () => tsMs });
  isWriting = true;
  writeTimestamps.push(tsMs);

  try {
    const stored = await storage.get([ERROR_LOG_KEY]);
    const existing = Array.isArray(stored?.[ERROR_LOG_KEY]) ? stored[ERROR_LOG_KEY] : [];
    const next = [...existing, entry];
    if (next.length > MAX_ERROR_LOG_ENTRIES) {
      next.splice(0, next.length - MAX_ERROR_LOG_ENTRIES);
    }
    await storage.set({ [ERROR_LOG_KEY]: next });
    return { recorded: true, entry, count: next.length };
  } catch {
    return { recorded: false, reason: 'storage_error' };
  } finally {
    isWriting = false;
  }
}

/** Read the last `limit` scrubbed error entries from chrome.storage.local. Never throws. */
export async function getErrorLog(limit = MAX_ERROR_LOG_ENTRIES, { area } = {}) {
  try {
    const storage = getStorageArea(area);
    if (!storage || typeof storage.get !== 'function') return [];
    const stored = await storage.get([ERROR_LOG_KEY]);
    const list = Array.isArray(stored?.[ERROR_LOG_KEY]) ? stored[ERROR_LOG_KEY] : [];
    const cap = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), MAX_ERROR_LOG_ENTRIES) : MAX_ERROR_LOG_ENTRIES;
    return list.slice(-cap).map((e) => sanitizeErrorEntry(e));
  } catch {
    return [];
  }
}

/** Clear the local error log from chrome.storage.local. Never throws. */
export async function clearErrorLog({ area } = {}) {
  try {
    const storage = getStorageArea(area);
    if (!storage) return false;
    if (typeof storage.remove === 'function') {
      await storage.remove(ERROR_LOG_KEY);
      return true;
    }
    if (typeof storage.set === 'function') {
      await storage.set({ [ERROR_LOG_KEY]: [] });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Install extension-only global `error` and `unhandledrejection` listeners on `target` (default globalThis).
 * Strictly ignores Vest website and third-party errors. Returns { uninstall() }.
 */
export function installGlobalErrorCapture(moduleName = 'global', { target = globalThis, area, now } = {}) {
  if (!target || typeof target.addEventListener !== 'function') {
    return { uninstall() {} };
  }
  const existing = installedTargets.get(target);
  if (existing) return existing;

  const onError = (event) => {
    try {
      const candidate = {
        error: event?.error,
        filename: event?.filename,
        lineno: event?.lineno,
        message: event?.message,
        stack: event?.error?.stack,
      };
      if (!isExtensionError(candidate)) return;
      const errObj =
        event?.error && typeof event.error === 'object'
          ? {
              name: event.error.name || 'Error',
              message: event.error.message || event?.message || '',
              stack: event.error.stack || '',
              filename: event?.filename,
              lineno: event?.lineno,
            }
          : {
              name: 'Error',
              message: event?.message || 'Unknown error',
              filename: event?.filename,
              lineno: event?.lineno,
            };
      void recordError(moduleName, errObj, { area, now, defaultType: 'Error' });
    } catch {
      /* never throw from global capture */
    }
  };

  const onRejection = (event) => {
    try {
      const reason = event?.reason;
      if (!isExtensionError(reason)) return;
      void recordError(moduleName, reason, { area, now, defaultType: 'UnhandledRejection' });
    } catch {
      /* never throw from global capture */
    }
  };

  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);

  const handle = {
    uninstall() {
      target.removeEventListener?.('error', onError);
      target.removeEventListener?.('unhandledrejection', onRejection);
      if (installedTargets.get(target) === handle) installedTargets.delete(target);
    },
  };
  installedTargets.set(target, handle);
  return handle;
}
