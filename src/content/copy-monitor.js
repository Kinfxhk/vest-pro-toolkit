// Independent Floating "Trade Copy Monitor" Window (v1.2.7-beta.1 Dynamic Island UX).
// Supports Dynamic Island collapsed pill (top-header slot), transient Hover Preview with 260ms leave grace,
// Click-to-Pin expanded floating window, full free dragging with saved coordinates, and 1-click Re-Dock to Header.
// Live Vest v3 polling (configurable 1-30s, paused when tab hidden, backoff on errors) + 1-click Live/Dry-Run switch,
// All BE, 2-click 4s-confirm Flatten All, per-account BE / 2-click Close / Pause / Daily Max Loss & Profit Lock Guards,
// and seamless Dry-Run sample fallback when Dry-Run or logged out. Pure DOM construction, zero top-level DOM/chrome access.
import {
  DEFAULT_THEME,
  DEFAULT_COPY_MONITOR_MODE,
  COPY_MONITOR_POLL_PRESETS,
  DEFAULT_COPY_MONITOR_POLL_SEC,
  MAX_FOLLOWERS,
  ZERO_OBSTRUCTION_LAYOUT,
} from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import { fmtUsd, fmtNum, fmtQty, parseNumber } from '../shared/format.js';
import { formatRefCurrency } from '../shared/currency.js';
import {
  computeMagneticSnap,
  computeLinkedPairPositions,
  readMagneticDockState,
  writeMagneticDockState,
  detectVestDockLandmarks,
  MAGNETIC_DOCK_SYNC_EVENT,
} from '../shared/magnetic-dock.js';
import {
  buildExecutionModePatch,
  buildFeatureTogglePatch,
  isFeatureActive,
  isCopierLive,
  sanitizeCopyMonitorPollSec,
} from '../shared/settings.js';
import {
  summarizeAccounts,
  applyAccountAction,
  createSampleMonitorAccounts,
  buildAccountsFromCopierSettings,
} from '../shared/copy-monitor-state.js';
import { h, debounce, showToast, showSnapGhost, hideSnapGhost } from './dom-utils.js';
import { requestLayoutReflow } from './layout-coordinator.js';
import { recordError } from '../shared/error-log.js';
import { clampHudPosition } from './risk-panel.js';
import { readVestActiveAccountFromStorage } from './account-lock.js';
import {
  isValidCanonicalAccountId,
  verifyMasterPresenceInAccounts,
  MASTER_DISARM_REASONS,
} from '../shared/master-lock.js';
import {
  normalizeVestAccountsAndPositions,
  fetchAllAccountsPositions,
  fetchAllAccountsOpenOrders,
  parseVestTitlePrice,
  extractTickerPrices,
  resolveCanonicalPriceSymbol,
} from './vest-live-adapter.js';
import { normalizeWatchlistSymbol } from '../shared/watchlist-presets.js';

const DRAG_THRESHOLD_PX = 4;
const CONFIRM_TIMEOUT_MS = 4000;
const MAX_POLL_BACKOFF_MS = 30000;
const POST_CLOSE_POLL_DELAY_MS = 1200;
const POST_CLOSE_REVERIFY_DELAY_MS = 3000;
const TICKER_CACHE_TTL_MS = 2500;
const ACCOUNTS_CACHE_TTL_MS = 30000;
const OPEN_ORDERS_CACHE_TTL_MS = 12000;
const TITLE_TICK_THROTTLE_MS = 250;

/** Canonicalize Vest UI slugs (NAS100-PERP) and exchange symbols (NDX-USD-PERP) to one price key. */
function canonicalLiveSymbol(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  return resolveCanonicalPriceSymbol(s) || normalizeWatchlistSymbol(s);
}
const WATCHDOG_INTERVAL_MS = 15000;
const STUCK_POLL_THRESHOLD_MS = 25000;
const POLL_ERROR_LOG_THROTTLE_MS = 60000;
export const DYNAMIC_ISLAND_LEAVE_DELAY_MS = 260;

/**
 * Compact USD formatting strictly for the collapsed Dynamic Island pill so 20x $100K ($2M+)
 * multi-account portfolios stay compact without colliding with Vest's top header buttons.
 * - |n| >= 1,000,000 -> $2.30M / -$1.25M
 * - |n| >= 10,000    -> $128.4K / -$45.2K
 * - |n| < 10,000     -> exact 2-decimal comma format ($2,098.24 / -$0.09)
 */
export function formatCompactUsd(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return fmtUsd(n);
}

/**
 * Compact signed USD formatting strictly for the collapsed Dynamic Island pill uPnL readout.
 * - |n| >= 1,000,000 -> +$2.30M / -$1.25M
 * - |n| >= 10,000    -> +$297.0K / -$45.2K
 * - |n| < 10,000     -> exact 2-decimal signed comma format (+$125.50 / -$0.09)
 */
export function formatCompactSignedUsd(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : n > 0 ? '+' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return fmtUsd(n, { sign: true });
}

/**
 * Rate-limit protection for large multi-account fleets: when polling >= 12 accounts,
 * floor the poll interval at 3000ms to prevent Vest API gateway HTTP 429 throttling.
 */
export function computeEffectivePollMs(requestedMs, accountCount) {
  const base = Math.max(1000, Number.isFinite(requestedMs) ? requestedMs : DEFAULT_COPY_MONITOR_POLL_SEC * 1000);
  const count = Number.isFinite(accountCount) ? accountCount : 0;
  return count >= 12 ? Math.max(base, 3000) : base;
}

/**
 * Pure watchdog recovery predicate for Copy Monitor live polling (unit-testable in Node).
 * Returns true when polling should be forcibly restarted:
 * - `pollInFlight` has been stuck for > 25,000ms (e.g. hung request across sleep/Wi-Fi drop)
 * - `!pollInFlight && !hasTimer` (timer chain broke after visibility/focus transition)
 * - `!pollInFlight && hasTimer` but `lastPollFinishedAt` is stale (> max(pollMs * 3, 30,000ms))
 */
export function shouldWatchdogRecover({
  pollInFlight = false,
  hasTimer = false,
  now = Date.now(),
  pollStartedAt = 0,
  lastPollFinishedAt = 0,
  lastPollProgressAt = 0,
  pollMs = DEFAULT_COPY_MONITOR_POLL_SEC * 1000,
} = {}) {
  const currentNow = Number.isFinite(now) ? now : Date.now();
  if (pollInFlight) {
    // Multi-wave fan-outs (31 accounts × positions/orders/balances) stay healthy while
    // any wave is still reporting progress. Callers that omit lastPollProgressAt keep
    // the original pollStartedAt stuck-check.
    const progressAt =
      Number.isFinite(lastPollProgressAt) && lastPollProgressAt > 0 ? lastPollProgressAt : pollStartedAt;
    return Number.isFinite(progressAt) && progressAt > 0 && currentNow - progressAt > STUCK_POLL_THRESHOLD_MS;
  }
  if (!hasTimer) {
    return true;
  }
  const safePollMs = Math.max(1000, Number.isFinite(pollMs) ? pollMs : DEFAULT_COPY_MONITOR_POLL_SEC * 1000);
  const staleThresholdMs = Math.max(safePollMs * 3, MAX_POLL_BACKOFF_MS);
  if (Number.isFinite(lastPollFinishedAt) && lastPollFinishedAt > 0 && currentNow - lastPollFinishedAt > staleThresholdMs) {
    return true;
  }
  return false;
}

/**
 * Structural layout key for Copy Monitor. Content ticks (open/close, drift, PnL)
 * must not change it — those used to schedule a reflow that rewrote top/maxHeight.
 */
export function copyMonitorLayoutSignature({ mode = 'mini', visualMode = 'island', hasManualPosition = false } = {}) {
  const shell = mode === 'expanded' || visualMode === 'pinned' ? 'expanded' : mode === 'hidden' ? 'hidden' : 'mini';
  return `${shell}|${hasManualPosition ? 'manual' : 'auto'}`;
}

/**
 * Pure zero-obstruction default dock coordinates for Copy Monitor (unit-testable in Node).
 * - 'mini' docks in Vest's empty top header dead-space (top: 9px, left: 730px, height: 34px) on desktop >= 1200px.
 * - 'expanded' docks at bottom-left above footer (bottom: 44px, left: 72px) so TradingView candles stay unobstructed.
 */
export function getCopyMonitorDefaultDock(monitorMode = DEFAULT_COPY_MONITOR_MODE, viewportWidth = 1440) {
  const isDesktop = typeof viewportWidth === 'number' && viewportWidth >= ZERO_OBSTRUCTION_LAYOUT.desktopMinWidth;
  if (monitorMode === 'mini') {
    return isDesktop ? ZERO_OBSTRUCTION_LAYOUT.copyMonitorMini.desktop : ZERO_OBSTRUCTION_LAYOUT.copyMonitorMini.narrow;
  }
  return isDesktop ? ZERO_OBSTRUCTION_LAYOUT.copyMonitorExpanded.desktop : ZERO_OBSTRUCTION_LAYOUT.copyMonitorExpanded.narrow;
}

/**
 * Compute viewport-safe offset for the Hover Preview panel relative to the Dynamic Island pill (pure, unit-testable).
 * Opens cleanly below the pill by default; flips above if near viewport bottom; clamps horizontally to stay onscreen.
 */
export function computePreviewPanelOffset({
  pillRect = { left: 730, top: 9, width: 260, height: 34, bottom: 43 },
  panelWidth = 600,
  panelHeight = 340,
  viewportWidth = 1440,
  viewportHeight = 860,
  gap = 8,
  margin = 12,
} = {}) {
  const safeVw = Math.max(320, Number(viewportWidth) || 1440);
  const safeVh = Math.max(320, Number(viewportHeight) || 860);
  const effectiveW = Math.min(Math.max(240, Number(panelWidth) || 600), safeVw - margin * 2);
  const effectiveH = Math.max(120, Number(panelHeight) || 340);
  const pLeft = Number(pillRect?.left) || 0;
  const pTop = Number(pillRect?.top) || 0;
  const pHeight = Number(pillRect?.height) || 34;
  const pBottom = typeof pillRect?.bottom === 'number' ? pillRect.bottom : pTop + pHeight;

  const maxAbsLeft = Math.max(margin, safeVw - effectiveW - margin);
  const clampedAbsLeft = Math.min(Math.max(pLeft, margin), maxAbsLeft);
  const left = Math.round(clampedAbsLeft - pLeft);

  const spaceBelow = safeVh - pBottom - gap - margin;
  const spaceAbove = pTop - gap - margin;
  const placement = spaceBelow >= effectiveH || spaceBelow >= spaceAbove ? 'below' : 'above';

  return {
    left,
    gap,
    placement,
  };
}

/**
 * Pure Dynamic Island state machine for Copy Monitor (unit-testable in Node).
 * Manages:
 * - Collapsed Island (`mode: 'mini', hoverPreview: false`) -> `visualMode: 'island'`
 * - Transient Hover Preview (`mode: 'mini', hoverPreview: true`) -> `visualMode: 'preview'`
 * - Pinned Floating Window (`mode: 'expanded'`) -> `visualMode: 'pinned'`
 * - 260ms grace-delay leave collapse with re-enter cancel and active-interaction / drag guards
 * - 1-click Dock to Header reset (`copyMonitorPosition: null, copyMonitorMode: 'mini'`)
 */
export function createDynamicIslandState({
  mode: initialMode = DEFAULT_COPY_MONITOR_MODE,
  position: initialPosition = null,
  leaveDelayMs = DYNAMIC_ISLAND_LEAVE_DELAY_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  onChange = () => {},
} = {}) {
  let mode = initialMode === 'expanded' ? 'expanded' : initialMode === 'hidden' ? 'hidden' : 'mini';
  let hoverPreview = false;
  let pointerInside = false;
  let interacting = false;
  let dragging = false;
  let position = initialPosition || null;
  let leaveTimer = null;

  function getVisualMode() {
    if (mode === 'hidden') return 'hidden';
    if (mode === 'expanded') return 'pinned';
    return hoverPreview ? 'preview' : 'island';
  }

  function getState() {
    return {
      mode,
      hoverPreview,
      visualMode: getVisualMode(),
      pointerInside,
      interacting,
      dragging,
      position,
      hasPendingLeaveTimer: leaveTimer !== null,
    };
  }

  function cancelLeaveTimer() {
    if (leaveTimer !== null) {
      clearTimer(leaveTimer);
      leaveTimer = null;
    }
  }

  function scheduleLeaveCollapse() {
    cancelLeaveTimer();
    if (mode !== 'mini' || !hoverPreview) return;
    if (pointerInside || dragging || interacting) return;
    leaveTimer = setTimer(() => {
      leaveTimer = null;
      if (pointerInside || dragging || interacting || mode !== 'mini' || !hoverPreview) return;
      hoverPreview = false;
      onChange('hover_collapse', getState());
    }, leaveDelayMs);
  }

  return {
    getState,
    cancelLeaveTimer,
    enterHover() {
      pointerInside = true;
      cancelLeaveTimer();
      if (mode === 'mini' && !dragging && !hoverPreview) {
        hoverPreview = true;
        onChange('hover_open', getState());
      }
      return getState();
    },
    leaveHover({ isInteractiveActive = false } = {}) {
      pointerInside = false;
      if (mode !== 'mini' || !hoverPreview) {
        cancelLeaveTimer();
        return getState();
      }
      if (dragging || interacting || isInteractiveActive) {
        cancelLeaveTimer();
        return getState();
      }
      scheduleLeaveCollapse();
      return getState();
    },
    setInteracting(active) {
      interacting = Boolean(active);
      if (interacting) {
        cancelLeaveTimer();
      } else if (!pointerInside && !dragging && mode === 'mini' && hoverPreview) {
        scheduleLeaveCollapse();
      }
      return getState();
    },
    setDragging(active) {
      dragging = Boolean(active);
      if (dragging) {
        cancelLeaveTimer();
      }
      return getState();
    },
    pinExpanded() {
      cancelLeaveTimer();
      mode = 'expanded';
      hoverPreview = false;
      const state = getState();
      onChange('pin', state);
      return {
        settingsPatch: { copyMonitorMode: 'expanded' },
        state,
      };
    },
    collapseToMini() {
      cancelLeaveTimer();
      mode = 'mini';
      hoverPreview = false;
      const state = getState();
      onChange('mini', state);
      return {
        settingsPatch: { copyMonitorMode: 'mini' },
        state,
      };
    },
    setPosition(nextPos) {
      position = nextPos || null;
      return getState();
    },
    dockToHeader() {
      cancelLeaveTimer();
      position = null;
      mode = 'mini';
      hoverPreview = false;
      dragging = false;
      interacting = false;
      const state = getState();
      onChange('dock_header', state);
      return {
        settingsPatch: { copyMonitorMode: 'mini', copyMonitorPosition: null },
        state,
      };
    },
    syncFromSettings({ copyMonitorMode, copyMonitorPosition } = {}) {
      const nextMode = copyMonitorMode === 'expanded' ? 'expanded' : copyMonitorMode === 'hidden' ? 'hidden' : 'mini';
      mode = nextMode;
      if (mode !== 'mini') {
        cancelLeaveTimer();
        hoverPreview = false;
      }
      position = copyMonitorPosition || null;
      return getState();
    },
    destroy() {
      cancelLeaveTimer();
    },
  };
}

function isInteractiveControl(el) {
  const tag = el?.tagName?.toUpperCase?.();
  return tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA';
}

/**
 * Pure helper to promote `targetAccount` to Master in `copier` settings:
 * sets `masterAccountId = targetAccount.accountId`, removes the new Master from `followers`,
 * and demotes the previous Master into `followers` with `enabled: false, paused: false` (safe default).
 * Unit-testable in Node.
 */
export function buildSwitchMasterCopierPatch(currentCopier = {}, targetAccount = null, allAccounts = []) {
  const targetId =
    typeof targetAccount === 'string'
      ? targetAccount.trim()
      : String(targetAccount?.accountId ?? '').trim();
  if (!targetId) return null;

  const copier = currentCopier && typeof currentCopier === 'object' ? currentCopier : {};
  const list = Array.isArray(allAccounts) ? allAccounts : [];
  const targetMeta =
    (typeof targetAccount === 'object' && targetAccount) ||
    list.find((a) => String(a?.accountId || '').trim() === targetId) ||
    null;

  const existingFollowers = Array.isArray(copier.followers) ? copier.followers : [];
  const configuredMasterId = typeof copier.masterAccountId === 'string' ? copier.masterAccountId.trim() : '';
  const prevMasterFromList =
    list.find((a) => a?.role === 'master' && String(a?.accountId || '').trim() !== targetId) || null;
  const prevMasterId =
    (prevMasterFromList && String(prevMasterFromList.accountId).trim()) ||
    (configuredMasterId && configuredMasterId !== 'master' && configuredMasterId !== targetId ? configuredMasterId : '');

  const prevMasterMeta =
    prevMasterFromList ||
    (prevMasterId ? list.find((a) => String(a?.accountId || '').trim() === prevMasterId) || null : null);

  const seen = new Set([targetId]);
  const nextFollowers = [];
  for (const f of existingFollowers) {
    if (!f || typeof f !== 'object') continue;
    const fId = String(f.accountId || '').trim();
    if (!fId || seen.has(fId)) continue;
    seen.add(fId);
    if (prevMasterId && fId === prevMasterId) {
      nextFollowers.push({
        ...f,
        ...(prevMasterMeta?.name ? { label: prevMasterMeta.name } : {}),
        enabled: false,
        paused: false,
      });
    } else {
      nextFollowers.push({ ...f });
    }
  }

  if (prevMasterId && !seen.has(prevMasterId)) {
    const prevEquity =
      prevMasterMeta && typeof prevMasterMeta.initialCapital === 'number' && prevMasterMeta.initialCapital > 0
        ? prevMasterMeta.initialCapital
        : prevMasterMeta && typeof prevMasterMeta.balanceUsd === 'number' && prevMasterMeta.balanceUsd > 0
          ? prevMasterMeta.balanceUsd
          : typeof copier.masterEquity === 'number' && copier.masterEquity > 0
            ? copier.masterEquity
            : 10000;
    nextFollowers.unshift({
      accountId: prevMasterId,
      ...(prevMasterMeta?.name ? { label: prevMasterMeta.name } : {}),
      enabled: false,
      paused: false,
      sizingMode: 'multiplier',
      fixedQty: 0.1,
      multiplier: 1,
      equity: prevEquity,
      maxDailyLossUsd: prevMasterMeta && prevMasterMeta.maxDailyLossUsd > 0 ? prevMasterMeta.maxDailyLossUsd : 0,
      dailyProfitLockUsd: prevMasterMeta && prevMasterMeta.dailyProfitLockUsd > 0 ? prevMasterMeta.dailyProfitLockUsd : 0,
    });
  }

  const nextMasterEquity =
    targetMeta && typeof targetMeta.initialCapital === 'number' && targetMeta.initialCapital > 0
      ? targetMeta.initialCapital
      : targetMeta && typeof targetMeta.balanceUsd === 'number' && targetMeta.balanceUsd > 0
        ? targetMeta.balanceUsd
        : typeof copier.masterEquity === 'number' && copier.masterEquity > 0
          ? copier.masterEquity
          : 10000;

  return {
    ...copier,
    masterAccountId: targetId,
    masterEquity: nextMasterEquity,
    followers: nextFollowers.slice(0, MAX_FOLLOWERS),
  };
}

