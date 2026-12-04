// Popup: language, themes, viewport mode, feature toggles, account settings, issue reporting, terms review.
// Reads/writes chrome.storage.local only. Zero telemetry, pure DOM construction.
import { t, SUPPORTED_LOCALES, LOCALE_LABELS, getTermsSections, normalizeLocale } from '../shared/i18n.js';
import {
  EXT_VERSION,
  SUPPORT_CODE,
  TERMS_VERSION,
  CACHE_KEYS,
  MSG,
  URLS,
  THEMES,
  DEFAULT_THEME,
  VIEWPORT_MODES,
  DEVICE_WINDOW_SIZES,
  DEFAULT_VIEWPORT_MODE,
  NEWS_TRANSLATE_ENGINES,
  DEFAULT_NEWS_TRANSLATE_ENGINE,
  isValidVestWindowUrl,
} from '../shared/constants.js';
import {
  loadSettings,
  saveSettings,
  isConsentValid,
  isCopierLive,
  isAutoBeLive,
  buildWithdrawPatch,
  buildExecutionModePatch,
  buildFeatureTogglePatch,
} from '../shared/settings.js';
import { parseNumber } from '../shared/format.js';
import { buildSanitizedDiagnostics, formatDiagnosticsMarkdown, buildGitHubIssueUrl, MAX_DIAGNOSTICS_ERRORS } from '../shared/diagnostics.js';
import { ERROR_LOG_KEY, getErrorLog, clearErrorLog, installGlobalErrorCapture } from '../shared/error-log.js';
import { getRequiredOriginForEngine } from '../shared/news-translate.js';
import { shouldShowUpdateBanner, sanitizeReleaseUrl, getCachedUpdateState } from '../shared/update-checker.js';
import { PARTNER_CODES, sanitizePartnerUrl } from '../shared/partner-codes.js';

installGlobalErrorCapture('popup');

const $ = (sel) => document.querySelector(sel);
let settings = null;
let updateState = null;
let errorLogOpen = false;
let partnerCardOpen = false;
const partnerCopyTimers = new Map();

const THEME_SWATCHES = Object.freeze({
  vest_native: 'linear-gradient(135deg, oklch(19.81% .0097 159.06) 45%, oklch(72% .12 160) 45%)',
  midnight: 'linear-gradient(135deg, #0d121e 45%, #22d3ee 45%)',
  oled: 'linear-gradient(135deg, #000000 45%, #f59e0b 45%)',
  institutional: 'linear-gradient(135deg, #0a1226 45%, #d4af37 45%)',
  emerald: 'linear-gradient(135deg, #071714 45%, #34d399 45%)',
  light: 'linear-gradient(135deg, #f8fafc 45%, #0f766e 45%)',
});

const loc = () => settings.locale;

function applyStaticText() {
  document.documentElement.lang = loc();
  document.documentElement.dataset.vptTheme = settings.theme || DEFAULT_THEME;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(loc(), el.dataset.i18n, { code: SUPPORT_CODE });
  $('#coupon-label').textContent = t(loc(), 'popup.feat.coupon', { code: SUPPORT_CODE });
  $('#coupon-hint').textContent = t(loc(), 'popup.couponHint', { code: SUPPORT_CODE });
  const typeSel = $('#isFunded');
  typeSel.options[0].textContent = t(loc(), 'risk.primary');
  typeSel.options[1].textContent = t(loc(), 'risk.funded');
  const ntSel = $('#newsTranslateEngine');
  if (ntSel) {
    ntSel.textContent = '';
    for (const eng of NEWS_TRANSLATE_ENGINES) {
      ntSel.append(new Option(t(loc(), `nt.engine.${eng}`), eng));
    }
  }
  const deeplInput = $('#deeplApiKey');
  if (deeplInput) deeplInput.placeholder = t(loc(), 'nt.deeplKeyPlaceholder');
}

