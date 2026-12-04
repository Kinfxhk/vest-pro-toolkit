// Settings schema, consent state & feature gating (pure; storage area is injected).
import {
  TERMS_VERSION,
  THEMES,
  DEFAULT_THEME,
  VIEWPORT_MODES,
  DEFAULT_VIEWPORT_MODE,
  NEWS_TRANSLATE_ENGINES,
  DEFAULT_NEWS_TRANSLATE_ENGINE,
  COPY_MONITOR_MODES,
  DEFAULT_COPY_MONITOR_MODE,
  EXECUTION_MODES,
  DEFAULT_EXECUTION_MODE,
} from './constants.js';
import { normalizeLocale, DEFAULT_LOCALE } from './i18n.js';
import { DEFAULT_CHART_VISUALS, normalizeChartVisuals } from './chart-visuals.js';

export const DEFAULT_WATCHLIST_SYMBOLS = Object.freeze([
  'NDX-USD-PERP',
  'SPX-USD-PERP',
  'RTY-USD-PERP',
  'GC-PERP',
  'SI-PERP',
  'CL-PERP',
  'NG-PERP',
]);

export const DEFAULT_AUTO_BE = Object.freeze({
  trigger: 'points', // 'points' | 'r_multiple' | 'usd'
  triggerValue: 20,
  offsetPoints: 0,
  coverFees: true,
  liveExecution: false, // dry-run unless the user explicitly enables it
});

export const DEFAULT_FOLLOWER = Object.freeze({
  accountId: 'follower-1',
  enabled: true,
  paused: false,
  sizingMode: 'multiplier', // 'fixed' | 'multiplier' | 'equity_ratio'
  fixedQty: 0.1,
  multiplier: 1,
  equity: 10000,
  maxDailyLossUsd: 0, // 0 = disabled
  dailyProfitLockUsd: 0, // 0 = disabled
});

export const DEFAULT_COPIER = Object.freeze({
  masterAccountId: 'master',
  masterEquity: 10000,
  followers: Object.freeze([DEFAULT_FOLLOWER]),
  maxSlippageBps: 15,
  killSwitch: false,
  liveExecution: false,
});

export const DEFAULT_FEATURES = Object.freeze({
  updateNotifier: true,
  workspaces: true,
  accountLock: true,
  chartVisuals: true,
  autoBe: false,
  couponSwap: true,
  partnerCodes: true,
});

export const DEFAULT_UI_TWEAKS = Object.freeze({
  compactMode: false,
  accountAccentBar: true,
});

export const DEFAULT_SETTINGS = Object.freeze({
  termsAccepted: false,
  termsVersion: null,
  acceptedAt: null,
  executionMode: DEFAULT_EXECUTION_MODE,
  liveExecution: false,
  couponSwapEnabled: true, // only effective once termsAccepted === true
  locale: DEFAULT_LOCALE,
  theme: DEFAULT_THEME,
  viewportMode: DEFAULT_VIEWPORT_MODE,

  hudVisible: true,
  translationEnabled: true,
  newsTranslateEnabled: false,
  newsTranslateEngine: DEFAULT_NEWS_TRANSLATE_ENGINE,
  deeplApiKey: '',
  riskPanelEnabled: true,
  watchlistEnabled: true,
  watchlistSymbols: DEFAULT_WATCHLIST_SYMBOLS,
  redFolderEnabled: true,
  copyMonitorEnabled: false,
  copyMonitorMode: DEFAULT_COPY_MONITOR_MODE,
  copyMonitorPosition: null,
  copyMonitorSamplePreview: true,
  autoBeEnabled: false,
  tradeCopierEnabled: false,

  accountBalance: 10000,
  isFunded: false,

  redFolderAlertMinutes: 15,
  redFolderWarnBadge: true,
  redFolderNotify: false,

  hudCollapsed: false,
  hudDock: 'bottom-right',
  hudPosition: null,

  features: DEFAULT_FEATURES,
  uiTweaks: DEFAULT_UI_TWEAKS,
  chartVisuals: DEFAULT_CHART_VISUALS,
  dismissedUpdateVersion: '',

  autoBe: DEFAULT_AUTO_BE,
  copier: DEFAULT_COPIER,
});

export const DOCK_POSITIONS = Object.freeze(['bottom-right', 'bottom-left', 'top-right', 'top-left']);
const TRIGGERS = ['points', 'r_multiple', 'usd'];
const SIZING_MODES = ['fixed', 'multiplier', 'equity_ratio'];

const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const num = (v, d, min = -Infinity, max = Infinity) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : d);
const str = (v, d, maxLen = 64) => (typeof v === 'string' && v.length > 0 ? v.slice(0, maxLen) : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);