function normalizeDriftSide(side) {
  const raw = String(side || '').trim().toUpperCase();
  if (raw === 'LONG' || raw === 'BUY') return 'LONG';
  if (raw === 'SHORT' || raw === 'SELL') return 'SHORT';
  return '';
}

function buildOpenPositionSignatureSet(row) {
  const sigs = new Set();
  if (!row || typeof row !== 'object') return sigs;
  let list = null;
  if (Array.isArray(row.positions)) {
    list = row.positions;
  } else if (Array.isArray(row.openPositions)) {
    list = row.openPositions;
  } else if (row.symbol && Number(row.qty) > 0) {
    list = [{ symbol: row.symbol, side: row.side, qty: row.qty }];
  }
  if (!list) return sigs;
  for (const pos of list) {
    if (!pos || typeof pos !== 'object') continue;
    const qty = Math.abs(Number(pos.qty ?? pos.quantity ?? pos.size ?? 0));
    if (!Number.isFinite(qty) || !(qty > 0)) continue;
    const sym = String(pos.symbol || '').trim().toUpperCase();
    const side = normalizeDriftSide(pos.side);
    if (!sym || !side) continue;
    sigs.add(`${sym}:${side}`);
  }
  return sigs;
}

function areSignatureSetsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const sig of a) {
    if (!b.has(sig)) return false;
  }
  return true;
}

/**
 * Pure position drift detector comparing active Followers against the Master account.
 * Each row has `{ accountId, role, enabled, paused, positions: [{ symbol, side, qty }] }`
 * (also accepts Copy Monitor rows with `openPositions` or top-level `symbol/side/qty`).
 * Display-only diagnostic — NEVER auto-opens or auto-closes positions.
 */
export function detectPositionDrift(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const master = list.find((r) => r && typeof r === 'object' && r.role === 'master');
  if (!master) {
    return { hasDrift: false, driftedAccountIds: [], summary: '' };
  }

  const masterSigs = buildOpenPositionSignatureSet(master);
  const driftedAccountIds = [];

  for (const row of list) {
    if (!row || typeof row !== 'object' || row.role === 'master') continue;
    if (row.enabled === false || row.paused === true) continue;
    const followerSigs = buildOpenPositionSignatureSet(row);
    if (!areSignatureSetsEqual(masterSigs, followerSigs)) {
      const id = String(row.accountId ?? '').trim();
      if (id) driftedAccountIds.push(id);
    }
  }

  if (driftedAccountIds.length === 0) {
    return { hasDrift: false, driftedAccountIds: [], summary: '' };
  }

  const masterDesc = masterSigs.size > 0 ? [...masterSigs].sort().join(', ') : 'FLAT';
  const summary = `Position drift: ${driftedAccountIds.length} active follower(s) differ from Master [${masterDesc}] (${driftedAccountIds.join(', ')})`;
  return {
    hasDrift: true,
    driftedAccountIds,
    summary,
  };
}

function isMasterAccountConfigured(copier) {
  const id = typeof copier?.masterAccountId === 'string' ? copier.masterAccountId.trim() : '';
  return Boolean(id) && id !== 'master';
}

function makeDisabledFollowerEntry(acc) {
  const equity =
    typeof acc.initialCapital === 'number' && acc.initialCapital > 0
      ? acc.initialCapital
      : typeof acc.balanceUsd === 'number' && acc.balanceUsd > 0
        ? acc.balanceUsd
        : 10000;
  return {
    accountId: String(acc.accountId).trim(),
    ...(acc.name ? { label: acc.name } : {}),
    enabled: false,
    paused: false,
    sizingMode: 'multiplier',
    fixedQty: 0.1,
    multiplier: 1,
    equity,
    maxDailyLossUsd: 0,
    dailyProfitLockUsd: 0,
  };
}

/**
 * Pure cold-start auto-discovery helper for first-time installs (when `masterAccountId` is empty or default `'master'`).
 * Requires a matching active tab account as Master and populates remaining accounts as Followers
 * with `enabled: false` (safety-first: never auto-enable live copying without user consent).
 */
export function buildAutoDiscoverCopierPatch(liveAccounts, { activeAccountId = '', currentCopier = {} } = {}) {
  const copier = currentCopier && typeof currentCopier === 'object' ? currentCopier : {};
  if (isMasterAccountConfigured(copier)) return null;

  const list = Array.isArray(liveAccounts)
    ? liveAccounts.filter((a) => a && typeof a === 'object' && String(a.accountId || '').trim())
    : [];
  if (list.length === 0) return null;

  const activeClean = typeof activeAccountId === 'string' ? activeAccountId.trim() : '';
  const masterAcc = isValidCanonicalAccountId(activeClean) && list.find((a) => String(a.accountId).trim() === activeClean);
  if (!masterAcc) return null;
  const masterId = String(masterAcc.accountId).trim();
  const masterEquity =
    typeof masterAcc.initialCapital === 'number' && masterAcc.initialCapital > 0
      ? masterAcc.initialCapital
      : typeof masterAcc.balanceUsd === 'number' && masterAcc.balanceUsd > 0
        ? masterAcc.balanceUsd
        : typeof copier.masterEquity === 'number' && copier.masterEquity > 0
          ? copier.masterEquity
          : 10000;

  const seen = new Set([masterId]);
  const followers = [];
  for (const acc of list) {
    const id = String(acc.accountId).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    followers.push(makeDisabledFollowerEntry(acc));
    if (followers.length >= MAX_FOLLOWERS) break;
  }

  return {
    ...copier,
    masterAccountId: masterId,
    masterEquity,
    followers,
  };
}

/**
 * Pure helper comparing returned live Vest accounts against known `[masterAccountId, ...followers]`.
 * Returns extra active accounts not yet configured in copier settings.
 */
export function findUndiscoveredLiveAccounts(liveAccounts, copier = {}) {
  if (!isMasterAccountConfigured(copier)) return [];
  const known = new Set([String(copier.masterAccountId).trim()]);
  const followers = Array.isArray(copier.followers) ? copier.followers : [];
  for (const f of followers) {
    const id = String(f?.accountId || '').trim();
    if (id) known.add(id);
  }
  const list = Array.isArray(liveAccounts) ? liveAccounts : [];
  const seen = new Set();
  const extra = [];
  for (const acc of list) {
    if (!acc || typeof acc !== 'object') continue;
    const id = String(acc.accountId || '').trim();
    if (!id || known.has(id) || seen.has(id)) continue;
    seen.add(id);
    extra.push(acc);
  }
  return extra;
}

/**
 * Pure helper to append newly discovered accounts to `copier.followers` with `enabled: false`.
 */
export function buildAddDiscoveredFollowersPatch(currentCopier = {}, newAccounts = []) {
  const copier = currentCopier && typeof currentCopier === 'object' ? currentCopier : {};
  const existingFollowers = Array.isArray(copier.followers) ? copier.followers : [];
  const masterId = typeof copier.masterAccountId === 'string' ? copier.masterAccountId.trim() : '';
  const known = new Set(masterId ? [masterId] : []);
  const nextFollowers = [];
  for (const f of existingFollowers) {
    if (!f || typeof f !== 'object') continue;
    const id = String(f.accountId || '').trim();
    if (!id || known.has(id)) continue;
    known.add(id);
    nextFollowers.push({ ...f });
  }
  let addedCount = 0;
  for (const acc of Array.isArray(newAccounts) ? newAccounts : []) {
    if (nextFollowers.length >= MAX_FOLLOWERS) break;
    const id = String(acc?.accountId || '').trim();
    if (!id || known.has(id)) continue;
    known.add(id);
    nextFollowers.push(makeDisabledFollowerEntry(acc));
    addedCount += 1;
  }
  if (addedCount === 0) return null;
  return {
    copier: {
      ...copier,
      followers: nextFollowers.slice(0, MAX_FOLLOWERS),
    },
    addedCount,
  };
}

/**
 * Pure helper preserving last-known openPositions (and flagging `stale: true`) for any accountId
 * whose position poll failed, so partial-poll errors never flash fake flat `$0.00`.
 */
export function mergeStaleAccountPositions(normalizedAccounts, prevAccounts = [], failedAccountIds = []) {
  const list = Array.isArray(normalizedAccounts) ? normalizedAccounts : [];
  const failedSet = new Set(
    (failedAccountIds instanceof Set ? [...failedAccountIds] : Array.isArray(failedAccountIds) ? failedAccountIds : [])
      .map((id) => String(id || '').trim())
      .filter(Boolean),
  );
  if (failedSet.size === 0) return list;

  const prevMap = new Map(
    (Array.isArray(prevAccounts) ? prevAccounts : [])
      .filter((a) => a && typeof a === 'object' && a.accountId)
      .map((a) => [String(a.accountId), a]),
  );

  return list.map((acc) => {
    const id = String(acc.accountId || '');
    if (!failedSet.has(id)) return acc;
    const prev = prevMap.get(id);
    if (!prev) {
      return { ...acc, stale: true };
    }
    const prevOpen = Array.isArray(prev.openPositions) ? prev.openPositions.map((p) => ({ ...p })) : [];
    const hadOpen = prevOpen.length > 0 || ((prev.side === 'long' || prev.side === 'short') && prev.qty > 0);
    return {
      ...acc,
      stale: true,
      symbol: prev.symbol,
      displaySymbol: prev.displaySymbol,
      side: prev.side,
      qty: prev.qty,
      positionId: prev.positionId,
      stopLossId: prev.stopLossId,
      entryPrice: prev.entryPrice,
      markPrice: prev.markPrice,
      stopPrice: prev.stopPrice,
      unrealizedPnlUsd: prev.unrealizedPnlUsd,
      beApplied: prev.beApplied,
      openPositions: prevOpen,
      ...(hadOpen && typeof prev.balanceUsd === 'number'
        ? {
            balanceUsd: prev.balanceUsd,
            equityUsd: prev.equityUsd,
            realizedPnlUsd: prev.realizedPnlUsd,
            dailyRealizedPnlUsd: prev.dailyRealizedPnlUsd,
          }
        : {}),
    };
  });
}

/**
 * Pure helper applying optimistic Live Close / Flatten / BE updates ONLY for the specific
 * `{ accountId, positionId }` legs that returned `ok: true` (failed legs are never marked flat or BE'd).
 */
export function applyPartialLiveActionResult(accounts, action, succeededLegs = []) {
  const list = Array.isArray(accounts) ? accounts : [];
  const legs = Array.isArray(succeededLegs) ? succeededLegs : [];
  if (!action || legs.length === 0) return list.map((a) => ({ ...a }));

  const posIdsByAcct = new Map();
  for (const leg of legs) {
    if (!leg || !leg.accountId) continue;
    const acctId = String(leg.accountId);
    const posId = String(leg.positionId ?? acctId);
    if (!posIdsByAcct.has(acctId)) posIdsByAcct.set(acctId, new Set());
    posIdsByAcct.get(acctId).add(posId);
  }

  if (action.type === 'close' || action.type === 'flatten_all') {
    return list.map((acc) => {
      const closedSet = posIdsByAcct.get(String(acc.accountId));
      if (!closedSet || closedSet.size === 0) return { ...acc };

      if (Array.isArray(acc.openPositions) && acc.openPositions.length > 0) {
        const closedList = [];
        const remainingList = [];
        for (const p of acc.openPositions) {
          const pid = String(p.positionId || p.id || acc.accountId);
          if (closedSet.has(pid)) closedList.push(p);
          else remainingList.push(p);
        }
        if (closedList.length === 0) return { ...acc };

        const closedUpnl = closedList.reduce(
          (sum, p) => sum + (typeof p.unrealizedPnlUsd === 'number' && Number.isFinite(p.unrealizedPnlUsd) ? p.unrealizedPnlUsd : 0),
          0,
        );
        const remainingUpnl = remainingList.reduce(
          (sum, p) => sum + (typeof p.unrealizedPnlUsd === 'number' && Number.isFinite(p.unrealizedPnlUsd) ? p.unrealizedPnlUsd : 0),
          0,
        );
        const prevRealized =
          typeof acc.dailyRealizedPnlUsd === 'number' && Number.isFinite(acc.dailyRealizedPnlUsd) ? acc.dailyRealizedPnlUsd : 0;
        const nextRealized = prevRealized + closedUpnl;
        const hasBal = typeof acc.balanceUsd === 'number' && Number.isFinite(acc.balanceUsd);
        const nextBalance = hasBal ? acc.balanceUsd + closedUpnl : acc.balanceUsd;

        if (remainingList.length === 0) {
          return {
            ...acc,
            side: 'flat',
            qty: 0,
            positionId: null,
            stopLossId: null,
            entryPrice: null,
            stopPrice: null,
            unrealizedPnlUsd: 0,
            realizedPnlUsd: nextRealized,
            dailyRealizedPnlUsd: nextRealized,
            ...(hasBal ? { balanceUsd: nextBalance, equityUsd: nextBalance } : {}),
            beApplied: false,
            openPositions: [],
          };
        }

        const primary = remainingList[0];
        return {
          ...acc,
          symbol: primary.symbol || '',
          side: primary.side || 'flat',
          qty: primary.qty || 0,
          positionId: primary.positionId ? String(primary.positionId) : null,
          stopLossId: primary.stopLossId ?? null,
          entryPrice: typeof primary.entryPrice === 'number' && Number.isFinite(primary.entryPrice) ? primary.entryPrice : null,
          markPrice: typeof primary.markPrice === 'number' && Number.isFinite(primary.markPrice) ? primary.markPrice : null,
          stopPrice: typeof primary.stopPrice === 'number' && Number.isFinite(primary.stopPrice) ? primary.stopPrice : null,
          unrealizedPnlUsd: remainingUpnl,
          realizedPnlUsd: nextRealized,
          dailyRealizedPnlUsd: nextRealized,
          ...(hasBal ? { balanceUsd: nextBalance, equityUsd: nextBalance + remainingUpnl } : {}),
          openPositions: remainingList.map((p) => ({ ...p })),
        };
      }

      const fallbackPosId = String(acc.positionId || acc.accountId);
      if (!closedSet.has(fallbackPosId)) return { ...acc };
      const uPnl = typeof acc.unrealizedPnlUsd === 'number' && Number.isFinite(acc.unrealizedPnlUsd) ? acc.unrealizedPnlUsd : 0;
      const realized =
        (typeof acc.dailyRealizedPnlUsd === 'number' && Number.isFinite(acc.dailyRealizedPnlUsd) ? acc.dailyRealizedPnlUsd : 0) +
        uPnl;
      const hasBal = typeof acc.balanceUsd === 'number' && Number.isFinite(acc.balanceUsd);
      const nextBalance = hasBal ? acc.balanceUsd + uPnl : acc.balanceUsd;
      return {
        ...acc,
        side: 'flat',
        qty: 0,
        positionId: null,
        stopLossId: null,
        entryPrice: null,
        stopPrice: null,
        unrealizedPnlUsd: 0,
        realizedPnlUsd: realized,
        dailyRealizedPnlUsd: realized,
        ...(hasBal ? { balanceUsd: nextBalance, equityUsd: nextBalance } : {}),
        beApplied: false,
      };
    });
  }

  if (action.type === 'be' || action.type === 'all_be') {
    return list.map((acc) => {
      const beSet = posIdsByAcct.get(String(acc.accountId));
      if (!beSet || beSet.size === 0) return { ...acc };
      if (Array.isArray(acc.openPositions) && acc.openPositions.length > 0) {
        let primaryUpdated = false;
        const nextOpen = acc.openPositions.map((p, idx) => {
          const pid = String(p.positionId || p.id || acc.accountId);
          if (!beSet.has(pid) || !(p.entryPrice > 0)) return { ...p };
          if (idx === 0) primaryUpdated = true;
          return { ...p, stopPrice: p.entryPrice };
        });
        return {
          ...acc,
          ...(primaryUpdated && acc.entryPrice > 0 ? { stopPrice: acc.entryPrice, beApplied: true } : {}),
          openPositions: nextOpen,
        };
      }
      const fallbackPosId = String(acc.positionId || acc.accountId);
      if (!beSet.has(fallbackPosId) || !(acc.entryPrice > 0)) return { ...acc };
      return { ...acc, stopPrice: acc.entryPrice, beApplied: true };
    });
  }

  return list.map((a) => ({ ...a }));
}

/**
 * True when a poll result belongs to a generation that a newer poll (or watchdog
 * invalidation) has already superseded. Stale waves must not publish enabled/paused.
 */
export function isStalePollGeneration(pollGen, activePollGen) {
  return !(Number.isFinite(pollGen) && Number.isFinite(activePollGen) && pollGen === activePollGen);
}

/**
 * Overlay stored copier `enabled` and `paused` onto live rows.
 * These flags stay independent: `enabled: false` is never rewritten as `paused: true`.
 * Master role is re-applied only when that master id is actually in the account list.
 */
export function applyStoredFollowerFlags(accounts, copier) {
  const list = Array.isArray(accounts) ? accounts : [];
  const followers = Array.isArray(copier?.followers) ? copier.followers : [];
  const byId = new Map();
  for (const f of followers) {
    const id = String(f?.accountId || '').trim();
    if (id) byId.set(id, f);
  }
  const masterId = typeof copier?.masterAccountId === 'string' ? copier.masterAccountId.trim() : '';
  const canReassignMaster =
    Boolean(masterId) && masterId !== 'master' && list.some((a) => String(a?.accountId || '').trim() === masterId);
  return list.map((acc) => {
    if (!acc || typeof acc !== 'object') return acc;
    const id = String(acc.accountId || '').trim();
    const role = canReassignMaster ? (id === masterId ? 'master' : 'follower') : acc.role;
    if (role === 'master') {
      return { ...acc, role: 'master', enabled: true };
    }
    const f = byId.get(id);
    if (!f) {
      return {
        ...acc,
        role: role || acc.role || 'follower',
        enabled: acc.enabled === true,
        paused: acc.paused === true,
      };
    }
    return {
      ...acc,
      role: 'follower',
      enabled: f.enabled === true,
      paused: f.paused === true,
    };
  });
}

