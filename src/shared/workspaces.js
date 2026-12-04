// Named Workspaces data model, validation, JSON import/export & local storage helpers.
// Pure ES module: zero top-level DOM/chrome access — 100% unit-testable in Node.
import {
  THEMES,
  DEFAULT_THEME,
  VIEWPORT_MODES,
  DEFAULT_VIEWPORT_MODE,
  COPY_MONITOR_MODES,
  DEFAULT_COPY_MONITOR_MODE,
} from './constants.js';

export const WORKSPACES_STORAGE_KEY = 'vpt_workspaces';
export const MAX_WORKSPACES = 16;
export const MAX_NAME_LEN = 40;
export const MAX_ACCOUNT_LABEL_LEN = 40;
export const MAX_ACCOUNT_ID_LEN = 64;
export const MAX_SYMBOL_LEN = 32;
export const MAX_CHART_SNAPSHOT_BYTES = 120 * 1024; // 120 KB cap per workspace

export const WORKSPACE_COLORS = Object.freeze(['emerald', 'sky', 'amber', 'rose', 'violet', 'slate']);
export const DEFAULT_WORKSPACE_COLOR = 'emerald';

export const WORKSPACE_COLOR_HEX = Object.freeze({
  emerald: '#34d399',
  sky: '#38bdf8',
  amber: '#f59e0b',
  rose: '#fb7185',
  violet: '#a78bfa',
  slate: '#94a3b8',
});

const SENSITIVE_KEY_RE = /^(?:authorization|bearer|token|access_?token|account_?token|refresh_?token|jwt|cookie|set-cookie|secret|api_?key|deeplapikey|password|passwd|email|private_?key|session_?id)$/i;

function utf8ByteLength(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length * 2;
}

/** Recursively strip any sensitive keys/tokens from arbitrary snapshot objects. */
function scrubDeep(val, depth = 0) {
  if (val === null || val === undefined || depth > 12) return null;
  if (typeof val === 'string') {
    if (/^\s*Bearer\s+\S+/i.test(val)) return '[REDACTED]';
    if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(val.trim())) return '[REDACTED]';
    return val;
  }
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return val;
  if (Array.isArray(val)) return val.map((item) => scrubDeep(item, depth + 1));
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (SENSITIVE_KEY_RE.test(k)) continue;
      out[k] = scrubDeep(v, depth + 1);
    }
    return out;
  }
  return null;
}

function cleanSymbol(raw) {
  if (typeof raw !== 'string') return '';
  const sym = raw.trim().toUpperCase().slice(0, MAX_SYMBOL_LEN);
  return /^[A-Z0-9._-]+$/.test(sym) ? sym : '';
}

function cleanId(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().slice(0, 64);
  return /^[A-Za-z0-9._:-]+$/.test(cleaned) ? cleaned : '';
}

function makeWorkspaceId(now = new Date()) {
  const ts = now instanceof Date && Number.isFinite(now.getTime()) ? now.getTime().toString(36) : Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `ws-${ts}-${rand}`;
}

export function getWorkspaceColorHex(color) {
  return WORKSPACE_COLOR_HEX[color] || WORKSPACE_COLOR_HEX[DEFAULT_WORKSPACE_COLOR];
}

