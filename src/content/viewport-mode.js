// Non-destructive Desktop <-> Tablet (768px) / Mobile (390px) interface switcher.
// Pure helpers are unit-testable in Node; DOM is only touched inside createViewportMode().
// Never mutates or reparents Vest's React component trees — only toggles root CSS classes + renders our own top pill.
import {
  VIEWPORT_MODES,
  VIEWPORT_WIDTHS,
  DEVICE_WINDOW_SIZES,
  DEFAULT_VIEWPORT_MODE,
  DEFAULT_THEME,
  MSG,
  URLS,
  isValidVestWindowUrl,
} from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import { h, showToast } from './dom-utils.js';

/** Resolve a safe Vest URL (falling back to https://next.vestmarkets.com/ if current URL is not Vest). */
export function resolveVestWindowUrl(rawUrl) {
  if (isValidVestWindowUrl(rawUrl)) return rawUrl;
  return URLS.vestApp;
}

/**
 * Request the service worker to open a genuine native Chrome/Firefox popup window at real
 * Mobile (390×844) or Tablet (768×1024) dimensions sharing the active Vest login session.
 */
export async function openRealDeviceWindow(mode, { url, locale = 'zh-HK', showFeedback = true } = {}) {
  const size = DEVICE_WINDOW_SIZES[mode];
  if (!size) return { ok: false, error: 'invalid_mode' };
  const targetUrl = resolveVestWindowUrl(url || globalThis.location?.href);
  try {
    const send = globalThis.chrome?.runtime?.sendMessage;
    if (typeof send !== 'function') {
      return { ok: false, error: 'runtime_unavailable' };
    }
    const res = await send({ type: MSG.openDeviceWindow, mode, url: targetUrl });
    if (res?.ok) {
      if (showFeedback) {
        showToast({
          message: t(locale, 'viewport.windowOpened', {
            mode: t(locale, `viewport.${mode}`),
            size: `${size.width}×${size.height}`,
          }),
          tone: 'success',
          timeoutMs: 3000,
        });
      }
      return res;
    }
    const errText = res?.error || 'unknown';
    if (showFeedback) {
      showToast({
        message: t(locale, 'viewport.windowFailed', { error: errText }),
        timeoutMs: 3500,
      });
    }
    return { ok: false, error: errText };
  } catch (err) {
    const errText = String(err?.message || err);
    if (showFeedback) {
      showToast({
        message: t(locale, 'viewport.windowFailed', { error: errText }),
        timeoutMs: 3500,
      });
    }
    return { ok: false, error: errText };
  }
}

/** Cycle desktop -> tablet -> mobile -> desktop. */
export function nextViewportMode(current) {
  const idx = VIEWPORT_MODES.indexOf(current);
  if (idx === -1) return VIEWPORT_MODES[1];
  return VIEWPORT_MODES[(idx + 1) % VIEWPORT_MODES.length];
}

/** Target CSS width in px for a viewport mode (null for desktop). */
export function getViewportWidth(mode) {
  return VIEWPORT_WIDTHS[mode] ?? null;
}

/** Root classes to apply for a viewport mode. */
export function getViewportRootClasses(mode) {
  return {
    tablet: mode === 'tablet',
    mobile: mode === 'mobile',
  };
}

function isEditableTarget(target) {
  if (!target || target.nodeType !== 1) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return !!target.isContentEditable;
}

/**
 * @param {{ getSettings:()=>object, saveSettings:(patch:object)=>Promise<void> }} deps
 */
