import { pageStorage } from '../shared/page-storage.js';
// Per-Tab Account Lock Guard: prevents wrong-account orders across multi-tab trading.
// Pure helpers are unit-testable in Node; zero top-level DOM/chrome access, pure createElement/textContent DOM.
import { DEFAULT_THEME } from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import { WORKSPACE_COLORS, DEFAULT_WORKSPACE_COLOR, getWorkspaceColorHex } from '../shared/workspaces.js';
import { normalizeCanonicalAccountId } from '../shared/master-lock.js';
import { h, showToast } from './dom-utils.js';
import { requestLayoutReflow } from './layout-coordinator.js';
import { dispatchBridgeCommand, parseBridgePayload, formatVestAccountLabel } from './vest-live-adapter.js';

export const TAB_LOCK_STORAGE_KEY = 'vpt_tab_locked_account';
export const VEST_ACTIVE_ACCOUNT_PREFIX = 'vest-active-account:';
const POLL_INTERVAL_MS = 2000;

function normalizeAccountId(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 64) : null;
}

/**
 * Pure mismatch detector.
 * Returns `{ locked, mismatch, lockedAccountId, currentAccountId }`.
 */
export function detectAccountMismatch(lockedAccountId, currentAccountId) {
  const lockedId = normalizeAccountId(lockedAccountId);
  const currentId = normalizeAccountId(currentAccountId);
  if (!lockedId) {
    return {
      locked: false,
      mismatch: false,
      lockedAccountId: null,
      currentAccountId: currentId,
    };
  }
  return {
    locked: true,
    mismatch: !!currentId && lockedId !== currentId,
    lockedAccountId: lockedId,
    currentAccountId: currentId,
  };
}

/**
 * Pure blocking predicate mirroring `vest-page-bridge.js` POST /v3/positions/open guard.
 * Returns true ONLY when Account Lock is enabled, blockOnMismatch is true, lockedAccountId is set,
 * and activeAccountId is known and mismatches lockedAccountId.
 */
export function shouldBlockOrderForAccountLock(lockState, activeAccountId) {
  if (!lockState || lockState.enabled !== true || lockState.blockOnMismatch !== true) return false;
  const lockedId = normalizeAccountId(lockState.lockedAccountId);
  const currentId = normalizeAccountId(activeAccountId ?? lockState.currentAccountId);
  if (!lockedId || !currentId) return false;
  return lockedId !== currentId;
}

function parseAccountIdFromRawValue(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return normalizeCanonicalAccountId(raw);
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{') || trimmed.startsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string' || typeof parsed === 'number') {
        return normalizeCanonicalAccountId(parsed);
      }
      if (parsed && typeof parsed === 'object') {
        const candidate =
          parsed.accountId ??
          parsed.id ??
          parsed.activeAccountId ??
          parsed.state?.accountId ??
          parsed.state?.activeAccountId ??
          parsed.state?.id ??
          null;
        return normalizeCanonicalAccountId(candidate);
      }
    } catch {
      /* treat as plain string below */
    }
  }
  return normalizeCanonicalAccountId(trimmed);
}

function collectMatchingKeys(store, prefix) {
  if (!store || typeof store.length !== 'number' || typeof store.key !== 'function') return [];
  const keys = [];
  for (let i = 0; i < store.length; i += 1) {
    const k = store.key(i);
    if (typeof k === 'string' && k.startsWith(prefix)) keys.push(k);
  }
  return keys;
}

/**
 * Read active Vest account ID from `sessionStorage` / `localStorage` keys matching `vest-active-account:*`.
 * Pass `{ sessionOnly: true }` when strict per-tab isolation is required (avoids cross-tab localStorage bleed).
 */
export function readVestActiveAccountFromStorage(
  sessionStore = pageStorage('sessionStorage'),
  localStore = pageStorage('localStorage'),
  { sessionOnly = false } = {},
) {
  const stores = sessionOnly
    ? [['session', sessionStore]]
    : [
        ['session', sessionStore],
        ['local', localStore],
      ];
  for (const [storageName, store] of stores) {
    try {
      const keys = collectMatchingKeys(store, VEST_ACTIVE_ACCOUNT_PREFIX);
      for (const key of keys) {
        const raw = store.getItem(key);
        const accountId = parseAccountIdFromRawValue(raw);
        if (accountId) {
          return { key, storage: storageName, accountId, raw };
        }
      }
    } catch {
      /* ignore restricted storage */
    }
  }
  return null;
}

