// Content-script entry point (loaded by loader.js). Orchestrates features strictly behind the consent gate.
// Zero telemetry: the only chrome.* usage is local storage, plus one refresh message to our own service worker.
import { CACHE_KEYS, MSG } from '../shared/constants.js';
import { ERROR_LOG_KEY, installGlobalErrorCapture, recordError } from '../shared/error-log.js';
import { loadSettings, saveSettings, isConsentValid, isFeatureActive } from '../shared/settings.js';
import { DEFAULT_CHART_VISUALS, normalizeChartVisuals } from '../shared/chart-visuals.js';
import { WORKSPACES_STORAGE_KEY, loadWorkspaces, saveWorkspaces, getWorkspaceColorHex } from '../shared/workspaces.js';
import { findSymbolSpec } from '../shared/data-sources.js';
import { evaluateAccountGuards } from '../shared/copy-monitor-state.js';
import { t } from '../shared/i18n.js';
import { debounce, showToast, syncDocumentTheme, clearDocumentTheme, syncUiTweaks } from './dom-utils.js';
import { showConsentModal, showConsentPill } from './consent.js';
import { createTranslator } from './translator.js';
import { createNewsTranslator } from './news-translator.js';
import { createCouponSwap } from './coupon-swap.js';
import { createRedFolder } from './red-folder.js';
import { createHud } from './risk-panel.js';
import { createCopyMonitor } from './copy-monitor.js';
import { createViewportMode } from './viewport-mode.js';
import { createAccountLock } from './account-lock.js';
import { readActiveWorkspaceId, writeActiveWorkspaceId } from './workspace-panel.js';
import { AutoBeEngine, createSimulatedStopAdapter } from './auto-be.js';
import { TradeCopierEngine, createSimulatedOrderAdapter } from './trade-copier.js';
import {
  injectVestPageBridge,
  createVestLiveAdapter,
  createVestLiveOrderAdapter,
  createVestLiveStopAdapter,
  normalizeMasterOrderEvent,
} from './vest-live-adapter.js';

