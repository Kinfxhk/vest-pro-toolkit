// Service worker: caches public data (contract specs 60m, econ calendar 6h) so pages never hit CORS.
// Public data is fetched without cookies after consent. Optional translation is separately permission-gated.
import {
  ALARMS,
  CACHE_KEYS,
  MSG,
  REFRESH_MINUTES,
  EXT_NAME,
  TERMS_VERSION,
  buildDeviceWindowCreateOptions,
} from './shared/constants.js';
import { installGlobalErrorCapture, recordError } from './shared/error-log.js';
import { refreshExchangeInfo, refreshEconCalendar, fetchOptInTranslationJson } from './shared/data-sources.js';
import { loadSettings, isConsentValid } from './shared/settings.js';
import { createMasterLockService } from './shared/master-lock.js';
import { normalizeEvents, selectNotifiable, localizedEventName, formatLocalTime } from './shared/econ-calendar.js';
import {
  normalizeTranslateEngine,
  getRequiredOriginForEngine,
  buildGoogleFreeUrl,
  parseGoogleFreeResponse,
  buildDeepLRequest,
  parseDeepLResponse,
  MAX_NEWS_BLOCK_CHARS,
} from './shared/news-translate.js';

if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
  installGlobalErrorCapture('background');
}

async function consentGiven() {
  try {
    return isConsentValid(await loadSettings());
  } catch {
    return false;
  }
}

async function safe(label, fn) {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    console.warn(`[${EXT_NAME}] ${label} failed:`, err?.message || err);
    void recordError('background', err);
    return { ok: false, error: String(err?.message || err) };
  }
}

async function refreshAll() {
  const [specs, econ] = await Promise.all([
    safe('exchangeInfo refresh', () => refreshExchangeInfo()),
    safe('econ-calendar refresh', () => refreshEconCalendar()),
  ]);
  return { exchangeInfo: specs, econCalendar: econ };
}

async function ensureAlarms() {
  if (typeof chrome === 'undefined' || !chrome.alarms?.get || !chrome.alarms?.create) return;
  const wanted = [
    [ALARMS.exchangeInfo, REFRESH_MINUTES.exchangeInfo],
    [ALARMS.econCalendar, REFRESH_MINUTES.econCalendar],
    [ALARMS.notifyTick, 1],
  ];
  for (const [name, minutes] of wanted) {
    const existing = await chrome.alarms.get(name);
    if (!existing || existing.periodInMinutes !== minutes) {
      await chrome.alarms.create(name, { delayInMinutes: minutes, periodInMinutes: minutes });
    }
  }
}

