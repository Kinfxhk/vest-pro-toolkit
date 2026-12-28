// Small DOM helpers. No top-level DOM access, so the module is importable from Node tests.

/** Create an element. attrs: class, dataset, style(object), on* handlers, boolean attrs. */
export function h(tag, attrs = {}, ...children) {
  const doc = globalThis.document;
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : doc.createTextNode(String(c)));
  }
  return el;
}

/**
 * Set an input's value in a way React's controlled-input tracking notices:
 * call the prototype's native `value` setter (not the instance property React patches),
 * then dispatch bubbling `input` + `change` events.
 */
export function setNativeValue(el, value) {
  const str = String(value);
  let proto = Object.getPrototypeOf(el);
  let setter = null;
  while (proto && !setter) {
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && typeof desc.set === 'function') setter = desc.set;
    else proto = Object.getPrototypeOf(proto);
  }
  if (setter) setter.call(el, str);
  else el.value = str;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export function isVisible(el) {
  if (!el || !el.isConnected) return false;
  const rects = el.getClientRects?.();
  if (!rects || rects.length === 0) return false;
  const style = globalThis.getComputedStyle?.(el);
  return !style || (style.visibility !== 'hidden' && style.display !== 'none');
}

/** True for nodes inside the toolkit's own UI (never touched by readers/translator). */
export function isOwnUi(node) {
  const el = node?.nodeType === 1 ? node : node?.parentElement;
  return !!el?.closest?.('[data-vpt-ui]');
}

import { DEFAULT_THEME } from '../shared/constants.js';

let toastRoot = null;
const activeToasts = new Set();
let currentTheme = DEFAULT_THEME;

/** Apply a theme attribute to any toolkit root element. */
export function applyThemeAttr(el, theme) {
  if (!el || !theme) return;
  el.dataset.vptTheme = theme;
}

/** Sync the active theme to the document root (subtle page accent var) and active toast container. */
export function syncDocumentTheme(theme) {
  if (!theme) return;
  currentTheme = theme;
  const doc = globalThis.document;
  if (doc?.documentElement) doc.documentElement.dataset.vptTheme = theme;
  if (toastRoot && toastRoot.isConnected) toastRoot.dataset.vptTheme = theme;
}

/** Remove the document-level theme attribute on teardown. */
export function clearDocumentTheme() {
  for (const dismiss of activeToasts) dismiss();
  toastRoot?.remove();
  toastRoot = null;
  const doc = globalThis.document;
  if (doc?.documentElement) {
    delete doc.documentElement.dataset.vptTheme;
    doc.documentElement.classList.remove('vpt-tweak-compact', 'vpt-tweak-accent-bar');
    doc.documentElement.style.removeProperty('--vpt-accent-bar-color');
  }
}

/** Sync non-destructive UI tweak classes to document.documentElement. */
export function syncUiTweaks(uiTweaks, { accentColor = null } = {}) {
  const doc = globalThis.document;
  if (!doc?.documentElement) return;
  const compact = uiTweaks?.compactMode === true;
  const showAccentBar = uiTweaks?.accountAccentBar === true && !!accentColor;
  doc.documentElement.classList.toggle('vpt-tweak-compact', compact);
  doc.documentElement.classList.toggle('vpt-tweak-accent-bar', showAccentBar);
  if (showAccentBar) {
    doc.documentElement.style.setProperty('--vpt-accent-bar-color', accentColor);
  } else {
    doc.documentElement.style.removeProperty('--vpt-accent-bar-color');
  }
}

function ensureToastRoot() {
  const doc = globalThis.document;
  if (toastRoot && toastRoot.isConnected) {
    toastRoot.dataset.vptTheme = currentTheme;
    return toastRoot;
  }
  toastRoot = h('div', {
    id: 'vpt-toast-root',
    class: 'vpt-toast-root',
    'data-vpt-ui': '1',
    'data-vpt-theme': currentTheme,
    role: 'status',
    'aria-live': 'polite',
  });
  doc.documentElement.append(toastRoot);
  return toastRoot;
}

/**
 * Non-intrusive toast. actions: [{ label, onClick, primary? }]. Pauses its timer on hover.
 * @returns {{ dismiss(): void, el: HTMLElement }}
 */
export function showToast({ message, detail = '', actions = [], timeoutMs = 20_000, tone = 'info' }) {
  const root = ensureToastRoot();
  let timer = null;
  const dismiss = () => {
    activeToasts.delete(dismiss);
    if (timer) clearTimeout(timer);
    el.remove();
  };
  const buttons = actions.map((a) =>
    h(
      'button',
      {
        type: 'button',
        class: `vpt-btn ${a.primary ? 'vpt-btn-primary' : 'vpt-btn-ghost'}`,
        onClick: () => {
          try {
            a.onClick?.();
          } finally {
            if (a.keepOpen !== true) dismiss();
          }
        },
      },
      a.label,
    ),
  );
  const closeBtn = h('button', { type: 'button', class: 'vpt-toast-close', 'aria-label': 'Close', onClick: dismiss }, '×');
  const el = h(
    'div',
    { class: `vpt-toast vpt-toast-${tone}` },
    h('div', { class: 'vpt-toast-body' }, h('div', { class: 'vpt-toast-msg' }, message), detail ? h('div', { class: 'vpt-toast-detail' }, detail) : null),
    h('div', { class: 'vpt-toast-actions' }, ...buttons, closeBtn),
  );
  const arm = () => {
    if (timer) clearTimeout(timer);
    if (timeoutMs > 0 && activeToasts.has(dismiss)) timer = setTimeout(dismiss, timeoutMs);
  };
  el.addEventListener('mouseenter', () => timer && clearTimeout(timer));
  el.addEventListener('mouseleave', arm);
  activeToasts.add(dismiss);
  root.append(el);
  arm();
  return { dismiss, el };
}

export function debounce(fn, ms) {
  let timer = null;
  return (...args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

let snapGhostEl = null;

/** Render or update the translucent dashed cyan Magnetic Snap Ghost Drop Zone overlay. */
export function showSnapGhost(ghostRect, zone = '') {
  const doc = globalThis.document;
  if (!doc?.documentElement || !ghostRect) {
    hideSnapGhost();
    return;
  }
  if (!snapGhostEl || !snapGhostEl.isConnected) {
    snapGhostEl = h('div', {
      id: 'vpt-snap-ghost',
      class: 'vpt-snap-ghost',
      'data-vpt-ui': '1',
      'aria-hidden': 'true',
    });
    doc.documentElement.append(snapGhostEl);
  }
  snapGhostEl.dataset.zone = zone || '';
  snapGhostEl.style.left = `${Math.round(ghostRect.x)}px`;
  snapGhostEl.style.top = `${Math.round(ghostRect.y)}px`;
  snapGhostEl.style.width = `${Math.max(40, Math.round(ghostRect.width))}px`;
  snapGhostEl.style.height = `${Math.max(24, Math.round(ghostRect.height))}px`;
  snapGhostEl.style.display = 'block';
}

/** Hide and remove the Magnetic Snap Ghost Drop Zone overlay. */
export function hideSnapGhost() {
  if (snapGhostEl) {
    snapGhostEl.remove();
    snapGhostEl = null;
  }
}