export function sanitizeHudPosition(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw.x;
  const y = raw.y;
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || y < 0) return null;
  return { x: Math.round(x), y: Math.round(y) };
}

export function sanitizeAutoBe(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_AUTO_BE;
  return {
    trigger: oneOf(r.trigger, TRIGGERS, d.trigger),
    triggerValue: num(r.triggerValue, d.triggerValue, 0),
    offsetPoints: num(r.offsetPoints, d.offsetPoints),
    coverFees: bool(r.coverFees, d.coverFees),
    liveExecution: bool(r.liveExecution, d.liveExecution),
  };
}

export function sanitizeWatchlistSymbols(raw) {
  if (!Array.isArray(raw)) return [...DEFAULT_WATCHLIST_SYMBOLS];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toUpperCase().slice(0, 32);
    if (!clean || !/^[A-Z0-9._-]+$/.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 60) break;
  }
  return out;
}

export function sanitizeFollower(raw, index = 0) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_FOLLOWER;
  return {
    accountId: str(r.accountId, `follower-${index + 1}`),
    enabled: bool(r.enabled, d.enabled),
    paused: bool(r.paused, d.paused),
    sizingMode: oneOf(r.sizingMode, SIZING_MODES, d.sizingMode),
    fixedQty: num(r.fixedQty, d.fixedQty, 0),
    multiplier: num(r.multiplier, d.multiplier, 0),
    equity: num(r.equity, d.equity, 0),
    maxDailyLossUsd: num(r.maxDailyLossUsd, d.maxDailyLossUsd, 0),
    dailyProfitLockUsd: num(r.dailyProfitLockUsd, d.dailyProfitLockUsd, 0),
  };
}

export function sanitizeCopier(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_COPIER;
  const followers = Array.isArray(r.followers) ? r.followers.slice(0, 10).map(sanitizeFollower) : d.followers.map(sanitizeFollower);
  return {
    masterAccountId: str(r.masterAccountId, d.masterAccountId),
    masterEquity: num(r.masterEquity, d.masterEquity, 0),
    followers,
    maxSlippageBps: num(r.maxSlippageBps, d.maxSlippageBps, 0, 10_000),
    killSwitch: bool(r.killSwitch, d.killSwitch),
    liveExecution: bool(r.liveExecution, d.liveExecution),
  };
}

export function sanitizeFeatures(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    updateNotifier: bool(r.updateNotifier, DEFAULT_FEATURES.updateNotifier),
    workspaces: bool(r.workspaces, DEFAULT_FEATURES.workspaces),
    accountLock: bool(r.accountLock, DEFAULT_FEATURES.accountLock),
    chartVisuals: bool(r.chartVisuals, DEFAULT_FEATURES.chartVisuals),
    autoBe: bool(r.autoBe, DEFAULT_FEATURES.autoBe),
    couponSwap: bool(r.couponSwap, DEFAULT_FEATURES.couponSwap),
    partnerCodes: bool(r.partnerCodes, DEFAULT_FEATURES.partnerCodes),
  };
}

export function sanitizeChartVisuals(raw) {
  return normalizeChartVisuals(raw);
}

export function sanitizeUiTweaks(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    compactMode: bool(r.compactMode, DEFAULT_UI_TWEAKS.compactMode),
    accountAccentBar: bool(r.accountAccentBar, DEFAULT_UI_TWEAKS.accountAccentBar),
  };
}

