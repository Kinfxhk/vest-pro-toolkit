// Content-script entry point (loaded by loader.js). Orchestrates features strictly behind the consent gate.
// Zero telemetry: the only chrome.* usage is local storage, plus one refresh message to our own service worker.
import { CACHE_KEYS, MSG } from '../shared/constants.js';
import { ERROR_LOG_KEY, installGlobalErrorCapture, recordError } from '../shared/error-log.js';
import { loadSettings, saveSettings, isConsentValid, isFeatureActive } from '../shared/settings.js';
import { findSymbolSpec } from '../shared/data-sources.js';
import { t } from '../shared/i18n.js';
import { debounce, showToast, syncDocumentTheme, clearDocumentTheme } from './dom-utils.js';
import { showConsentModal, showConsentPill } from './consent.js';
import { createTranslator } from './translator.js';
import { createNewsTranslator } from './news-translator.js';
import { createCouponSwap } from './coupon-swap.js';
import { createRedFolder } from './red-folder.js';
import { createHud } from './risk-panel.js';
import { createCopyMonitor } from './copy-monitor.js';
import { createViewportMode } from './viewport-mode.js';
import { AutoBeEngine, createNotWiredStopAdapter } from './auto-be.js';
import { TradeCopierEngine, createNotWiredOrderAdapter } from './trade-copier.js';

