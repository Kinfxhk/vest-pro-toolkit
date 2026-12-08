// Shared constants. No DOM / chrome.* access at module top level (unit-testable in Node).

export const EXT_NAME = 'Vest Pro Toolkit';
export const EXT_VERSION = '1.3.3';
export const EXTENSION_VERSION = '1.3.3-beta.1';
export const RELEASE_TAG = 'v1.3.3-beta.1';
export const TERMS_VERSION = '1.0.0';
export const SUPPORT_CODE = 'LQKINFX';
export const GITHUB_REPO = 'Kinfxhk/vest-pro-toolkit';

export const EXECUTION_MODES = Object.freeze(['dry_run', 'live']);
export const DEFAULT_EXECUTION_MODE = 'dry_run';

export const THEMES = Object.freeze([
  'vest_native',
  'midnight',
  'oled',
  'institutional',
  'emerald',
  'light',
  'soft_paper',
  'soft_graphite',
]);
export const DEFAULT_THEME = 'vest_native';

export const VIEWPORT_MODES = Object.freeze(['desktop', 'tablet', 'mobile']);
export const DEFAULT_VIEWPORT_MODE = 'desktop';
export const VIEWPORT_WIDTHS = Object.freeze({
  tablet: 768,
  mobile: 390,
});

export const DEVICE_WINDOW_SIZES = Object.freeze({
  mobile: Object.freeze({ width: 390, height: 844 }),
  tablet: Object.freeze({ width: 768, height: 1024 }),
});

export const ZERO_OBSTRUCTION_LAYOUT = Object.freeze({
  desktopMinWidth: 1200,
  // Collapsed Settings/HUD is a left-edge vertical tab, below Vest's mid-left Feedback tab.
  // Copy Monitor mini stays in the header — do not park the capsule there.
  capsule: Object.freeze({
    desktop: Object.freeze({ left: 0, bottom: 120, width: 36, height: 148 }),
    narrow: Object.freeze({ left: 0, bottom: 120, width: 36, height: 132 }),
  }),
  copyMonitorMini: Object.freeze({
    desktop: Object.freeze({ top: 9, left: 730, height: 34 }),
    narrow: Object.freeze({ bottom: 54, right: 16, height: 34 }),
  }),
  copyMonitorExpanded: Object.freeze({
    desktop: Object.freeze({ bottom: 44, left: 72 }),
    narrow: Object.freeze({ bottom: 54, left: 12 }),
  }),
  redFolder: Object.freeze({
    desktop: Object.freeze({ bottom: 10, left: 16, maxWidth: 300, height: 30 }),
    narrow: Object.freeze({ bottom: 10, left: 12, maxWidth: 240, height: 30 }),
  }),
});

export const URLS = Object.freeze({
  vestApp: 'https://next.vestmarkets.com/',
  vestTradeBase: 'https://next.vestmarkets.com/trade/',
  exchangeInfo: 'https://server-prod.hz.vestmarkets.com/v2/exchangeInfo',
  econCalendar: 'https://propfirmsdrama.com/wp-content/pfd-data/tools/econ-calendar.json',
  githubReleases: 'https://api.github.com/repos/Kinfxhk/vest-pro-toolkit/releases',
  // Opt-in translation endpoints (only used when user explicitly selects engine & grants optional host permission):
  googleTranslateFree: 'https://translate.googleapis.com/translate_a/single',
  deeplFreeApi: 'https://api-free.deepl.com/v2/translate',
  // Reserved for Phase 2 wiring (not contacted by Phase 1 code):
  publicWs: 'wss://ws.hz.vestmarkets.com',
  apiGateway: 'https://api-gateway.hz.vestmarkets.com',
});

export const OPTIONAL_TRANSLATE_ORIGINS = Object.freeze({
  google_free: 'https://translate.googleapis.com/*',
  deepl_free: 'https://api-free.deepl.com/*',
});

export const NEWS_TRANSLATE_ENGINES = Object.freeze(['chrome_builtin', 'google_free', 'deepl_free']);
export const DEFAULT_NEWS_TRANSLATE_ENGINE = 'chrome_builtin';

export const COPY_MONITOR_MODES = Object.freeze(['expanded', 'mini', 'hidden']);
export const DEFAULT_COPY_MONITOR_MODE = 'mini';
export const COPY_MONITOR_POLL_PRESETS = Object.freeze([1, 2, 3, 5, 10, 15, 30]);
export const DEFAULT_COPY_MONITOR_POLL_SEC = 5;
export const COPY_MONITOR_POLL_MIN_SEC = 1;
export const COPY_MONITOR_POLL_MAX_SEC = 60;
export const MAX_FOLLOWERS = 30;

export const REFRESH_MINUTES = Object.freeze({
  exchangeInfo: 60,
  econCalendar: 360,
  updateCheck: 180,
});

export const CACHE_KEYS = Object.freeze({
  exchangeInfo: 'cache_exchangeInfo',
  econCalendar: 'cache_econCalendar',
  notifiedEvents: 'cache_notifiedEvents',
  updateState: 'vpt_update_state',
  masterLockState: 'vpt_master_lock_state',
});

export const ALARMS = Object.freeze({
  exchangeInfo: 'vpt-refresh-exchange-info',
  econCalendar: 'vpt-refresh-econ-calendar',
  notifyTick: 'vpt-econ-notify-tick',
  updateCheck: 'vpt-check-update',
});

export const MSG = Object.freeze({
  refresh: 'vpt:refresh',
  translateNews: 'vpt:translate-news',
  checkUpdate: 'vpt:check-update',
  openDeviceWindow: 'vpt:open-device-window',
  heartbeat: 'vpt:heartbeat',
  masterLockGet: 'vpt:master-lock-get',
  masterLockRegister: 'vpt:master-lock-register',
  masterLockConfirm: 'vpt:master-lock-confirm',
  masterLockDisarm: 'vpt:master-lock-disarm',
});

/** Validate that a target URL for native device windows belongs strictly to https://next.vestmarkets.com/. */
export function isValidVestWindowUrl(url) {
  if (typeof url !== 'string' || !url.startsWith(URLS.vestApp)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'next.vestmarkets.com';
  } catch {
    return false;
  }
}

/** Build validated chrome.windows.create options for Real Mobile (390x844) / Tablet (768x1024) popups. */
export function buildDeviceWindowCreateOptions({ mode, url } = {}) {
  const size = DEVICE_WINDOW_SIZES[mode];
  if (!size) return { ok: false, error: 'invalid_mode' };
  if (!isValidVestWindowUrl(url)) return { ok: false, error: 'invalid_url' };
  return {
    ok: true,
    options: {
      url,
      type: 'popup',
      width: size.width,
      height: size.height,
      focused: true,
    },
  };
}