function setIfNotFocused(el, value) {
  if (document.activeElement !== el) el.value = value;
}

function renderThemeAndViewport() {
  const themeGrid = $('#theme-grid');
  themeGrid.textContent = '';
  const activeTheme = settings.theme || DEFAULT_THEME;
  for (const id of THEMES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `theme-pill${activeTheme === id ? ' theme-pill-on' : ''}`;
    const dot = document.createElement('span');
    dot.className = 'theme-dot';
    dot.style.background = THEME_SWATCHES[id];
    const label = document.createElement('span');
    label.textContent = t(loc(), `theme.${id}`);
    btn.append(dot, label);
    btn.addEventListener('click', () => saveSettings({ theme: id }));
    themeGrid.append(btn);
  }

  const vpSeg = $('#viewport-seg');
  vpSeg.textContent = '';
  const activeMode = settings.viewportMode || DEFAULT_VIEWPORT_MODE;
  for (const mode of VIEWPORT_MODES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `seg-btn${activeMode === mode ? ' seg-btn-on' : ''}`;
    btn.textContent = t(loc(), `viewport.${mode}`);
    btn.addEventListener('click', () => saveSettings({ viewportMode: mode }));
    vpSeg.append(btn);
  }
}

function renderUpdateBanner() {
  const banner = $('#update-banner');
  if (!banner) return;
  banner.textContent = '';
  const show = isConsentValid(settings) && shouldShowUpdateBanner(settings, updateState);
  banner.hidden = !show;
  if (!show) return;

  const latestTag = updateState.latestTag;
  const releaseUrl = sanitizeReleaseUrl(updateState.releaseUrl);

  const text = document.createElement('div');
  text.className = 'update-text';
  text.textContent = t(loc(), 'update.available', { version: latestTag });

  const actions = document.createElement('div');
  actions.className = 'update-actions';

  const openLink = document.createElement('a');
  openLink.className = 'btn primary update-link';
  openLink.href = releaseUrl;
  openLink.target = '_blank';
  openLink.rel = 'noopener noreferrer';
  openLink.textContent = t(loc(), 'update.openReleases');

  const skipBtn = document.createElement('button');
  skipBtn.type = 'button';
  skipBtn.className = 'btn update-btn';
  skipBtn.textContent = t(loc(), 'update.skip');
  skipBtn.addEventListener('click', () => saveSettings({ dismissedUpdateVersion: latestTag }));

  const disableBtn = document.createElement('button');
  disableBtn.type = 'button';
  disableBtn.className = 'btn update-btn';
  disableBtn.textContent = t(loc(), 'update.disable');
  disableBtn.addEventListener('click', () =>
    saveSettings({ features: { ...(settings.features || {}), updateNotifier: false } }),
  );

  actions.append(openLink, skipBtn, disableBtn);
  banner.append(text, actions);
}