export function createViewportMode({ getSettings, saveSettings }) {
  let active = false;
  let pill = null;
  let pillModeLabel = null;
  let pillWindowBtn = null;
  let pillExitBtn = null;
  let currentMode = DEFAULT_VIEWPORT_MODE;
  let currentLocale = 'zh-HK';

  function applyClasses(mode) {
    const cls = getViewportRootClasses(mode);
    const html = document.documentElement;
    html.classList.toggle('vpt-viewport-tablet', cls.tablet);
    html.classList.toggle('vpt-viewport-mobile', cls.mobile);
    if (document.body) {
      document.body.classList.toggle('vpt-viewport-tablet', cls.tablet);
      document.body.classList.toggle('vpt-viewport-mobile', cls.mobile);
    }
  }

  function removePill() {
    pill?.remove();
    pill = null;
    pillModeLabel = null;
    pillWindowBtn = null;
    pillExitBtn = null;
  }

  function renderPill(mode, locale, theme) {
    currentMode = mode;
    currentLocale = locale || 'zh-HK';
    if (mode === 'desktop') {
      removePill();
      return;
    }
    const width = getViewportWidth(mode);
    const modeName = t(locale, `viewport.${mode}`);
    const exitLabel = t(locale, mode === 'mobile' ? 'viewport.exitMobile' : 'viewport.exitTablet');
    const winLabel = t(locale, mode === 'mobile' ? 'viewport.openMobileWindow' : 'viewport.openTabletWindow');
    if (!pill || !pill.isConnected) {
      pillModeLabel = h('span', { class: 'vpt-vp-pill-label' });
      pillWindowBtn = h(
        'button',
        {
          type: 'button',
          class: 'vpt-vp-pill-win',
          onClick: () => {
            if (currentMode === 'mobile' || currentMode === 'tablet') {
              void openRealDeviceWindow(currentMode, { locale: currentLocale });
            }
          },
        },
        winLabel,
      );
      pillExitBtn = h(
        'button',
        {
          type: 'button',
          class: 'vpt-vp-pill-exit',
          onClick: () => {
            saveSettings({ viewportMode: DEFAULT_VIEWPORT_MODE });
          },
        },
        exitLabel,
      );
      pill = h(
        'div',
        {
          id: 'vpt-vp-pill',
          class: 'vpt-vp-pill',
          'data-vpt-ui': '1',
          'data-vpt-theme': theme || DEFAULT_THEME,
          role: 'region',
          'aria-label': t(locale, 'viewport.label'),
        },
        h('span', { class: 'vpt-vp-pill-dot', 'aria-hidden': 'true' }),
        pillModeLabel,
        pillWindowBtn,
        pillExitBtn,
      );
      document.documentElement.append(pill);
    }
    pill.dataset.vptTheme = theme || DEFAULT_THEME;
    pillModeLabel.textContent = `${modeName} · ${width}px`;
    pillWindowBtn.textContent = winLabel;
    pillExitBtn.textContent = exitLabel;
  }

  const onKeyDown = (e) => {
    if (!active) return;
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const isV = e.code === 'KeyV' || (typeof e.key === 'string' && e.key.toLowerCase() === 'v');
    if (!isV) return;
    if (isEditableTarget(e.target)) return;
    e.preventDefault();
    const s = getSettings();
    const next = nextViewportMode(s.viewportMode || DEFAULT_VIEWPORT_MODE);
    const loc = s.locale;
    const modeLabel = t(loc, `viewport.${next}`);
    const width = getViewportWidth(next);
    const detail = width ? `${width}px` : '';
    saveSettings({ viewportMode: next });
    showToast({
      message: t(loc, 'viewport.toast', { mode: detail ? `${modeLabel} (${detail})` : modeLabel }),
      timeoutMs: 2500,
    });
  };

  return {
    update(settings) {
      if (!active) {
        active = true;
        globalThis.addEventListener?.('keydown', onKeyDown, true);
      }
      const mode = VIEWPORT_MODES.includes(settings?.viewportMode) ? settings.viewportMode : DEFAULT_VIEWPORT_MODE;
      applyClasses(mode);
      renderPill(mode, settings?.locale, settings?.theme);
    },
    destroy() {
      active = false;
      globalThis.removeEventListener?.('keydown', onKeyDown, true);
      applyClasses(DEFAULT_VIEWPORT_MODE);
      removePill();
    },
  };
}