/**
 * Accounts-only normalize fills balanceUsd from initial capital. preservePriorAccountSnapshots
 * then keeps that provisional number, which would hide a balances payload that arrived early.
 * Re-apply the fresh balance fields and rebuild equity from the preserved uPnL.
 */
export function overlayFreshAccountBalances(accounts, freshAccounts) {
  const list = Array.isArray(accounts) ? accounts : [];
  const freshById = new Map(
    (Array.isArray(freshAccounts) ? freshAccounts : [])
      .filter((a) => a && typeof a === 'object' && a.accountId)
      .map((a) => [String(a.accountId), a]),
  );
  if (freshById.size === 0) return list;
  return list.map((acc) => {
    const fresh = freshById.get(String(acc?.accountId || ''));
    if (!fresh || typeof fresh.balanceUsd !== 'number' || !Number.isFinite(fresh.balanceUsd)) return acc;
    const upnl = typeof acc.unrealizedPnlUsd === 'number' && Number.isFinite(acc.unrealizedPnlUsd) ? acc.unrealizedPnlUsd : 0;
    return {
      ...acc,
      initialCapital: fresh.initialCapital,
      balanceUsd: fresh.balanceUsd,
      equityUsd: Number((fresh.balanceUsd + upnl).toFixed(8)),
      realizedPnlUsd: fresh.realizedPnlUsd,
      dailyRealizedPnlUsd: fresh.dailyRealizedPnlUsd,
    };
  });
}

/**
 * Keep last-known positions and balances on the accounts-only wave so Copy Monitor
 * can render the fleet before the positions/orders/balances fan-out finishes.
 */
export function preservePriorAccountSnapshots(normalizedAccounts, priorAccounts = []) {
  const list = Array.isArray(normalizedAccounts) ? normalizedAccounts : [];
  const priorMap = new Map(
    (Array.isArray(priorAccounts) ? priorAccounts : [])
      .filter((a) => a && typeof a === 'object' && a.accountId)
      .map((a) => [String(a.accountId), a]),
  );
  if (priorMap.size === 0) return list;
  return list.map((acc) => {
    const prev = priorMap.get(String(acc?.accountId || ''));
    if (!prev) return acc;
    const prevOpen = Array.isArray(prev.openPositions) ? prev.openPositions.map((p) => ({ ...p })) : [];
    const hadPosition = prevOpen.length > 0 || ((prev.side === 'long' || prev.side === 'short') && Number(prev.qty) > 0);
    const hasBalance = typeof prev.balanceUsd === 'number' && Number.isFinite(prev.balanceUsd);
    if (!hadPosition && !hasBalance) return acc;
    return {
      ...acc,
      ...(hadPosition
        ? {
            symbol: prev.symbol,
            displaySymbol: prev.displaySymbol,
            side: prev.side,
            qty: prev.qty,
            positionId: prev.positionId,
            stopLossId: prev.stopLossId,
            entryPrice: prev.entryPrice,
            markPrice: prev.markPrice,
            stopPrice: prev.stopPrice,
            unrealizedPnlUsd: prev.unrealizedPnlUsd,
            beApplied: prev.beApplied,
            openPositions: prevOpen,
          }
        : {}),
      ...(hasBalance
        ? {
            balanceUsd: prev.balanceUsd,
            equityUsd:
              typeof prev.equityUsd === 'number' && Number.isFinite(prev.equityUsd) ? prev.equityUsd : prev.balanceUsd,
            realizedPnlUsd: prev.realizedPnlUsd,
            dailyRealizedPnlUsd: prev.dailyRealizedPnlUsd,
          }
        : {}),
      provisional: true,
    };
  });
}

/**
 * Synchronous follower patch. Callers must install the returned settings before any
 * async save so a second row click cannot persist a stale followers array.
 */
export function applyFollowerSettingsPatch(settings, accountId, patch) {
  const followers = settings?.copier?.followers;
  if (!Array.isArray(followers) || !accountId || !patch || typeof patch !== 'object') {
    return { settings, changed: false, followers: Array.isArray(followers) ? followers : [] };
  }
  const id = String(accountId);
  const idx = followers.findIndex((f) => String(f?.accountId || '') === id);
  if (idx < 0) {
    return { settings, changed: false, followers };
  }
  const nextFollowers = followers.map((f, i) => (i === idx ? { ...f, ...patch } : f));
  return {
    changed: true,
    followers: nextFollowers,
    settings: {
      ...settings,
      copier: {
        ...settings.copier,
        followers: nextFollowers,
      },
    },
  };
}

/**
 * Row control for enabled vs paused. Disabled followers get an explicit Enable
 * action (`enabled: true, paused: false`). Enabled rows only toggle `paused`.
 */
export function resolveFollowerRowControl(acc) {
  const accountId = acc?.accountId;
  if (acc?.role !== 'master' && acc?.enabled === false) {
    return {
      kind: 'disabled',
      badgeKey: 'cm.badge.disabled',
      badgeClass: 'vpt-cm-state vpt-cm-state-disabled',
      buttonKey: 'cm.enable',
      buttonClass: 'vpt-btn vpt-btn-xs vpt-cm-act vpt-btn-primary',
      action: { type: 'toggle_enable', accountId, enabled: true },
    };
  }
  if (acc?.paused === true) {
    return {
      kind: 'paused',
      badgeKey: 'cm.badge.paused',
      badgeClass: 'vpt-cm-state vpt-cm-state-paused',
      buttonKey: 'cm.resume',
      buttonClass: 'vpt-btn vpt-btn-xs vpt-cm-act vpt-btn-primary',
      action: { type: 'toggle_pause', accountId, paused: false },
    };
  }
  return {
    kind: 'active',
    badgeKey: 'cm.badge.active',
    badgeClass: 'vpt-cm-state vpt-cm-state-active',
    buttonKey: 'cm.pause',
    buttonClass: 'vpt-btn vpt-btn-xs vpt-cm-act vpt-btn-ghost',
    action: { type: 'toggle_pause', accountId, paused: true },
  };
}

/**
 * Create the floating Trade Copy Monitor controller.
 * @param {{ saveSettings?:(patch:object)=>Promise<void>, onSaveSettings?:(patch:object)=>Promise<void>, liveAdapter?:object|null, engines?:object|null,
 *           getHasSession?:()=>boolean, setHasSession?:(v:boolean)=>void }} deps
 */
