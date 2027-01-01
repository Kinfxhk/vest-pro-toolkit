// Content-script entry point (loaded by loader.js). Orchestrates features strictly behind the consent gate.
// Zero telemetry: the only chrome.* usage is local storage, plus one refresh message to our own service worker.
import { CACHE_KEYS, MSG, TERMS_VERSION } from '../shared/constants.js';
import { ERROR_LOG_KEY, installGlobalErrorCapture, recordError } from '../shared/error-log.js';
import { loadSettings, mergeSettings, saveSettings, isConsentValid, isFeatureActive, isCopierLive, isAutoBeLive } from '../shared/settings.js';
import {
  sanitizeMasterLockState,
  isValidCanonicalAccountId,
  evaluateMasterCopyPermission,
  MASTER_DISARM_REASONS,
} from '../shared/master-lock.js';
import { DEFAULT_CHART_VISUALS, normalizeChartVisuals } from '../shared/chart-visuals.js';
import { loadWorkspaces, saveWorkspaces, getWorkspaceColorHex } from '../shared/workspaces.js';
import { findSymbolSpec } from '../shared/data-sources.js';
import { evaluateAccountGuards } from '../shared/copy-monitor-state.js';
import { normalizeWatchlistSymbol } from '../shared/watchlist-presets.js';
import { normalizeSide } from '../shared/risk-math.js';
import { t } from '../shared/i18n.js';
import { debounce, showToast, syncDocumentTheme, clearDocumentTheme, syncUiTweaks } from './dom-utils.js';
import { showConsentModal, showConsentPill } from './consent.js';
import { createTranslator } from './translator.js';
import { createNewsTranslator } from './news-translator.js';
import { createCouponSwap } from './coupon-swap.js';
import { createRedFolder } from './red-folder.js';
import { createHud } from './risk-panel.js';
import { createCopyMonitor } from './copy-monitor.js';
import { createAccountLock, readVestActiveAccountFromStorage } from './account-lock.js';
import { createKeepAwake } from './keep-awake.js';
import { createMcpBridge } from './mcp-bridge.js';
import { createLayoutCoordinator } from './layout-coordinator.js';
import { writeMagneticDockState } from '../shared/magnetic-dock.js';
import { readActiveWorkspaceId, writeActiveWorkspaceId } from './workspace-panel.js';
import { AutoBeEngine, createSimulatedStopAdapter } from './auto-be.js';
import { TradeCopierEngine, createSimulatedOrderAdapter } from './trade-copier.js';
import {
  injectVestPageBridge,
  createVestLiveAdapter,
  createVestLiveOrderAdapter,
  createVestLiveStopAdapter,
  createFollowerPositionResolver,
  normalizeMasterOrderEvent,
  parseVestTitlePrice,
  dispatchBridgeCommand,
  dispatchBridgeTeardown,
  parseBridgePayload,
} from './vest-live-adapter.js';

const CONTEXT_CHECK_INTERVAL_MS = 3000;

/** Remove any legacy CSS-simulated viewport squeezing attributes, classes, or top pill. */
export function clearLegacyViewportState(doc = globalThis.document) {
  const html = doc?.documentElement;
  if (html) {
    html.removeAttribute?.('data-vpt-viewport');
    html.classList?.remove('vpt-viewport-tablet', 'vpt-viewport-mobile');
  }
  const body = doc?.body;
  if (body) {
    body.classList?.remove('vpt-viewport-tablet', 'vpt-viewport-mobile');
  }
  doc?.getElementById?.('vpt-vp-pill')?.remove?.();
}

