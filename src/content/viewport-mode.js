// Non-destructive Desktop <-> Tablet (768px) / Mobile (390px) interface switcher.
// Pure helpers are unit-testable in Node; DOM is only touched inside createViewportMode().
// Never mutates or reparents Vest's React component trees — only toggles root CSS classes + renders our own top pill.
import { VIEWPORT_MODES, VIEWPORT_WIDTHS, DEFAULT_VIEWPORT_MODE, DEFAULT_THEME } from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import { h, showToast } from './dom-utils.js';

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
  let pillExitBtn = null;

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
    pillExitBtn = null;
  }

  function renderPill(mode, locale, theme) {
    if (mode === 'desktop') {
      removePill();
      return;
    }
    const width = getViewportWidth(mode);
    const modeName = t(locale, `viewport.${mode}`);
    const exitLabel = t(locale, mode === 'mobile' ? 'viewport.exitMobile' : 'viewport.exitTablet');
    if (!pill || !pill.isConnected) {
      pillModeLabel = h('span', { class: 'vpt-vp-pill-label' });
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
        pillExitBtn,
      );
      document.documentElement.append(pill);
    }
    pill.dataset.vptTheme = theme || DEFAULT_THEME;
    pillModeLabel.textContent = `${modeName} · ${width}px`;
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