export function createController() {
  let settings = null;
  let symbols = [];
  let econ = null;
  let updateState = null;
  let workspaces = [];
  let activeWorkspaceId = readActiveWorkspaceId();
  let consentUi = null;
  let pill = null;
  let requestedRefresh = false;
  let lastNewsTranslateKey = '';
  let bridgeReady = false;
  let hasVestSession = false;
  let liveAdapter = null;
  let bridgeListenersAttached = false;
  const f = {
    translator: null,
    newsTranslator: null,
    coupon: null,
    redFolder: null,
    hud: null,
    copyMonitor: null,
    viewport: null,
    accountLock: null,
  };

  const getSymbolSpec = (s) => findSymbolSpec(symbols, s);
  const simStopAdapter = createSimulatedStopAdapter();
  const simOrderAdapter = createSimulatedOrderAdapter();

  const engines = {
    autoBe: new AutoBeEngine({ modifyStopLossAdapter: simStopAdapter, getSymbolSpec }),
    copier: new TradeCopierEngine({ adapter: simOrderAdapter, getSymbolSpec }),
  };

  const save = (patch) => saveSettings(patch);
  const persistWorkspaces = async (next) => {
    workspaces = await saveWorkspaces(next);
    applyUiTweaksNow();
    if (settings && f.hud) f.hud.update({ settings, symbols, updateState, workspaces, activeWorkspaceId });
  };
  const setActiveWorkspaceId = (id) => {
    activeWorkspaceId = id || null;
    writeActiveWorkspaceId(activeWorkspaceId);
    applyUiTweaksNow();
    if (settings && f.hud) f.hud.update({ settings, symbols, updateState, workspaces, activeWorkspaceId });
  };

  function getEffectiveAccentBarColor() {
    const lockState = f.accountLock?.getState?.();
    if (lockState?.locked && lockState.colorHex) return lockState.colorHex;
    if (activeWorkspaceId) {
      const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
      if (activeWs) return getWorkspaceColorHex(activeWs.color);
    }
    return null;
  }

  function applyUiTweaksNow() {
    if (!settings || !isConsentValid(settings)) return;
    syncUiTweaks(settings.uiTweaks, { accentColor: getEffectiveAccentBarColor() });
  }

  function syncChartVisuals(forceDisable = false) {
    if (typeof globalThis.window?.dispatchEvent !== 'function' || typeof globalThis.CustomEvent !== 'function') return;
    const enabled = !forceDisable && !!settings && isFeatureActive(settings, 'chartVisuals');
    const config = normalizeChartVisuals(settings?.chartVisuals || DEFAULT_CHART_VISUALS);
    globalThis.window.dispatchEvent(
      new globalThis.CustomEvent('vpt:chart-visuals', {
        detail: { enabled, config },
      }),
    );
  }

  function onBridgeReady() {
    syncChartVisuals();
  }

  function syncEngineAdapters() {
    if (!settings) return;
    const copierLive = (settings.copier?.liveExecution === true || settings.liveExecution === true) && hasVestSession && !!liveAdapter;
    const autoBeLive = (settings.autoBe?.liveExecution === true || settings.liveExecution === true) && hasVestSession && !!liveAdapter;

    engines.copier.adapter = copierLive ? createVestLiveOrderAdapter(liveAdapter) : simOrderAdapter;
    engines.autoBe.adapter = autoBeLive ? createVestLiveStopAdapter(liveAdapter) : simStopAdapter;

    engines.autoBe.setConfig({
      ...settings.autoBe,
      liveExecution: autoBeLive,
    });
    engines.copier.setConfig({
      ...settings.copier,
      liveExecution: copierLive,
    });
  }

  function onSessionState(event) {
    if (event?.detail?.hasSession === true && !hasVestSession) {
      hasVestSession = true;
      syncEngineAdapters();
      if (settings && f.copyMonitor) f.copyMonitor.update(settings);
    }
  }

  async function onMasterOrder(event) {
    if (!settings || !isConsentValid(settings) || !isFeatureActive(settings, 'tradeCopier')) return;
    const masterEvt = normalizeMasterOrderEvent(event?.detail);
    if (!masterEvt || !(masterEvt.qty > 0)) return;

    // Respect per-account daily max-loss / profit-lock / manual pause guards from Copy Monitor
    const monitorAccounts = f.copyMonitor?.getLiveAccounts?.() || [];
    const protectedSet = new Set();
    for (const acc of monitorAccounts) {
      const guard = evaluateAccountGuards(acc);
      if (guard.skipNewEntries && !masterEvt.reduceOnly) {
        protectedSet.add(String(acc.accountId));
      }
    }
    const baseFollowers = Array.isArray(settings.copier?.followers) ? settings.copier.followers : [];
    const guardedFollowers = baseFollowers.map((fl) =>
      protectedSet.has(String(fl.accountId)) ? { ...fl, paused: true } : fl,
    );

    syncEngineAdapters();
    engines.copier.setConfig({
      ...engines.copier.config,
      followers: guardedFollowers,
    });

    try {
      const results = await engines.copier.onMasterEvent(masterEvt);
      const copied = results.filter((r) => r.status === 'copied_live' || r.status === 'copied_dry_run');
      if (copied.length) {
        const first = copied[0];
        const msgKey = first.status === 'copied_live' ? 'cp.result.live' : 'cp.result.copied';
        showToast({
          message: t(settings.locale, msgKey, { follower: first.followerId, qty: first.order?.qty ?? '' }),
          tone: 'success',
          timeoutMs: 3500,
        });
      }
      f.copyMonitor?.refreshNow?.();
    } catch (err) {
      void recordError('copier', err);
    }
  }

  function ensureLiveBridge() {
    if (!bridgeReady) {
      bridgeReady = injectVestPageBridge();
      liveAdapter = createVestLiveAdapter();
    }
    if (!bridgeListenersAttached && typeof globalThis.window?.addEventListener === 'function') {
      globalThis.window.addEventListener('vpt:session-state', onSessionState);
      globalThis.window.addEventListener('vpt:master-order', onMasterOrder);
      globalThis.window.addEventListener('vpt:bridge-ready', onBridgeReady);
      bridgeListenersAttached = true;
    }
    if (liveAdapter && !hasVestSession) {
      liveAdapter
        .getSessionStatus()
        .then((res) => {
          if (res?.hasSession && !hasVestSession) {
            hasVestSession = true;
            syncEngineAdapters();
            if (settings && f.copyMonitor) f.copyMonitor.update(settings);
          }
        })
        .catch(() => {});
    }
  }

  function teardownFeatures() {
    f.translator?.stop();
    f.newsTranslator?.stop();
    f.coupon?.stop();
    f.redFolder?.destroy();
    f.hud?.destroy();
    f.copyMonitor?.destroy();
    f.viewport?.destroy();
    f.accountLock?.destroy();
    if (bridgeListenersAttached && typeof globalThis.window?.removeEventListener === 'function') {
      globalThis.window.removeEventListener('vpt:session-state', onSessionState);
      globalThis.window.removeEventListener('vpt:master-order', onMasterOrder);
      globalThis.window.removeEventListener('vpt:bridge-ready', onBridgeReady);
      bridgeListenersAttached = false;
    }
    syncChartVisuals(true);
    clearDocumentTheme();
    f.translator = f.newsTranslator = f.coupon = f.redFolder = f.hud = f.copyMonitor = f.viewport = f.accountLock = null;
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
      currentSettings: settings,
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
    ensureLiveBridge();
    syncChartVisuals();
    syncDocumentTheme(settings.theme);
    requestDataRefreshIfNeeded();
    syncEngineAdapters();

    // Viewport switcher (Desktop / Tablet / Mobile + Alt+V)
    f.viewport ||= createViewportMode({ getSettings: () => settings, saveSettings: save });
    f.viewport.update(settings);

    // Per-Tab Account Lock Guard
    if (isFeatureActive(settings, 'accountLock')) {
      f.accountLock ||= createAccountLock({
        getSettings: () => settings,
        liveAdapter,
        getHasSession: () => hasVestSession,
        onStateChange: () => {
          applyUiTweaksNow();
        },
      });
      f.accountLock.start();
    } else if (f.accountLock) {
      f.accountLock.destroy();
      f.accountLock = null;
    }

    // Non-destructive official UI tweaks (compact mode + 2px top accent bar)
    applyUiTweaksNow();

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
      f.copyMonitor ||= createCopyMonitor({
        saveSettings: save,
        liveAdapter,
        engines,
        getHasSession: () => hasVestSession,
        setHasSession: (v) => {
          if (hasVestSession !== !!v) {
            hasVestSession = !!v;
            syncEngineAdapters();
          }
        },
      });
      f.copyMonitor.update(settings);
    } else if (f.copyMonitor) {
      f.copyMonitor.destroy();
      f.copyMonitor = null;
    }

    // Floating HUD (independently toggleable via hudVisible; contains Risk, Watchlist, Workspaces, Auto-BE, Copier, Settings)
    if (isFeatureActive(settings, 'hudVisible')) {
      f.hud ||= createHud({
        saveSettings: save,
        liveAdapter,
        getHasSession: () => hasVestSession,
        persistWorkspaces,
        setActiveWorkspaceId,
        getAccountLock: () => f.accountLock,
      });
      f.hud.update({ settings, symbols, updateState, workspaces, activeWorkspaceId });
    } else if (f.hud) {
      f.hud.destroy();
      f.hud = null;
    }
  }

  async function reload() {
    [settings, workspaces] = await Promise.all([loadSettings(), loadWorkspaces()]);
    const caches = await chrome.storage.local.get([CACHE_KEYS.exchangeInfo, CACHE_KEYS.econCalendar, CACHE_KEYS.updateState]);
    symbols = caches[CACHE_KEYS.exchangeInfo]?.symbols || [];
    econ = caches[CACHE_KEYS.econCalendar] || null;
    updateState = caches[CACHE_KEYS.updateState] || null;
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