export function createController() {
  let settings = null;
  let symbols = [];
  let econ = null;
  let consentUi = null;
  let pill = null;
  let requestedRefresh = false;
  let lastNewsTranslateKey = '';
  const f = {
    translator: null,
    newsTranslator: null,
    coupon: null,
    redFolder: null,
    hud: null,
    copyMonitor: null,
    viewport: null,
  };

  const getSymbolSpec = (s) => findSymbolSpec(symbols, s);
  // Live engines are created here for Phase 2 wiring. Adapters are "not wired": live mode refuses to act,
  // and dry-run (the default) never calls an adapter at all.
  const engines = {
    autoBe: new AutoBeEngine({ modifyStopLossAdapter: createNotWiredStopAdapter(), getSymbolSpec }),
    copier: new TradeCopierEngine({ adapter: createNotWiredOrderAdapter(), getSymbolSpec }),
  };

  const save = (patch) => saveSettings(patch);

  function teardownFeatures() {
    f.translator?.stop();
    f.newsTranslator?.stop();
    f.coupon?.stop();
    f.redFolder?.destroy();
    f.hud?.destroy();
    f.copyMonitor?.destroy();
    f.viewport?.destroy();
    clearDocumentTheme();
    f.translator = f.newsTranslator = f.coupon = f.redFolder = f.hud = f.copyMonitor = f.viewport = null;
    lastNewsTranslateKey = '';
  }

  function hideConsent() {
    consentUi?.close();
    consentUi = null;
    pill?.remove();
    pill = null;
  }

  function openConsent() {
    pill?.remove();
    pill = null;
    consentUi?.close();
    consentUi = showConsentModal({
      locale: settings.locale,
      theme: settings.theme,
      couponSwapEnabled: settings.couponSwapEnabled,
      onAccept: async (record) => {
        consentUi = null;
        await save(record);
        await reload();
      },
      onDecline: () => {
        consentUi = null;
        pill = showConsentPill({ locale: settings.locale, theme: settings.theme, onClick: openConsent });
      },
    });
  }

  function requestDataRefreshIfNeeded() {
    if (requestedRefresh || (symbols.length && econ)) return;
    requestedRefresh = true;
    try {
      Promise.resolve(chrome.runtime.sendMessage({ type: MSG.refresh })).catch(() => {});
    } catch {
      /* extension context may be invalidated after an update */
    }
  }

  function apply() {
    if (!isConsentValid(settings)) {
      teardownFeatures();
      if (!consentUi && !pill) openConsent();
      return;
    }
    hideConsent();
    syncDocumentTheme(settings.theme);
    requestDataRefreshIfNeeded();
    engines.autoBe.setConfig(settings.autoBe);
    engines.copier.setConfig(settings.copier);

    // Viewport switcher (Desktop / Tablet / Mobile + Alt+V)
    f.viewport ||= createViewportMode({ getSettings: () => settings, saveSettings: save });
    f.viewport.update(settings);

    // UI translation
    if (isFeatureActive(settings, 'translation')) {
      if (!f.translator) {
        f.translator = createTranslator({ getLocale: () => settings.locale });
        f.translator.start();
      } else {
        f.translator.refresh();
      }
    } else if (f.translator) {
      f.translator.stop();
      f.translator = null;
    }

    // Opt-in 3-Tier Announcement / News Translator
    if (isFeatureActive(settings, 'newsTranslate')) {
      const ntKey = `${settings.locale}|${settings.newsTranslateEngine}`;
      if (!f.newsTranslator) {
        f.newsTranslator = createNewsTranslator({ getSettings: () => settings });
        f.newsTranslator.start();
        lastNewsTranslateKey = ntKey;
      } else if (ntKey !== lastNewsTranslateKey) {
        lastNewsTranslateKey = ntKey;
        f.newsTranslator.refresh();
      }
    } else if (f.newsTranslator) {
      f.newsTranslator.stop();
      f.newsTranslator = null;
      lastNewsTranslateKey = '';
    }

    // Coupon swap (requires termsAccepted AND couponSwapEnabled)
    if (isFeatureActive(settings, 'couponSwap')) {
      if (!f.coupon) {
        f.coupon = createCouponSwap({
          getSettings: () => settings,
          onTurnOff: async () => {
            await save({ couponSwapEnabled: false });
            showToast({ message: t(settings.locale, 'coupon.turnedOff'), timeoutMs: 6000 });
          },
        });
        f.coupon.start();
      }
    } else if (f.coupon) {
      f.coupon.stop();
      f.coupon = null;
    }

    // Red Folder banner
    if (isFeatureActive(settings, 'redFolder')) {
      f.redFolder ||= createRedFolder();
      f.redFolder.update({ settings, econCalendar: econ });
    } else if (f.redFolder) {
      f.redFolder.destroy();
      f.redFolder = null;
    }

    // Independent Floating Trade Copy Monitor Window
    if (isFeatureActive(settings, 'copyMonitor') && settings.copyMonitorMode !== 'hidden') {
      f.copyMonitor ||= createCopyMonitor({ saveSettings: save });
      f.copyMonitor.update(settings);
    } else if (f.copyMonitor) {
      f.copyMonitor.destroy();
      f.copyMonitor = null;
    }

    // Floating HUD (independently toggleable via hudVisible; contains Risk, Watchlist, Auto-BE, Copier, Settings)
    if (isFeatureActive(settings, 'hudVisible')) {
      f.hud ||= createHud({ saveSettings: save });
      f.hud.update({ settings, symbols });
    } else if (f.hud) {
      f.hud.destroy();
      f.hud = null;
    }
  }

  async function reload() {
    settings = await loadSettings();
    const caches = await chrome.storage.local.get([CACHE_KEYS.exchangeInfo, CACHE_KEYS.econCalendar]);
    symbols = caches[CACHE_KEYS.exchangeInfo]?.symbols || [];
    econ = caches[CACHE_KEYS.econCalendar] || null;
    apply();
  }

  return {
    engines,
    async start() {
      await reload();
      const onChange = debounce(
        () =>
          reload().catch((e) => {
            console.warn('[Vest Pro Toolkit] reload failed', e);
            void recordError('global', e);
          }),
        60,
      );
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        const keys = Object.keys(changes || {});
        if (keys.length === 1 && keys[0] === ERROR_LOG_KEY) return;
        onChange();
      });
    },
    reload,
  };
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id && typeof document !== 'undefined' && !globalThis.__vptController) {
  installGlobalErrorCapture('global');
  globalThis.__vptController = createController();
  globalThis.__vptController.start().catch((e) => {
    console.error('[Vest Pro Toolkit] start failed', e);
    void recordError('global', e);
  });
}