export function createController() {
  let settings = null;
  let symbols = [];
  let econ = null;
  let masterLockState = null; // Unread until the first complete storage snapshot.
  let lockUpdates = 0;
  let currentTabId = null;
  let lastRegisteredAccountId = '';
  let workspaces = [];
  let activeWorkspaceId = readActiveWorkspaceId();
  let consentUi = null;
  let pill = null;
  let requestedRefresh = false;
  let lastNewsTranslateKey = '';
  let lastChartVisualsPayloadKey = '';
  let bridgeReady = false;
  let hasVestSession = false;
  let liveAdapter = null;
  let bridgeListenersAttached = false;
  let contextInvalidated = false;
  let reloadGeneration = 0;
  let contextCheckTimer = null;
  let cachedBridgeStatus = {
    injected: false,
    hasPrimarySession: false,
    chartHookAttached: false,
    accountLockBlocking: false,
  };
  const hadRuntimeAtStart = typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);

  const f = {
    translator: null,
    newsTranslator: null,
    coupon: null,
    redFolder: null,
    hud: null,
    copyMonitor: null,
    accountLock: null,
    keepAwake: null,
    mcpBridge: null,
    layout: null,
  };

  const getSymbolSpec = (s) => findSymbolSpec(symbols, s);
  const simStopAdapter = createSimulatedStopAdapter();
  const simOrderAdapter = createSimulatedOrderAdapter();

  const engines = {
    autoBe: new AutoBeEngine({ modifyStopLossAdapter: simStopAdapter, getSymbolSpec }),
    copier: new TradeCopierEngine({ adapter: simOrderAdapter, getSymbolSpec }),
  };

  function isExtensionContextValid() {
    if (contextInvalidated) return false;
    if (!hadRuntimeAtStart) return true;
    return typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
  }

  function handleContextInvalidated() {
    if (contextInvalidated) return;
    contextInvalidated = true;
    if (contextCheckTimer) {
      clearInterval(contextCheckTimer);
      contextCheckTimer = null;
    }
    hideConsent();
    teardownFeatures();
  }

  function disconnectBridge() {
    if (bridgeReady) dispatchBridgeTeardown({ reason: contextInvalidated ? 'context_invalidated' : 'consent_revoked' });
    liveAdapter = null;
    masterLockState = null;
    currentTabId = null;
    lastRegisteredAccountId = '';
    engines.copier.setConfig({});
    engines.autoBe.setConfig({});
    engines.copier.adapter = simOrderAdapter;
    engines.autoBe.adapter = simStopAdapter;
    bridgeReady = false;
    hasVestSession = false;
    cachedBridgeStatus = {
      injected: false,
      hasPrimarySession: false,
      chartHookAttached: false,
      accountLockBlocking: false,
    };
  }

  function ensureContextOrTeardown() {
    if (!isExtensionContextValid()) {
      handleContextInvalidated();
      return false;
    }
    return true;
  }

  const save = (patch) => {
    if (!ensureContextOrTeardown()) return Promise.resolve();
    // Some HUD controls intentionally do not await persistence. Observe failures
    // while preserving the original rejection for actions that do await it.
    const pending = saveSettings(patch);
    void pending.catch((err) => {
      void recordError('global', err);
      if (ensureContextOrTeardown() && isConsentValid(settings)) {
        showToast({ message: t(settings.locale, 'popup.storageError'), tone: 'error' });
      }
    });
    return pending;
  };

  const persistWorkspaces = async (next) => {
    if (!ensureContextOrTeardown()) return;
    workspaces = await saveWorkspaces(next);
    applyUiTweaksNow();
    if (settings && f.hud) f.hud.update({ settings, symbols, workspaces, activeWorkspaceId });
  };
  const setActiveWorkspaceId = (id) => {
    activeWorkspaceId = id || null;
    writeActiveWorkspaceId(activeWorkspaceId);
    applyUiTweaksNow();
    if (settings && f.hud) f.hud.update({ settings, symbols, workspaces, activeWorkspaceId });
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
    if (!ensureContextOrTeardown() && !forceDisable) return;
    const enabled = !forceDisable && !!settings && isFeatureActive(settings, 'chartVisuals');
    const config = normalizeChartVisuals(settings?.chartVisuals || DEFAULT_CHART_VISUALS);
    const payloadKey = JSON.stringify({ enabled, config });
    if (!forceDisable && payloadKey === lastChartVisualsPayloadKey) return;
    const dispatched = dispatchBridgeCommand('vpt:chart-visuals', { enabled, config });
    lastChartVisualsPayloadKey = forceDisable ? '' : dispatched ? payloadKey : '';
  }

  async function refreshBridgeStatus() {
    const lockState = f.accountLock?.getState?.();
    const lockBlocking = Boolean(lockState?.locked);
    if (!bridgeReady || !liveAdapter) {
      cachedBridgeStatus = {
        injected: bridgeReady,
        hasPrimarySession: false,
        chartHookAttached: false,
        accountLockBlocking: lockBlocking,
      };
      return { ...cachedBridgeStatus };
    }
    try {
      const st = await liveAdapter.getSessionStatus();
      cachedBridgeStatus = {
        injected: bridgeReady,
        hasPrimarySession: st?.hasPrimarySession === true || st?.hasSession === true,
        chartHookAttached: st?.chartHookAttached === true,
        accountLockBlocking: st?.accountLockBlocking === true || lockBlocking,
      };
    } catch {
      cachedBridgeStatus = {
        ...cachedBridgeStatus,
        injected: bridgeReady,
        hasPrimarySession: hasVestSession,
        accountLockBlocking: lockBlocking,
      };
    }
    return { ...cachedBridgeStatus };
  }

  function onBridgeReady(event) {
    if (!ensureContextOrTeardown()) return;
    const detail = parseBridgePayload(event?.detail);
    if (!detail || detail.ready !== true) return;
    lastChartVisualsPayloadKey = '';
    syncChartVisuals();
    f.accountLock?.syncBridge?.();
  }

  function lookupLiveTickerPrice(symbol) {
    const targetSym = normalizeWatchlistSymbol(String(symbol || ''));
    if (!targetSym) return undefined;
    const monitorAccounts = f.copyMonitor?.getLiveAccounts?.() || [];
    for (const acc of monitorAccounts) {
      if (acc.symbol && normalizeWatchlistSymbol(acc.symbol) === targetSym && acc.markPrice > 0) {
        return acc.markPrice;
      }
      for (const pos of acc.openPositions || []) {
        if (pos.symbol && normalizeWatchlistSymbol(pos.symbol) === targetSym && pos.markPrice > 0) {
          return pos.markPrice;
        }
      }
    }
    const titleInfo = parseVestTitlePrice(globalThis.document?.title || '');
    if (titleInfo && titleInfo.price > 0 && normalizeWatchlistSymbol(titleInfo.symbol) === targetSym) {
      return titleInfo.price;
    }
    return undefined;
  }

  function buildDryRunFollowerPositionResolver() {
    return async ({ accountId, symbol, side, action }) => {
      const monitorAccounts = f.copyMonitor?.getLiveAccounts?.() || [];
      const acct = monitorAccounts.find((a) => String(a.accountId) === String(accountId));
      if (!acct) return null;
      const targetSym = normalizeWatchlistSymbol(String(symbol || ''));
      const positions = Array.isArray(acct.openPositions) && acct.openPositions.length
        ? acct.openPositions
        : acct.positionId && acct.symbol && acct.qty > 0
          ? [{ positionId: acct.positionId, symbol: acct.symbol, side: acct.side, qty: acct.qty }]
          : [];
      const matching = positions.filter((p) => normalizeWatchlistSymbol(String(p.symbol || '')) === targetSym && p.qty > 0 && p.positionId);
      if (!matching.length) return null;
      const targetSide = normalizeSide(side);
      if (targetSide) {
        const exact = matching.find((m) => normalizeSide(m.side) === targetSide);
        return exact ? { positionId: String(exact.positionId), side: exact.side } : null;
      }
      return { positionId: String(matching[0].positionId), side: matching[0].side };
    };
  }

  function buildLiveFollowerPositionResolver() {
    const resolver = createFollowerPositionResolver(liveAdapter);
    return async ({ accountId, symbol, side, action }) => {
      if (!liveAdapter?.fetchOpenedPositions || !accountId || !symbol) return null;
      return resolver({ accountId: String(accountId), symbol, side, action });
    };
  }

  function masterCopyPermission(eventAccountId) {
    if (!masterLockState) return { allowed: false, reason: MASTER_DISARM_REASONS.UNCONFIRMED };
    return evaluateMasterCopyPermission(masterLockState, {
      configuredMasterId: settings.copier?.masterAccountId,
      eventAccountId,
      tabId: currentTabId,
    });
  }

  function applyMasterLock(raw, updatesAtStart, snapshot = false) {
    const next = sanitizeMasterLockState(raw);
    // Revisions order writes across reloads, notifications and worker replies.
    // For legacy locks, only a live update can supersede another in-flight read.
    if (masterLockState && next.revision < masterLockState.revision) return;
    if (next.revision === 0 && updatesAtStart !== lockUpdates) return;
    masterLockState = next;
    if (!snapshot) ++lockUpdates;
  }

  async function sendMasterLockMsg(payload) {
    if (!ensureContextOrTeardown() || !isConsentValid(settings)) return null;
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return null;
    const accountId = payload.accountId ?? payload.masterAccountId;
    if (accountId) {
      // Registration and confirmation need a fresh binding. Leave failures retryable.
      lastRegisteredAccountId = accountId;
      currentTabId = null;
      syncEngineAdapters();
    }
    try {
      const adapter = liveAdapter;
      const updatesAtSend = lockUpdates;
      const res = await chrome.runtime.sendMessage(payload);
      if (contextInvalidated || !isConsentValid(settings) || adapter !== liveAdapter) return null;
      if (accountId && accountId !== lastRegisteredAccountId) return null;
      if (!res?.ok || res.ignored) return res;
      if (accountId && typeof res.tabId === 'number') {
        currentTabId = res.tabId;
      }
      if (res.state) {
        applyMasterLock(res.state, updatesAtSend);
        syncEngineAdapters();
        if (settings && f.copyMonitor) f.copyMonitor.update(settings);
      }
      return res;
    } catch {
      ensureContextOrTeardown();
      return null;
    }
  }

  async function registerTabAccountIfValid(accountId) {
    if (!isValidCanonicalAccountId(accountId)) return null;
    const clean = String(accountId).trim();
    if (clean === lastRegisteredAccountId && currentTabId !== null) return null;
    return sendMasterLockMsg({ type: MSG.masterLockRegister, accountId: clean });
  }

  async function confirmMasterIdentity(masterAccountId, { bindTab = true } = {}) {
    if (!isValidCanonicalAccountId(masterAccountId)) return null;
    const clean = String(masterAccountId).trim();
    return sendMasterLockMsg({ type: MSG.masterLockConfirm, masterAccountId: clean, bindTab });
  }

  async function disarmMasterIdentity(reason = MASTER_DISARM_REASONS.DISCONNECTED, { mismatchAccountId = null, clearTabId = false } = {}) {
    return sendMasterLockMsg({
      type: MSG.masterLockDisarm,
      reason,
      mismatchAccountId,
      clearTabId,
    });
  }

  function syncEngineAdapters() {
    if (!settings) return;
    const copierLive = isFeatureActive(settings, 'tradeCopier') && isCopierLive(settings) && hasVestSession && !!liveAdapter;
    const autoBeLive = isConsentValid(settings) && isAutoBeLive(settings) && hasVestSession && !!liveAdapter;
    // Include tab ownership in the copier's settings check after async position lookups.
    const permission = masterCopyPermission(settings.copier?.masterAccountId);

    engines.copier.adapter = copierLive ? createVestLiveOrderAdapter(liveAdapter) : simOrderAdapter;
    engines.copier.resolveFollowerPosition = copierLive
      ? buildLiveFollowerPositionResolver()
      : buildDryRunFollowerPositionResolver();
    engines.autoBe.adapter = autoBeLive ? createVestLiveStopAdapter(liveAdapter) : simStopAdapter;

    engines.autoBe.setConfig({
      ...settings.autoBe,
      liveExecution: autoBeLive,
    });
    engines.copier.setConfig({
      ...settings.copier,
      liveExecution: copierLive,
      masterLockDisarmed: !permission.allowed,
      masterLockReason: permission.reason,
    });
  }

  function onSessionState(event) {
    if (!ensureContextOrTeardown()) return;
    const detail = parseBridgePayload(event?.detail);
    if (!detail) return;
    if (detail.hasSession === true || detail.hasPrimarySession === true) {
      const becameReady = !hasVestSession;
      hasVestSession = true;
      cachedBridgeStatus.hasPrimarySession = true;
      if (becameReady) syncEngineAdapters();
      if (settings && f.copyMonitor) {
        if (becameReady) f.copyMonitor.update(settings);
        f.copyMonitor.kickImmediatePoll?.();
      }
    }
  }

  async function onMasterOrder(event) {
    if (!ensureContextOrTeardown()) return;
    if (!settings || !isConsentValid(settings) || !isFeatureActive(settings, 'tradeCopier')) return;

    const detail = parseBridgePayload(event?.detail);
    if (!detail) return;

    const masterEvt = normalizeMasterOrderEvent(detail);
    if (!masterEvt) return;
    if (masterEvt.action !== 'close' && !(masterEvt.qty > 0)) return;

    // Enrich currentPrice from live ticker / Copy Monitor markPrice so maxSlippageBps works end-to-end
    const livePrice = masterEvt.currentPrice ?? lookupLiveTickerPrice(masterEvt.symbol);
    const enrichedEvt = livePrice !== undefined ? { ...masterEvt, currentPrice: livePrice } : masterEvt;

    // Fail-closed Master-Lock check before copying ANY order to followers
    const perm = masterCopyPermission(enrichedEvt.accountId);
    if (!perm.allowed) {
      if (masterLockState?.masterAccountId && !masterLockState.armed) {
        showToast({
          message: t(settings.locale, 'cm.masterLock.blockedToast', { reason: perm.reason || 'disarmed' }),
          tone: 'warn',
          timeoutMs: 5000,
        });
      }
      return;
    }

    // Respect per-account daily max-loss / profit-lock / manual pause guards from Copy Monitor
    const monitorAccounts = f.copyMonitor?.getLiveAccounts?.() || [];
    const protectedSet = new Set();
    for (const acc of monitorAccounts) {
      const guard = evaluateAccountGuards(acc);
      if (guard.skipNewEntries && !enrichedEvt.reduceOnly) {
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
      const results = await engines.copier.onMasterEvent(enrichedEvt);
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
    if (!ensureContextOrTeardown()) return;
    if (!bridgeReady || !document.documentElement?.dataset?.vptBridgeInjected) {
      bridgeReady = injectVestPageBridge();
      if (!bridgeReady) return;
      cachedBridgeStatus.injected = bridgeReady;
      liveAdapter = createVestLiveAdapter();
      lastChartVisualsPayloadKey = '';
    }
    if (!bridgeListenersAttached && typeof globalThis.window?.addEventListener === 'function') {
      globalThis.window.addEventListener('vpt:session-state', onSessionState);
      globalThis.window.addEventListener('vpt:master-order', onMasterOrder);
      globalThis.window.addEventListener('vpt:bridge-ready', onBridgeReady);
      bridgeListenersAttached = true;
    }
    if (liveAdapter && !hasVestSession) {
      const adapter = liveAdapter;
      adapter
        .getSessionStatus()
        .then((res) => {
          if (contextInvalidated || adapter !== liveAdapter || !isConsentValid(settings)) return;
          cachedBridgeStatus = {
            injected: bridgeReady,
            hasPrimarySession: res?.hasPrimarySession === true || res?.hasSession === true,
            chartHookAttached: res?.chartHookAttached === true,
            accountLockBlocking: res?.accountLockBlocking === true,
          };
          if (res?.hasSession && !hasVestSession) {
            hasVestSession = true;
            syncEngineAdapters();
            if (settings && f.copyMonitor) {
              f.copyMonitor.update(settings);
              f.copyMonitor.kickImmediatePoll?.();
            }
          }
        })
        .catch(() => {});
    }
  }

  function teardownFeatures() {
    disconnectBridge();
    f.translator?.stop();
    f.newsTranslator?.stop();
    f.coupon?.stop();
    f.redFolder?.destroy();
    f.hud?.destroy();
    f.copyMonitor?.destroy();
    clearLegacyViewportState();
    f.accountLock?.destroy();
    f.keepAwake?.stop();
    f.mcpBridge?.stop();
    f.layout?.stop();
    if (bridgeListenersAttached && typeof globalThis.window?.removeEventListener === 'function') {
      globalThis.window.removeEventListener('vpt:session-state', onSessionState);
      globalThis.window.removeEventListener('vpt:master-order', onMasterOrder);
      globalThis.window.removeEventListener('vpt:bridge-ready', onBridgeReady);
      bridgeListenersAttached = false;
    }
    requestedRefresh = false;
    lastChartVisualsPayloadKey = '';
    clearDocumentTheme();
    f.translator = f.newsTranslator = f.coupon = f.redFolder = f.hud = f.copyMonitor = f.accountLock = f.keepAwake = f.mcpBridge = f.layout = null;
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
        try {
          await save(record);
          await reload();
        } catch (err) {
          void recordError('global', err);
          if (ensureContextOrTeardown() && !isConsentValid(settings)) openConsent();
        }
      },
      onDecline: () => {
        consentUi = null;
        pill = showConsentPill({ locale: settings.locale, theme: settings.theme, onClick: openConsent });
      },
    });
  }

  function requestDataRefreshIfNeeded() {
    if (!ensureContextOrTeardown()) return;
    if (requestedRefresh || (symbols.length && econ)) return;
    requestedRefresh = true;
    try {
      Promise.resolve(chrome.runtime.sendMessage({ type: MSG.refresh })).catch(() => {
        ensureContextOrTeardown();
      });
    } catch {
      ensureContextOrTeardown();
    }
  }

  function apply() {
    clearLegacyViewportState();
    if (!ensureContextOrTeardown()) return;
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

    // Always restore full native desktop layout (CSS-simulated viewport squeezing & Alt+V cycle removed;
    // users open genuine 390×844 / 768×1024 popup windows via vpt:open-device-window instead).
    clearLegacyViewportState();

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
            try {
              await save({ couponSwapEnabled: false, features: { couponSwap: false } });
            } catch { return; }
            showToast({ message: t(settings.locale, 'coupon.turnedOff'), timeoutMs: 6000 });
          },
        });
        f.coupon.start();
      }
    } else if (f.coupon) {
      f.coupon.stop();
      f.coupon = null;
    }

    // Red Folder banner (isolated so any calendar/DOM edge case can NEVER block Copy Monitor or HUD)
    try {
      if (isFeatureActive(settings, 'redFolder')) {
        f.redFolder ||= createRedFolder();
        f.redFolder.update({ settings, econCalendar: econ });
      } else if (f.redFolder) {
        f.redFolder.destroy();
        f.redFolder = null;
      }
    } catch (err) {
      recordError('red-folder', err);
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
        getMasterLockState: () => masterLockState,
        onConfirmMaster: confirmMasterIdentity,
        onDisarmMaster: disarmMasterIdentity,
        onRegisterTabAccount: registerTabAccountIfValid,
      });
      f.copyMonitor.update(settings);
    } else if (f.copyMonitor) {
      f.copyMonitor.destroy();
      f.copyMonitor = null;
    }

    // Anti-Tab-Sleep / Keep-Awake (Screen Wake Lock + Web Lock + 25s MV3 heartbeat)
    if (isFeatureActive(settings, 'keepAwake')) {
      f.keepAwake ||= createKeepAwake();
      f.keepAwake.start();
    } else if (f.keepAwake) {
      f.keepAwake.stop();
      f.keepAwake = null;
    }

    // Opt-in Local MCP Bridge (127.0.0.1 only; strictly OFF by default)
    if (isFeatureActive(settings, 'mcpBridge') && settings.mcp?.enabled === true && settings.mcp?.token) {
      f.mcpBridge ||= createMcpBridge({
        getSettings: () => settings,
        saveSettings: save,
        liveAdapter,
        getHasSession: () => hasVestSession,
        getAccountLock: () => f.accountLock,
        getCopyMonitor: () => f.copyMonitor,
        onStatusChange: () => {
          if (isConsentValid(settings) && f.hud) f.hud.update({ settings, symbols, workspaces, activeWorkspaceId });
        },
      });
      f.mcpBridge.sync();
    } else if (f.mcpBridge) {
      f.mcpBridge.stop();
      f.mcpBridge = null;
    }

    // Floating HUD & Persistent Floating Capsule:
    // Even when HUD (and all other floating windows) are closed, keep the compact KINFX · Vest capsule mounted
    // as long as features.floatingCapsule === true. Hide completely only when both are off.
    if (isFeatureActive(settings, 'hudVisible') || isFeatureActive(settings, 'floatingCapsule')) {
      f.hud ||= createHud({
        saveSettings: save,
        liveAdapter,
        getHasSession: () => hasVestSession,
        getBridgeStatus: refreshBridgeStatus,
        persistWorkspaces,
        setActiveWorkspaceId,
        getAccountLock: () => f.accountLock,
        getMcpStatus: () => f.mcpBridge?.getStatus?.() || 'disconnected',
      });
      f.hud.update({ settings, symbols, workspaces, activeWorkspaceId });
    } else if (f.hud) {
      f.hud.destroy();
      f.hud = null;
    }

    // Viewport-aware Layout & Collision Manager (prevents panel overlaps & Vest button obstruction)
    f.layout ||= createLayoutCoordinator({
      getSettings: () => settings,
      onCollapseAll: () => {
        if (!settings) return;
        const patch = { hudCollapsed: true };
        if (settings.copyMonitorMode === 'expanded') patch.copyMonitorMode = 'mini';
        void save(patch);
        showToast({ message: t(settings.locale, 'hud.collapsedAllToast'), tone: 'info', timeoutMs: 2400 });
      },
      onResetLayout: () => {
        if (!settings) return;
        writeMagneticDockState({ zone: null, linked: false, order: 'hud-left' });
        void save({ hudPosition: null, copyMonitorPosition: null, hudDock: 'bottom-right' });
        showToast({ message: t(settings.locale, 'hud.layoutResetToast'), tone: 'success', timeoutMs: 2600 });
      },
    });
    f.layout.start();
    f.layout.reflow();
  }

  async function reload() {
    if (!ensureContextOrTeardown()) return;
    const generation = ++reloadGeneration;
    const updatesAtStart = lockUpdates;
    const next = await Promise.all([loadSettings(), loadWorkspaces()]);
    const caches = await chrome.storage.local.get([
      CACHE_KEYS.exchangeInfo,
      CACHE_KEYS.econCalendar,
      CACHE_KEYS.masterLockState,
    ]);
    if (generation !== reloadGeneration || !ensureContextOrTeardown()) return;
    [settings, workspaces] = next;
    if (!isConsentValid(settings)) {
      apply();
      return;
    }
    symbols = caches[CACHE_KEYS.exchangeInfo]?.symbols || [];
    econ = caches[CACHE_KEYS.econCalendar] || null;
    applyMasterLock(caches[CACHE_KEYS.masterLockState], updatesAtStart, true);
    apply();
    const activeFromStorage = readVestActiveAccountFromStorage(undefined, undefined, { sessionOnly: true })?.accountId;
    if (isValidCanonicalAccountId(activeFromStorage)) {
      void registerTabAccountIfValid(activeFromStorage);
    }
  }

  return {
    engines,
    async start() {
      clearLegacyViewportState();
      if (!ensureContextOrTeardown()) return;
      if (hadRuntimeAtStart && !contextCheckTimer) {
        contextCheckTimer = setInterval(() => {
          ensureContextOrTeardown();
        }, CONTEXT_CHECK_INTERVAL_MS);
      }
      // Listen before the early injection and DOMContentLoaded. Revocation cannot
      // wait for the normal settings debounce or a pending storage read.
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !ensureContextOrTeardown()) return;
        const keys = Object.keys(changes || {});
        if (keys.length === 1 && keys[0] === ERROR_LOG_KEY) return;
        if ((changes.termsAccepted && changes.termsAccepted.newValue !== true) ||
            (changes.termsVersion && changes.termsVersion.newValue !== TERMS_VERSION)) {
          ++reloadGeneration;
          settings = { ...settings, termsAccepted: false, executionMode: 'dry_run' };
          teardownFeatures();
        } else if (isConsentValid(settings) && keys.some((key) => [
          'executionMode', 'liveExecution', 'copier', 'autoBe', 'tradeCopierEnabled',
          'autoBeEnabled', 'features', 'mcp', CACHE_KEYS.masterLockState,
        ].includes(key))) {
          // Apply safety changes before any in-flight lookup can send another
          // request. An older reload must not restore the previous settings.
          ++reloadGeneration;
          const wasLive = isCopierLive(settings);
          const patch = Object.fromEntries(keys.map((key) => [key, changes[key].newValue]));
          settings = mergeSettings({ ...settings, ...patch });
          if (masterLockState && changes[CACHE_KEYS.masterLockState]) {
            applyMasterLock(patch[CACHE_KEYS.masterLockState], lockUpdates);
          }
          syncEngineAdapters();
          if (wasLive && !isCopierLive(settings)) f.copyMonitor?.update(settings);
          if (changes.mcp || changes.features) f.mcpBridge?.sync();
        }
        if (ready) onChange();
      });
      let ready = false;
      const initialGeneration = reloadGeneration;
      // Inject MAIN-world passive bearer sniffer as early as possible (document_start)
      // when user consent is already granted, so we capture Vest's initial /v3/auth/refresh
      // and avoid a 25s cold-reload 401 backoff.
      try {
        const initial = await loadSettings();
        if (initialGeneration === reloadGeneration && isConsentValid(initial)) {
          settings = initial;
          ensureLiveBridge();
        }
      } catch {
        /* ignore early settings read errors; reload() retries */
      }
      if (
        typeof document !== 'undefined' &&
        (document.readyState === 'loading' || !document.body) &&
        typeof document.addEventListener === 'function'
      ) {
        await new Promise((resolve) => {
          document.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
        });
        if (!ensureContextOrTeardown()) return;
      }
      const onChange = debounce(
        () =>
          reload().catch((e) => {
            if (!ensureContextOrTeardown()) return;
            console.warn('[Vest Pro Toolkit] reload failed', e);
            void recordError('global', e);
          }),
        60,
      );
      ready = true;
      await reload();
    },
    reload,
    teardown: handleContextInvalidated,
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