/** Merge raw stored values with defaults, coercing invalid values back to defaults. */
export function mergeSettings(stored) {
  const s = stored && typeof stored === 'object' ? stored : {};
  const d = DEFAULT_SETTINGS;
  const copierEnabled = typeof s.tradeCopierEnabled === 'boolean' ? s.tradeCopierEnabled : bool(s.copierEnabled, d.tradeCopierEnabled);
  const rawAutoBe = sanitizeAutoBe(s.autoBe);
  const rawCopier = sanitizeCopier(s.copier);
  const autoBeEnabled =
    typeof s.autoBeEnabled === 'boolean'
      ? s.autoBeEnabled
      : typeof s.features?.autoBe === 'boolean'
        ? s.features.autoBe
        : d.autoBeEnabled;
  const hasTopCoupon = typeof s.couponSwapEnabled === 'boolean';
  const hasFeatCoupon = typeof s.features?.couponSwap === 'boolean';
  const couponSwapEnabled =
    hasTopCoupon && hasFeatCoupon
      ? s.couponSwapEnabled && s.features.couponSwap
      : hasTopCoupon
        ? s.couponSwapEnabled
        : hasFeatCoupon
          ? s.features.couponSwap
          : d.couponSwapEnabled;
  const features = {
    ...sanitizeFeatures(s.features),
    autoBe: autoBeEnabled,
    couponSwap: couponSwapEnabled,
  };
  const uiTweaks = sanitizeUiTweaks(s.uiTweaks);
  const chartVisuals = sanitizeChartVisuals(s.chartVisuals);
  const dismissedUpdateVersion =
    typeof s.dismissedUpdateVersion === 'string' ? s.dismissedUpdateVersion.trim().slice(0, 64) : d.dismissedUpdateVersion;
  let liveExecution;
  if (typeof s.liveExecution === 'boolean') {
    liveExecution = s.liveExecution;
  } else if (s.executionMode === 'live') {
    liveExecution = true;
  } else if (s.executionMode === 'dry_run') {
    liveExecution = false;
  } else {
    liveExecution = rawCopier.liveExecution === true || rawAutoBe.liveExecution === true;
  }
  const executionMode = liveExecution ? 'live' : oneOf(s.executionMode, EXECUTION_MODES, DEFAULT_EXECUTION_MODE);
  const autoBe =
    s.autoBe && typeof s.autoBe === 'object' && typeof s.autoBe.liveExecution === 'boolean'
      ? rawAutoBe
      : { ...rawAutoBe, liveExecution };
  const copier =
    s.copier && typeof s.copier === 'object' && typeof s.copier.liveExecution === 'boolean'
      ? rawCopier
      : { ...rawCopier, liveExecution };
  return {
    termsAccepted: s.termsAccepted === true,
    termsVersion: typeof s.termsVersion === 'string' ? s.termsVersion : null,
    acceptedAt: typeof s.acceptedAt === 'string' ? s.acceptedAt : null,
    executionMode: liveExecution ? 'live' : executionMode === 'live' ? 'live' : 'dry_run',
    liveExecution,
    couponSwapEnabled,
    locale: normalizeLocale(s.locale, d.locale),
    theme: oneOf(s.theme, THEMES, d.theme),
    viewportMode: oneOf(s.viewportMode, VIEWPORT_MODES, d.viewportMode),

    hudVisible: bool(s.hudVisible, d.hudVisible),
    translationEnabled: bool(s.translationEnabled, d.translationEnabled),
    newsTranslateEnabled: bool(s.newsTranslateEnabled, d.newsTranslateEnabled),
    newsTranslateEngine: oneOf(s.newsTranslateEngine, NEWS_TRANSLATE_ENGINES, d.newsTranslateEngine),
    deeplApiKey: typeof s.deeplApiKey === 'string' ? s.deeplApiKey.trim().slice(0, 128) : d.deeplApiKey,
    riskPanelEnabled: bool(s.riskPanelEnabled, d.riskPanelEnabled),
    watchlistEnabled: bool(s.watchlistEnabled, d.watchlistEnabled),
    watchlistSymbols: sanitizeWatchlistSymbols(s.watchlistSymbols),
    redFolderEnabled: bool(s.redFolderEnabled, d.redFolderEnabled),
    copyMonitorEnabled: bool(s.copyMonitorEnabled, d.copyMonitorEnabled),
    copyMonitorMode: oneOf(s.copyMonitorMode, COPY_MONITOR_MODES, d.copyMonitorMode),
    copyMonitorPosition: sanitizeHudPosition(s.copyMonitorPosition),
    copyMonitorSamplePreview: bool(s.copyMonitorSamplePreview, d.copyMonitorSamplePreview),
    autoBeEnabled,
    tradeCopierEnabled: copierEnabled,

    accountBalance: num(s.accountBalance, d.accountBalance, 0),
    isFunded: bool(s.isFunded, d.isFunded),

    redFolderAlertMinutes: num(s.redFolderAlertMinutes, d.redFolderAlertMinutes, 0, 240),
    redFolderWarnBadge: bool(s.redFolderWarnBadge, d.redFolderWarnBadge),
    redFolderNotify: bool(s.redFolderNotify, d.redFolderNotify),

    hudCollapsed: bool(s.hudCollapsed, d.hudCollapsed),
    hudDock: oneOf(s.hudDock, DOCK_POSITIONS, d.hudDock),
    hudPosition: sanitizeHudPosition(s.hudPosition),

    features,
    uiTweaks,
    chartVisuals,
    dismissedUpdateVersion,

    autoBe,
    copier,
  };
}

/** True only when the user accepted the CURRENT terms version. */
export function isConsentValid(settings) {
  return !!settings && settings.termsAccepted === true && settings.termsVersion === TERMS_VERSION;
}

const FEATURE_FLAGS = {
  hudVisible: 'hudVisible',
  translation: 'translationEnabled',
  newsTranslate: 'newsTranslateEnabled',
  riskPanel: 'riskPanelEnabled',
  watchlist: 'watchlistEnabled',
  redFolder: 'redFolderEnabled',
  copyMonitor: 'copyMonitorEnabled',
  autoBe: 'autoBeEnabled',
  tradeCopier: 'tradeCopierEnabled',
  couponSwap: 'couponSwapEnabled',
};

