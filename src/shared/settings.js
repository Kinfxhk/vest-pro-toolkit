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
  COPY_MONITOR_POLL_PRESETS,
  DEFAULT_COPY_MONITOR_POLL_SEC,
  COPY_MONITOR_POLL_MIN_SEC,
  COPY_MONITOR_POLL_MAX_SEC,
  MAX_FOLLOWERS,
  EXECUTION_MODES,
  DEFAULT_EXECUTION_MODE,
} from './constants.js';
import { normalizeLocale, DEFAULT_LOCALE } from './i18n.js';
import { DEFAULT_CHART_VISUALS, normalizeChartVisuals } from './chart-visuals.js';
import { DEFAULT_MCP_SETTINGS, sanitizeMcpSettings } from './mcp-config.js';
import { normalizeDisplayCurrency, sanitizeCustomFxRates } from './currency.js';
import { normalizeCanonicalAccountId } from './master-lock.js';

export { COPY_MONITOR_POLL_PRESETS, DEFAULT_COPY_MONITOR_POLL_SEC, DEFAULT_MCP_SETTINGS, sanitizeMcpSettings };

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
  floatingCapsule: true,
  keepAwake: true,
  tradeCopier: true,
  copyMonitor: true,
  chartVisuals: true,
  couponSwap: true,
  updateNotifier: true,
  partnerCodes: true,
  riskCalculator: false,
  redFolder: false,
  uiTranslate: false,
  newsTranslate: false,
  watchlistPresets: false,
  autoBe: false,
  workspaces: false,
  accountLock: false,
  mcpBridge: false,
});

export const DEFAULT_UI_TWEAKS = Object.freeze({
  compactMode: false,
  accountAccentBar: false,
});

