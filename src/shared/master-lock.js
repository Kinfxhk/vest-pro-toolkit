// Fail-Closed Master-Account Lock (pure logic + storage helpers, zero top-level DOM/chrome access).
//
// SAFETY INVARIANTS:
// - The user's explicitly selected Master identity (`masterAccountId`) is persisted in `chrome.storage.local`
//   and NEVER silently switched or auto-fallback'd to `accounts[0]` or a follower tab on disconnect,
//   page reload, or MV3 service-worker sleep/wake.
// - Runtime Master verification binds BOTH `tabId` AND canonical `accountId`.
// - If the Master tab closes, disconnects, reloads onto a different account, or the locked Master disappears
//   from active Vest accounts, copying is IMMEDIATELY disarmed (fail-closed) until the user explicitly
//   re-confirms or re-selects Master.
// - Partial/loading DOM or storage reads (empty / placeholder / sentinel strings) are ignored until a valid
//   canonical account ID is resolved.

export const MASTER_LOCK_STORAGE_KEY = 'vpt_master_lock_state';

export const MASTER_DISARM_REASONS = Object.freeze({
  TAB_CLOSED: 'master_tab_closed',
  ACCOUNT_MISMATCH: 'master_account_mismatch',
  DISCONNECTED: 'master_disconnected',
  MISSING_FROM_ACCOUNTS: 'master_missing_from_accounts',
  UNCONFIRMED: 'unconfirmed',
});

const INVALID_ACCOUNT_SENTINELS = new Set([
  '',
  'master',
  'unknown',
  'loading',
  'loading...',
  'null',
  'undefined',
  'none',
  'n/a',
  'na',
  '-',
  '--',
  '—',
  '...',
  'pending',
  'syncing',
]);

export const DEFAULT_MASTER_LOCK_STATE = Object.freeze({
  masterAccountId: null,
  masterTabId: null,
  armed: false,
  disarmedReason: null,
  mismatchAccountId: null,
  confirmedAt: null,
  disarmedAt: null,
  updatedAt: null,
  revision: 0,
  tabRegistry: Object.freeze({}),
});

/**
 * Validate and normalize a canonical Vest account ID.
 * Rejects empty strings, whitespace, default placeholder `'master'`, and partial/loading DOM sentinels.
 */
export function normalizeCanonicalAccountId(val) {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return String(val);
  }
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 64) return null;
  if (INVALID_ACCOUNT_SENTINELS.has(trimmed.toLowerCase())) return null;
  // Reject obvious loading/UI fragments containing whitespace or control chars
  if (/[\s\u0000-\u001f]/.test(trimmed)) return null;
  return trimmed;
}

export function isValidCanonicalAccountId(val) {
  return normalizeCanonicalAccountId(val) !== null;
}