/** Validate, scrub, and size-cap (<= 120 KB) an optional Vest chart snapshot. */
export function sanitizeChartSnapshot(raw, { now = new Date() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const symbol = cleanSymbol(raw.symbol);
  if (!symbol) return null;

  const layout = raw.layout !== undefined ? scrubDeep(raw.layout) : null;
  const drawings = raw.drawings !== undefined ? scrubDeep(raw.drawings) : null;
  if (layout === null && drawings === null) return null;

  const savedAt =
    typeof raw.savedAt === 'string' && !Number.isNaN(Date.parse(raw.savedAt))
      ? raw.savedAt
      : now.toISOString();

  const candidate = { symbol, layout, drawings, savedAt };
  try {
    const json = JSON.stringify(candidate);
    if (utf8ByteLength(json) > MAX_CHART_SNAPSHOT_BYTES) return null;
  } catch {
    return null;
  }
  return candidate;
}

/** Sanitize a workspace object to the strict persisted schema. */
export function sanitizeWorkspace(raw, { now = new Date(), strictName = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const rawName = typeof raw.name === 'string' ? raw.name.trim().slice(0, MAX_NAME_LEN) : '';
  if (strictName && !rawName) return null;
  const name = rawName || 'Workspace';

  const id = cleanId(raw.id) || makeWorkspaceId(now);
  const color = WORKSPACE_COLORS.includes(raw.color) ? raw.color : DEFAULT_WORKSPACE_COLOR;
  const accountId =
    typeof raw.accountId === 'string' && raw.accountId.trim()
      ? raw.accountId.trim().slice(0, MAX_ACCOUNT_ID_LEN)
      : null;
  const accountLabel =
    typeof raw.accountLabel === 'string' ? raw.accountLabel.trim().slice(0, MAX_ACCOUNT_LABEL_LEN) : '';
  const symbol = cleanSymbol(raw.symbol);
  const riskPresetUsd =
    typeof raw.riskPresetUsd === 'number' && Number.isFinite(raw.riskPresetUsd) && raw.riskPresetUsd > 0 && raw.riskPresetUsd <= 1_000_000
      ? Math.round(raw.riskPresetUsd * 100) / 100
      : null;
  const theme = THEMES.includes(raw.theme) ? raw.theme : DEFAULT_THEME;
  const viewportMode = VIEWPORT_MODES.includes(raw.viewportMode) ? raw.viewportMode : DEFAULT_VIEWPORT_MODE;
  const copyMonitorMode = COPY_MONITOR_MODES.includes(raw.copyMonitorMode) ? raw.copyMonitorMode : DEFAULT_COPY_MONITOR_MODE;
  const compactMode = raw.compactMode === true;
  const chartSnapshot = sanitizeChartSnapshot(raw.chartSnapshot, { now });
  const updatedAt =
    typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt))
      ? raw.updatedAt
      : now.toISOString();

  return {
    id,
    name,
    color,
    accountId,
    accountLabel,
    symbol,
    riskPresetUsd,
    theme,
    viewportMode,
    copyMonitorMode,
    compactMode,
    chartSnapshot,
    updatedAt,
  };
}

/** Create a new validated workspace record. */
export function createWorkspace(input = {}, { now = new Date() } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Workspace input must be an object');
  }
  const rawName = typeof input.name === 'string' ? input.name.trim() : '';
  if (!rawName) {
    throw new Error('Workspace name is required');
  }
  return sanitizeWorkspace(
    {
      ...input,
      id: cleanId(input.id) || makeWorkspaceId(now),
      updatedAt: now.toISOString(),
    },
    { now, strictName: true },
  );
}