function renderPartnerCard() {
  const card = $('#partner-card');
  const toggleBtn = $('#partner-toggle');
  const countEl = $('#partner-count');
  const chevronEl = $('#partner-chevron');
  const bodyEl = $('#partner-body');
  const listEl = $('#partner-list');
  if (!card || !toggleBtn || !bodyEl || !listEl) return;

  const enabled = settings?.features?.partnerCodes !== false;
  card.hidden = !enabled;
  if (!enabled) return;

  if (countEl) countEl.textContent = t(loc(), 'partners.count', { n: PARTNER_CODES.length });
  toggleBtn.setAttribute('aria-expanded', String(partnerCardOpen));
  if (chevronEl) chevronEl.textContent = partnerCardOpen ? '▾' : '▸';
  bodyEl.hidden = !partnerCardOpen;
  if (!partnerCardOpen) return;

  for (const timer of partnerCopyTimers.values()) clearTimeout(timer);
  partnerCopyTimers.clear();
  listEl.textContent = '';

  for (const partner of PARTNER_CODES) {
    const safeUrl = sanitizePartnerUrl(partner.url);
    if (!safeUrl) continue;

    const row = document.createElement('div');
    row.className = 'partner-row';

    const info = document.createElement('div');
    info.className = 'partner-info';

    const nameEl = document.createElement('span');
    nameEl.className = 'partner-name';
    nameEl.textContent = partner.name;

    const tagEl = document.createElement('span');
    tagEl.className = `partner-tag partner-tag-${partner.tag.toLowerCase()}`;
    tagEl.textContent = t(loc(), `partners.tag.${partner.tag}`);

    info.append(nameEl, tagEl);

    const actions = document.createElement('div');
    actions.className = 'partner-actions';

    if (partner.code) {
      const defaultLabel = t(loc(), 'partners.copyCode', { code: partner.code });
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn partner-copy';
      copyBtn.textContent = defaultLabel;
      copyBtn.title = defaultLabel;
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(partner.code);
          copyBtn.textContent = `✓ ${t(loc(), 'partners.copied')}`;
          copyBtn.classList.add('partner-copied');
          flashMessage(t(loc(), 'partners.copiedToast', { firm: partner.name, code: partner.code }));
          const prev = partnerCopyTimers.get(partner.id);
          if (prev) clearTimeout(prev);
          const timer = setTimeout(() => {
            partnerCopyTimers.delete(partner.id);
            copyBtn.textContent = defaultLabel;
            copyBtn.classList.remove('partner-copied');
          }, 1800);
          partnerCopyTimers.set(partner.id, timer);
        } catch {
          flashMessage(t(loc(), 'report.copyFailed'));
        }
      });
      actions.append(copyBtn);
    } else {
      const linkOnly = document.createElement('span');
      linkOnly.className = 'partner-linkonly';
      linkOnly.textContent = t(loc(), 'partners.linkOnly');
      actions.append(linkOnly);
    }

    const openLink = document.createElement('a');
    openLink.className = 'btn partner-open';
    openLink.href = safeUrl;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.textContent = t(loc(), 'partners.openSite');
    openLink.title = `${partner.name} — ${t(loc(), 'partners.openSite')}`;
    actions.append(openLink);

    row.append(info, actions);
    listEl.append(row);
  }
}