/**
 * Write `lockedAccountId` back into this tab's `sessionStorage` `vest-active-account:*` key
 * while preserving the stored format (JSON wrapper vs plain string).
 */
export function writeVestActiveAccountToStorage(
  accountId,
  sessionStore = pageStorage('sessionStorage'),
  localStore = pageStorage('localStorage'),
) {
  const id = normalizeAccountId(accountId);
  if (!id || !sessionStore || typeof sessionStore.setItem !== 'function') return false;

  try {
    const sessionKeys = collectMatchingKeys(sessionStore, VEST_ACTIVE_ACCOUNT_PREFIX);
    const localKeys = collectMatchingKeys(localStore, VEST_ACTIVE_ACCOUNT_PREFIX);
    const targetKeys = sessionKeys.length ? sessionKeys : localKeys.length ? localKeys : [`${VEST_ACTIVE_ACCOUNT_PREFIX}active`];

    for (const key of targetKeys) {
      const prevRaw = sessionStore.getItem(key) ?? localStore?.getItem?.(key) ?? null;
      let nextRaw = id;
      if (typeof prevRaw === 'string' && prevRaw.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(prevRaw);
          if (parsed && typeof parsed === 'object') {
            if (parsed.state && typeof parsed.state === 'object') {
              if ('activeAccountId' in parsed.state) parsed.state.activeAccountId = id;
              else parsed.state.accountId = id;
            } else if ('activeAccountId' in parsed) {
              parsed.activeAccountId = id;
            } else if ('accountId' in parsed) {
              parsed.accountId = id;
            } else {
              parsed.id = id;
            }
            nextRaw = JSON.stringify(parsed);
          }
        } catch {
          nextRaw = id;
        }
      } else if (typeof prevRaw === 'string' && prevRaw.trim().startsWith('"')) {
        nextRaw = JSON.stringify(id);
      }
      sessionStore.setItem(key, nextRaw);
    }
    return true;
  } catch {
    return false;
  }
}