/** Sanitize a list of workspaces (deduped by id, bounded to MAX_WORKSPACES). */
export function sanitizeWorkspacesList(rawList, { max = MAX_WORKSPACES, now = new Date() } = {}) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seen = new Set();
  for (const item of rawList) {
    const clean = sanitizeWorkspace(item, { now, strictName: true });
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Pure insert/update into a workspaces list, enforcing MAX_WORKSPACES (16).
 * Updates existing workspace if `id` matches; otherwise appends up to `max`.
 * @returns {{ workspaces: object[], workspace: object, replaced: boolean, capped: boolean }}
 */
export function upsertWorkspace(list, workspaceInput, { max = MAX_WORKSPACES, now = new Date() } = {}) {
  const existing = sanitizeWorkspacesList(list, { max, now });
  const incoming = sanitizeWorkspace(
    {
      ...workspaceInput,
      updatedAt: now.toISOString(),
    },
    { now, strictName: true },
  );
  if (!incoming) {
    throw new Error('Invalid workspace');
  }

  const idx = existing.findIndex((w) => w.id === incoming.id);
  if (idx >= 0) {
    const next = existing.map((w, i) => (i === idx ? incoming : w));
    return { workspaces: next, workspace: incoming, replaced: true, capped: false };
  }
  if (existing.length >= max) {
    return { workspaces: existing, workspace: null, replaced: false, capped: true };
  }
  return { workspaces: [...existing, incoming], workspace: incoming, replaced: false, capped: false };
}

/** Pure delete of a workspace by ID. */
export function deleteWorkspace(list, id) {
  if (!Array.isArray(list) || typeof id !== 'string' || !id.trim()) {
    return Array.isArray(list) ? [...list] : [];
  }
  const target = id.trim();
  return list.filter((w) => w && w.id !== target);
}

/**
 * Export workspaces as sanitized JSON string (strips any accidental sensitive fields).
 */
export function exportWorkspacesJson(list, { now = new Date() } = {}) {
  const clean = sanitizeWorkspacesList(list, { max: MAX_WORKSPACES, now });
  return JSON.stringify(
    {
      format: 'vest-pro-toolkit-workspaces',
      version: 1,
      exportedAt: now.toISOString(),
      workspaces: clean,
    },
    null,
    2,
  );
}

/**
 * Strictly validate and safely merge imported JSON into `existingList` (capped at MAX_WORKSPACES = 16).
 * Rejects malformed JSON, non-object/array payloads, or payloads containing zero valid workspaces.
 */
export function importWorkspacesJson(raw, existingList = [], { max = MAX_WORKSPACES, now = new Date() } = {}) {
  let parsed = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: false, error: 'EMPTY_INPUT', workspaces: sanitizeWorkspacesList(existingList, { max, now }), importedCount: 0, skippedCount: 0 };
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { ok: false, error: 'INVALID_JSON', workspaces: sanitizeWorkspacesList(existingList, { max, now }), importedCount: 0, skippedCount: 0 };
    }
  }

  let rawEntries = null;
  if (Array.isArray(parsed)) {
    rawEntries = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.workspaces)) {
    rawEntries = parsed.workspaces;
  } else {
    return { ok: false, error: 'INVALID_SCHEMA', workspaces: sanitizeWorkspacesList(existingList, { max, now }), importedCount: 0, skippedCount: 0 };
  }

  if (rawEntries.length === 0) {
    return { ok: false, error: 'NO_WORKSPACES', workspaces: sanitizeWorkspacesList(existingList, { max, now }), importedCount: 0, skippedCount: 0 };
  }

  // Strict per-entry validation before merging
  const validIncoming = [];
  let skippedCount = 0;
  for (const item of rawEntries) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      skippedCount += 1;
      continue;
    }
    if (typeof item.name !== 'string' || !item.name.trim()) {
      skippedCount += 1;
      continue;
    }
    if (item.color !== undefined && !WORKSPACE_COLORS.includes(item.color)) {
      skippedCount += 1;
      continue;
    }
    if (item.viewportMode !== undefined && !VIEWPORT_MODES.includes(item.viewportMode)) {
      skippedCount += 1;
      continue;
    }
    if (item.copyMonitorMode !== undefined && !COPY_MONITOR_MODES.includes(item.copyMonitorMode)) {
      skippedCount += 1;
      continue;
    }
    if (item.riskPresetUsd !== undefined && item.riskPresetUsd !== null && (typeof item.riskPresetUsd !== 'number' || !Number.isFinite(item.riskPresetUsd) || item.riskPresetUsd <= 0)) {
      skippedCount += 1;
      continue;
    }
    const clean = sanitizeWorkspace(item, { now, strictName: true });
    if (!clean) {
      skippedCount += 1;
      continue;
    }
    validIncoming.push(clean);
  }

  if (validIncoming.length === 0) {
    return { ok: false, error: 'NO_VALID_WORKSPACES', workspaces: sanitizeWorkspacesList(existingList, { max, now }), importedCount: 0, skippedCount };
  }

  let merged = sanitizeWorkspacesList(existingList, { max, now });
  let importedCount = 0;
  for (const ws of validIncoming) {
    const res = upsertWorkspace(merged, ws, { max, now });
    if (res.capped) {
      skippedCount += 1;
      continue;
    }
    merged = res.workspaces;
    importedCount += 1;
  }

  return { ok: true, error: null, workspaces: merged, importedCount, skippedCount };
}

function defaultArea() {
  return globalThis.chrome?.storage?.local;
}

export async function loadWorkspaces(area = defaultArea()) {
  if (!area) return [];
  const stored = await area.get([WORKSPACES_STORAGE_KEY]);
  return sanitizeWorkspacesList(stored?.[WORKSPACES_STORAGE_KEY]);
}

export async function saveWorkspaces(workspaces, area = defaultArea()) {
  if (!area) throw new Error('storage area unavailable');
  const clean = sanitizeWorkspacesList(workspaces);
  await area.set({ [WORKSPACES_STORAGE_KEY]: clean });
  return clean;
}
