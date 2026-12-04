// Popup: language, themes, viewport mode, feature toggles, account settings, issue reporting, terms review.
// Reads/writes chrome.storage.local only. Zero telemetry, pure DOM construction.
import { t, SUPPORTED_LOCALES, LOCALE_LABELS, getTermsSections, normalizeLocale } from '../shared/i18n.js';
import {
  SUPPORT_CODE,
  TERMS_VERSION,
  CACHE_KEYS,
  MSG,
  URLS,
  THEMES,
  DEFAULT_THEME,
  VIEWPORT_MODES,
  DEFAULT_VIEWPORT_MODE,
  NEWS_TRANSLATE_ENGINES,
  DEFAULT_NEWS_TRANSLATE_ENGINE,
} from '../shared/constants.js';
import { loadSettings, saveSettings, isConsentValid, buildWithdrawPatch } from '../shared/settings.js';
import { parseNumber } from '../shared/format.js';
import { buildSanitizedDiagnostics, formatDiagnosticsMarkdown, buildGitHubIssueUrl } from '../shared/diagnostics.js';
import { getRequiredOriginForEngine } from '../shared/news-translate.js';

const $ = (sel) => document.querySelector(sel);
let settings = null;

const THEME_SWATCHES = Object.freeze({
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

function render() {
  applyStaticText();
  renderThemeAndViewport();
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

function makeDiagnostics() {
  const manifestVersion = chrome.runtime?.getManifest?.()?.version || '1.0.0';
  return buildSanitizedDiagnostics({
    settings,
    manifestVersion,
    userAgent: navigator.userAgent,
    currentPath: '',
  });
}

async function reload() {
  settings = await loadSettings();
  render();
  await renderDataStatus();
}

function wire() {
  $('#locale').addEventListener('change', (e) => saveSettings({ locale: normalizeLocale(e.target.value) }));
  for (const box of document.querySelectorAll('input[data-flag]')) {
    box.addEventListener('change', () => saveSettings({ [box.dataset.flag]: box.checked }));
  }
  $('#restore-hud').addEventListener('click', () => {
    saveSettings({ hudVisible: true, hudCollapsed: false, hudPosition: null });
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

  $('#report-github').addEventListener('click', () => {
    const url = buildGitHubIssueUrl(makeDiagnostics());
    chrome.tabs.create({ url });
  });
  $('#copy-diagnostics').addEventListener('click', async () => {
    try {
      const md = formatDiagnosticsMarkdown(makeDiagnostics());
      await navigator.clipboard.writeText(md);
      flashMessage(t(loc(), 'report.copied'));
    } catch {
      flashMessage(t(loc(), 'report.copyFailed'));
    }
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
    if (area === 'local') reload();
  });
}

wire();
reload();