/** Read per-tab lock record from `sessionStorage`. */
export function readTabLock(sessionStore = pageStorage('sessionStorage')) {
  try {
    const raw = sessionStore?.getItem?.(TAB_LOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const accountId = normalizeAccountId(parsed.accountId);
    if (!accountId) return null;
    return {
      accountId,
      label: typeof parsed.label === 'string' && parsed.label.trim() ? parsed.label.trim().slice(0, 40) : accountId,
      color: WORKSPACE_COLORS.includes(parsed.color) ? parsed.color : DEFAULT_WORKSPACE_COLOR,
      lockedAt: typeof parsed.lockedAt === 'string' ? parsed.lockedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** Write per-tab lock record to `sessionStorage`. */
export function writeTabLock({ accountId, label = '', color = DEFAULT_WORKSPACE_COLOR, now = new Date() } = {}, sessionStore = pageStorage('sessionStorage')) {
  const id = normalizeAccountId(accountId);
  if (!id) return null;
  const record = {
    accountId: id,
    label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 40) : id,
    color: WORKSPACE_COLORS.includes(color) ? color : DEFAULT_WORKSPACE_COLOR,
    lockedAt: now instanceof Date ? now.toISOString() : new Date().toISOString(),
  };
  try {
    sessionStore?.setItem?.(TAB_LOCK_STORAGE_KEY, JSON.stringify(record));
  } catch {
    /* ignore */
  }
  return record;
}

/** Clear per-tab lock record from `sessionStorage`. */
export function clearTabLock(sessionStore = pageStorage('sessionStorage')) {
  try {
    sessionStore?.removeItem?.(TAB_LOCK_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Per-Tab Account Lock Guard DOM controller.
 * Stores lock in `sessionStorage` so each tab locks an account independently.
 */
export function createAccountLock({
  getSettings,
  liveAdapter = null,
  getHasSession = () => false,
  onStateChange = () => {},
} = {}) {
  let lockRecord = readTabLock();
  let currentAccountId = null;
  let accountLabels = new Map();
  let pollTimer = null;
  let lastBridgeLookupAt = 0;
  let pillEl = null;
  let pillDotEl = null;
  let pillLabelEl = null;
  let bannerEl = null;
  let bannerTitleEl = null;
  let bannerMsgEl = null;
  let bannerSwitchBtn = null;
  let bannerUnlockBtn = null;
  let lastRenderSig = '';
  let lastLayoutSig = '';
  let active = false;

  const loc = () => getSettings?.()?.locale || 'zh-HK';
  const theme = () => getSettings?.()?.theme || DEFAULT_THEME;
  const tr = (k, v) => t(loc(), k, v);

  function labelFor(accountId, fallbackLabel = '') {
    if (!accountId) return '—';
    return accountLabels.get(accountId) || fallbackLabel || accountId;
  }

  function detectFromStorage() {
    const found = readVestActiveAccountFromStorage();
    if (found?.accountId) {
      currentAccountId = found.accountId;
      return currentAccountId;
    }
    return null;
  }

  async function detectFromBridgeIfNeeded() {
    if (detectFromStorage()) return;
    if (!liveAdapter?.fetchActiveAccounts || !getHasSession()) return;
    const now = Date.now();
    if (now - lastBridgeLookupAt < 15_000) return;
    lastBridgeLookupAt = now;
    try {
      const res = await liveAdapter.fetchActiveAccounts();
      if (!res?.ok || !res.data) return;
      const raw = Array.isArray(res.data)
        ? res.data
        : res.data.accounts || res.data.items || res.data.data || [];
      for (const acc of raw) {
        if (!acc || typeof acc !== 'object') continue;
        const id = normalizeAccountId(acc.accountId ?? acc.id ?? acc.account_id);
        const name = formatVestAccountLabel(acc);
        if (id && typeof name === 'string' && name.trim()) {
          accountLabels.set(id, name.trim().slice(0, 40));
        }
      }
      // NEVER guess raw[0] as currentAccountId when storage hasn't hydrated yet on page reload;
      // wait until vest-active-account:* resolves a real canonical account ID.
      render();
      notifyStateChange();
    } catch {
      /* ignore bridge fallback errors */
    }
  }

  function getState() {
    const check = detectAccountMismatch(lockRecord?.accountId || null, currentAccountId);
    return {
      ...check,
      label: lockRecord?.label || '',
      color: lockRecord?.color || null,
      colorHex: lockRecord ? getWorkspaceColorHex(lockRecord.color) : null,
      lockedAt: lockRecord?.lockedAt || null,
    };
  }

  function syncBridge(forceDisable = false) {
    const state = getState();
    const enabled = !forceDisable && active && state.locked === true;
    dispatchBridgeCommand('vpt:account-lock', {
      enabled,
      lockedAccountId: enabled ? state.lockedAccountId : null,
      currentAccountId: enabled ? state.currentAccountId : null,
      blockOnMismatch: enabled,
    });
  }

  function notifyStateChange() {
    syncBridge();
    onStateChange(getState());
  }

  const onOrderBlocked = (event) => {
    if (!active) return;
    const detail = parseBridgePayload(event?.detail);
    if (!detail) return;
    const state = getState();
    const lockedLabel = labelFor(detail.lockedAccountId || state.lockedAccountId, state.label);
    const activeLabel = labelFor(detail.activeAccountId || state.currentAccountId, detail.activeAccountId || '');
    showToast({
      message: tr('lock.mismatchBanner', { locked: lockedLabel, current: activeLabel }),
      tone: 'warn',
      timeoutMs: 5000,
    });
  };

  function removeUi() {
    const hadUi = Boolean(pillEl || bannerEl);
    pillEl?.remove();
    pillEl = null;
    pillDotEl = null;
    pillLabelEl = null;
    bannerEl?.remove();
    bannerEl = null;
    bannerTitleEl = null;
    bannerMsgEl = null;
    bannerSwitchBtn = null;
    bannerUnlockBtn = null;
    lastRenderSig = '';
    if (hadUi || (lastLayoutSig && lastLayoutSig !== '0|0')) {
      lastLayoutSig = '0|0';
      requestLayoutReflow('account-lock');
    }
  }

  function switchBackToLocked() {
    if (!lockRecord?.accountId) return;
    const ok = writeVestActiveAccountToStorage(lockRecord.accountId);
    if (ok) {
      currentAccountId = lockRecord.accountId;
      showToast({
        message: tr('lock.switchingBack', { account: labelFor(lockRecord.accountId, lockRecord.label) }),
        tone: 'success',
        timeoutMs: 2500,
      });
      render();
      notifyStateChange();
      if (typeof globalThis.location?.reload === 'function') {
        setTimeout(() => globalThis.location.reload(), 180);
      }
    }
  }

  function unlock() {
    clearTabLock();
    lockRecord = null;
    render();
    notifyStateChange();
    showToast({ message: tr('lock.unlockedToast'), timeoutMs: 2500 });
  }

  function lockAccount({ accountId, label = '', color = DEFAULT_WORKSPACE_COLOR } = {}) {
    const targetId = normalizeAccountId(accountId) || detectFromStorage() || currentAccountId;
    if (!targetId) {
      showToast({ message: tr('lock.noAccountDetected'), timeoutMs: 3000 });
      return null;
    }
    lockRecord = writeTabLock({
      accountId: targetId,
      label: label || labelFor(targetId, targetId),
      color,
    });
    render();
    notifyStateChange();
    showToast({
      message: tr('lock.lockedToast', { account: lockRecord.label }),
      tone: 'success',
      timeoutMs: 2500,
    });
    return lockRecord;
  }

  function render() {
    if (!active || typeof globalThis.document === 'undefined') {
      removeUi();
      return;
    }
    const state = getState();
    const curTheme = theme();

    // 1. Tiny lock indicator pill when locked
    if (!state.locked) {
      removeUi();
      return;
    }

    const lockedLabel = labelFor(state.lockedAccountId, state.label);
    const currentLabel = state.mismatch ? labelFor(state.currentAccountId, state.currentAccountId) : '';
    const renderSig = [
      curTheme,
      loc(),
      state.locked ? 1 : 0,
      state.mismatch ? 1 : 0,
      lockedLabel,
      currentLabel,
      state.colorHex || '',
    ].join('|');
    if (renderSig === lastRenderSig && pillEl?.isConnected && (!state.mismatch || bannerEl?.isConnected)) {
      return;
    }
    lastRenderSig = renderSig;

    const pillText = state.mismatch
      ? tr('lock.pillMismatch', { account: lockedLabel })
      : tr('lock.pillLocked', { account: lockedLabel });

    if (!pillEl || !pillEl.isConnected) {
      pillDotEl = h('span', { class: 'vpt-ws-dot' });
      pillLabelEl = h('span', {});
      pillEl = h(
        'button',
        {
          id: 'vpt-lock-pill',
          type: 'button',
          class: 'vpt-lock-pill',
          'data-vpt-ui': '1',
          'data-vpt-theme': curTheme,
          title: tr('lock.pillHint'),
          onClick: () => unlock(),
        },
        pillDotEl,
        pillLabelEl,
      );
      document.documentElement.append(pillEl);
    }
    pillEl.dataset.vptTheme = curTheme;
    pillEl.title = tr('lock.pillHint');
    pillEl.classList.toggle('vpt-lock-pill-mismatch', state.mismatch);
    pillDotEl.style.background = state.colorHex || 'var(--vpt-accent)';
    pillLabelEl.textContent = pillText;

    // 2. Non-destructive Mismatch Warning Banner at top-right near order ticket
    if (state.mismatch) {
      if (!bannerEl || !bannerEl.isConnected) {
        bannerTitleEl = h('div', { class: 'vpt-lock-banner-title' });
        bannerMsgEl = h('div', { class: 'vpt-lock-banner-msg' });
        bannerSwitchBtn = h(
          'button',
          { type: 'button', class: 'vpt-btn vpt-btn-primary vpt-btn-xs', onClick: switchBackToLocked },
          tr('lock.switchBack'),
        );
        bannerUnlockBtn = h(
          'button',
          { type: 'button', class: 'vpt-btn vpt-btn-ghost vpt-btn-xs', onClick: unlock },
          tr('lock.unlockTab'),
        );
        bannerEl = h(
          'div',
          {
            id: 'vpt-lock-banner',
            class: 'vpt-lock-banner',
            'data-vpt-ui': '1',
            'data-vpt-theme': curTheme,
            role: 'alert',
          },
          bannerTitleEl,
          bannerMsgEl,
          h('div', { class: 'vpt-lock-banner-acts' }, bannerSwitchBtn, bannerUnlockBtn),
        );
        document.documentElement.append(bannerEl);
      }
      bannerEl.dataset.vptTheme = curTheme;
      bannerTitleEl.textContent = `⚠ ${tr('lock.mismatchTitle')}`;
      bannerMsgEl.textContent = tr('lock.mismatchBanner', { locked: lockedLabel, current: currentLabel });
      bannerSwitchBtn.textContent = tr('lock.switchBack');
      bannerUnlockBtn.textContent = tr('lock.unlockTab');
    } else if (bannerEl) {
      bannerEl.remove();
      bannerEl = null;
      bannerTitleEl = null;
      bannerMsgEl = null;
      bannerSwitchBtn = null;
      bannerUnlockBtn = null;
    }

    const nextLayoutSig = `${pillEl?.isConnected ? 1 : 0}|${bannerEl?.isConnected ? 1 : 0}`;
    if (nextLayoutSig !== lastLayoutSig) {
      lastLayoutSig = nextLayoutSig;
      requestLayoutReflow('account-lock');
    }
  }

  function tick() {
    if (!active || globalThis.document?.hidden) return;
    const prevCurrent = currentAccountId;
    const prevLocked = lockRecord?.accountId || null;
    lockRecord = readTabLock();
    detectFromStorage();
    if (!currentAccountId) {
      void detectFromBridgeIfNeeded();
    }
    if (prevCurrent !== currentAccountId || prevLocked !== (lockRecord?.accountId || null)) {
      render();
      notifyStateChange();
    }
  }

  const onStorage = (e) => {
    if (!active) return;
    if (!e?.key || e.key.startsWith(VEST_ACTIVE_ACCOUNT_PREFIX) || e.key === TAB_LOCK_STORAGE_KEY) {
      tick();
    }
  };

  const onVisibility = () => {
    if (!active) return;
    if (globalThis.document?.hidden) {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
    } else {
      tick();
      if (!pollTimer) pollTimer = setInterval(tick, POLL_INTERVAL_MS);
    }
  };

  return {
    getState,
    lockAccount,
    unlock,
    syncBridge,
    refresh() {
      detectFromStorage();
      render();
      notifyStateChange();
    },
    start() {
      if (active) {
        render();
        syncBridge();
        return;
      }
      active = true;
      lockRecord = readTabLock();
      detectFromStorage();
      if (!currentAccountId) void detectFromBridgeIfNeeded();
      globalThis.window?.addEventListener?.('storage', onStorage);
      globalThis.window?.addEventListener?.('vpt:account-lock-blocked', onOrderBlocked);
      globalThis.document?.addEventListener?.('visibilitychange', onVisibility);
      if (!globalThis.document?.hidden) {
        pollTimer = setInterval(tick, POLL_INTERVAL_MS);
      }
      render();
      notifyStateChange();
    },
    destroy() {
      active = false;
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
      globalThis.window?.removeEventListener?.('storage', onStorage);
      globalThis.window?.removeEventListener?.('vpt:account-lock-blocked', onOrderBlocked);
      globalThis.document?.removeEventListener?.('visibilitychange', onVisibility);
      removeUi();
      syncBridge(true);
      onStateChange({ locked: false, mismatch: false, lockedAccountId: null, currentAccountId: null, colorHex: null });
    },
  };
}