function render() {
  applyStaticText();
  renderThemeAndViewport();
  renderUpdateBanner();
  renderPartnerCard();
  const consent = isConsentValid(settings);

  const localeSel = $('#locale');
  if (!localeSel.options.length) {
    for (const l of SUPPORTED_LOCALES) localeSel.append(new Option(LOCALE_LABELS[l], l));
  }
  localeSel.value = loc();

  for (const box of document.querySelectorAll('input[data-flag]')) {
    box.checked = settings[box.dataset.flag] === true;
    box.disabled = !consent;
  }
  for (const box of document.querySelectorAll('input[data-feature]')) {
    box.checked = settings.features?.[box.dataset.feature] === true;
    box.disabled = !consent;
  }
  for (const box of document.querySelectorAll('input[data-tweak]')) {
    box.checked = settings.uiTweaks?.[box.dataset.tweak] === true;
    box.disabled = !consent;
  }

  // Execution mode badge & 1-click switcher (LIVE emerald/amber vs DRY-RUN blue)
  const copierLive = isCopierLive(settings);
  const autoBeLive = isAutoBeLive(settings);
  const isLive = copierLive || autoBeLive;
  const execBadge = $('#exec-mode-badge');
  const execSwitchBtn = $('#toggle-exec-mode');
  if (execBadge) {
    execBadge.textContent = t(loc(), isLive ? 'mode.live' : 'mode.dryRun');
    execBadge.className = `badge ${isLive ? 'live' : 'dry'}`;
  }
  if (execSwitchBtn) {
    execSwitchBtn.textContent = t(loc(), isLive ? 'mode.switchToDryRun' : 'mode.switchToLive');
    execSwitchBtn.disabled = !consent;
  }
  for (const el of document.querySelectorAll('[data-mode-badge]')) {
    const scope = el.dataset.modeBadge;
    const scopeLive = scope === 'autoBe' ? autoBeLive : copierLive;
    el.textContent = scopeLive ? 'LIVE' : 'DRY-RUN';
    el.className = `badge ${scopeLive ? 'live' : 'dry'}`;
  }

  // Restore HUD button shown prominently if user hid the floating HUD
  $('#restore-hud').hidden = !consent || settings.hudVisible === true;

  // Announcement / News translator controls
  const activeEngine = settings.newsTranslateEngine || DEFAULT_NEWS_TRANSLATE_ENGINE;
  $('#newsTranslateEngine').value = activeEngine;
  $('#newsTranslateEngine').disabled = !consent;
  $('#deepl-key-field').hidden = activeEngine !== 'deepl_free';
  setIfNotFocused($('#deeplApiKey'), settings.deeplApiKey || '');
  $('#deeplApiKey').disabled = !consent;
  const requiredOrigin = getRequiredOriginForEngine(activeEngine);
  $('#nt-perm-row').hidden = !consent || !requiredOrigin;

  setIfNotFocused($('#balance'), String(settings.accountBalance));
  setIfNotFocused($('#alertMinutes'), String(settings.redFolderAlertMinutes));
  $('#isFunded').value = settings.isFunded ? 'funded' : 'primary';
  for (const id of ['#balance', '#alertMinutes', '#isFunded']) $(id).disabled = false;

  $('#consent-banner').hidden = consent;
  $('#consent-banner-text').textContent = t(loc(), 'popup.notAccepted');
  $('#terms-meta').textContent = consent ? t(loc(), 'popup.accepted', { date: new Date(settings.acceptedAt).toLocaleString() }) : '';
  $('#withdraw').hidden = !consent;
  $('#review-terms').textContent = t(loc(), $('#terms-panel').hidden ? 'popup.reviewTerms' : 'popup.hideTerms');
  renderTerms();
}

function renderTerms() {
  const body = $('#terms-body');
  body.textContent = '';
  for (const s of getTermsSections(loc(), { code: SUPPORT_CODE, version: TERMS_VERSION })) {
    const h3 = document.createElement('h3');
    h3.textContent = s.title;
    body.append(h3);
    for (const p of s.paragraphs) {
      const el = document.createElement('p');
      el.textContent = p;
      body.append(el);
    }
  }
}

async function renderDataStatus() {
  const caches = await chrome.storage.local.get([CACHE_KEYS.exchangeInfo, CACHE_KEYS.econCalendar]);
  const spec = caches[CACHE_KEYS.exchangeInfo];
  const cal = caches[CACHE_KEYS.econCalendar];
  $('#data-status').textContent = spec || cal ? t(loc(), 'popup.dataStatus', { symbols: spec?.symbols?.length ?? 0, events: cal?.events?.length ?? 0 }) : t(loc(), 'popup.noData');
}

function flashMessage(text) {
  $('#message').textContent = text;
  setTimeout(() => {
    if ($('#message').textContent === text) $('#message').textContent = '';
  }, 4000);
}

async function resolveActiveVestUrl() {
  try {
    if (chrome.tabs?.query) {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (isValidVestWindowUrl(tab?.url)) return tab.url;
    }
  } catch {
    /* ignore and fallback */
  }
  return URLS.vestApp;
}

async function openDeviceWindowFromPopup(mode) {
  const size = DEVICE_WINDOW_SIZES[mode];
  if (!size) return;
  const url = await resolveActiveVestUrl();
  try {
    const res = await chrome.runtime.sendMessage({ type: MSG.openDeviceWindow, mode, url });
    if (res?.ok) {
      flashMessage(
        t(loc(), 'viewport.windowOpened', {
          mode: t(loc(), `viewport.${mode}`),
          size: `${size.width}×${size.height}`,
        }),
      );
    } else {
      flashMessage(t(loc(), 'viewport.windowFailed', { error: res?.error || 'unknown' }));
    }
  } catch (err) {
    flashMessage(t(loc(), 'viewport.windowFailed', { error: String(err?.message || err) }));
  }
}