export const DEFAULT_SETTINGS = Object.freeze({
  termsAccepted: false,
  termsVersion: null,
  acceptedAt: null,
  executionMode: DEFAULT_EXECUTION_MODE,
  liveExecution: false,
  couponSwapEnabled: true, // only effective once termsAccepted === true
  locale: DEFAULT_LOCALE,
  displayCurrency: 'USD',
  customFxRates: Object.freeze({}),
  theme: DEFAULT_THEME,
  viewportMode: DEFAULT_VIEWPORT_MODE,

  hudVisible: true,
  translationEnabled: false,
  newsTranslateEnabled: false,
  newsTranslateEngine: DEFAULT_NEWS_TRANSLATE_ENGINE,
  deeplApiKey: '',
  riskPanelEnabled: false,
  watchlistEnabled: false,
  watchlistSymbols: DEFAULT_WATCHLIST_SYMBOLS,
  redFolderEnabled: false,
  copyMonitorEnabled: true,
  copyMonitorMode: DEFAULT_COPY_MONITOR_MODE,
  copyMonitorPosition: null,
  copyMonitorSamplePreview: true,
  copyMonitorPollSec: DEFAULT_COPY_MONITOR_POLL_SEC,
  autoBeEnabled: false,
  tradeCopierEnabled: true,

  accountBalance: 10000,
  isFunded: false,

  redFolderAlertMinutes: 15,
  redFolderWarnBadge: true,
  redFolderNotify: false,

  hudCollapsed: true,
  hudDock: 'bottom-right',
  hudPosition: null,

  features: DEFAULT_FEATURES,
  uiTweaks: DEFAULT_UI_TWEAKS,
  chartVisuals: DEFAULT_CHART_VISUALS,
  mcp: DEFAULT_MCP_SETTINGS,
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

export function sanitizeCopyMonitorPollSec(raw) {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return DEFAULT_COPY_MONITOR_POLL_SEC;
  return Math.min(COPY_MONITOR_POLL_MAX_SEC, Math.max(COPY_MONITOR_POLL_MIN_SEC, Math.round(n)));
}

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
  const label = typeof r.label === 'string' && r.label.trim() ? r.label.trim().slice(0, 64) : '';
  return {
    accountId: str(r.accountId, `follower-${index + 1}`),
    ...(label ? { label } : {}),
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
  const followers = Array.isArray(r.followers) ? r.followers.slice(0, MAX_FOLLOWERS).map(sanitizeFollower) : d.followers.map(sanitizeFollower);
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
    floatingCapsule: bool(r.floatingCapsule, DEFAULT_FEATURES.floatingCapsule),
    keepAwake: bool(r.keepAwake, DEFAULT_FEATURES.keepAwake),
    tradeCopier: bool(r.tradeCopier, DEFAULT_FEATURES.tradeCopier),
    copyMonitor: bool(r.copyMonitor, DEFAULT_FEATURES.copyMonitor),
    chartVisuals: bool(r.chartVisuals, DEFAULT_FEATURES.chartVisuals),
    couponSwap: bool(r.couponSwap, DEFAULT_FEATURES.couponSwap),
    updateNotifier: bool(r.updateNotifier, DEFAULT_FEATURES.updateNotifier),
    partnerCodes: bool(r.partnerCodes, DEFAULT_FEATURES.partnerCodes),
    riskCalculator: bool(r.riskCalculator, DEFAULT_FEATURES.riskCalculator),
    redFolder: bool(r.redFolder, DEFAULT_FEATURES.redFolder),
    uiTranslate: bool(r.uiTranslate, DEFAULT_FEATURES.uiTranslate),
    newsTranslate: bool(r.newsTranslate, DEFAULT_FEATURES.newsTranslate),
    watchlistPresets: bool(r.watchlistPresets, DEFAULT_FEATURES.watchlistPresets),
    autoBe: bool(r.autoBe, DEFAULT_FEATURES.autoBe),
    workspaces: bool(r.workspaces, DEFAULT_FEATURES.workspaces),
    accountLock: bool(r.accountLock, DEFAULT_FEATURES.accountLock),
    mcpBridge: bool(r.mcpBridge, DEFAULT_FEATURES.mcpBridge),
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

function resolvePairedFlag(topVal, featVal, defaultVal) {
  const hasTop = typeof topVal === 'boolean';
  const hasFeat = typeof featVal === 'boolean';
  if (hasTop && hasFeat) {
    if (topVal === featVal) return topVal;
    if (topVal !== defaultVal && featVal === defaultVal) return topVal;
    if (featVal !== defaultVal && topVal === defaultVal) return featVal;
    return topVal;
  }
  if (hasTop) return topVal;
  if (hasFeat) return featVal;
  return defaultVal;
}

const PAIRED_TOP_TO_FEAT = Object.freeze({
  tradeCopierEnabled: 'tradeCopier',
  copyMonitorEnabled: 'copyMonitor',
  couponSwapEnabled: 'couponSwap',
  riskPanelEnabled: 'riskCalculator',
  redFolderEnabled: 'redFolder',
  translationEnabled: 'uiTranslate',
  newsTranslateEnabled: 'newsTranslate',
  watchlistEnabled: 'watchlistPresets',
  autoBeEnabled: 'autoBe',
});

/** Build a minimal synchronized settings patch (ONLY the changed flag) so stale UI snapshots can never clobber other toggles. */
export function buildFeatureTogglePatch(currentSettings, key, enabled) {
  const val = enabled === true;
  if (key in PAIRED_TOP_TO_FEAT) {
    const featKey = PAIRED_TOP_TO_FEAT[key];
    return {
      [key]: val,
      features: { [featKey]: val },
    };
  }
  const matchedTop = Object.entries(PAIRED_TOP_TO_FEAT).find(([, f]) => f === key)?.[0];
  if (matchedTop) {
    return {
      [matchedTop]: val,
      features: { [key]: val },
    };
  }
  if (key === 'mcpBridge') {
    return {
      features: { mcpBridge: val },
      mcp: { enabled: val },
    };
  }
  if (key in DEFAULT_FEATURES) {
    return {
      features: { [key]: val },
    };
  }
  return { [key]: val };
}

/** Merge raw stored values with defaults, coercing invalid values back to defaults. */
export function mergeSettings(stored) {
  const s = stored && typeof stored === 'object' ? stored : {};
  const d = DEFAULT_SETTINGS;
  const rawAutoBe = sanitizeAutoBe(s.autoBe);
  const rawCopier = sanitizeCopier(s.copier);
  const tradeCopierTop =
    typeof s.tradeCopierEnabled === 'boolean'
      ? s.tradeCopierEnabled
      : typeof s.copierEnabled === 'boolean'
        ? s.copierEnabled
        : undefined;
  const tradeCopierEnabled = resolvePairedFlag(tradeCopierTop, s.features?.tradeCopier, d.tradeCopierEnabled);
  const copyMonitorEnabled = resolvePairedFlag(s.copyMonitorEnabled, s.features?.copyMonitor, d.copyMonitorEnabled);
  const couponSwapEnabled = resolvePairedFlag(s.couponSwapEnabled, s.features?.couponSwap, d.couponSwapEnabled);
  const riskPanelEnabled = resolvePairedFlag(s.riskPanelEnabled, s.features?.riskCalculator, d.riskPanelEnabled);
  const redFolderEnabled = resolvePairedFlag(s.redFolderEnabled, s.features?.redFolder, d.redFolderEnabled);
  const translationEnabled = resolvePairedFlag(s.translationEnabled, s.features?.uiTranslate, d.translationEnabled);
  const newsTranslateEnabled = resolvePairedFlag(s.newsTranslateEnabled, s.features?.newsTranslate, d.newsTranslateEnabled);
  const watchlistEnabled = resolvePairedFlag(s.watchlistEnabled, s.features?.watchlistPresets, d.watchlistEnabled);
  const autoBeEnabled = resolvePairedFlag(s.autoBeEnabled, s.features?.autoBe, d.autoBeEnabled);

  const rawMcp = sanitizeMcpSettings(s.mcp);
  const mcpEnabled = resolvePairedFlag(s.mcp?.enabled, s.features?.mcpBridge, DEFAULT_FEATURES.mcpBridge);
  const mcp = { ...rawMcp, enabled: mcpEnabled };

  const features = {
    ...sanitizeFeatures(s.features),
    tradeCopier: tradeCopierEnabled,
    copyMonitor: copyMonitorEnabled,
    couponSwap: couponSwapEnabled,
    riskCalculator: riskPanelEnabled,
    redFolder: redFolderEnabled,
    uiTranslate: translationEnabled,
    newsTranslate: newsTranslateEnabled,
    watchlistPresets: watchlistEnabled,
    autoBe: autoBeEnabled,
    mcpBridge: mcpEnabled,
  };
  const uiTweaks = sanitizeUiTweaks(s.uiTweaks);
  const chartVisuals = sanitizeChartVisuals(s.chartVisuals);
  const dismissedUpdateVersion =
    typeof s.dismissedUpdateVersion === 'string' ? s.dismissedUpdateVersion.trim().slice(0, 64) : d.dismissedUpdateVersion;

  let executionMode;
  if (EXECUTION_MODES.includes(s.executionMode)) {
    executionMode = s.executionMode;
  } else if (typeof s.liveExecution === 'boolean') {
    executionMode = s.liveExecution ? 'live' : 'dry_run';
  } else if (rawCopier.liveExecution === true || rawAutoBe.liveExecution === true) {
    executionMode = 'live';
  } else {
    executionMode = DEFAULT_EXECUTION_MODE;
  }
  const liveExecution = executionMode === 'live';
  // Explicit per-module live flags: never leak global executionMode/liveExecution into autoBe or copier implicitly.
  const autoBe = rawAutoBe;
  const copier = rawCopier;

  return {
    termsAccepted: s.termsAccepted === true,
    termsVersion: typeof s.termsVersion === 'string' ? s.termsVersion : null,
    acceptedAt: typeof s.acceptedAt === 'string' ? s.acceptedAt : null,
    executionMode,
    liveExecution,
    couponSwapEnabled,
    locale: normalizeLocale(s.locale, d.locale),
    displayCurrency: normalizeDisplayCurrency(s.displayCurrency),
    customFxRates: sanitizeCustomFxRates(s.customFxRates),
    theme: oneOf(s.theme, THEMES, d.theme),
    viewportMode: oneOf(s.viewportMode, VIEWPORT_MODES, d.viewportMode),

    hudVisible: bool(s.hudVisible, d.hudVisible),
    translationEnabled,
    newsTranslateEnabled,
    newsTranslateEngine: oneOf(s.newsTranslateEngine, NEWS_TRANSLATE_ENGINES, d.newsTranslateEngine),
    deeplApiKey: typeof s.deeplApiKey === 'string' ? s.deeplApiKey.trim().slice(0, 128) : d.deeplApiKey,
    riskPanelEnabled,
    watchlistEnabled,
    watchlistSymbols: sanitizeWatchlistSymbols(s.watchlistSymbols),
    redFolderEnabled,
    copyMonitorEnabled,
    copyMonitorMode: oneOf(s.copyMonitorMode, COPY_MONITOR_MODES, d.copyMonitorMode),
    copyMonitorPosition: sanitizeHudPosition(s.copyMonitorPosition),
    copyMonitorSamplePreview: bool(s.copyMonitorSamplePreview, d.copyMonitorSamplePreview),
    copyMonitorPollSec: sanitizeCopyMonitorPollSec(s.copyMonitorPollSec),
    autoBeEnabled,
    tradeCopierEnabled,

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
    mcp,
    dismissedUpdateVersion,

    autoBe,
    copier,
  };
}

export const sanitizeSettings = mergeSettings;

/** True only when the user accepted the CURRENT terms version. */
export function isConsentValid(settings) {
  return !!settings && settings.termsAccepted === true && settings.termsVersion === TERMS_VERSION;
}

/**
 * Explicit, 1:1 per-module live execution predicates (shared by engines and all UI badges).
 * Zero OR-leak between global executionMode and individual module engines.
 */
export function isCopierLive(settings) {
  return !!settings && settings.executionMode === 'live' && settings.copier?.liveExecution === true;
}

export function isAutoBeLive(settings) {
  if (!settings || settings.executionMode !== 'live') return false;
  const autoBeOn = resolvePairedFlag(settings.autoBeEnabled, settings.features?.autoBe, DEFAULT_FEATURES.autoBe);
  return autoBeOn === true && settings.autoBe?.liveExecution === true;
}

const FEATURE_SPECS = Object.freeze({
  floatingCapsule: { feat: 'floatingCapsule' },
  keepAwake: { feat: 'keepAwake' },
  mcpBridge: { feat: 'mcpBridge' },
  hudVisible: { top: 'hudVisible' },
  translation: { top: 'translationEnabled', feat: 'uiTranslate' },
  uiTranslate: { top: 'translationEnabled', feat: 'uiTranslate' },
  newsTranslate: { top: 'newsTranslateEnabled', feat: 'newsTranslate' },
  riskPanel: { top: 'riskPanelEnabled', feat: 'riskCalculator' },
  riskCalculator: { top: 'riskPanelEnabled', feat: 'riskCalculator' },
  watchlist: { top: 'watchlistEnabled', feat: 'watchlistPresets' },
  watchlistPresets: { top: 'watchlistEnabled', feat: 'watchlistPresets' },
  redFolder: { top: 'redFolderEnabled', feat: 'redFolder' },
  copyMonitor: { top: 'copyMonitorEnabled', feat: 'copyMonitor' },
  autoBe: { top: 'autoBeEnabled', feat: 'autoBe' },
  tradeCopier: { top: 'tradeCopierEnabled', feat: 'tradeCopier' },
  couponSwap: { top: 'couponSwapEnabled', feat: 'couponSwap' },
  updateNotifier: { feat: 'updateNotifier' },
  workspaces: { feat: 'workspaces' },
  accountLock: { feat: 'accountLock' },
  chartVisuals: { feat: 'chartVisuals' },
  partnerCodes: { feat: 'partnerCodes' },
});

/** Every feature (including coupon swap) is blocked until consent is valid. */
export function isFeatureActive(settings, feature) {
  if (!isConsentValid(settings)) return false;
  const spec = FEATURE_SPECS[feature];
  if (!spec) return false;
  if (spec.top && spec.feat) {
    return resolvePairedFlag(settings?.[spec.top], settings?.features?.[spec.feat], DEFAULT_FEATURES[spec.feat]) === true;
  }
  if (spec.feat) {
    return settings?.features?.[spec.feat] === true;
  }
  return settings?.[spec.top] === true;
}

/** Build a synchronized patch to flip between Live and Dry-Run execution modes (keeps Auto-BE dry-run unless explicitly enabled). */
export function buildExecutionModePatch(currentSettings, liveExecution) {
  const isLive = liveExecution === true;
  const autoBe = sanitizeAutoBe(currentSettings?.autoBe);
  const copier = sanitizeCopier(currentSettings?.copier);
  return {
    liveExecution: isLive,
    executionMode: isLive ? 'live' : 'dry_run',
    autoBe: { ...autoBe, liveExecution: isLive ? autoBe.liveExecution === true : false },
    copier: { ...copier, liveExecution: isLive, _preserveExistingMaster: true },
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
 * - acceptConsent({ liveExecution: true }) -> Accept & Enable Live (sets executionMode: 'live' + copier.liveExecution: true,
 *   keeps autoBe.liveExecution: false & features.autoBe: false, and preserves all saved/minimalist feature toggles intact)
 * - acceptConsent({ liveExecution: false }) -> Preview First (Copier & Auto-BE in Dry-Run; preserves saved/minimalist feature toggles)
 */
export function acceptConsent({ liveExecution = false, locale, couponSwapEnabled = true, currentSettings = null, now = new Date() } = {}) {
  const isLive = liveExecution === true;
  const cur = currentSettings ? mergeSettings(currentSettings) : mergeSettings({});
  const record = buildConsentRecord({ locale, couponSwapEnabled, liveExecution: isLive, now });
  const modePatch = buildExecutionModePatch(cur, isLive);
  const preservedFeatures = {
    ...cur.features,
    autoBe: false,
    couponSwap: record.couponSwapEnabled,
  };
  return {
    ...record,
    ...modePatch,
    autoBe: { ...modePatch.autoBe, liveExecution: false },
    features: preservedFeatures,
    hudVisible: cur.hudVisible,
    translationEnabled: preservedFeatures.uiTranslate,
    newsTranslateEnabled: preservedFeatures.newsTranslate,
    riskPanelEnabled: preservedFeatures.riskCalculator,
    watchlistEnabled: preservedFeatures.watchlistPresets,
    redFolderEnabled: preservedFeatures.redFolder,
    copyMonitorEnabled: preservedFeatures.copyMonitor,
    tradeCopierEnabled: preservedFeatures.tradeCopier,
    autoBeEnabled: false,
    copyMonitorSamplePreview: !isLive,
  };
}

/** Patch that revokes consent (all features go inactive and revert to Dry-Run). */
export function buildWithdrawPatch() {
  return {
    termsAccepted: false, termsVersion: null, acceptedAt: null, liveExecution: false, executionMode: 'dry_run',
    copier: { liveExecution: false }, autoBe: { liveExecution: false },
    features: { mcpBridge: false }, mcp: { enabled: false, allowTrade: false },
  };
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

const NESTED_MERGE_KEYS = Object.freeze(['features', 'uiTweaks', 'chartVisuals', 'mcp', 'autoBe', 'copier']);
let saveQueue = Promise.resolve();

function clonePatchSafe(patch) {
  if (!patch || typeof patch !== 'object') return {};
  try {
    return typeof structuredClone === 'function' ? structuredClone(patch) : JSON.parse(JSON.stringify(patch));
  } catch {
    return JSON.parse(JSON.stringify(patch));
  }
}

export function saveSettings(patch, area = defaultArea()) {
  if (!area) return Promise.reject(new Error('storage area unavailable'));
  const clonedPatch = clonePatchSafe(patch);
  const task = async () => {
    const p = clonedPatch && typeof clonedPatch === 'object' ? { ...clonedPatch } : {};
    const nestedKeysPresent = NESTED_MERGE_KEYS.filter((k) => p[k] && typeof p[k] === 'object' && !Array.isArray(p[k]));
    if (nestedKeysPresent.length > 0 && typeof area.get === 'function') {
      const existing = (await area.get(nestedKeysPresent)) || {};
      for (const k of nestedKeysPresent) {
        const prevObj = existing[k] && typeof existing[k] === 'object' ? existing[k] : {};
        const incoming = { ...p[k] };
        if (k === 'copier') {
          const explicitMasterChange = incoming._explicitMasterChange === true || p._explicitMasterChange === true;
          const preserveExistingMaster = incoming._preserveExistingMaster === true;
          delete incoming._explicitMasterChange;
          delete incoming._preserveExistingMaster;
          const prevCanonicalMaster = normalizeCanonicalAccountId(prevObj.masterAccountId);
          // Fail-closed storage guard: once a canonical masterAccountId is persisted in chrome.storage.local,
          // NEVER allow a stale tab/popup snapshot (_preserveExistingMaster) or default/placeholder ('master'/empty)
          // to silently overwrite or downgrade it.
          if (prevCanonicalMaster && !explicitMasterChange && 'masterAccountId' in incoming) {
            const incomingCanonical = normalizeCanonicalAccountId(incoming.masterAccountId);
            if (!incomingCanonical || preserveExistingMaster) {
              incoming.masterAccountId = prevCanonicalMaster;
            }
          }
        }
        p[k] = { ...prevObj, ...incoming };
      }
    } else if (p.copier && typeof p.copier === 'object') {
      delete p.copier._explicitMasterChange;
      delete p.copier._preserveExistingMaster;
    }
    delete p._explicitMasterChange;
    await area.set(p);
  };
  saveQueue = saveQueue.then(task, task);
  return saveQueue;
}