function normalizeTabId(val) {
  const n = typeof val === 'number' ? val : typeof val === 'string' && /^\d+$/.test(val.trim()) ? Number(val.trim()) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function sanitizeTabRegistry(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const entries = Object.entries(raw).slice(0, 64);
  for (const [k, v] of entries) {
    const tid = normalizeTabId(k);
    if (tid === null || !v || typeof v !== 'object') continue;
    const accountId = normalizeCanonicalAccountId(v.accountId);
    if (!accountId) continue;
    const lastSeenAt = typeof v.lastSeenAt === 'number' && Number.isFinite(v.lastSeenAt) ? v.lastSeenAt : 0;
    out[String(tid)] = { accountId, lastSeenAt };
  }
  return out;
}

export function sanitizeMasterLockState(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const masterAccountId = normalizeCanonicalAccountId(r.masterAccountId);
  const masterTabId = masterAccountId ? normalizeTabId(r.masterTabId) : null;
  const armed = Boolean(masterAccountId) && r.armed === true;
  const disarmedReason =
    !armed && typeof r.disarmedReason === 'string' && r.disarmedReason.trim()
      ? r.disarmedReason.trim().slice(0, 64)
      : null;
  const mismatchAccountId =
    disarmedReason === MASTER_DISARM_REASONS.ACCOUNT_MISMATCH
      ? normalizeCanonicalAccountId(r.mismatchAccountId)
      : null;
  return {
    masterAccountId,
    masterTabId,
    armed,
    disarmedReason,
    mismatchAccountId,
    confirmedAt: typeof r.confirmedAt === 'string' ? r.confirmedAt : null,
    disarmedAt: typeof r.disarmedAt === 'string' ? r.disarmedAt : null,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : null,
    revision: Number.isSafeInteger(r.revision) && r.revision > 0 ? r.revision : 0,
    tabRegistry: sanitizeTabRegistry(r.tabRegistry),
  };
}

/**
 * Explicitly confirm / lock Master identity (`masterAccountId`) and bind it to `tabId` (when known).
 * This is the ONLY state transition that sets `armed = true` or changes `masterAccountId`.
 */
export function confirmMasterLock(prevState, { masterAccountId, tabId = null, now = Date.now() } = {}) {
  const cur = sanitizeMasterLockState(prevState);
  const canonId = normalizeCanonicalAccountId(masterAccountId);
  if (!canonId) {
    return { state: cur, ok: false, error: 'invalid_master_account_id' };
  }
  const tid = normalizeTabId(tabId);
  const iso = new Date(now).toISOString();
  const nextRegistry = { ...cur.tabRegistry };
  if (tid !== null) {
    nextRegistry[String(tid)] = { accountId: canonId, lastSeenAt: now };
  }
  const next = {
    ...cur,
    masterAccountId: canonId,
    masterTabId: tid !== null ? tid : cur.masterAccountId === canonId ? cur.masterTabId : null,
    armed: true,
    disarmedReason: null,
    mismatchAccountId: null,
    confirmedAt: iso,
    disarmedAt: null,
    updatedAt: iso,
    tabRegistry: nextRegistry,
  };
  return { state: next, ok: true, error: null };
}

/**
 * Fail-closed disarm: pauses copying immediately while PRESERVING `masterAccountId`.
 * NEVER promotes another account or clears the user's configured `masterAccountId`.
 */
export function disarmMasterLock(
  prevState,
  { reason = MASTER_DISARM_REASONS.DISCONNECTED, mismatchAccountId = null, clearTabId = false, now = Date.now() } = {},
) {
  const cur = sanitizeMasterLockState(prevState);
  if (!cur.masterAccountId) {
    return { state: cur, changed: false };
  }
  const cleanReason =
    typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 64) : MASTER_DISARM_REASONS.DISCONNECTED;
  const cleanMismatch =
    cleanReason === MASTER_DISARM_REASONS.ACCOUNT_MISMATCH ? normalizeCanonicalAccountId(mismatchAccountId) : null;

  // Avoid redundant writes if already disarmed for the exact same reason & mismatch
  if (
    cur.armed === false &&
    cur.disarmedReason === cleanReason &&
    cur.mismatchAccountId === cleanMismatch &&
    (!clearTabId || cur.masterTabId === null)
  ) {
    return { state: cur, changed: false };
  }

  const iso = new Date(now).toISOString();
  const next = {
    ...cur,
    masterTabId: clearTabId ? null : cur.masterTabId,
    armed: false,
    disarmedReason: cleanReason,
    mismatchAccountId: cleanMismatch,
    disarmedAt: iso,
    updatedAt: iso,
  };
  return { state: next, changed: true };
}

/**
 * Register a tab's resolved canonical `accountId` (e.g. on page load, reload, heartbeat, or account switch).
 *
 * INVARIANTS:
 * 1. Partial/loading scrapes (`accountId` empty/invalid) are IGNORED without mutating state.
 * 2. Follower tabs NEVER hijack or promote themselves to Master (even after SW wake).
 * 3. If the bound `masterTabId` reloads or switches to a DIFFERENT canonical `accountId`,
 *    immediately fail-closed disarm (`master_account_mismatch`) while preserving `masterAccountId`.
 * 4. If `masterAccountId` is configured and armed with `masterTabId === null`, and this tab resolves
 *    the exact matching `masterAccountId`, bind `masterTabId = tabId`.
 */