async function renderErrorLog() {
  const entries = await getErrorLog();
  const count = entries.length;
  const toggleBtn = $('#toggle-error-log');
  const clearBtn = $('#clear-error-log');
  const list = $('#error-log-list');
  if (!toggleBtn || !clearBtn || !list) return;
  toggleBtn.textContent = t(loc(), errorLogOpen ? 'errlog.hide' : 'errlog.view', { n: count });
  clearBtn.disabled = count === 0;
  list.hidden = !errorLogOpen;
  if (!errorLogOpen) return;
  list.textContent = '';
  if (!count) {
    const empty = document.createElement('li');
    empty.className = 'errlog-empty';
    empty.textContent = t(loc(), 'errlog.empty');
    list.append(empty);
    return;
  }
  for (const entry of entries.slice(-MAX_DIAGNOSTICS_ERRORS).reverse()) {
    const li = document.createElement('li');
    li.className = 'errlog-item';
    const meta = document.createElement('div');
    meta.className = 'errlog-meta';
    meta.textContent = `${entry.ts.slice(11, 19)} [${entry.module}] ${entry.type}${entry.source ? ` · ${entry.source}` : ''}`;
    const msg = document.createElement('div');
    msg.className = 'errlog-msg';
    msg.textContent = entry.message || '—';
    li.append(meta, msg);
    list.append(li);
  }
}

async function makeDiagnostics() {
  const manifestVersion = chrome.runtime?.getManifest?.()?.version || EXT_VERSION;
  const recentErrors = await getErrorLog(MAX_DIAGNOSTICS_ERRORS);
  return buildSanitizedDiagnostics({
    settings,
    manifestVersion,
    userAgent: navigator.userAgent,
    currentPath: '',
    recentErrors,
  });
}

async function reload() {
  [settings, updateState] = await Promise.all([loadSettings(), getCachedUpdateState()]);
  render();
  await Promise.all([renderDataStatus(), renderErrorLog()]);
}