async function notifyUpcomingNews() {
  const settings = await loadSettings();
  if (!isConsentValid(settings) || !settings.redFolderEnabled || !settings.redFolderNotify) return;
  const stored = await chrome.storage.local.get([CACHE_KEYS.econCalendar, CACHE_KEYS.notifiedEvents]);
  const cal = stored[CACHE_KEYS.econCalendar];
  if (!cal) return;
  const now = Date.now();
  const events = normalizeEvents(cal);
  const previous = stored[CACHE_KEYS.notifiedEvents];
  const notified = (Array.isArray(previous) ? previous : []).filter((e) => e?.at > now - 86_400_000);
  const due = selectNotifiable(events, now, settings.redFolderAlertMinutes, notified.map((e) => e.id));
  for (const ev of due) {
    const name = localizedEventName(ev, settings.locale).primary;
    await chrome.notifications?.create?.(`vpt-${ev.startMs}-${notified.length}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: `${EXT_NAME} · Red Folder`,
      message: `${name}\n${formatLocalTime(ev.startMs, settings.locale)}`,
    });
    notified.push({ id: ev.id, at: now });
  }
  if (due.length) await chrome.storage.local.set({ [CACHE_KEYS.notifiedEvents]: notified });
}

if (typeof chrome !== 'undefined') {
  const start = () => safe('startup', async () => {
    await ensureAlarms();
    if (await consentGiven()) await refreshAll();
  });
  chrome.runtime?.onInstalled?.addListener(start);
  chrome.runtime?.onStartup?.addListener(start);

  chrome.alarms?.onAlarm?.addListener(async (alarm) => {
    if (alarm.name === ALARMS.notifyTick) return safe('notify', notifyUpcomingNews);
    if (!(await consentGiven())) return;
    if (alarm.name === ALARMS.exchangeInfo) await safe('exchangeInfo refresh', () => refreshExchangeInfo());
    if (alarm.name === ALARMS.econCalendar) await safe('econ-calendar refresh', () => refreshEconCalendar());
  });

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local' || (changes.termsAccepted?.newValue !== true &&
        changes.termsVersion?.newValue !== TERMS_VERSION)) return;
    void consentGiven().then((ok) => { if (ok) return refreshAll(); });
  });
}

async function handleTranslateNews(msg) {
  const settings = await loadSettings();
  if (!isConsentValid(settings)) return { ok: false, error: 'consent_required' };
  if (!settings.newsTranslateEnabled) return { ok: false, error: 'feature_disabled' };

  const engine = normalizeTranslateEngine(settings.newsTranslateEngine);
  if (msg?.engine && msg.engine !== engine) return { ok: false, error: 'engine_changed' };
  if (engine === 'chrome_builtin') return { ok: false, error: 'use_local_builtin' };

  const text = typeof msg?.text === 'string' ? msg.text.trim().slice(0, MAX_NEWS_BLOCK_CHARS) : '';
  if (!text) return { ok: false, error: 'empty_text' };

  const origin = getRequiredOriginForEngine(engine);
  if (origin) {
    if (!chrome.permissions?.contains) return { ok: false, error: 'permission_required' };
    const granted = await chrome.permissions.contains({ origins: [origin] });
    if (!granted) return { ok: false, error: 'permission_required' };
  }

  // A browser permission lookup can outlive a withdrawal or an engine change.
  const current = await loadSettings();
  if (!isConsentValid(current)) return { ok: false, error: 'consent_required' };
  if (!current.newsTranslateEnabled || current.newsTranslateEngine !== engine) {
    return { ok: false, error: 'engine_changed' };
  }
  const targetLocale = msg?.locale || current.locale;
  try {
    if (engine === 'google_free') {
      const url = buildGoogleFreeUrl(text, targetLocale);
      const json = await fetchOptInTranslationJson(url, { method: 'GET' });
      return { ok: true, translated: parseGoogleFreeResponse(json) };
    }
    if (engine === 'deepl_free') {
      const req = buildDeepLRequest(text, targetLocale, current.deeplApiKey);
      const json = await fetchOptInTranslationJson(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
      });
      return { ok: true, translated: parseDeepLResponse(json) };
    }
    return { ok: false, error: 'unsupported_engine' };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

async function handleOpenDeviceWindow(msg) {
  const built = buildDeviceWindowCreateOptions({ mode: msg?.mode, url: msg?.url });
  if (!built.ok) return built;
  if (!chrome.windows?.create) return { ok: false, error: 'windows_api_unavailable' };
  const win = await chrome.windows.create(built.options);
  return {
    ok: true,
    windowId: win?.id ?? null,
    mode: msg.mode,
    width: built.options.width,
    height: built.options.height,
  };
}

export const masterLockService = createMasterLockService();

export async function handleMasterLockMessage(msg, senderTabId = null, service = masterLockService) {
  if (!msg || typeof msg !== 'object') return null;
  if (msg.type === MSG.masterLockGet) {
    const state = await service.getState();
    return { ok: true, state, tabId: senderTabId };
  }
  if (msg.type === MSG.masterLockRegister) {
    const res = await service.registerTab({ tabId: senderTabId, accountId: msg.accountId });
    return { ...res, tabId: senderTabId };
  }
  if (msg.type === MSG.masterLockConfirm) {
    const res = await service.confirmMaster({
      masterAccountId: msg.masterAccountId,
      tabId: msg.bindTab === false ? null : senderTabId,
    });
    return { ...res, tabId: senderTabId };
  }
  if (msg.type === MSG.masterLockDisarm) {
    const res = await service.disarm({
      reason: msg.reason,
      mismatchAccountId: msg.mismatchAccountId ?? null,
      clearTabId: msg.clearTabId === true,
    });
    return { ...res, tabId: senderTabId };
  }
  return null;
}

if (typeof chrome !== 'undefined') {
  chrome.tabs?.onRemoved?.addListener((tabId) => {
    void masterLockService.onTabRemoved(tabId).catch((err) => {
      void recordError('background', err);
    });
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    // Only our own extension pages / content scripts may message the service worker.
    if (sender.id !== chrome.runtime.id) return false;
    if (msg?.type === MSG.heartbeat) {
      sendResponse({ ok: true, ts: Date.now() });
      return false;
    }
    if (
      msg?.type === MSG.masterLockGet ||
      msg?.type === MSG.masterLockRegister ||
      msg?.type === MSG.masterLockConfirm ||
      msg?.type === MSG.masterLockDisarm
    ) {
      handleMasterLockMessage(msg, sender.tab?.id ?? null)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }
    if (msg?.type === MSG.openDeviceWindow) {
      handleOpenDeviceWindow(msg)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }
    if (msg?.type === MSG.refresh) {
      consentGiven()
        .then(async (ok) => {
          if (!ok) return sendResponse({ ok: false, error: 'consent_required' });
          const res = await refreshAll();
          sendResponse({ ok: res.exchangeInfo.ok && res.econCalendar.ok, ...res });
        })
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true; // async response
    }
    if (msg?.type === MSG.translateNews) {
      handleTranslateNews(msg)
        .then(sendResponse)
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }
    return false;
  });
}

if (typeof chrome !== 'undefined') {
  ensureAlarms().catch(() => {});
  // Old alarms can survive an upgrade. Never poll a discontinued release feed.
  void safe('retire update notifier', async () => {
    await chrome.alarms?.clear?.('vpt-check-update');
    await chrome.action?.setBadgeText?.({ text: '' });
  });
}