export function createCopyMonitor({
  saveSettings,
  onSaveSettings,
  liveAdapter = null,
  engines = null,
  getHasSession = () => false,
  setHasSession = () => {},
  getMasterLockState = () => null,
  onConfirmMaster = () => Promise.resolve(),
  onDisarmMaster = () => Promise.resolve(),
  onRegisterTabAccount = () => Promise.resolve(),
}) {
  const persistSettings =
    typeof saveSettings === 'function'
      ? saveSettings
      : typeof onSaveSettings === 'function'
        ? onSaveSettings
        : () => Promise.resolve();
  let settings = null;
  let root = null;
  let localPosition = null;
  let dockState = readMagneticDockState();
  let sampleAccounts = createSampleMonitorAccounts();
  let liveAccounts = [];
  let hasFetchedLiveData = false;
  let hasSyncedLiveOnce = false;
  let autoDiscoveredOnce = false;
  let discoveredNewAccounts = [];
  let liveConnected = false;
  let pollTimer = null;
  let postClosePollTimer = null;
  let postCloseReverifyTimer = null;
  let pendingSettlementVerify = false;
  let watchdogTimer = null;
  let pollInFlight = false;
  let pollStartedAt = 0;
  let lastPollFinishedAt = 0;
  let lastPollErrorLogAt = 0;
  let pollSeq = 0;
  let pollGen = 0;
  let activePollId = 0;
  let lastPollProgressAt = 0;
  let userToggleGen = 0;
  let consecutiveErrors = 0;
  let expandedGuards = new Set(); // accountIds with guard config drawer open
  let cachedTickerPrices = {};
  let lastTickerFetchAt = 0;
  let cachedAccountsResp = null;
  let lastAccountsFetchAt = 0;
  let cachedOpenOrders = [];
  let lastOpenOrdersFetchAt = 0;
  let titleObserver = null;
  let titleTickTimer = null;
  let lastTitleTickKey = '';
  let justOpenedPreview = false;
  let deferredPollRender = false;
  let lastLayoutSignature = '';

  // 2-click safety confirm state (4s auto-reset)
  let flattenArmed = false;
  let flattenTimer = null;
  const closeArmed = new Map(); // accountId -> timeoutId

  const island = createDynamicIslandState({
    mode: DEFAULT_COPY_MONITOR_MODE,
    leaveDelayMs: DYNAMIC_ISLAND_LEAVE_DELAY_MS,
    onChange(reason) {
      if (reason === 'hover_open') {
        justOpenedPreview = true;
        render();
        justOpenedPreview = false;
      } else if (reason === 'hover_collapse') {
        render();
      }
    },
  });

  const loc = () => settings?.locale || 'zh-HK';
  const tr = (k, v) => t(loc(), k, v);

  function getMode() {
    return island.getState().mode;
  }

  function isInteractiveControlFocused() {
    const active = globalThis.document?.activeElement;
    if (!active || !root) return false;
    // Only defer re-render while typing in an INPUT/TEXTAREA inside Copy Monitor;
    // never freeze PnL updates just because a <select> or button retained focus.
    const tag = String(active.tagName || '').toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
    return typeof root.contains === 'function' ? root.contains(active) : false;
  }

  function isLiveRequested() {
    if (!settings) return false;
    return isCopierLive(settings);
  }

  function isLiveConnected() {
    return isLiveRequested() && liveConnected && !!liveAdapter;
  }

  function isSamplePreview() {
    if (!settings) return true;
    if (isLiveConnected() && hasFetchedLiveData) return false;
    if (isLiveRequested() && !liveConnected) return settings.copyMonitorSamplePreview !== false;
    return !isLiveRequested() && settings.copyMonitorSamplePreview !== false;
  }

  function getActiveAccounts() {
    return isSamplePreview() ? sampleAccounts : liveAccounts;
  }

  function setActiveAccounts(next) {
    if (isSamplePreview()) sampleAccounts = next;
    else liveAccounts = next;
  }

  function clearConfirmTimers() {
    if (flattenTimer) clearTimeout(flattenTimer);
    flattenTimer = null;
    flattenArmed = false;
    for (const tid of closeArmed.values()) clearTimeout(tid);
    closeArmed.clear();
  }

  function getPollSec() {
    return sanitizeCopyMonitorPollSec(settings?.copyMonitorPollSec ?? DEFAULT_COPY_MONITOR_POLL_SEC);
  }

  function getTrackedAccountCount() {
    const liveLen = Array.isArray(liveAccounts) ? liveAccounts.length : 0;
    const configuredLen = 1 + (Array.isArray(settings?.copier?.followers) ? settings.copier.followers.length : 0);
    return Math.max(liveLen, configuredLen);
  }

  function getPollMs() {
    const requestedMs = Math.max(1000, getPollSec() * 1000);
    return computeEffectivePollMs(requestedMs, getTrackedAccountCount());
  }

  function stopPolling() {
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = null;
  }

  function clearPostClosePoll() {
    if (postClosePollTimer) clearTimeout(postClosePollTimer);
    postClosePollTimer = null;
    if (postCloseReverifyTimer) clearTimeout(postCloseReverifyTimer);
    postCloseReverifyTimer = null;
  }

  function invalidatePollCaches({ accounts = false, openOrders = true } = {}) {
    if (accounts) {
      cachedAccountsResp = null;
      lastAccountsFetchAt = 0;
    }
    if (openOrders) {
      lastOpenOrdersFetchAt = 0;
    }
  }

  function schedulePostClosePoll() {
    stopPolling();
    clearPostClosePoll();
    invalidatePollCaches({ accounts: false, openOrders: true });
    if (!root || !isLiveRequested() || !liveAdapter) return;
    if (globalThis.document?.hidden) {
      pendingSettlementVerify = true;
      return;
    }
    pendingSettlementVerify = false;
    postClosePollTimer = setTimeout(() => {
      postClosePollTimer = null;
      if (!root || !isLiveRequested() || !liveAdapter) return;
      if (globalThis.document?.hidden) {
        pendingSettlementVerify = true;
        return;
      }
      stopPolling();
      void pollLiveData();
    }, POST_CLOSE_POLL_DELAY_MS);
    postCloseReverifyTimer = setTimeout(() => {
      postCloseReverifyTimer = null;
      if (!root || !isLiveRequested() || !liveAdapter) return;
      if (globalThis.document?.hidden) {
        pendingSettlementVerify = true;
        return;
      }
      if (pollInFlight) {
        scheduleNextPoll(500);
        return;
      }
      stopPolling();
      void pollLiveData();
    }, POST_CLOSE_REVERIFY_DELAY_MS);
  }

  function startWatchdog() {
    if (watchdogTimer) return;
    watchdogTimer = setInterval(runWatchdogTick, WATCHDOG_INTERVAL_MS);
  }

  function stopWatchdog() {
    if (watchdogTimer) clearInterval(watchdogTimer);
    watchdogTimer = null;
  }

  function logPollErrorThrottled(err) {
    const now = Date.now();
    if (now - lastPollErrorLogAt < POLL_ERROR_LOG_THROTTLE_MS) return;
    lastPollErrorLogAt = now;
    void recordError('copy-monitor-poll', err);
  }

  function runWatchdogTick() {
    if (!root || !isLiveRequested() || !liveAdapter || globalThis.document?.hidden) return;
    const now = Date.now();
    if (
      shouldWatchdogRecover({
        pollInFlight,
        hasTimer: pollTimer !== null,
        now,
        pollStartedAt,
        lastPollFinishedAt,
        lastPollProgressAt,
        pollMs: getPollMs(),
      })
    ) {
      if (pollInFlight) {
        pollInFlight = false;
        activePollId = 0;
        pollGen += 1;
      }
      stopPolling();
      void pollLiveData();
    }
  }

  function scheduleNextPoll(delayMs = getPollMs()) {
    stopPolling();
    if (!root || !isLiveRequested() || !liveAdapter) return;
    if (globalThis.document?.hidden) return;
    pollTimer = setTimeout(() => {
      void pollLiveData();
    }, delayMs);
  }

  function getBackoffDelayMs(errCount) {
    const baseMs = getPollMs();
    const maxMs = Math.max(MAX_POLL_BACKOFF_MS, baseMs);
    return Math.min(baseMs * 2 ** errCount, maxMs);
  }

  function buildLivePricesMap() {
    const prices = { ...cachedTickerPrices };
    const titleInfo = parseVestTitlePrice(globalThis.document?.title || '');
    if (titleInfo && titleInfo.price > 0) {
      if (titleInfo.symbol) prices[titleInfo.symbol] = titleInfo.price;
      if (titleInfo.rawSymbol) prices[titleInfo.rawSymbol] = titleInfo.price;
    }
    return prices;
  }

  function safePollRender() {
    if (isInteractiveControlFocused()) {
      deferredPollRender = true;
      return;
    }
    deferredPollRender = false;
    render();
  }

  function applyLiveTitlePriceTick() {
    if (!root || !hasSyncedLiveOnce || !isLiveConnected() || isSamplePreview()) return;
    if (globalThis.document?.hidden || !Array.isArray(liveAccounts) || liveAccounts.length === 0) return;
    const titleInfo = parseVestTitlePrice(globalThis.document?.title || '');
    if (!titleInfo || !(titleInfo.price > 0)) return;
    const titleCanon = canonicalLiveSymbol(titleInfo.symbol || titleInfo.rawSymbol);
    const titleRawCanon = canonicalLiveSymbol(titleInfo.rawSymbol);
    if (!titleCanon && !titleRawCanon) return;
    const tickKey = `${titleCanon || titleRawCanon}:${titleInfo.price}`;
    if (tickKey === lastTitleTickKey) return;
    lastTitleTickKey = tickKey;

    let changed = false;
    const matchesSym = (raw) => {
      const rawUpper = String(raw || '').trim().toUpperCase();
      if (!rawUpper) return false;
      const canon = canonicalLiveSymbol(rawUpper);
      if (canon && (canon === titleCanon || canon === titleRawCanon)) return true;
      const titleRaw = String(titleInfo.rawSymbol || '').trim().toUpperCase();
      const titleSym = String(titleInfo.symbol || '').trim().toUpperCase();
      if (rawUpper === titleRaw || rawUpper === titleSym) return true;
      const base = (titleCanon || titleRawCanon).split('-')[0];
      return Boolean(base && (rawUpper.split('-')[0] === base || canon.split('-')[0] === base));
    };

    const nextAccounts = liveAccounts.map((acc) => {
      if (!acc || !acc.isOpen || !Array.isArray(acc.openPositions) || acc.openPositions.length === 0) return acc;
      let accChanged = false;
      const nextPositions = acc.openPositions.map((pos) => {
        if (!pos || !matchesSym(pos.symbol) || !(pos.entryPrice > 0) || !(pos.qty > 0)) return pos;
        if (pos.side !== 'long' && pos.side !== 'short') return pos;
        const nextUpnl = (titleInfo.price - pos.entryPrice) * pos.qty * (pos.side === 'long' ? 1 : -1);
        if (Math.abs((pos.unrealizedPnlUsd || 0) - nextUpnl) < 0.005 && pos.markPrice === titleInfo.price) return pos;
        accChanged = true;
        return { ...pos, markPrice: titleInfo.price, unrealizedPnlUsd: nextUpnl };
      });
      if (!accChanged) return acc;
      changed = true;
      const totalUpnl = nextPositions.reduce(
        (sum, p) => sum + (typeof p.unrealizedPnlUsd === 'number' && Number.isFinite(p.unrealizedPnlUsd) ? p.unrealizedPnlUsd : 0),
        0,
      );
      const nextEquity =
        typeof acc.balanceUsd === 'number' && Number.isFinite(acc.balanceUsd)
          ? acc.balanceUsd + totalUpnl
          : acc.equityUsd;
      const primary = nextPositions[0];
      return {
        ...acc,
        openPositions: nextPositions,
        markPrice: primary?.markPrice ?? acc.markPrice,
        unrealizedPnlUsd: totalUpnl,
        equityUsd: nextEquity,
      };
    });

    if (changed) {
      liveAccounts = nextAccounts;
      safePollRender();
    }
  }

  function scheduleTitlePriceTick() {
    if (titleTickTimer !== null) return;
    titleTickTimer = setTimeout(() => {
      titleTickTimer = null;
      applyLiveTitlePriceTick();
    }, TITLE_TICK_THROTTLE_MS);
  }

  function startTitlePriceObserver() {
    if (titleObserver || typeof globalThis.MutationObserver !== 'function') return;
    const titleEl = globalThis.document?.querySelector?.('title');
    if (!titleEl) return;
    titleObserver = new globalThis.MutationObserver(() => {
      scheduleTitlePriceTick();
    });
    titleObserver.observe(titleEl, { childList: true, characterData: true, subtree: true });
  }

  function stopTitlePriceObserver() {
    if (titleObserver) {
      titleObserver.disconnect();
      titleObserver = null;
    }
    if (titleTickTimer !== null) {
      clearTimeout(titleTickTimer);
      titleTickTimer = null;
    }
    lastTitleTickKey = '';
  }

  function balancesPayloadFrom(balancesRes) {
    if (!balancesRes || typeof balancesRes !== 'object') return null;
    if ('ok' in balancesRes) return balancesRes.ok === true ? balancesRes.data : null;
    return balancesRes;
  }

  function publishProgressiveAccounts(accountsResp, balancesRes = null) {
    const earlyActiveAccountId = readVestActiveAccountFromStorage(undefined, undefined, { sessionOnly: true })?.accountId || '';
    const earlyLock = getMasterLockState?.() || null;
    const earlyLockedMasterId = earlyLock?.masterAccountId || '';
    let earlyCopier = settings?.copier || {};
    if (earlyLockedMasterId && !isMasterAccountConfigured(earlyCopier)) {
      earlyCopier = { ...earlyCopier, masterAccountId: earlyLockedMasterId };
    }
    const earlyCopierForNormalize = earlyLockedMasterId
      ? { ...earlyCopier, masterAccountId: earlyLockedMasterId, strictMasterLock: true }
      : { ...earlyCopier, strictMasterLock: true };
    const balancesPayload = balancesPayloadFrom(balancesRes);
    const normalized = normalizeVestAccountsAndPositions(accountsResp, { positions: [] }, earlyCopierForNormalize, {
      livePricesBySymbol: buildLivePricesMap(),
      activeAccountId: earlyActiveAccountId,
      ...(balancesPayload ? { balancesResp: balancesPayload } : {}),
    });
    // preservePrior keeps last-known positions, but also the accounts-only initial-capital balance.
    // Fresh /v3/accounts data must win or the early balance paint is a no-op.
    const withPrior = preservePriorAccountSnapshots(normalized, liveAccounts);
    const provisional = applyStoredFollowerFlags(
      balancesPayload ? overlayFreshAccountBalances(withPrior, normalized) : withPrior,
      settings?.copier,
    );
    if (provisional.length === 0) return;
    liveAccounts = provisional;
    hasFetchedLiveData = true;
    safePollRender();
  }

  function fetchOpenOrdersCached(accountsData, now, notePollProgress) {
    const canFetch =
      typeof liveAdapter.fetchOpenOrders === 'function' || typeof liveAdapter.fetchOpenedOrders === 'function';
    if (!canFetch || !hasSyncedLiveOnce || now - lastOpenOrdersFetchAt < OPEN_ORDERS_CACHE_TTL_MS) {
      return Promise.resolve(cachedOpenOrders);
    }
    return fetchAllAccountsOpenOrders(liveAdapter, accountsData, {
      maxAccounts: MAX_FOLLOWERS + 1,
      concurrency: 6,
      onProgress: notePollProgress,
    })
      .then((res) => {
        cachedOpenOrders = Array.isArray(res) ? res : [];
        lastOpenOrdersFetchAt = Date.now();
        return cachedOpenOrders;
      })
      .catch(() => cachedOpenOrders);
  }

  async function pollLiveData() {
    if (pollInFlight || !root || !liveAdapter || !isLiveRequested()) return;
    if (globalThis.document?.hidden) return;
    const myPollId = ++pollSeq;
    const myPollGen = ++pollGen;
    const toggleGenAtStart = userToggleGen;
    activePollId = myPollId;
    pollInFlight = true;
    pollStartedAt = Date.now();
    lastPollProgressAt = pollStartedAt;
    const pollStillCurrent = () => activePollId === myPollId && !isStalePollGeneration(myPollGen, pollGen);
    const notePollProgress = () => {
      if (pollStillCurrent()) lastPollProgressAt = Date.now();
    };
    let syncTimings = null;
    const writeSyncTimings = () => {
      if (!syncTimings || !root?.dataset || !pollStillCurrent()) return;
      syncTimings.totalMs = Date.now() - pollStartedAt;
      try {
        root.dataset.vptSyncTimings = JSON.stringify({
          acctMs: syncTimings.acctMs,
          posMs: syncTimings.posMs,
          ordersMs: syncTimings.ordersMs,
          tickerMs: syncTimings.tickerMs,
          balMs: syncTimings.balMs,
          totalMs: syncTimings.totalMs,
        });
      } catch {
        /* dataset must never fail the poll */
      }
    };
    try {
      const useCachedAcct = cachedAccountsResp && lastAccountsFetchAt > 0 && pollStartedAt - lastAccountsFetchAt < ACCOUNTS_CACHE_TTL_MS;
      const acctFetchStartedAt = Date.now();
      const acctRes = useCachedAcct ? { ok: true, status: 200, data: cachedAccountsResp } : await liveAdapter.fetchActiveAccounts();
      const acctMs = Date.now() - acctFetchStartedAt;
      if (!pollStillCurrent()) return;

      if (acctRes?.status === 401 || acctRes?.error === 'NO_VEST_SESSION') {
        liveConnected = false;
        hasFetchedLiveData = false;
        hasSyncedLiveOnce = false;
        invalidatePollCaches({ accounts: true, openOrders: true });
        discoveredNewAccounts = [];
        setHasSession(false);
        const lockState = getMasterLockState?.();
        if (lockState?.masterAccountId && lockState.armed) void onDisarmMaster(MASTER_DISARM_REASONS.DISCONNECTED);
        consecutiveErrors = Math.min(consecutiveErrors + 1, 3);
        logPollErrorThrottled(new Error(`Poll auth error (${acctRes?.status || 401}): ${acctRes?.error || 'UNAUTHORIZED'}`));
        safePollRender();
        scheduleNextPoll(getBackoffDelayMs(consecutiveErrors));
        return;
      }

      if (!acctRes?.ok) {
        consecutiveErrors += 1;
        logPollErrorThrottled(new Error(`Poll failed (${acctRes?.status || 0}): ${acctRes?.error || 'UNKNOWN_ERROR'}`));
        scheduleNextPoll(getBackoffDelayMs(consecutiveErrors));
        return;
      }

      // A successful empty response must not leave old positions actionable
      // or feed them back into Auto-BE on the next tick.
      const accounts = Array.isArray(acctRes.data) ? acctRes.data :
        acctRes.data?.accounts ?? acctRes.data?.items ?? acctRes.data?.results;
      if (!Array.isArray(accounts) || !accounts.length) {
        liveAccounts = [];
        liveConnected = false;
        hasFetchedLiveData = false;
        hasSyncedLiveOnce = false;
        discoveredNewAccounts = [];
        clearConfirmTimers();
        invalidatePollCaches({ accounts: true, openOrders: true });
        setHasSession(false);
        if (getMasterLockState?.()?.armed) void onDisarmMaster(MASTER_DISARM_REASONS.MISSING_FROM_ACCOUNTS);
        safePollRender();
        scheduleNextPoll(getBackoffDelayMs(++consecutiveErrors));
        return;
      }

      if (!useCachedAcct) {
        cachedAccountsResp = acctRes.data;
        lastAccountsFetchAt = Date.now();
      }
      consecutiveErrors = 0;
      liveConnected = true;
      setHasSession(true);
      notePollProgress();
      publishProgressiveAccounts(acctRes.data);

      const now = Date.now();
      const shouldRefreshTicker = typeof liveAdapter.fetchTicker24hr === 'function' && now - lastTickerFetchAt >= TICKER_CACHE_TTL_MS;
      // Balances, positions, opened-orders, and ticker must start together. The page bridge
      // does not queue GETs (executeApiRequest is per-request; account-token mints dedupe per
      // account). A hung opened-orders/ticker call still burns the 20s bridge timeout, but that
      // must not delay /v3/accounts — fetchActiveAccounts already proved the primary bearer.
      syncTimings = { acctMs, posMs: null, ordersMs: null, tickerMs: null, balMs: null, totalMs: null };
      const fanoutT0 = Date.now();
      let unresolvedOthers = 3;
      const timeOther = (promise, key) => {
        const finish = () => {
          syncTimings[key] = Date.now() - fanoutT0;
          unresolvedOthers -= 1;
        };
        return promise.then(
          (value) => {
            finish();
            return value;
          },
          (err) => {
            finish();
            throw err;
          },
        );
      };
      const balancesPromise = (
        typeof liveAdapter.fetchAccountBalances === 'function'
          ? liveAdapter.fetchAccountBalances().catch(() => null)
          : Promise.resolve(null)
      ).then((res) => {
        syncTimings.balMs = Date.now() - fanoutT0;
        notePollProgress();
        // Paint early balances only on cold start (before first full sync) so steady-state
        // 3s polls never overwrite margin-adjusted balances with a 0-collateral mid-poll snapshot.
        if (!hasSyncedLiveOnce && unresolvedOthers > 0 && pollStillCurrent() && res?.ok) {
          publishProgressiveAccounts(acctRes.data, res);
        }
        writeSyncTimings();
        return res;
      });
      const [mergedPositions, openOrders, tickerRes, balancesRes] = await Promise.all([
        timeOther(
          fetchAllAccountsPositions(liveAdapter, acctRes.data, { maxAccounts: MAX_FOLLOWERS + 1, concurrency: 8, onProgress: notePollProgress }),
          'posMs',
        ),
        timeOther(fetchOpenOrdersCached(acctRes.data, now, notePollProgress), 'ordersMs'),
        timeOther(
          shouldRefreshTicker ? liveAdapter.fetchTicker24hr().catch(() => null) : Promise.resolve(null),
          'tickerMs',
        ),
        balancesPromise,
      ]);
      if (!pollStillCurrent()) return;
      notePollProgress();
      writeSyncTimings();

      if (tickerRes?.ok && tickerRes.data) {
        const extracted = extractTickerPrices(tickerRes.data);
        if (Object.keys(extracted).length > 0) {
          cachedTickerPrices = extracted;
          lastTickerFetchAt = now;
        }
      }

      const livePricesBySymbol = buildLivePricesMap();
      // Shared localStorage is not evidence of this tab's Master identity.
      const activeAccountId = readVestActiveAccountFromStorage(undefined, undefined, { sessionOnly: true })?.accountId || '';
      if (isValidCanonicalAccountId(activeAccountId)) {
        void onRegisterTabAccount(activeAccountId);
      }
      const lockState = getMasterLockState?.() || null;
      const lockedMasterId = lockState?.masterAccountId || '';
      let effectiveCopier = settings?.copier || {};
      if (lockedMasterId && !isMasterAccountConfigured(effectiveCopier)) {
        effectiveCopier = { ...effectiveCopier, masterAccountId: lockedMasterId };
      }
      const copierForNormalize = lockedMasterId
        ? { ...effectiveCopier, masterAccountId: lockedMasterId, strictMasterLock: true }
        : { ...effectiveCopier, strictMasterLock: true };
      const failedPositionAccountIds = Array.isArray(mergedPositions?.failedAccountIds)
        ? mergedPositions.failedAccountIds
        : [];
      let normalized = mergeStaleAccountPositions(
        normalizeVestAccountsAndPositions(
          acctRes.data,
          mergedPositions,
          copierForNormalize,
          {
            livePricesBySymbol,
            activeAccountId,
            balancesResp: balancesRes?.ok ? balancesRes.data : null,
            openOrdersCollateral: openOrders,
          },
        ),
        liveAccounts,
        failedPositionAccountIds,
      );
      if (normalized.length > 0) {
        // Verify locked Master presence in active Vest accounts: NEVER fallback to accounts[0]!
        if (lockState?.masterAccountId) {
          const presence = verifyMasterPresenceInAccounts(lockState, normalized);
          if (presence.missing) {
            void onDisarmMaster(MASTER_DISARM_REASONS.MISSING_FROM_ACCOUNTS);
          }
        }
        // Cold-start auto-discovery runs ONLY on genuine first-time installs (no persisted Master Lock,
        // no configured masterAccountId, AND a valid canonical activeAccountId has hydrated — never on partial reload).
        if (
          !autoDiscoveredOnce &&
          !isMasterAccountConfigured(effectiveCopier) &&
          !lockedMasterId &&
          isValidCanonicalAccountId(activeAccountId)
        ) {
          const discoveredCopier = buildAutoDiscoverCopierPatch(normalized, {
            activeAccountId,
            currentCopier: effectiveCopier,
          });
          if (discoveredCopier) {
            autoDiscoveredOnce = true;
            effectiveCopier = discoveredCopier;
            settings = settings ? { ...settings, copier: discoveredCopier } : settings;
            persistSettings({ copier: { ...discoveredCopier, _explicitMasterChange: true } });
            void onConfirmMaster(discoveredCopier.masterAccountId);
            normalized = mergeStaleAccountPositions(
              normalizeVestAccountsAndPositions(
                acctRes.data,
                mergedPositions,
                { ...effectiveCopier, strictMasterLock: true },
                {
                  livePricesBySymbol,
                  activeAccountId,
                  balancesResp: balancesRes?.ok ? balancesRes.data : null,
                  openOrdersCollateral: openOrders,
                },
              ),
              liveAccounts,
              failedPositionAccountIds,
            );
          }
          discoveredNewAccounts = [];
        } else {
          discoveredNewAccounts = findUndiscoveredLiveAccounts(normalized, effectiveCopier);
        }

        liveAccounts = applyStoredFollowerFlags(normalized, settings?.copier);
        if (userToggleGen !== toggleGenAtStart) {
          liveAccounts = applyStoredFollowerFlags(liveAccounts, settings?.copier);
        }
        hasFetchedLiveData = true;
        hasSyncedLiveOnce = true;
      }

      // Feed live open positions into Auto-BE engine when Auto-BE is active (skip stale accounts)
      if (engines?.autoBe && isFeatureActive(settings, 'autoBe')) {
        const allPositions = [];
        const priceBySymbol = {};
        for (const acc of liveAccounts) {
          if (acc.stale) continue;
          for (const pos of acc.openPositions || []) {
            if (pos.positionId && pos.symbol && pos.entryPrice > 0 && pos.qty > 0) {
              allPositions.push(pos);
              if (pos.markPrice > 0) priceBySymbol[pos.symbol] = pos.markPrice;
            }
          }
        }
        if (allPositions.length > 0 && Object.keys(priceBySymbol).length > 0) {
          await engines.autoBe.processTicks(allPositions, priceBySymbol);
          if (myPollId !== activePollId) return;
          if (isStalePollGeneration(myPollGen, pollGen)) return;
        }
      }

      if (myPollId !== activePollId || isStalePollGeneration(myPollGen, pollGen)) return;
      writeSyncTimings();
      safePollRender();
      scheduleNextPoll(getPollMs());
    } catch (err) {
      if (!pollStillCurrent()) return;
      writeSyncTimings();
      consecutiveErrors += 1;
      logPollErrorThrottled(err);
      scheduleNextPoll(getBackoffDelayMs(consecutiveErrors));
    } finally {
      if (activePollId === myPollId && !isStalePollGeneration(myPollGen, pollGen)) {
        pollInFlight = false;
        lastPollFinishedAt = Date.now();
      }
    }
  }

  function kickImmediatePoll() {
    if (!root || !isLiveRequested() || !liveAdapter) return false;
    if (globalThis.document?.hidden) return false;
    if (pollInFlight) return false;
    consecutiveErrors = 0;
    invalidatePollCaches({ accounts: false, openOrders: true });
    stopPolling();
    void pollLiveData();
    return true;
  }

  function triggerPollIfStale() {
    if (!root || !isLiveRequested() || !liveAdapter || globalThis.document?.hidden) return;
    if (pollInFlight) return;
    const now = Date.now();
    if (lastPollFinishedAt === 0 || now - lastPollFinishedAt > getPollMs()) {
      stopPolling();
      void pollLiveData();
    }
  }

  function onOnline() {
    triggerPollIfStale();
  }

  function onWindowFocus() {
    triggerPollIfStale();
  }

  function onVisibilityChange() {
    if (!root) return;
    if (globalThis.document?.hidden) {
      stopPolling();
    } else if (isLiveRequested() && liveAdapter) {
      if (pollInFlight) {
        const progressAt = lastPollProgressAt > 0 ? lastPollProgressAt : pollStartedAt;
        if (progressAt > 0 && Date.now() - progressAt > STUCK_POLL_THRESHOLD_MS) {
          pollInFlight = false;
          activePollId = 0;
          pollGen += 1;
        }
      }
      if (pendingSettlementVerify) {
        pendingSettlementVerify = false;
        schedulePostClosePoll();
        void pollLiveData();
      } else {
        void pollLiveData();
      }
    }
  }

  function applyPosition(pos = localPosition) {
    if (!root) return;
    if (!pos) {
      delete root.dataset.positioned;
      root.style.left = '';
      root.style.top = '';
      root.style.right = '';
      root.style.bottom = '';
      return;
    }
    const mode = getMode();
    const rect = root.getBoundingClientRect?.() || {
      width: mode === 'mini' ? 280 : 560,
      height: mode === 'mini' ? 34 : 320,
    };
    const w = rect.width || (mode === 'mini' ? 280 : 560);
    const hVal = rect.height || (mode === 'mini' ? 34 : 320);
    const clamped = clampHudPosition(pos, {
      viewportWidth: globalThis.window?.innerWidth || 1512,
      viewportHeight: globalThis.window?.innerHeight || 770,
      width: w,
      height: hVal,
      margin: 8,
    });
    if (!clamped) return;
    const nextLeft = `${clamped.x}px`;
    const nextTop = `${clamped.y}px`;
    localPosition = clamped;
    island.setPosition(clamped);
    if (
      root.dataset.positioned === '1' &&
      root.style.left === nextLeft &&
      root.style.top === nextTop &&
      root.style.right === 'auto' &&
      root.style.bottom === 'auto'
    ) {
      return;
    }
    root.dataset.positioned = '1';
    root.style.left = nextLeft;
    root.style.top = nextTop;
    root.style.right = 'auto';
    root.style.bottom = 'auto';
  }

  function positionPreviewPanel(previewEl) {
    if (!root || !previewEl) return;
    const pillEl = root.querySelector?.('.vpt-cm-pill') || root;
    const pillRect = pillEl.getBoundingClientRect?.() || { left: 730, top: 9, width: 260, height: 34, bottom: 43 };
    const panelRect = previewEl.getBoundingClientRect?.() || { width: 680, height: 320 };
    const offset = computePreviewPanelOffset({
      pillRect,
      panelWidth: panelRect.width || 680,
      panelHeight: panelRect.height || 320,
      viewportWidth: globalThis.window?.innerWidth || 1440,
      viewportHeight: globalThis.window?.innerHeight || 860,
      gap: 8,
      margin: 12,
    });
    previewEl.style.left = `${offset.left}px`;
    if (offset.placement === 'above') {
      previewEl.dataset.placement = 'above';
      previewEl.style.top = 'auto';
      previewEl.style.bottom = '100%';
    } else {
      previewEl.dataset.placement = 'below';
      previewEl.style.top = '100%';
      previewEl.style.bottom = 'auto';
    }
  }

  function emitDockSync(payload) {
    try {
      globalThis.window?.dispatchEvent?.(new CustomEvent(MAGNETIC_DOCK_SYNC_EVENT, { detail: { source: 'cm', ...payload } }));
    } catch {
      /* ignore */
    }
  }

  function getPeerCapsuleRect() {
    const el = globalThis.document?.getElementById?.('vpt-hud');
    if (!el || !el.classList?.contains?.('vpt-collapsed') || el.style?.display === 'none') return null;
    const r = el.getBoundingClientRect?.();
    return r && r.width > 0 && r.height > 0 ? r : null;
  }

  function detachLinkedPair({ notify = true } = {}) {
    dockState = writeMagneticDockState({ linked: false });
    emitDockSync({ type: 'unlink', linked: false });
    render();
    if (notify) {
      showToast({ message: tr('dock.detachedToast'), tone: 'info', timeoutMs: 2600 });
    }
  }

  function onExternalDockSync(e) {
    const detail = e?.detail;
    if (!detail || detail.source === 'cm') return;
    const prevLinked = dockState.linked;
    dockState = readMagneticDockState();
    if (typeof detail.linked === 'boolean') {
      dockState = { ...dockState, linked: detail.linked };
    }
    if (detail.peerPos && typeof detail.peerPos.x === 'number' && typeof detail.peerPos.y === 'number') {
      applyPosition(detail.peerPos);
    }
    if (prevLinked !== dockState.linked || detail.type === 'link' || detail.type === 'unlink') {
      render();
    }
  }

  function attachDrag(handleEl, { onClick, promotePreviewOnDrag = false, isMiniPill = false } = {}) {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let origX = 0;
    let origY = 0;
    let dragRect = null;
    let peerStartRect = null;
    let dragOrder = 'hud-left';

    const detachWinListeners = () => {
      globalThis.window?.removeEventListener?.('pointermove', onPointerMove);
      globalThis.window?.removeEventListener?.('pointerup', finish);
      globalThis.window?.removeEventListener?.('pointercancel', finish);
    };

    const onPointerDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target?.closest?.('button, input, select, .vpt-link-detach-btn')) return;
      const anchorEl = promotePreviewOnDrag ? handleEl.closest?.('.vpt-cm-preview-card') || root : root;
      const rect = anchorEl.getBoundingClientRect();
      dockState = readMagneticDockState();
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      origX = rect.left;
      origY = rect.top;
      dragRect = rect;
      peerStartRect = isMiniPill && getMode() === 'mini' ? getPeerCapsuleRect() : null;
      dragOrder = peerStartRect && peerStartRect.left < rect.left ? 'hud-left' : dockState.order || 'cm-left';
      globalThis.window?.addEventListener?.('pointermove', onPointerMove);
      globalThis.window?.addEventListener?.('pointerup', finish);
      globalThis.window?.addEventListener?.('pointercancel', finish);
    };

    const onPointerMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        moved = true;
        island.setDragging(true);
        if (promotePreviewOnDrag && getMode() === 'mini') {
          const { settingsPatch } = island.pinExpanded();
          settings = settings ? { ...settings, ...settingsPatch } : settings;
          persistSettings(settingsPatch);
          render();
        }
        root?.classList.add('vpt-dragging');
      }
      if (!moved) return;

      const nextX = origX + dx;
      const nextY = origY + dy;

      if (isMiniPill && getMode() === 'mini') {
        if (dockState.linked && e.altKey) {
          dockState = writeMagneticDockState({ linked: false });
          emitDockSync({ type: 'unlink', linked: false });
        }
        const effectiveLinked = dockState.linked && !e.altKey && Boolean(peerStartRect);
        const landmarks = detectVestDockLandmarks();
        const groupX = effectiveLinked && dragOrder === 'hud-left' && peerStartRect ? peerStartRect.left + dx : nextX;
        const snap = computeMagneticSnap({
          x: groupX,
          y: nextY,
          width: dragRect?.width || 240,
          height: dragRect?.height || 34,
          ...landmarks,
          peerRect: peerStartRect,
          isLinked: effectiveLinked,
          altKey: e.altKey === true,
        });
        if (snap.ghostRect) showSnapGhost(snap.ghostRect, snap.snappedZone);
        else hideSnapGhost();

        applyPosition({ x: nextX, y: nextY });
        if (effectiveLinked && peerStartRect) {
          emitDockSync({
            type: 'drag-move',
            linked: true,
            peerPos: { x: Math.round(peerStartRect.left + dx), y: Math.round(nextY) },
          });
        }
        const previewEl = root?.querySelector?.('.vpt-cm-preview-panel');
        if (previewEl) positionPreviewPanel(previewEl);
        return;
      }

      applyPosition({ x: nextX, y: nextY });
      const previewEl = root?.querySelector?.('.vpt-cm-preview-panel');
      if (previewEl) positionPreviewPanel(previewEl);
    };

    const finish = (e) => {
      if (!dragging) return;
      dragging = false;
      detachWinListeners();
      island.setDragging(false);
      root?.classList.remove('vpt-dragging');
      hideSnapGhost();
      if (moved) {
        if (isMiniPill && getMode() === 'mini') {
          const dx = (e?.clientX ?? startX) - startX;
          const dy = (e?.clientY ?? startY) - startY;
          const nextX = origX + dx;
          const nextY = origY + dy;
          const landmarks = detectVestDockLandmarks();
          const effectiveLinked = dockState.linked && !e?.altKey && Boolean(peerStartRect);
          const groupX = effectiveLinked && dragOrder === 'hud-left' && peerStartRect ? peerStartRect.left + dx : nextX;
          const snap = computeMagneticSnap({
            x: groupX,
            y: nextY,
            width: dragRect?.width || 240,
            height: dragRect?.height || 34,
            ...landmarks,
            peerRect: peerStartRect,
            isLinked: effectiveLinked,
            altKey: e?.altKey === true,
          });

          if (snap.shouldLink && peerStartRect) {
            if (effectiveLinked) {
              const pair = computeLinkedPairPositions({
                groupX: snap.x,
                groupY: snap.y,
                hudWidth: peerStartRect.width || 148,
                cmWidth: dragRect?.width || 240,
                order: dragOrder,
                viewportWidth: landmarks.viewportWidth,
                viewportHeight: landmarks.viewportHeight,
                height: Math.max(dragRect?.height || 34, peerStartRect.height || 32),
              });
              applyPosition(pair.cmPos);
              dockState = writeMagneticDockState({ zone: snap.snappedZone, linked: true, order: dragOrder });
              emitDockSync({ type: 'sync', linked: true, zone: snap.snappedZone, order: dragOrder, peerPos: pair.hudPos });
              persistSettings({ copyMonitorPosition: pair.cmPos, hudPosition: pair.hudPos });
            } else {
              const nextOrder = snap.x < peerStartRect.left ? 'cm-left' : 'hud-left';
              applyPosition({ x: snap.x, y: snap.y });
              dockState = writeMagneticDockState({ zone: 'peer_link', linked: true, order: nextOrder });
              emitDockSync({ type: 'link', linked: true, zone: 'peer_link', order: nextOrder });
              if (localPosition) persistSettings({ copyMonitorPosition: localPosition });
              render();
              showToast({ message: tr('dock.linkedToast'), tone: 'success', timeoutMs: 2800 });
            }
          } else {
            applyPosition({ x: snap.x, y: snap.y });
            dockState = writeMagneticDockState({ zone: snap.snappedZone, linked: false });
            if (localPosition) persistSettings({ copyMonitorPosition: localPosition });
          }
          return;
        }
        if (localPosition) persistSettings({ copyMonitorPosition: localPosition });
      } else if (onClick) {
        onClick(e);
      }
    };

    handleEl.addEventListener('pointerdown', onPointerDown);
  }

  function persistFollowerGuardPatch(accountId, patch) {
    const applied = applyFollowerSettingsPatch(settings, accountId, patch);
    if (!applied.changed) return;
    settings = applied.settings;
    userToggleGen += 1;
    const liveIdx = liveAccounts.findIndex((a) => String(a?.accountId || '') === String(accountId));
    if (liveIdx >= 0) {
      liveAccounts = liveAccounts.map((a, i) => (i === liveIdx ? { ...a, ...patch } : a));
    }
    persistSettings({ copier: { followers: applied.followers } });
  }

  async function executeLiveAction(action, currentAccounts) {
    const targets =
      action.type === 'be' || action.type === 'close'
        ? currentAccounts.filter((a) => a.accountId === action.accountId && (a.side === 'long' || a.side === 'short') && a.qty > 0)
        : currentAccounts.filter((a) => (a.side === 'long' || a.side === 'short') && a.qty > 0);

    if (targets.some((acc) => acc.stale)) {
      showToast({ message: tr('cm.stalePositions'), tone: 'warn', timeoutMs: 4000 });
      return;
    }
    if (!targets.length) {
      showToast({ message: tr('cm.noOpenPositions'), timeoutMs: 3000 });
      return;
    }

    let okCount = 0;
    let lastErr = '';
    const succeededLegs = [];
    for (const acc of targets) {
      const positions =
        Array.isArray(acc.openPositions) && acc.openPositions.length > 0
          ? acc.openPositions
          : [
              {
                positionId: acc.positionId,
                accountId: acc.accountId,
                symbol: acc.symbol,
                side: acc.side,
                qty: acc.qty,
                entryPrice: acc.entryPrice,
                stopLossId: acc.stopLossId,
              },
            ];

      for (const pos of positions) {
        if (!root || !isLiveConnected() || isSamplePreview() || !isFeatureActive(settings, 'copyMonitor')) return;
        try {
          if (action.type === 'be' || action.type === 'all_be') {
            if (!pos.positionId || !(pos.entryPrice > 0)) continue;
            const res = await liveAdapter.modifyStopLoss({
              accountId: acc.accountId,
              positionId: pos.positionId,
              stopLossId: pos.stopLossId,
              newStopPrice: pos.entryPrice,
              executionType: 'market',
              quantity: pos.qty,
            });
            if (res?.ok) {
              okCount += 1;
              succeededLegs.push({ accountId: acc.accountId, positionId: pos.positionId });
            } else {
              lastErr = res?.error || 'REJECTED';
            }
          } else if (action.type === 'close' || action.type === 'flatten_all') {
            if (!pos.positionId || !pos.symbol) continue;
            const res = await liveAdapter.placeOrder({
              accountId: acc.accountId,
              positionId: pos.positionId,
              symbol: pos.symbol,
              side: pos.side,
              qty: pos.qty,
              orderType: 'market',
              action: 'close',
            });
            if (res?.ok) {
              okCount += 1;
              succeededLegs.push({ accountId: acc.accountId, positionId: pos.positionId });
            } else {
              lastErr = res?.error || 'REJECTED';
            }
          }
        } catch (err) {
          lastErr = String(err?.message || err);
        }
      }
    }

    if (!root || !isLiveConnected()) return;
    if (okCount > 0) {
      if (action.type === 'be') {
        const acc = targets[0];
        showToast({ message: tr('cm.toast.beLive', { account: acc?.name || action.accountId }), tone: 'success', timeoutMs: 3500 });
      } else if (action.type === 'all_be') {
        showToast({ message: tr('cm.toast.allBeLive', { n: okCount }), tone: 'success', timeoutMs: 3500 });
      } else if (action.type === 'close') {
        const acc = targets[0];
        showToast({ message: tr('cm.toast.closedLive', { account: acc?.name || action.accountId }), tone: 'success', timeoutMs: 3500 });
      } else if (action.type === 'flatten_all') {
        showToast({ message: tr('cm.toast.flattenedLive', { n: okCount }), tone: 'success', timeoutMs: 4000 });
      }
      // Optimistically reflect ONLY the specific accountId/positionId legs that returned ok: true,
      // then run two-stage settlement re-verify (1200ms + 3000ms) so Vest's backend settlement never leaves a stale balance.
      const nextAccounts = applyPartialLiveActionResult(currentAccounts, action, succeededLegs);
      setActiveAccounts(nextAccounts);
      render();
      if (action.type === 'be' || action.type === 'all_be') {
        void pollLiveData();
      }
      schedulePostClosePoll();
    } else if (lastErr) {
      showToast({ message: tr('cm.toast.actionFailed', { error: lastErr }), timeoutMs: 4000 });
    }
  }

  function dispatchAction(action) {
    const active = getActiveAccounts();
    const isTradeAction = action.type === 'be' || action.type === 'all_be' || action.type === 'close' || action.type === 'flatten_all';
    if (isTradeAction && isLiveConnected() && !isSamplePreview()) {
      void executeLiveAction(action, active);
      return;
    }

    const res = applyAccountAction(active, action);
    setActiveAccounts(res.accounts);

    if (action.type === 'be') {
      if (res.affectedIds.length) {
        const acc = res.accounts.find((a) => a.accountId === action.accountId);
        showToast({ message: tr('cm.toast.be', { account: acc?.name || action.accountId }), tone: 'success', timeoutMs: 3500 });
      } else {
        showToast({ message: tr('cm.noOpenPositions'), timeoutMs: 3000 });
      }
    } else if (action.type === 'all_be') {
      if (res.affectedIds.length) {
        showToast({ message: tr('cm.toast.allBe', { n: res.affectedIds.length }), tone: 'success', timeoutMs: 3500 });
      } else {
        showToast({ message: tr('cm.noOpenPositions'), timeoutMs: 3000 });
      }
    } else if (action.type === 'close') {
      if (res.affectedIds.length) {
        const acc = res.accounts.find((a) => a.accountId === action.accountId);
        showToast({ message: tr('cm.toast.closed', { account: acc?.name || action.accountId }), tone: 'success', timeoutMs: 3500 });
      } else {
        showToast({ message: tr('cm.noOpenPositions'), timeoutMs: 3000 });
      }
    } else if (action.type === 'flatten_all') {
      if (res.affectedIds.length) {
        showToast({ message: tr('cm.toast.flattened', { n: res.affectedIds.length }), tone: 'success', timeoutMs: 4000 });
      } else {
        showToast({ message: tr('cm.noOpenPositions'), timeoutMs: 3000 });
      }
    } else if (action.type === 'toggle_pause') {
      const acc = res.accounts.find((a) => a.accountId === action.accountId);
      if (!isSamplePreview() && acc) persistFollowerGuardPatch(acc.accountId, { paused: acc.paused === true });
    } else if (action.type === 'toggle_enable') {
      const acc = res.accounts.find((a) => a.accountId === action.accountId);
      if (!isSamplePreview() && acc) {
        persistFollowerGuardPatch(acc.accountId, { enabled: acc.enabled === true, paused: acc.paused === true });
      }
    } else if (action.type === 'set_guards') {
      const acc = res.accounts.find((a) => a.accountId === action.accountId);
      if (!isSamplePreview() && acc) {
        persistFollowerGuardPatch(acc.accountId, {
          maxDailyLossUsd: acc.maxDailyLossUsd,
          dailyProfitLockUsd: acc.dailyProfitLockUsd,
        });
      }
    }

    render();
  }

  function onToggleExecutionMode() {
    if (!settings) return;
    const nextLive = !isLiveRequested();
    persistSettings(buildExecutionModePatch(settings, nextLive));
    showToast({
      message: tr(nextLive ? 'mode.switchedLive' : 'mode.switchedDryRun'),
      tone: nextLive ? 'success' : 'info',
      timeoutMs: 3500,
    });
  }

  function onFlattenAllClick() {
    if (!flattenArmed) {
      flattenArmed = true;
      if (flattenTimer) clearTimeout(flattenTimer);
      flattenTimer = setTimeout(() => {
        flattenArmed = false;
        flattenTimer = null;
        render();
      }, CONFIRM_TIMEOUT_MS);
      render();
      return;
    }
    if (flattenTimer) clearTimeout(flattenTimer);
    flattenTimer = null;
    flattenArmed = false;
    dispatchAction({ type: 'flatten_all' });
  }

  function onRowCloseClick(accountId) {
    if (!closeArmed.has(accountId)) {
      const tid = setTimeout(() => {
        closeArmed.delete(accountId);
        render();
      }, CONFIRM_TIMEOUT_MS);
      closeArmed.set(accountId, tid);
      render();
      return;
    }
    clearTimeout(closeArmed.get(accountId));
    closeArmed.delete(accountId);
    dispatchAction({ type: 'close', accountId });
  }

  function pinExpanded() {
    const { settingsPatch } = island.pinExpanded();
    settings = settings ? { ...settings, ...settingsPatch } : settings;
    persistSettings(settingsPatch);
    render();
    if (localPosition) applyPosition(localPosition);
    requestLayoutReflow('cm-expand');
  }

  function dockToHeader() {
    const { settingsPatch } = island.dockToHeader();
    localPosition = null;
    dockState = writeMagneticDockState({ zone: null, linked: false });
    emitDockSync({ type: 'unlink', linked: false });
    settings = settings ? { ...settings, ...settingsPatch } : settings;
    persistSettings(settingsPatch);
    applyPosition(null);
    render();
    requestLayoutReflow('cm-dock-header');
  }

  function setMode(nextMode) {
    if (nextMode === 'hidden') {
      island.cancelLeaveTimer();
      persistSettings(buildFeatureTogglePatch(settings, 'copyMonitorEnabled', false));
      return;
    }
    if (nextMode === 'expanded') {
      pinExpanded();
      return;
    }
    const { settingsPatch } = island.collapseToMini();
    settings = settings ? { ...settings, ...settingsPatch } : settings;
    persistSettings(settingsPatch);
    render();
    if (localPosition) applyPosition(localPosition);
  }

  function onAddDiscoveredAccounts() {
    if (!discoveredNewAccounts.length || !settings) return;
    const res = buildAddDiscoveredFollowersPatch(settings.copier, discoveredNewAccounts);
    if (!res) {
      discoveredNewAccounts = [];
      render();
      return;
    }
    const { copier: nextCopier, addedCount } = res;
    settings = { ...settings, copier: nextCopier };
    persistSettings({ copier: nextCopier });
    const addedIds = new Set(discoveredNewAccounts.map((a) => a.accountId));
    liveAccounts = liveAccounts.map((a) => (addedIds.has(a.accountId) ? { ...a, enabled: false, paused: false } : a));
    discoveredNewAccounts = [];
    render();
    showToast({
      message: tr('cm.newAccountsAddedToast', { n: addedCount }),
      tone: 'success',
      timeoutMs: 3500,
    });
  }

  function onSwitchMaster(acc) {
    if (!acc || !acc.accountId || acc.role === 'master') return;
    const currentAccounts = getActiveAccounts();
    const prevMasterId = currentAccounts.find((a) => a.role === 'master')?.accountId || '';
    const nextCopier = buildSwitchMasterCopierPatch(settings?.copier, acc, currentAccounts);
    if (!nextCopier) return;

    if (settings) {
      settings = { ...settings, copier: nextCopier };
    }
    persistSettings({ copier: { ...nextCopier, _explicitMasterChange: true } });
    void onConfirmMaster(acc.accountId);

    const updatedAccounts = currentAccounts.map((a) => ({
      ...a,
      role: a.accountId === acc.accountId ? 'master' : 'follower',
      ...(a.accountId === acc.accountId ? { enabled: true, paused: false } : {}),
      ...(prevMasterId && a.accountId === prevMasterId ? { enabled: false, paused: false } : {}),
    }));
    setActiveAccounts(updatedAccounts);
    render();

    const isLive = isLiveRequested();
    showToast({
      message: tr(isLive ? 'cm.toast.masterSwitchedLiveSafe' : 'cm.toast.masterSwitched', {
        account: acc.name || acc.accountId,
      }),
      tone: isLive ? 'info' : 'success',
      timeoutMs: isLive ? 5000 : 3500,
    });
  }

  function setTextIfDiff(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function setClassIfDiff(el, cls) {
    if (el && el.className !== cls) el.className = cls;
  }

  function setAttrIfDiff(el, attr, val) {
    if (!el) return;
    if (val === null || val === undefined || val === '') {
      if (el.hasAttribute?.(attr)) el.removeAttribute(attr);
    } else if (el.getAttribute?.(attr) !== String(val)) {
      el.setAttribute(attr, String(val));
    }
  }

  function createAccountRowEntry(acc, opts = {}) {
    const entry = {
      accountId: acc.accountId,
      acc,
      rowControl: resolveFollowerRowControl(acc),
      guardExpanded: false,
      guardDrawer: null,
      guardLossLabel: null,
      guardLossInput: null,
      guardProfitLabel: null,
      guardProfitInput: null,
      guardStat: null,
    };

    entry.starBtn = h('button', {
      type: 'button',
      class: 'vpt-cm-star',
      onClick: (e) => {
        e.stopPropagation();
        onSwitchMaster(entry.acc);
      },
    });

    entry.acctNameBtn = h('button', {
      type: 'button',
      class: 'vpt-cm-acct-name vpt-cm-acct-name-btn',
      onClick: (e) => {
        e.stopPropagation();
        onSwitchMaster(entry.acc);
      },
    });

    entry.roleBadge = h('span', { class: 'vpt-cm-role' });
    entry.driftBadge = h('span', { class: 'vpt-cm-drift-badge vpt-cm-slot-reserved' });
    entry.stateBadge = h('span', { class: 'vpt-cm-state' });
    entry.equityEl = h('span', { class: 'vpt-cm-equity' });
    entry.realizedEl = h('span', { class: 'vpt-cm-realized' });
    entry.finLine = h(
      'span',
      { class: 'vpt-cm-acct-fin' },
      entry.equityEl,
      h('span', { class: 'vpt-cm-fin-sep' }, '·'),
      entry.realizedEl,
    );
    entry.openDetailLine = h('div', { class: 'vpt-cm-meta vpt-cm-slot-reserved' }, '\u00a0');

    entry.sideBadge = h('span', { class: 'vpt-cm-side' });
    entry.qtyEl = h('span', { class: 'vpt-cm-qty' });

    entry.pnlUsdEl = h('span', { class: 'vpt-cm-pnl-usd' });
    entry.pnlRefEl = h('span', { class: 'vpt-ref-ccy vpt-cm-row-pnl-ref vpt-cm-slot-reserved' }, '\u00a0');
    entry.colPnl = h('div', { class: 'vpt-cm-col-pnl' }, entry.pnlUsdEl, entry.pnlRefEl);

    entry.beBtn = h('button', {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs vpt-cm-act',
      onClick: () => dispatchAction({ type: 'be', accountId: entry.accountId }),
    });
    entry.closeBtn = h('button', {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs vpt-cm-act',
      onClick: () => onRowCloseClick(entry.accountId),
    });
    entry.pauseBtn = h('button', {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs vpt-cm-act',
      onClick: () => dispatchAction(entry.rowControl.action),
    });
    entry.guardBtn = h('button', {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs vpt-cm-act',
      onClick: () => {
        if (expandedGuards.has(entry.accountId)) expandedGuards.delete(entry.accountId);
        else expandedGuards.add(entry.accountId);
        render();
      },
    });

    const rowMain = h(
      'div',
      { class: 'vpt-cm-row-main' },
      h(
        'div',
        { class: 'vpt-cm-col-acct' },
        h('div', { class: 'vpt-cm-acct-top' }, entry.starBtn, entry.acctNameBtn, entry.roleBadge, entry.driftBadge),
        h('div', { class: 'vpt-cm-acct-sub' }, entry.stateBadge, entry.finLine),
        entry.openDetailLine,
      ),
      h('div', { class: 'vpt-cm-col-pos' }, entry.sideBadge, entry.qtyEl),
      entry.colPnl,
      h('div', { class: 'vpt-cm-col-acts' }, entry.beBtn, entry.closeBtn, entry.pauseBtn, entry.guardBtn),
    );

    entry.el = h('div', { class: 'vpt-cm-row' }, rowMain);
    patchAccountRowEntry(entry, acc, opts);
    return entry;
  }

  function patchAccountRowEntry(entry, acc, { isDrifted = false, driftTitle = '' } = {}) {
    entry.acc = acc;
    const isLive = isLiveConnected();
    const isMaster = acc.role === 'master';
    const acctDisplayName = acc.name || acc.accountId;
    const pnlClass = acc.unrealizedPnlUsd > 0 ? 'vpt-pos' : acc.unrealizedPnlUsd < 0 ? 'vpt-neg' : 'vpt-muted';
    const sideKey = acc.isOpen ? (acc.side === 'long' ? 'long' : 'short') : 'flat';
    const sideCls = sideKey === 'long' ? 'vpt-cm-side-long' : sideKey === 'short' ? 'vpt-cm-side-short' : 'vpt-cm-side-flat';
    const roleCls = isMaster ? 'vpt-cm-role-master' : 'vpt-cm-role-follower';

    const starTitle = isMaster
      ? tr('cm.star.isMaster')
      : tr('cm.star.setMaster', { account: acctDisplayName });

    setClassIfDiff(entry.starBtn, `vpt-cm-star ${isMaster ? 'vpt-cm-star-master' : 'vpt-cm-star-follower'}`);
    if (entry.starBtn.title !== starTitle) entry.starBtn.title = starTitle;
    setAttrIfDiff(entry.starBtn, 'aria-label', starTitle);
    setAttrIfDiff(entry.starBtn, 'aria-pressed', isMaster ? 'true' : 'false');
    setTextIfDiff(entry.starBtn, '');

    setClassIfDiff(entry.acctNameBtn, `vpt-cm-acct-name vpt-cm-acct-name-btn ${isMaster ? 'vpt-cm-acct-name-master' : ''}`);
    if (entry.acctNameBtn.title !== starTitle) entry.acctNameBtn.title = starTitle;
    setTextIfDiff(entry.acctNameBtn, acctDisplayName);

    setClassIfDiff(entry.roleBadge, `vpt-cm-role ${roleCls}`);
    setTextIfDiff(entry.roleBadge, tr(isMaster ? 'cm.role.master' : 'cm.role.follower'));

    setClassIfDiff(entry.driftBadge, isDrifted ? 'vpt-cm-drift-badge' : 'vpt-cm-drift-badge vpt-cm-slot-reserved');
    const nextDriftTitle = isDrifted ? driftTitle || tr('cm.driftTitle') : '';
    if (entry.driftBadge.title !== nextDriftTitle) entry.driftBadge.title = nextDriftTitle;
    setAttrIfDiff(entry.driftBadge, 'aria-hidden', isDrifted ? 'false' : 'true');
    setTextIfDiff(entry.driftBadge, tr('cm.driftBadge'));

    const rowControl = resolveFollowerRowControl(acc);
    entry.rowControl = rowControl;
    if (rowControl.kind === 'disabled') {
      setClassIfDiff(entry.stateBadge, rowControl.badgeClass);
      setTextIfDiff(entry.stateBadge, tr(rowControl.badgeKey));
    } else if (acc.guard.protected) {
      setClassIfDiff(entry.stateBadge, 'vpt-cm-state vpt-cm-state-protected');
      setTextIfDiff(entry.stateBadge, tr('cm.badge.protected'));
    } else if (rowControl.kind === 'paused') {
      setClassIfDiff(entry.stateBadge, rowControl.badgeClass);
      setTextIfDiff(entry.stateBadge, tr(rowControl.badgeKey));
    } else if (acc.beApplied) {
      setClassIfDiff(entry.stateBadge, 'vpt-cm-state vpt-cm-state-be');
      setTextIfDiff(entry.stateBadge, tr('cm.badge.be'));
    } else {
      setClassIfDiff(entry.stateBadge, 'vpt-cm-state vpt-cm-state-active');
      setTextIfDiff(entry.stateBadge, tr('cm.badge.active'));
    }

    const equityVal =
      typeof acc.equityUsd === 'number' && Number.isFinite(acc.equityUsd)
        ? acc.equityUsd
        : typeof acc.balanceUsd === 'number' && Number.isFinite(acc.balanceUsd)
          ? acc.balanceUsd
          : 0;
    const rawRealized =
      typeof acc.realizedPnlUsd === 'number' && Number.isFinite(acc.realizedPnlUsd)
        ? acc.realizedPnlUsd
        : acc.guard.effectiveDailyPnl;
    const displayRealized = Math.abs(rawRealized) < 0.005 ? 0 : rawRealized;
    const realizedCls = displayRealized > 0 ? 'vpt-pos' : displayRealized < 0 ? 'vpt-neg' : 'vpt-muted';
    const realizedText = displayRealized === 0 ? '$0.00' : fmtUsd(displayRealized, { sign: true });

    const equityLabelText = `${tr('cm.balance')} ${fmtUsd(equityVal)}`;
    const realizedLabelText = `${tr('cm.realized')} ${realizedText}`;
    setTextIfDiff(entry.equityEl, equityLabelText);
    setClassIfDiff(entry.realizedEl, `vpt-cm-realized ${realizedCls}`);
    setTextIfDiff(entry.realizedEl, realizedLabelText);
    const finTitle = `${equityLabelText} · ${realizedLabelText}`;
    if (entry.finLine.title !== finTitle) entry.finLine.title = finTitle;

    const entryDecimals = acc.entryPrice >= 100 ? 2 : 4;
    setClassIfDiff(entry.openDetailLine, acc.isOpen ? 'vpt-cm-meta' : 'vpt-cm-meta vpt-cm-slot-reserved');
    setTextIfDiff(
      entry.openDetailLine,
      acc.isOpen
        ? `${tr('cm.entry')} ${fmtNum(acc.entryPrice, entryDecimals)}${acc.stopPrice ? ` · ${tr('cm.stop')} ${fmtNum(acc.stopPrice, entryDecimals)}` : ''}`
        : '\u00a0',
    );

    const symShort = acc.displaySymbol || acc.symbol || '';
    const posText = acc.isOpen ? `${symShort} × ${fmtQty(acc.qty, 4)}` : '—';
    setClassIfDiff(entry.sideBadge, `vpt-cm-side ${sideCls}`);
    setTextIfDiff(entry.sideBadge, tr(`cm.side.${sideKey}`));
    setTextIfDiff(entry.qtyEl, posText);
    if (entry.qtyEl.title !== posText) entry.qtyEl.title = posText;

    setClassIfDiff(entry.colPnl, `vpt-cm-col-pnl ${pnlClass}`);
    setTextIfDiff(entry.pnlUsdEl, acc.isOpen ? fmtUsd(acc.unrealizedPnlUsd, { sign: true }) : '$0.00');
    const refPnl = acc.isOpen
      ? formatRefCurrency(acc.unrealizedPnlUsd, settings?.displayCurrency, settings?.customFxRates, {
          signed: true,
        })
      : '';
    setClassIfDiff(
      entry.pnlRefEl,
      refPnl ? 'vpt-ref-ccy vpt-cm-row-pnl-ref' : 'vpt-ref-ccy vpt-cm-row-pnl-ref vpt-cm-slot-reserved',
    );
    setTextIfDiff(entry.pnlRefEl, refPnl || '\u00a0');

    const armedClose = closeArmed.has(acc.accountId);
    entry.beBtn.disabled = !acc.isOpen || acc.beApplied;
    setTextIfDiff(entry.beBtn, tr('cm.be'));

    setClassIfDiff(entry.closeBtn, `vpt-btn vpt-btn-xs vpt-cm-act ${armedClose ? 'vpt-btn-danger vpt-cm-armed' : ''}`);
    entry.closeBtn.disabled = !acc.isOpen;
    setTextIfDiff(entry.closeBtn, armedClose ? tr('cm.confirmClose') : tr('cm.close'));

    setClassIfDiff(entry.pauseBtn, rowControl.buttonClass);
    setTextIfDiff(entry.pauseBtn, tr(rowControl.buttonKey));

    const isGuardOpen = expandedGuards.has(acc.accountId);
    setClassIfDiff(entry.guardBtn, `vpt-btn vpt-btn-xs vpt-cm-act ${isGuardOpen ? 'vpt-btn-primary' : 'vpt-btn-ghost'}`);
    setTextIfDiff(entry.guardBtn, tr('cm.guard'));

    if (isGuardOpen) {
      if (!entry.guardDrawer) {
        entry.guardLossLabel = h('span', { class: 'vpt-field-label' }, tr('cm.maxDailyLoss'));
        entry.guardLossInput = h('input', {
          class: 'vpt-input vpt-cm-guard-input',
          type: 'text',
          inputmode: 'decimal',
          value: String(acc.maxDailyLossUsd || 0),
          onChange: (e) => {
            const v = parseNumber(e.target.value);
            if (v >= 0) dispatchAction({ type: 'set_guards', accountId: entry.accountId, maxDailyLossUsd: v });
          },
        });
        entry.guardProfitLabel = h('span', { class: 'vpt-field-label' }, tr('cm.profitLock'));
        entry.guardProfitInput = h('input', {
          class: 'vpt-input vpt-cm-guard-input',
          type: 'text',
          inputmode: 'decimal',
          value: String(acc.dailyProfitLockUsd || 0),
          onChange: (e) => {
            const v = parseNumber(e.target.value);
            if (v >= 0) dispatchAction({ type: 'set_guards', accountId: entry.accountId, dailyProfitLockUsd: v });
          },
        });
        entry.guardStat = h('div', { class: 'vpt-cm-guard-stat' });
        entry.guardDrawer = h(
          'div',
          { class: 'vpt-cm-guard-drawer' },
          h('label', { class: 'vpt-field' }, entry.guardLossLabel, entry.guardLossInput),
          h('label', { class: 'vpt-field' }, entry.guardProfitLabel, entry.guardProfitInput),
          entry.guardStat,
        );
        entry.el.append(entry.guardDrawer);
      }
      setTextIfDiff(entry.guardLossLabel, tr('cm.maxDailyLoss'));
      setTextIfDiff(entry.guardProfitLabel, tr('cm.profitLock'));
      const activeEl = globalThis.document?.activeElement;
      if (activeEl !== entry.guardLossInput) {
        const nextLoss = String(acc.maxDailyLossUsd || 0);
        if (entry.guardLossInput.value !== nextLoss) entry.guardLossInput.value = nextLoss;
      }
      if (activeEl !== entry.guardProfitInput) {
        const nextProfit = String(acc.dailyProfitLockUsd || 0);
        if (entry.guardProfitInput.value !== nextProfit) entry.guardProfitInput.value = nextProfit;
      }
      setTextIfDiff(
        entry.guardStat,
        `${tr('cm.dailyPnl')}: ${fmtUsd(acc.guard.effectiveDailyPnl, { sign: true })}${isLive ? '' : ' (DRY)'}`,
      );
    } else if (entry.guardDrawer) {
      entry.guardDrawer.remove();
      entry.guardDrawer = null;
      entry.guardLossLabel = null;
      entry.guardLossInput = null;
      entry.guardProfitLabel = null;
      entry.guardProfitInput = null;
      entry.guardStat = null;
    }

    const rowClasses = [
      'vpt-cm-row',
      isMaster ? 'vpt-cm-row-master' : '',
      acc.guard.protected ? 'vpt-cm-row-protected' : '',
      isDrifted ? 'vpt-cm-row-drift' : '',
    ]
      .filter(Boolean)
      .join(' ');
    setClassIfDiff(entry.el, rowClasses);
  }

  function createPanelShell(isPreview) {
    const shell = {
      isPreview,
      pollOptionsSig: '',
      footerModeSig: '',
      rowMap: new Map(),
      masterLockBanner: null,
      masterLockSig: '',
      discoveryBanner: null,
    };

    shell.titleEl = h('span', { class: 'vpt-cm-title' });
    shell.modeBadgeBtn = h('button', {
      type: 'button',
      class: 'vpt-cm-mode-tag vpt-mode-switch-btn',
      onClick: onToggleExecutionMode,
    });
    shell.pollSelect = h('select', {
      class: 'vpt-cm-poll-select',
      onChange: (e) => {
        const nextSec = sanitizeCopyMonitorPollSec(Number(e.target.value));
        settings = { ...settings, copyMonitorPollSec: nextSec };
        persistSettings({ copyMonitorPollSec: nextSec });
        island.setInteracting(false);
        render();
        if (isLiveRequested() && liveAdapter && !pollInFlight) {
          scheduleNextPoll(getPollMs());
        }
      },
    });
    shell.statusBadge = isPreview
      ? h('button', {
          type: 'button',
          class: 'vpt-btn vpt-btn-xs vpt-cm-pin-btn',
          onClick: pinExpanded,
        })
      : h('span', { class: 'vpt-cm-pinned-badge' });

    shell.allBeBtn = h('button', {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs',
      onClick: () => dispatchAction({ type: 'all_be' }),
    });
    shell.flattenBtn = h('button', {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs vpt-btn-danger vpt-cm-flatten-btn',
      onClick: onFlattenAllClick,
    });
    shell.dockHeaderBtn = h('button', {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs vpt-btn-ghost vpt-cm-dock-btn',
      onClick: dockToHeader,
    });
    shell.miniBtn = isPreview
      ? null
      : h(
          'button',
          {
            type: 'button',
            class: 'vpt-icon-btn',
            onClick: () => setMode('mini'),
          },
          '–',
        );
    shell.hideBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-icon-btn',
        onClick: () => setMode('hidden'),
      },
      '×',
    );

    shell.summaryEqLabel = h('span', { class: 'vpt-cm-summary-label' });
    shell.summaryEqVal = h('span', { class: 'vpt-cm-summary-val' });
    shell.summaryEqRef = h('span', { class: 'vpt-ref-ccy' });
    shell.summaryPnlLabel = h('span', { class: 'vpt-cm-summary-label' });
    shell.summaryPnlVal = h('span', { class: 'vpt-cm-summary-val' });
    shell.summaryPnlRef = h('span', { class: 'vpt-ref-ccy' });
    shell.summaryRealLabel = h('span', { class: 'vpt-cm-summary-label' });
    shell.summaryRealVal = h('span', { class: 'vpt-cm-summary-val' });
    shell.previewHintEl = isPreview ? h('div', { class: 'vpt-cm-preview-hint' }) : null;

    shell.header = h(
      'div',
      { class: 'vpt-cm-header' },
      h(
        'div',
        { class: 'vpt-cm-head-row' },
        h('div', { class: 'vpt-cm-head-left' }, shell.titleEl, shell.modeBadgeBtn, shell.pollSelect, shell.statusBadge),
        h(
          'div',
          { class: 'vpt-cm-head-actions' },
          shell.allBeBtn,
          shell.flattenBtn,
          shell.dockHeaderBtn,
          shell.miniBtn,
          shell.hideBtn,
        ),
      ),
      h(
        'div',
        { class: 'vpt-cm-summary' },
        h(
          'div',
          { class: 'vpt-cm-summary-item' },
          shell.summaryEqLabel,
          h('div', { class: 'vpt-cm-summary-val-row' }, shell.summaryEqVal, shell.summaryEqRef),
        ),
        h(
          'div',
          { class: 'vpt-cm-summary-item' },
          shell.summaryPnlLabel,
          h('div', { class: 'vpt-cm-summary-val-row' }, shell.summaryPnlVal, shell.summaryPnlRef),
        ),
        h(
          'div',
          { class: 'vpt-cm-summary-item' },
          shell.summaryRealLabel,
          h('div', { class: 'vpt-cm-summary-val-row' }, shell.summaryRealVal),
        ),
      ),
      shell.previewHintEl,
    );
    attachDrag(shell.header, { promotePreviewOnDrag: isPreview });

    shell.colHeadAcct = h('span', { class: 'vpt-cm-col-head-cell' });
    shell.colHeadPos = h('span', { class: 'vpt-cm-col-head-cell' });
    shell.colHeadPnl = h('span', { class: 'vpt-cm-col-head-cell vpt-cm-col-head-right' });
    shell.colHeadActs = h('span', { class: 'vpt-cm-col-head-cell vpt-cm-col-head-right vpt-cm-col-acts' });
    shell.colHeadEl = h(
      'div',
      { class: 'vpt-cm-col-head' },
      h('div', { class: 'vpt-cm-row-main' }, shell.colHeadAcct, shell.colHeadPos, shell.colHeadPnl, shell.colHeadActs),
    );

    shell.noteEl = h('div', { class: 'vpt-cm-dry-note' });
    shell.rowsEl = h('div', { class: 'vpt-cm-rows' });
    shell.footerLeftSlot = h('span', { style: { display: 'contents' } });
    shell.footCntEl = h('span', { class: 'vpt-cm-foot-cnt' });
    shell.footerEl = h(
      'div',
      { class: 'vpt-cm-footer' },
      shell.footerLeftSlot,
      h('span', { class: 'vpt-spacer' }),
      shell.footCntEl,
    );

    shell.nodes = [shell.header, shell.noteEl, shell.colHeadEl, shell.rowsEl, shell.footerEl];
    return shell;
  }

  function patchPanelShell(
    shell,
    {
      summary,
      totalPnlText,
      totalPnlCls,
      totalRealizedText,
      totalRealizedCls,
      totalEquityText,
      totalEquityRefText,
      totalPnlRefText,
      isLive,
      pollSec,
      driftState,
      driftedIdSet,
    },
  ) {
    const dragHint = tr('hud.capsule.dragHint');
    if (shell.header.title !== dragHint) shell.header.title = dragHint;
    setTextIfDiff(shell.titleEl, tr('cm.title'));

    setClassIfDiff(
      shell.modeBadgeBtn,
      `vpt-cm-mode-tag vpt-mode-switch-btn ${isLive ? 'vpt-mode-live' : 'vpt-mode-dry'}`,
    );
    const modeTitle = tr(isLive ? 'mode.switchToDryRun' : 'mode.switchToLive');
    if (shell.modeBadgeBtn.title !== modeTitle) shell.modeBadgeBtn.title = modeTitle;
    setTextIfDiff(shell.modeBadgeBtn, isLive ? 'LIVE' : 'DRY-RUN');

    const pollOptions = COPY_MONITOR_POLL_PRESETS.includes(pollSec)
      ? [...COPY_MONITOR_POLL_PRESETS]
      : [...COPY_MONITOR_POLL_PRESETS, pollSec].sort((a, b) => a - b);
    const pollOptionsSig = pollOptions.join(',');
    const pollLabel = tr('cm.pollInterval');
    if (shell.pollSelect.title !== pollLabel) shell.pollSelect.title = pollLabel;
    setAttrIfDiff(shell.pollSelect, 'aria-label', pollLabel);
    if (shell.pollOptionsSig !== pollOptionsSig) {
      shell.pollOptionsSig = pollOptionsSig;
      shell.pollSelect.textContent = '';
      for (const sec of pollOptions) {
        shell.pollSelect.append(h('option', { value: String(sec) }, `${sec}s`));
      }
    }
    if (globalThis.document?.activeElement !== shell.pollSelect && shell.pollSelect.value !== String(pollSec)) {
      shell.pollSelect.value = String(pollSec);
    }

    if (shell.isPreview) {
      const hoverHint = tr('cm.hoverPreviewHint');
      if (shell.statusBadge.title !== hoverHint) shell.statusBadge.title = hoverHint;
      setTextIfDiff(shell.statusBadge, tr('cm.mode.expanded'));
      setTextIfDiff(shell.previewHintEl, hoverHint);
    } else {
      setTextIfDiff(shell.statusBadge, tr('cm.pinned'));
    }

    shell.allBeBtn.disabled = summary.openCount === 0;
    setTextIfDiff(shell.allBeBtn, tr('cm.allBe'));

    setClassIfDiff(
      shell.flattenBtn,
      `vpt-btn vpt-btn-xs vpt-btn-danger vpt-cm-flatten-btn ${flattenArmed ? 'vpt-cm-armed' : ''}`,
    );
    shell.flattenBtn.disabled = summary.openCount === 0;
    setTextIfDiff(shell.flattenBtn, flattenArmed ? tr('cm.confirmFlatten') : tr('cm.flattenAll'));

    const dockLabel = tr('cm.dockHeader');
    if (shell.dockHeaderBtn.title !== dockLabel) shell.dockHeaderBtn.title = dockLabel;
    setTextIfDiff(shell.dockHeaderBtn, dockLabel);
    if (shell.miniBtn) {
      const miniTitle = tr('cm.mode.mini');
      if (shell.miniBtn.title !== miniTitle) shell.miniBtn.title = miniTitle;
    }
    const hideTitle = tr('cm.mode.hide');
    if (shell.hideBtn.title !== hideTitle) shell.hideBtn.title = hideTitle;

    setTextIfDiff(shell.summaryEqLabel, tr('cm.totalEquity'));
    setTextIfDiff(shell.summaryEqVal, totalEquityText);
    if (shell.summaryEqVal.title !== totalEquityText) shell.summaryEqVal.title = totalEquityText;
    shell.summaryEqRef.style.display = totalEquityRefText ? '' : 'none';
    setTextIfDiff(shell.summaryEqRef, totalEquityRefText || '');

    setTextIfDiff(shell.summaryPnlLabel, tr('cm.totalUpnl'));
    setClassIfDiff(shell.summaryPnlVal, `vpt-cm-summary-val ${totalPnlCls}`);
    setTextIfDiff(shell.summaryPnlVal, totalPnlText);
    if (shell.summaryPnlVal.title !== totalPnlText) shell.summaryPnlVal.title = totalPnlText;
    shell.summaryPnlRef.style.display = totalPnlRefText ? '' : 'none';
    setTextIfDiff(shell.summaryPnlRef, totalPnlRefText || '');

    setTextIfDiff(shell.summaryRealLabel, tr('cm.totalRealized'));
    setClassIfDiff(shell.summaryRealVal, `vpt-cm-summary-val ${totalRealizedCls}`);
    setTextIfDiff(shell.summaryRealVal, totalRealizedText);
    if (shell.summaryRealVal.title !== totalRealizedText) shell.summaryRealVal.title = totalRealizedText;

    // Note bar
    let noteClass = '';
    let noteText = '';
    if (isLiveConnected()) {
      noteClass = 'vpt-cm-live-note';
      noteText = tr('cm.liveNote', { sec: pollSec });
    } else if (isLive) {
      noteClass = 'vpt-cm-dry-note';
      noteText = tr('cm.liveFallbackNote');
    } else if (isSamplePreview()) {
      noteClass = 'vpt-cm-dry-note';
      noteText = tr('cm.dryRunNote');
    }
    if (noteText) {
      shell.noteEl.style.display = '';
      setClassIfDiff(shell.noteEl, noteClass);
      setTextIfDiff(shell.noteEl, noteText);
    } else {
      shell.noteEl.style.display = 'none';
    }

    // Column header bar (locale-aware, locked to exact row grid)
    const curLoc = loc();
    const colHeaders = curLoc.startsWith('zh-CN')
      ? ['账号', '持仓', '浮盈', '操作']
      : curLoc.startsWith('zh')
        ? ['帳號', '倉位', '浮盈', '操作']
        : curLoc === 'ja'
          ? ['口座', 'ポジション', '評価損益', '操作']
          : curLoc === 'ko'
            ? ['계정', '포지션', '미실현 손익', '작업']
            : ['Account', 'Position', 'uPnL', 'Actions'];
    setTextIfDiff(shell.colHeadAcct, colHeaders[0]);
    setTextIfDiff(shell.colHeadPos, colHeaders[1]);
    setTextIfDiff(shell.colHeadPnl, colHeaders[2]);
    setTextIfDiff(shell.colHeadActs, colHeaders[3]);

    // Rows (keyed in-place reconciliation by accountId)
    const isDenseRows = summary.accountCount > 8;
    setClassIfDiff(shell.colHeadEl, isDenseRows ? 'vpt-cm-col-head vpt-cm-rows-dense' : 'vpt-cm-col-head');
    setClassIfDiff(shell.rowsEl, isDenseRows ? 'vpt-cm-rows vpt-cm-rows-dense' : 'vpt-cm-rows');

    const activeIds = new Set();
    const desiredChildren = [];

    // Master lock banner (prepended when disarmed)
    const lockState = getMasterLockState?.() || null;
    if (lockState?.masterAccountId && !lockState.armed) {
      const masterAccObj = summary.accounts.find((a) => a.accountId === lockState.masterAccountId);
      const masterLabel = masterAccObj?.name || lockState.masterAccountId;
      const mismatchAccObj = lockState.mismatchAccountId
        ? summary.accounts.find((a) => a.accountId === lockState.mismatchAccountId)
        : null;
      const currentLabel = mismatchAccObj?.name || lockState.mismatchAccountId || '—';
      const reasonKey =
        lockState.disarmedReason === MASTER_DISARM_REASONS.TAB_CLOSED
          ? 'cm.masterLock.reason.master_tab_closed'
          : lockState.disarmedReason === MASTER_DISARM_REASONS.ACCOUNT_MISMATCH
            ? 'cm.masterLock.reason.master_account_mismatch'
            : lockState.disarmedReason === MASTER_DISARM_REASONS.MISSING_FROM_ACCOUNTS
              ? 'cm.masterLock.reason.master_missing_from_accounts'
              : 'cm.masterLock.reason.master_disconnected';
      const lockSig = `${lockState.masterAccountId}|${masterLabel}|${currentLabel}|${reasonKey}|${loc()}`;
      if (!shell.masterLockBanner || shell.masterLockSig !== lockSig) {
        shell.masterLockSig = lockSig;
        shell.masterLockBanner = h(
          'div',
          { class: 'vpt-cm-masterlock-banner', role: 'alert' },
          h(
            'div',
            { class: 'vpt-cm-masterlock-text' },
            h('div', { class: 'vpt-cm-masterlock-title' }, `⚠ ${tr('cm.masterLock.disarmedTitle')}`),
            h('div', { class: 'vpt-cm-masterlock-desc' }, tr(reasonKey, { master: masterLabel, current: currentLabel })),
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'vpt-btn vpt-btn-xs vpt-btn-primary vpt-cm-masterlock-btn',
              onClick: async () => {
                const result = await onConfirmMaster(lockState.masterAccountId);
                if (!root) return;
                if (!result?.ok) {
                  showToast({ message: tr('popup.storageError'), tone: 'error' });
                  return;
                }
                const current = getMasterLockState();
                if (!current?.armed || current.masterAccountId !== lockState.masterAccountId) return;
                showToast({
                  message: tr('cm.masterLock.confirmedToast', { account: masterLabel }),
                  tone: 'success',
                  timeoutMs: 3500,
                });
                render();
              },
            },
            tr('cm.masterLock.reconfirmBtn'),
          ),
        );
      }
      desiredChildren.push(shell.masterLockBanner);
    } else {
      shell.masterLockBanner = null;
      shell.masterLockSig = '';
    }

    for (const acc of summary.accounts) {
      activeIds.add(acc.accountId);
      const rowOpts = {
        isDrifted: driftedIdSet?.has(acc.accountId) === true,
        driftTitle: driftState?.summary || tr('cm.driftTitle'),
      };
      let entry = shell.rowMap.get(acc.accountId);
      if (entry) {
        patchAccountRowEntry(entry, acc, rowOpts);
      } else {
        entry = createAccountRowEntry(acc, rowOpts);
        shell.rowMap.set(acc.accountId, entry);
      }
      desiredChildren.push(entry.el);
    }

    for (const [id, entry] of shell.rowMap.entries()) {
      if (!activeIds.has(id)) {
        entry.el.remove();
        shell.rowMap.delete(id);
      }
    }

    // Discovery banner (appended when undiscovered live accounts exist)
    if (hasSyncedLiveOnce && isLiveConnected() && discoveredNewAccounts.length > 0) {
      if (!shell.discoveryBanner) {
        shell.discoveryBanner = h('button', {
          type: 'button',
          class: 'vpt-cm-discovery-banner',
          onClick: onAddDiscoveredAccounts,
        });
      }
      setTextIfDiff(shell.discoveryBanner, `+ ${tr('cm.newAccountsBanner', { n: discoveredNewAccounts.length })}`);
      desiredChildren.push(shell.discoveryBanner);
    } else if (shell.discoveryBanner) {
      shell.discoveryBanner.remove();
      shell.discoveryBanner = null;
    }

    // Reconcile children order in-place without detaching unchanged nodes
    const currentChildren = Array.from(shell.rowsEl.children);
    const desiredSet = new Set(desiredChildren);
    for (const child of currentChildren) {
      if (!desiredSet.has(child)) child.remove();
    }
    for (let i = 0; i < desiredChildren.length; i += 1) {
      const desired = desiredChildren[i];
      const existingAtIdx = shell.rowsEl.children[i];
      if (existingAtIdx !== desired) {
        shell.rowsEl.insertBefore(desired, existingAtIdx || null);
      }
    }

    // Footer (rebuild left controls only when mode/locale changes)
    const liveFooter = hasFetchedLiveData && isLiveConnected();
    const samplePreviewOn = isSamplePreview();
    const footerSig = `${liveFooter ? 'live' : 'sim'}|${samplePreviewOn ? 1 : 0}|${loc()}`;
    if (shell.footerModeSig !== footerSig) {
      shell.footerModeSig = footerSig;
      shell.footerLeftSlot.textContent = '';
      if (liveFooter) {
        shell.footerLeftSlot.append(
          h(
            'span',
            { class: 'vpt-cm-live-badge' },
            h('span', { class: 'vpt-cm-sync-dot vpt-cm-dot-live' }),
            h('span', {}, tr('cm.liveFooterBadge')),
          ),
        );
      } else {
        const sampleBox = h('input', { type: 'checkbox' });
        sampleBox.checked = samplePreviewOn;
        sampleBox.addEventListener('change', () => {
          persistSettings({ copyMonitorSamplePreview: sampleBox.checked });
        });
        shell.footerLeftSlot.append(h('label', { class: 'vpt-check' }, sampleBox, h('span', {}, tr('cm.sampleToggle'))));
        if (samplePreviewOn) {
          shell.footerLeftSlot.append(
            h(
              'button',
              {
                type: 'button',
                class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
                onClick: () => {
                  sampleAccounts = createSampleMonitorAccounts();
                  clearConfirmTimers();
                  render();
                },
              },
              tr('cm.sampleReset'),
            ),
          );
        }
      }
    }
    setTextIfDiff(shell.footCntEl, tr('cm.accountsCount', { n: summary.accountCount }));
  }

  let uiRefs = {
    mode: null,
    mini: null,
    previewPanel: null,
    previewShell: null,
    expandedShell: null,
  };

  function ensureMiniPillRefs() {
    if (uiRefs.mini?.pill?.isConnected) return uiRefs.mini;
    const syncDot = h('span', { class: 'vpt-cm-sync-dot' });
    const modeText = h('span', { class: 'vpt-cm-island-mode' });
    const statusWrap = h('span', { class: 'vpt-cm-island-status' }, syncDot, modeText);
    const driftBadge = h('span', { class: 'vpt-cm-drift-badge vpt-cm-pill-drift vpt-cm-slot-reserved' });
    const countEl = h('span', { class: 'vpt-cm-pill-cnt' });
    const pnlEl = h('span', { class: 'vpt-cm-pill-pnl' });
    const refEl = h('span', { class: 'vpt-ref-ccy vpt-cm-pill-ref vpt-cm-slot-reserved' }, '\u00a0');
    const equityEl = h('span', { class: 'vpt-cm-pill-equity' });
    const detachBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-link-detach-btn vpt-cm-detach-btn',
        onClick: (e) => {
          e.stopPropagation();
          detachLinkedPair({ notify: true });
        },
      },
      '',
    );
    const chevron = h('span', { class: 'vpt-cm-pill-chevron', 'aria-hidden': 'true' });
    const pill = h(
      'div',
      {
        class: 'vpt-cm-pill',
        role: 'button',
        tabindex: '0',
        onKeyDown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            pinExpanded();
          }
        },
      },
      statusWrap,
      driftBadge,
      h('span', { class: 'vpt-cm-pill-sep' }, '·'),
      countEl,
      h('span', { class: 'vpt-cm-pill-sep' }, '·'),
      pnlEl,
      refEl,
      h('span', { class: 'vpt-cm-pill-sep' }, '·'),
      equityEl,
      detachBtn,
      chevron,
    );
    attachDrag(pill, { onClick: pinExpanded, isMiniPill: true });
    uiRefs.mini = { pill, statusWrap, syncDot, modeText, driftBadge, countEl, pnlEl, refEl, equityEl, detachBtn, chevron };
    return uiRefs.mini;
  }

  function requestLayoutIfStructural(reason) {
    const state = island.getState();
    const sig = copyMonitorLayoutSignature({
      mode: state.mode,
      visualMode: state.visualMode,
      hasManualPosition: Boolean(localPosition),
    });
    if (sig === lastLayoutSignature) return;
    lastLayoutSignature = sig;
    requestLayoutReflow(reason);
  }

  function render() {
    if (!root || !settings) return;
    const state = island.getState();
    const isMini = state.mode === 'mini';
    const isPreview = state.visualMode === 'preview';

    const nextTheme = settings.theme || DEFAULT_THEME;
    if (root.dataset.vptTheme !== nextTheme) root.dataset.vptTheme = nextTheme;
    if (root.dataset.vptVisualMode !== state.visualMode) root.dataset.vptVisualMode = state.visualMode;
    root.classList.toggle('vpt-cm-mini', isMini);
    root.classList.toggle('vpt-cm-preview', isPreview);
    root.classList.toggle('vpt-cm-pinned', state.visualMode === 'pinned');

    const summary = summarizeAccounts(getActiveAccounts());
    const rawUpnl = Math.abs(summary.totalUnrealizedPnlUsd) < 0.005 ? 0 : summary.totalUnrealizedPnlUsd;
    const totalPnlText = rawUpnl === 0 ? '+$0.00' : fmtUsd(rawUpnl, { sign: true });
    const totalPnlCls = rawUpnl > 0 ? 'vpt-pos' : rawUpnl < 0 ? 'vpt-neg' : 'vpt-muted';
    const displayTotalRealized = Math.abs(summary.totalRealizedPnlUsd) < 0.005 ? 0 : summary.totalRealizedPnlUsd;
    const totalRealizedText = displayTotalRealized === 0 ? '$0.00' : fmtUsd(displayTotalRealized, { sign: true });
    const totalRealizedCls = displayTotalRealized > 0 ? 'vpt-pos' : displayTotalRealized < 0 ? 'vpt-neg' : 'vpt-muted';
    const isLive = isLiveRequested();
    const isSyncingLive = isLive && !hasSyncedLiveOnce;
    const totalEquityText = isSyncingLive ? tr('cm.syncing') : fmtUsd(summary.totalEquityUsd);
    const totalEquityRefText = isSyncingLive
      ? ''
      : formatRefCurrency(summary.totalEquityUsd, settings?.displayCurrency, settings?.customFxRates);
    const totalPnlRefText = formatRefCurrency(rawUpnl, settings?.displayCurrency, settings?.customFxRates, {
      signed: true,
    });
    const pollSec = getPollSec();

    const followerEnabledById = new Map(
      (Array.isArray(settings?.copier?.followers) ? settings.copier.followers : []).map((f) => [
        String(f?.accountId || '').trim(),
        f?.enabled !== false,
      ]),
    );
    const driftRows = summary.accounts.map((acc) => ({
      accountId: acc.accountId,
      role: acc.role,
      enabled:
        acc.role === 'master'
          ? true
          : followerEnabledById.has(acc.accountId)
            ? followerEnabledById.get(acc.accountId)
            : acc.enabled === true,
      paused: acc.paused === true,
      positions: Array.isArray(acc.openPositions)
        ? acc.openPositions
        : acc.isOpen
          ? [{ symbol: acc.symbol, side: acc.side, qty: acc.qty }]
          : [],
    }));
    const driftState =
      hasSyncedLiveOnce && isLiveConnected()
        ? detectPositionDrift(driftRows)
        : { hasDrift: false, driftedAccountIds: [], summary: '' };
    const driftedIdSet = new Set(driftState.driftedAccountIds);

    const panelData = {
      summary,
      totalPnlText,
      totalPnlCls,
      totalRealizedText,
      totalRealizedCls,
      totalEquityText,
      totalEquityRefText,
      totalPnlRefText,
      isLive,
      pollSec,
      driftState,
      driftedIdSet,
    };

    if (isMini) {
      if (uiRefs.mode !== 'mini') {
        root.textContent = '';
        uiRefs.expandedShell = null;
        uiRefs.previewPanel = null;
        uiRefs.previewShell = null;
        uiRefs.mini = null;
        uiRefs.mode = 'mini';
      }

      const mini = ensureMiniPillRefs();
      if (!mini.pill.isConnected) root.append(mini.pill);

      const pillPnlText = rawUpnl === 0 ? '+$0.00' : formatCompactSignedUsd(rawUpnl);
      const pillEquityText = isSyncingLive ? tr('cm.syncing') : formatCompactUsd(summary.totalEquityUsd);
      const pillPnlRefText = isSyncingLive
        ? ''
        : formatRefCurrency(rawUpnl, settings?.displayCurrency, settings?.customFxRates, {
            signed: true,
            compact: true,
          });

      setClassIfDiff(mini.pill, `vpt-cm-pill ${isPreview ? 'vpt-cm-pill-active' : ''}`);
      setAttrIfDiff(mini.pill, 'aria-expanded', isPreview ? 'true' : 'false');
      const pillTitle = `${tr('cm.hoverPreviewHint')} · ${tr('hud.capsule.dragHint')}`;
      if (mini.pill.title !== pillTitle) mini.pill.title = pillTitle;

      setClassIfDiff(mini.statusWrap, `vpt-cm-island-status ${isLive ? 'vpt-cm-island-live' : 'vpt-cm-island-sim'}`);
      setAttrIfDiff(mini.statusWrap, 'data-status', isLive ? 'LIVE' : 'SIM');
      setClassIfDiff(mini.syncDot, `vpt-cm-sync-dot ${isLive ? 'vpt-cm-dot-live vpt-cm-dot-pulse' : 'vpt-cm-dot-dry'}`);
      setTextIfDiff(mini.modeText, isLive ? 'LIVE' : 'SIM');

      setClassIfDiff(
        mini.driftBadge,
        driftState.hasDrift
          ? 'vpt-cm-drift-badge vpt-cm-pill-drift'
          : 'vpt-cm-drift-badge vpt-cm-pill-drift vpt-cm-slot-reserved',
      );
      const driftBadgeTitle = driftState.hasDrift ? driftState.summary || tr('cm.driftTitle') : '';
      if (mini.driftBadge.title !== driftBadgeTitle) mini.driftBadge.title = driftBadgeTitle;
      setAttrIfDiff(mini.driftBadge, 'aria-hidden', driftState.hasDrift ? 'false' : 'true');
      setTextIfDiff(mini.driftBadge, tr('cm.driftBadge'));

      setTextIfDiff(mini.countEl, tr('cm.miniCount', { n: summary.accountCount }));
      setClassIfDiff(mini.pnlEl, `vpt-cm-pill-pnl ${totalPnlCls}`);
      setTextIfDiff(mini.pnlEl, `uPnL ${pillPnlText}`);

      const showRefCcy = Boolean(settings?.displayCurrency && settings.displayCurrency !== 'USD');
      mini.refEl.style.display = showRefCcy ? '' : 'none';
      if (showRefCcy) {
        setClassIfDiff(
          mini.refEl,
          pillPnlRefText ? 'vpt-ref-ccy vpt-cm-pill-ref' : 'vpt-ref-ccy vpt-cm-pill-ref vpt-cm-slot-reserved',
        );
        setAttrIfDiff(mini.refEl, 'aria-hidden', pillPnlRefText ? 'false' : 'true');
        setTextIfDiff(mini.refEl, pillPnlRefText || '\u00a0');
      }

      setClassIfDiff(mini.equityEl, `vpt-cm-pill-equity ${isSyncingLive ? 'vpt-cm-pill-syncing' : ''}`);
      setTextIfDiff(mini.equityEl, pillEquityText);

      mini.detachBtn.style.display = dockState.linked ? '' : 'none';
      const linkedTitle = tr('dock.linkedTitle');
      if (mini.detachBtn.title !== linkedTitle) mini.detachBtn.title = linkedTitle;
      setAttrIfDiff(mini.detachBtn, 'aria-label', linkedTitle);

      setClassIfDiff(mini.chevron, `vpt-cm-pill-chevron ${isPreview ? 'vpt-cm-pill-chevron-open' : ''}`);

      if (isPreview) {
        let createdPreview = false;
        if (!uiRefs.previewPanel || !uiRefs.previewPanel.isConnected || !uiRefs.previewShell) {
          uiRefs.previewShell = createPanelShell(true);
          const previewCard = h('div', { class: 'vpt-cm-preview-card' }, ...uiRefs.previewShell.nodes);
          uiRefs.previewPanel = h(
            'div',
            {
              class: `vpt-cm-preview-panel ${justOpenedPreview ? 'vpt-cm-preview-enter' : ''}`,
              'data-vpt-preview': '1',
            },
            previewCard,
          );
          root.append(uiRefs.previewPanel);
          createdPreview = true;
        }
        patchPanelShell(uiRefs.previewShell, panelData);
        if (localPosition) applyPosition(localPosition);
        if (createdPreview || justOpenedPreview) {
          positionPreviewPanel(uiRefs.previewPanel);
        }
        return;
      }

      if (uiRefs.previewPanel) {
        uiRefs.previewPanel.remove();
        uiRefs.previewPanel = null;
        uiRefs.previewShell = null;
      }

      if (localPosition) applyPosition(localPosition);
      requestLayoutIfStructural('cm-render-mini');
      return;
    }

    // Expanded / Pinned floating window (in-place patched across polls)
    if (uiRefs.mode !== 'expanded' || !uiRefs.expandedShell) {
      root.textContent = '';
      uiRefs.mini = null;
      uiRefs.previewPanel = null;
      uiRefs.previewShell = null;
      uiRefs.expandedShell = createPanelShell(false);
      root.append(...uiRefs.expandedShell.nodes);
      uiRefs.mode = 'expanded';
    }
    patchPanelShell(uiRefs.expandedShell, panelData);
    if (localPosition) applyPosition(localPosition);
    requestLayoutIfStructural('cm-render-expanded');
  }

  function onRootEnter() {
    island.enterHover();
  }

  function onRootLeave() {
    island.leaveHover({ isInteractiveActive: isInteractiveControlFocused() });
  }

  function onRootFocusIn(e) {
    if (isInteractiveControl(e?.target)) {
      island.setInteracting(true);
    }
  }

  function onRootPointerDown(e) {
    if (isInteractiveControl(e?.target)) {
      island.setInteracting(true);
    }
  }

  function onRootFocusOut(e) {
    if (isInteractiveControl(e?.relatedTarget)) return;
    setTimeout(() => {
      if (isInteractiveControlFocused()) return;
      island.setInteracting(false);
      if (deferredPollRender && root) {
        deferredPollRender = false;
        render();
      }
    }, 0);
  }

  const onResize = debounce(() => {
    if (localPosition) applyPosition(localPosition);
    const previewEl = root?.querySelector?.('.vpt-cm-preview-panel');
    if (previewEl) positionPreviewPanel(previewEl);
  }, 80);

  return {
    getLiveAccounts() {
      return isSamplePreview() ? sampleAccounts : liveAccounts;
    },
    getIslandState() {
      return island.getState();
    },
    dockToHeader,
    pinExpanded,
    refreshNow() {
      invalidatePollCaches({ accounts: true, openOrders: true });
      if (isLiveRequested() && liveAdapter) void pollLiveData();
    },
    kickImmediatePoll,
    update(nextSettings) {
      if (settings && isLiveRequested() !== isCopierLive(nextSettings)) clearConfirmTimers();
      const prevPollSec = settings ? getPollSec() : null;
      settings = nextSettings;
      const nextPollSec = getPollSec();
      if (!hasFetchedLiveData) {
        liveAccounts = buildAccountsFromCopierSettings(settings.copier);
      } else if (liveAccounts.length > 0) {
        liveAccounts = applyStoredFollowerFlags(liveAccounts, settings?.copier);
        discoveredNewAccounts = findUndiscoveredLiveAccounts(liveAccounts, settings?.copier);
      }
      if (getHasSession()) liveConnected = true;
      localPosition = settings.copyMonitorPosition || null;
      island.syncFromSettings({
        copyMonitorMode: settings.copyMonitorMode,
        copyMonitorPosition: localPosition,
      });
      if (!root) {
        root = h('div', {
          id: 'vpt-copy-monitor',
          class: 'vpt-cm',
          'data-vpt-ui': '1',
          'data-vpt-theme': settings.theme || DEFAULT_THEME,
        });
        root.addEventListener('pointerenter', onRootEnter);
        root.addEventListener('mouseenter', onRootEnter);
        root.addEventListener('pointerleave', onRootLeave);
        root.addEventListener('mouseleave', onRootLeave);
        root.addEventListener('focusin', onRootFocusIn);
        root.addEventListener('focusout', onRootFocusOut);
        root.addEventListener('pointerdown', onRootPointerDown);
        document.documentElement.append(root);
        globalThis.addEventListener?.('resize', onResize);
        globalThis.window?.addEventListener?.(MAGNETIC_DOCK_SYNC_EVENT, onExternalDockSync);
        globalThis.window?.addEventListener?.('online', onOnline);
        globalThis.window?.addEventListener?.('focus', onWindowFocus);
        globalThis.document?.addEventListener?.('visibilitychange', onVisibilityChange);
      }
      render();

      if (isLiveRequested() && liveAdapter) {
        startWatchdog();
        startTitlePriceObserver();
        if (!pollTimer && !pollInFlight) {
          void pollLiveData();
        } else if (prevPollSec !== null && prevPollSec !== nextPollSec && !pollInFlight) {
          scheduleNextPoll(getPollMs());
        }
      } else {
        stopWatchdog();
        stopTitlePriceObserver();
        stopPolling();
        clearPostClosePoll();
        invalidatePollCaches({ accounts: true, openOrders: true });
        pendingSettlementVerify = false;
        liveConnected = false;
        hasFetchedLiveData = false;
        hasSyncedLiveOnce = false;
        discoveredNewAccounts = [];
      }
    },
    destroy() {
      island.destroy();
      stopWatchdog();
      stopTitlePriceObserver();
      stopPolling();
      clearPostClosePoll();
      invalidatePollCaches({ accounts: true, openOrders: true });
      cachedOpenOrders = [];
      pendingSettlementVerify = false;
      clearConfirmTimers();
      pollInFlight = false;
      activePollId = 0;
      pollStartedAt = 0;
      lastPollFinishedAt = 0;
      lastPollErrorLogAt = 0;
      hasSyncedLiveOnce = false;
      discoveredNewAccounts = [];
      globalThis.removeEventListener?.('resize', onResize);
      globalThis.window?.removeEventListener?.(MAGNETIC_DOCK_SYNC_EVENT, onExternalDockSync);
      hideSnapGhost();
      globalThis.window?.removeEventListener?.('online', onOnline);
      globalThis.window?.removeEventListener?.('focus', onWindowFocus);
      globalThis.document?.removeEventListener?.('visibilitychange', onVisibilityChange);
      if (root) {
        root.removeEventListener('pointerenter', onRootEnter);
        root.removeEventListener('mouseenter', onRootEnter);
        root.removeEventListener('pointerleave', onRootLeave);
        root.removeEventListener('mouseleave', onRootLeave);
        root.removeEventListener('focusin', onRootFocusIn);
        root.removeEventListener('focusout', onRootFocusOut);
        root.removeEventListener('pointerdown', onRootPointerDown);
        root.remove();
      }
      root = null;
      uiRefs = { mode: null, mini: null, previewPanel: null, previewShell: null, expandedShell: null };
      expandedGuards.clear();
      deferredPollRender = false;
    },
  };
}