function wire() {
  $('#locale').addEventListener('change', (e) => saveSettings({ locale: normalizeLocale(e.target.value) }));
  for (const box of document.querySelectorAll('input[data-flag]')) {
    box.addEventListener('change', () => {
      saveSettings(buildFeatureTogglePatch(settings, box.dataset.flag, box.checked));
    });
  }
  $('#partner-toggle')?.addEventListener('click', () => {
    partnerCardOpen = !partnerCardOpen;
    renderPartnerCard();
  });
  for (const box of document.querySelectorAll('input[data-feature]')) {
    box.addEventListener('change', () => {
      if (!settings) return;
      saveSettings(buildFeatureTogglePatch(settings, box.dataset.feature, box.checked));
    });
  }
  for (const box of document.querySelectorAll('input[data-tweak]')) {
    box.addEventListener('change', () => {
      if (!settings) return;
      saveSettings({ uiTweaks: { ...(settings.uiTweaks || {}), [box.dataset.tweak]: box.checked } });
    });
  }
  $('#open-mobile-window')?.addEventListener('click', () => {
    void openDeviceWindowFromPopup('mobile');
  });
  $('#open-tablet-window')?.addEventListener('click', () => {
    void openDeviceWindowFromPopup('tablet');
  });
  $('#restore-hud').addEventListener('click', () => {
    saveSettings({ hudVisible: true, hudCollapsed: false, hudPosition: null });
  });
  $('#toggle-exec-mode')?.addEventListener('click', () => {
    if (!settings) return;
    const nextLive = !(isCopierLive(settings) || isAutoBeLive(settings));
    saveSettings(buildExecutionModePatch(settings, nextLive)).then(() => {
      flashMessage(t(loc(), nextLive ? 'mode.switchedLive' : 'mode.switchedDryRun'));
    });
  });
  $('#newsTranslateEngine').addEventListener('change', (e) => {
    saveSettings({ newsTranslateEngine: e.target.value });
  });
  $('#deeplApiKey').addEventListener('change', (e) => {
    saveSettings({ deeplApiKey: e.target.value.trim() }).then(() => flashMessage(t(loc(), 'popup.saved')));
  });
  $('#grant-translate-perm').addEventListener('click', async () => {
    const eng = settings?.newsTranslateEngine || DEFAULT_NEWS_TRANSLATE_ENGINE;
    const origin = getRequiredOriginForEngine(eng);
    if (!origin || !chrome.permissions?.request) return;
    try {
      const ok = await chrome.permissions.request({ origins: [origin] });
      flashMessage(ok ? t(loc(), 'nt.permGranted', { engine: eng }) : t(loc(), 'nt.permMissing'));
    } catch {
      flashMessage(t(loc(), 'nt.permMissing'));
    }
  });
  $('#balance').addEventListener('change', (e) => {
    const v = parseNumber(e.target.value);
    if (v >= 0) saveSettings({ accountBalance: v }).then(() => flashMessage(t(loc(), 'popup.saved')));
  });
  $('#alertMinutes').addEventListener('change', (e) => {
    const v = parseNumber(e.target.value);
    if (v >= 0 && v <= 240) saveSettings({ redFolderAlertMinutes: Math.round(v) }).then(() => flashMessage(t(loc(), 'popup.saved')));
  });
  $('#isFunded').addEventListener('change', (e) => saveSettings({ isFunded: e.target.value === 'funded' }));

  $('#report-github').addEventListener('click', async () => {
    const url = buildGitHubIssueUrl(await makeDiagnostics());
    chrome.tabs.create({ url });
  });
  $('#copy-diagnostics').addEventListener('click', async () => {
    try {
      const md = formatDiagnosticsMarkdown(await makeDiagnostics());
      await navigator.clipboard.writeText(md);
      flashMessage(t(loc(), 'report.copied'));
    } catch {
      flashMessage(t(loc(), 'report.copyFailed'));
    }
  });
  $('#toggle-error-log').addEventListener('click', async () => {
    errorLogOpen = !errorLogOpen;
    await renderErrorLog();
  });
  $('#clear-error-log').addEventListener('click', async () => {
    await clearErrorLog();
    await renderErrorLog();
    flashMessage(t(loc(), 'errlog.cleared'));
  });

  $('#review-terms').addEventListener('click', () => {
    const panel = $('#terms-panel');
    panel.hidden = !panel.hidden;
    $('#review-terms').textContent = panel.hidden ? t(loc(), 'popup.reviewTerms') : t(loc(), 'popup.hideTerms');
  });
  $('#withdraw').addEventListener('click', async () => {
    await saveSettings(buildWithdrawPatch());
    flashMessage(t(loc(), 'popup.withdrawn'));
  });
  $('#open-vest').addEventListener('click', () => chrome.tabs.create({ url: URLS.vestApp }));
  $('#refresh').addEventListener('click', async () => {
    flashMessage(t(loc(), 'popup.refreshing'));
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.refresh });
      if (res?.ok) flashMessage(t(loc(), 'popup.refreshed'));
      else flashMessage(t(loc(), 'popup.refreshFailed', { error: res?.error || res?.exchangeInfo?.error || res?.econCalendar?.error || 'unknown' }));
    } catch (err) {
      flashMessage(t(loc(), 'popup.refreshFailed', { error: String(err?.message || err) }));
    }
    renderDataStatus();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const keys = Object.keys(changes || {});
    if (keys.length === 1 && keys[0] === ERROR_LOG_KEY) {
      void renderErrorLog();
      return;
    }
    reload();
  });
}

wire();
reload();