export function registerTabIdentity(prevState, { tabId, accountId, now = Date.now() } = {}) {
  const cur = sanitizeMasterLockState(prevState);
  const tid = normalizeTabId(tabId);
  const canonId = normalizeCanonicalAccountId(accountId);
  if (tid === null || !canonId) {
    return { state: cur, changed: false, ignored: true, reason: tid === null ? 'invalid_tab_id' : 'invalid_account_id' };
  }

  const key = String(tid);
  const nextRegistry = {
    ...cur.tabRegistry,
    [key]: { accountId: canonId, lastSeenAt: now },
  };
  const iso = new Date(now).toISOString();

  // Case 1: Bound Master tab now reports a DIFFERENT canonical account -> FAIL-CLOSED DISARM!
  if (cur.masterAccountId && cur.masterTabId !== null && tid === cur.masterTabId && canonId !== cur.masterAccountId) {
    return {
      state: {
        ...cur,
        masterTabId: null,
        armed: false,
        disarmedReason: MASTER_DISARM_REASONS.ACCOUNT_MISMATCH,
        mismatchAccountId: canonId,
        disarmedAt: iso,
        updatedAt: iso,
        tabRegistry: nextRegistry,
      },
      changed: true,
      ignored: false,
      disarmed: true,
      reason: MASTER_DISARM_REASONS.ACCOUNT_MISMATCH,
    };
  }

  // Case 2: Master is configured and armed, tabId was unbound (e.g. fresh confirmation from popup or tab reload),
  // and this tab has the exact matching canonical Master accountId -> bind masterTabId.
  if (cur.masterAccountId && cur.armed && cur.masterTabId === null && canonId === cur.masterAccountId) {
    return {
      state: {
        ...cur,
        masterTabId: tid,
        updatedAt: iso,
        tabRegistry: nextRegistry,
      },
      changed: true,
      ignored: false,
      disarmed: false,
      reason: null,
    };
  }

  // Case 3: Master tab reloaded with the SAME canonical accountId, OR a follower tab sent a heartbeat.
  // NEVER alter masterAccountId or masterTabId!
  return {
    state: {
      ...cur,
      updatedAt: iso,
      tabRegistry: nextRegistry,
    },
    changed: true,
    ignored: false,
    disarmed: false,
    reason: null,
  };
}

/**
 * Handle `chrome.tabs.onRemoved(tabId)`.
 * If the closed tab was the bound `masterTabId`, immediately fail-closed disarm (`master_tab_closed`)
 * while preserving `masterAccountId`. NEVER promotes any active follower tab!
 */
export function handleMasterTabRemoved(prevState, tabId, { now = Date.now() } = {}) {
  const cur = sanitizeMasterLockState(prevState);
  const tid = normalizeTabId(tabId);
  if (tid === null) return { state: cur, changed: false, disarmed: false };

  const key = String(tid);
  const hadTab = Object.prototype.hasOwnProperty.call(cur.tabRegistry, key);
  const isMasterTab = cur.masterTabId !== null && cur.masterTabId === tid;
  if (!hadTab && !isMasterTab) {
    return { state: cur, changed: false, disarmed: false };
  }

  const nextRegistry = { ...cur.tabRegistry };
  delete nextRegistry[key];
  const iso = new Date(now).toISOString();

  if (isMasterTab) {
    return {
      state: {
        ...cur,
        masterTabId: null,
        armed: false,
        disarmedReason: MASTER_DISARM_REASONS.TAB_CLOSED,
        mismatchAccountId: null,
        disarmedAt: iso,
        updatedAt: iso,
        tabRegistry: nextRegistry,
      },
      changed: true,
      disarmed: true,
    };
  }

  return {
    state: {
      ...cur,
      updatedAt: iso,
      tabRegistry: nextRegistry,
    },
    changed: true,
    disarmed: false,
  };
}

/**
 * Verify that the persisted `masterAccountId` is still present in the returned active Vest accounts list.
 * If missing, immediately fail-closed disarm (`master_missing_from_accounts`) — NEVER fallback to `accounts[0]`!
 */
export function verifyMasterPresenceInAccounts(prevState, accountsList, { now = Date.now() } = {}) {
  const cur = sanitizeMasterLockState(prevState);
  if (!cur.masterAccountId || !Array.isArray(accountsList) || accountsList.length === 0) {
    return { state: cur, changed: false, missing: false };
  }
  const present = accountsList.some((acc) => {
    const id = normalizeCanonicalAccountId(acc?.accountId ?? acc?.id ?? acc?.account_id);
    return id === cur.masterAccountId;
  });
  if (present) {
    return { state: cur, changed: false, missing: false };
  }
  const res = disarmMasterLock(cur, {
    reason: MASTER_DISARM_REASONS.MISSING_FROM_ACCOUNTS,
    clearTabId: false,
    now,
  });
  return { state: res.state, changed: res.changed, missing: true };
}

/**
 * Fail-closed runtime verification predicate before forwarding ANY Master order to followers.
 */