/** Every feature (including coupon swap) is blocked until consent is valid. */
export function isFeatureActive(settings, feature) {
  if (
    feature === 'updateNotifier' ||
    feature === 'workspaces' ||
    feature === 'accountLock' ||
    feature === 'chartVisuals' ||
    feature === 'partnerCodes'
  ) {
    return isConsentValid(settings) && settings?.features?.[feature] === true;
  }
  if (feature === 'couponSwap') {
    if (!isConsentValid(settings)) return false;
    if (settings?.couponSwapEnabled === false || settings?.features?.couponSwap === false) return false;
    return settings?.couponSwapEnabled === true || settings?.features?.couponSwap === true;
  }
  const flag = FEATURE_FLAGS[feature];
  if (!flag) return false;
  return isConsentValid(settings) && settings[flag] === true;
}

/** Build a synchronized patch to flip between Live and Dry-Run execution modes. */
export function buildExecutionModePatch(currentSettings, liveExecution) {
  const isLive = liveExecution === true;
  const autoBe = sanitizeAutoBe(currentSettings?.autoBe);
  const copier = sanitizeCopier(currentSettings?.copier);
  return {
    liveExecution: isLive,
    executionMode: isLive ? 'live' : 'dry_run',
    autoBe: { ...autoBe, liveExecution: isLive },
    copier: { ...copier, liveExecution: isLive },
    ...(isLive ? { copyMonitorSamplePreview: false } : {}),
  };
}

/** Record persisted when the user accepts consent (base shape). */
export function buildConsentRecord({ locale, couponSwapEnabled = true, liveExecution, now = new Date() } = {}) {
  const base = {
    termsAccepted: true,
    termsVersion: TERMS_VERSION,
    acceptedAt: now.toISOString(),
    couponSwapEnabled: couponSwapEnabled !== false,
    locale: normalizeLocale(locale),
  };
  if (typeof liveExecution === 'boolean') {
    base.liveExecution = liveExecution;
    base.executionMode = liveExecution ? 'live' : 'dry_run';
  }
  return base;
}

/**
 * First-run consent helper for the 3-option startup modal:
 * - acceptConsent({ liveExecution: true }) -> Accept & Enable Live (keeps Auto-BE OFF until user configures symbol-appropriate trigger)
 * - acceptConsent({ liveExecution: false }) -> Preview First (UI/tools enabled, Copier & Auto-BE in Dry-Run)
 */
export function acceptConsent({ liveExecution = false, locale, couponSwapEnabled = true, currentSettings = null, now = new Date() } = {}) {
  const isLive = liveExecution === true;
  const record = buildConsentRecord({ locale, couponSwapEnabled, liveExecution: isLive, now });
  const modePatch = buildExecutionModePatch(currentSettings, isLive);
  const baseFeatures = sanitizeFeatures(currentSettings?.features);
  if (isLive) {
    return {
      ...record,
      ...modePatch,
      autoBe: { ...modePatch.autoBe, liveExecution: false },
      features: { ...baseFeatures, autoBe: false, couponSwap: record.couponSwapEnabled },
      hudVisible: true,
      translationEnabled: true,
      riskPanelEnabled: true,
      watchlistEnabled: true,
      redFolderEnabled: true,
      copyMonitorEnabled: true,
      autoBeEnabled: false,
      tradeCopierEnabled: true,
      copyMonitorSamplePreview: false,
    };
  }
  return {
    ...record,
    ...modePatch,
    features: { ...baseFeatures, autoBe: false, couponSwap: record.couponSwapEnabled },
    hudVisible: true,
    translationEnabled: true,
    riskPanelEnabled: true,
    watchlistEnabled: true,
    redFolderEnabled: true,
    autoBeEnabled: false,
    copyMonitorSamplePreview: true,
  };
}

/** Patch that revokes consent (all features go inactive and revert to Dry-Run). */
export function buildWithdrawPatch() {
  return { termsAccepted: false, termsVersion: null, acceptedAt: null, liveExecution: false, executionMode: 'dry_run' };
}

function defaultArea() {
  return globalThis.chrome?.storage?.local;
}

export async function loadSettings(area = defaultArea()) {
  if (!area) return mergeSettings({});
  const keys = Object.keys(DEFAULT_SETTINGS);
  const stored = await area.get(keys);
  return mergeSettings(stored);
}

export async function saveSettings(patch, area = defaultArea()) {
  if (!area) throw new Error('storage area unavailable');
  await area.set(patch);
}
