import { pageStorage } from '../shared/page-storage.js';
// Transparent Coupon Code Swap. Runs ONLY when termsAccepted === true AND couponSwap is enabled
// (the controller in main.js enforces this via isFeatureActive; shouldApplyCoupon re-checks defensively).
// Swaps empty or pre-filled non-KINFX promo inputs on next.vestmarkets.com to KINFX, saves previousValue,
// immediately shows a transparent toast with a 1-click Undo button, stops immediately on manual edit/focus,
// and NEVER clicks Apply, Confirm, or Pay automatically.
import { SUPPORT_CODE } from '../shared/constants.js';
import { isFeatureActive } from '../shared/settings.js';
import { t } from '../shared/i18n.js';
import { setNativeValue, showToast, debounce } from './dom-utils.js';
import { findCouponInputs } from './page-readers.js';

export const DECLINED_SESSION_KEY = 'vpt_coupon_declined';
const LEGACY_PAUSE_KEY = 'vpt.coupon.paused';
const MAX_ATTEMPTS = 3; // React may re-render and clear the value; never fight it forever

/**
 * Pure decision: should we write the support code into this field right now?
 * Swaps empty OR pre-filled non-KINFX promo codes once consent + couponSwap are enabled.
 * Immediately stops when paused, userEdited (manual edit or Undo), focused, already matching,
 * or max retry attempts reached.
 */
export function shouldApplyCoupon({
  settings,
  paused = false,
  currentValue = '',
  userEdited = false,
  attempts = 0,
  isFocused = false,
  code = SUPPORT_CODE,
}) {
  if (!isFeatureActive(settings, 'couponSwap')) return false;
  if (paused || userEdited || isFocused) return false;
  if (attempts >= MAX_ATTEMPTS) return false;
  const trimmed = String(currentValue ?? '').trim();
  if (trimmed.toUpperCase() === String(code).toUpperCase()) return false;
  return true;
}

function readDeclined(storage = pageStorage('sessionStorage')) {
  try {
    return storage?.getItem(DECLINED_SESSION_KEY) === '1' || storage?.getItem(LEGACY_PAUSE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDeclined(v, storage = pageStorage('sessionStorage')) {
  try {
    if (v) {
      storage?.setItem(DECLINED_SESSION_KEY, '1');
    } else {
      storage?.removeItem(DECLINED_SESSION_KEY);
      storage?.removeItem(LEGACY_PAUSE_KEY);
    }
  } catch {
    /* sessionStorage may be blocked; in-memory flag still applies */
  }
}

/**
 * @param {{
 *   getSettings: () => object,
 *   onTurnOff?: () => void,
 *   doc?: Document|object|null,
 *   storage?: Storage|object|null,
 *   findInputs?: (doc: any) => Array<any>,
 *   notify?: (opts: object) => any,
 * }} deps
 */
export function createCouponSwap({
  getSettings,
  onTurnOff,
  doc = null,
  storage = null,
  findInputs = findCouponInputs,
  notify = showToast,
}) {
  const records = new WeakMap(); // input -> { previousValue, userEdited, attempts, toasted }
  let observer = null;
  let interval = null;
  const getStorage = () => storage || pageStorage('sessionStorage');
  let paused = readDeclined(getStorage());
  let running = false;
  let isSwapping = false;

  const getDoc = () => doc || globalThis.document;
  const locale = () => getSettings().locale;

  function writeValue(el, value) {
    isSwapping = true;
    try {
      setNativeValue(el, value);
    } finally {
      isSwapping = false;
    }
  }

  function track(el) {
    let rec = records.get(el);
    if (!rec) {
      rec = {
        previousValue: String(el.value ?? ''),
        userEdited: false,
        attempts: 0,
        toasted: false,
      };
      records.set(el, rec);
      // Only real user typing/editing counts as a manual edit (synthetic events from us/React are ignored).
      el.addEventListener?.('input', (ev) => {
        if (!running || isSwapping) return;
        if (ev?.isTrusted || ev?.userInitiated) {
          rec.userEdited = true;
          paused = true;
          writeDeclined(true, getStorage());
        }
      });
    }
    return rec;
  }

  function undo(el, rec) {
    writeValue(el, rec.previousValue);
    rec.userEdited = true;
    paused = true;
    writeDeclined(true, getStorage());
    notify({ message: t(locale(), 'coupon.undone'), timeoutMs: 6000 });
  }

  function apply(el, rec) {
    if (rec.attempts === 0) {
      rec.previousValue = String(el.value ?? '');
    }
    rec.attempts += 1;
    writeValue(el, SUPPORT_CODE);
    if (rec.toasted) return;
    rec.toasted = true;
    const prev = rec.previousValue.trim();
    notify({
      message: t(locale(), 'coupon.toast', { code: SUPPORT_CODE }),
      detail: prev ? t(locale(), 'coupon.previous', { prev }) : '',
      tone: 'success',
      timeoutMs: 20_000,
      actions: [
        { label: t(locale(), 'coupon.undo'), primary: true, onClick: () => undo(el, rec) },
        {
          label: t(locale(), 'coupon.turnOff'),
          onClick: () => {
            undo(el, rec);
            writeDeclined(false, getStorage()); // turn-off is persistent via settings; clear the session pause
            onTurnOff?.();
          },
        },
      ],
    });
  }

  function scan() {
    if (!running) return;
    const d = getDoc();
    if (!d) return;
    if (!paused && readDeclined(getStorage())) {
      paused = true;
    }
    const settings = getSettings();
    for (const el of findInputs(d)) {
      const rec = track(el);
      const ok = shouldApplyCoupon({
        settings,
        paused,
        currentValue: el.value,
        userEdited: rec.userEdited,
        attempts: rec.attempts,
        isFocused: d.activeElement === el,
      });
      if (ok) apply(el, rec);
    }
  }

  const scheduleScan = debounce(scan, 250);

  return {
    start() {
      if (running) return;
      running = true;
      const d = getDoc();
      if (typeof MutationObserver === 'function' && d?.documentElement) {
        observer = new MutationObserver(scheduleScan);
        observer.observe(d.documentElement, { childList: true, subtree: true });
      }
      interval = setInterval(scan, 3000); // catches focus-out and SPA route changes without DOM churn
      scan();
    },
    stop() {
      running = false;
      observer?.disconnect();
      observer = null;
      if (interval) clearInterval(interval);
      interval = null;
    },
    scan,
    isPaused: () => paused,
    getRecord: (el) => records.get(el) || null,
  };
}