export function evaluateMasterCopyPermission(
  lockState,
  { configuredMasterId = '', eventAccountId = '', tabId = null } = {},
) {
  const st = sanitizeMasterLockState(lockState);
  const cfgMaster = normalizeCanonicalAccountId(configuredMasterId);
  const evtAcct = normalizeCanonicalAccountId(eventAccountId);
  const tid = normalizeTabId(tabId);

  if (st.masterAccountId) {
    if (!st.armed) {
      return { allowed: false, reason: st.disarmedReason || 'master_lock_disarmed' };
    }
    if (cfgMaster && cfgMaster !== st.masterAccountId) {
      return { allowed: false, reason: 'master_lock_mismatch' };
    }
    if (!evtAcct) {
      return { allowed: false, reason: 'unknown_account' };
    }
    if (evtAcct !== st.masterAccountId) {
      return { allowed: false, reason: 'non_master_account' };
    }
    if (st.masterTabId !== null && tid !== st.masterTabId) {
      return { allowed: false, reason: 'non_master_tab' };
    }
    return { allowed: true, reason: null };
  }

  // No Master Lock state yet (e.g. legacy/dry-run config): still enforce canonical match if configuredMasterId is set
  if (cfgMaster) {
    if (!evtAcct) return { allowed: false, reason: 'unknown_account' };
    if (evtAcct !== cfgMaster) return { allowed: false, reason: 'non_master_account' };
  }
  return { allowed: true, reason: null };
}

function defaultArea() {
  return globalThis.chrome?.storage?.local;
}

export async function loadMasterLockState(area = defaultArea()) {
  // Only a successful read can establish that no lock has been configured.
  if (typeof area?.get !== 'function') throw new Error('Master lock storage unavailable');
  const stored = await area.get([MASTER_LOCK_STORAGE_KEY]);
  return sanitizeMasterLockState(stored[MASTER_LOCK_STORAGE_KEY]);
}

export async function saveMasterLockState(state, area = defaultArea()) {
  const clean = sanitizeMasterLockState(state);
  if (typeof area?.set !== 'function') throw new Error('Master lock storage unavailable');
  // The service serializes read/modify/write. Persist the order of writes even
  // when the clock repeats a millisecond or the worker restarts.
  if (clean.revision === Number.MAX_SAFE_INTEGER) throw new Error('Master lock revision exhausted');
  clean.revision += 1;
  await area.set({ [MASTER_LOCK_STORAGE_KEY]: clean });
  return clean;
}

/**
 * Serialized, MV3-service-worker-restart-safe Master-Lock controller.
 * Every operation reads fresh state from `chrome.storage.local` so SW sleep/wake NEVER loses state
 * and concurrent tab messages NEVER race.
 */
export function createMasterLockService({ area = null, now = Date.now } = {}) {
  const getArea = () => area || defaultArea();
  let queue = Promise.resolve();

  const enqueue = (fn) => {
    const run = () => fn();
    queue = queue.then(run, run);
    return queue;
  };

  return {
    getState() {
      return enqueue(() => loadMasterLockState(getArea()));
    },

    confirmMaster({ masterAccountId, tabId = null } = {}) {
      return enqueue(async () => {
        const cur = await loadMasterLockState(getArea());
        const res = confirmMasterLock(cur, { masterAccountId, tabId, now: now() });
        if (!res.ok) return { ok: false, error: res.error, state: cur };
        const saved = await saveMasterLockState(res.state, getArea());
        return { ok: true, state: saved };
      });
    },

    disarm({ reason = MASTER_DISARM_REASONS.DISCONNECTED, mismatchAccountId = null, clearTabId = false } = {}) {
      return enqueue(async () => {
        const cur = await loadMasterLockState(getArea());
        const res = disarmMasterLock(cur, { reason, mismatchAccountId, clearTabId, now: now() });
        if (!res.changed) return { ok: true, changed: false, state: cur };
        const saved = await saveMasterLockState(res.state, getArea());
        return { ok: true, changed: true, state: saved };
      });
    },

    registerTab({ tabId, accountId } = {}) {
      return enqueue(async () => {
        const cur = await loadMasterLockState(getArea());
        const res = registerTabIdentity(cur, { tabId, accountId, now: now() });
        if (!res.changed) return { ok: true, ignored: res.ignored === true, disarmed: false, reason: res.reason || null, state: cur };
        const saved = await saveMasterLockState(res.state, getArea());
        return { ok: true, ignored: false, disarmed: res.disarmed === true, reason: res.reason || null, state: saved };
      });
    },

    onTabRemoved(tabId) {
      return enqueue(async () => {
        const cur = await loadMasterLockState(getArea());
        const res = handleMasterTabRemoved(cur, tabId, { now: now() });
        if (!res.changed) return { ok: true, changed: false, disarmed: false, state: cur };
        const saved = await saveMasterLockState(res.state, getArea());
        return { ok: true, changed: true, disarmed: res.disarmed === true, state: saved };
      });
    },
  };
}
