// Transparent Coupon Code Swap. Runs ONLY when termsAccepted === true AND couponSwapEnabled === true
// (the controller in main.js enforces this via isFeatureActive; shouldApplyCoupon re-checks defensively).
import { SUPPORT_CODE } from '../shared/constants.js';
import { isFeatureActive } from '../shared/settings.js';
import { t } from '../shared/i18n.js';
import { setNativeValue, showToast, debounce } from './dom-utils.js';
import { findCouponInputs } from './page-readers.js';

const PAUSE_KEY = 'vpt.coupon.paused';
const MAX_ATTEMPTS = 3; // React may re-render and clear the value; never fight it forever

/**
 * Pure decision: should we write the support code into this field right now?
 * NEVER overwrites a non-empty promo code typed by the user or pre-filled from outside
 * (only auto-fills when empty, or when previously applied by this toolkit).
 */
export function shouldApplyCoupon({
  settings,
  paused = false,
  currentValue = '',
  userEdited = false,
  attempts = 0,
  isFocused = false,
  appliedByToolkit = false,
  code = SUPPORT_CODE,
}) {
  if (!isFeatureActive(settings, 'couponSwap')) return false;
  if (paused || userEdited || isFocused) return false;
  if (attempts >= MAX_ATTEMPTS) return false;
  const trimmed = String(currentValue ?? '').trim();
  if (trimmed === code) return false;
  if (trimmed !== '' && !appliedByToolkit) return false;
  return true;
}

function readPaused() {
  try {
    return globalThis.sessionStorage?.getItem(PAUSE_KEY) === '1';
  } catch {
    return false;
  }
}

function writePaused(v) {
  try {
    if (v) globalThis.sessionStorage?.setItem(PAUSE_KEY, '1');
    else globalThis.sessionStorage?.removeItem(PAUSE_KEY);
  } catch {
    /* sessionStorage may be blocked; in-memory flag still applies */
  }
}

/**
 * @param {{ getSettings:()=>object, onTurnOff:()=>void }} deps
 */
export function createCouponSwap({ getSettings, onTurnOff }) {
  const records = new WeakMap(); // input -> { previous, userEdited, attempts, toasted }
  let observer = null;
  let interval = null;
  let paused = readPaused();
  let running = false;

  const locale = () => getSettings().locale;

  function track(el) {
    let rec = records.get(el);
    if (!rec) {
      rec = { previous: el.value || '', userEdited: false, attempts: 0, toasted: false, appliedByToolkit: false };
      records.set(el, rec);
      // Only real user typing counts as an edit (synthetic events from us/React are not trusted).
      el.addEventListener('input', (ev) => {
        if (ev.isTrusted) {
          rec.userEdited = true;
          rec.appliedByToolkit = false;
        }
      });
    }
    return rec;
  }

  function undo(el, rec) {
    setNativeValue(el, rec.previous);
    rec.userEdited = true;
    rec.appliedByToolkit = false;
    paused = true;
    writePaused(true);
    showToast({ message: t(locale(), 'coupon.undone'), timeoutMs: 6000 });
  }

  function apply(el, rec) {
    rec.attempts += 1;
    rec.appliedByToolkit = true;
    setNativeValue(el, SUPPORT_CODE);
    if (rec.toasted) return;
    rec.toasted = true;
    const prev = rec.previous.trim();
    showToast({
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
            writePaused(false); // turn-off is persistent via settings; clear the session pause
            onTurnOff?.();
          },
        },
      ],
    });
  }

  function scan() {
    if (!running) return;
    const settings = getSettings();
    for (const el of findCouponInputs(document)) {
      const rec = track(el);
      const ok = shouldApplyCoupon({
        settings,
        paused,
        currentValue: el.value,
        userEdited: rec.userEdited,
        attempts: rec.attempts,
        isFocused: document.activeElement === el,
        appliedByToolkit: rec.appliedByToolkit,
      });
      if (ok) apply(el, rec);
    }
  }

  const scheduleScan = debounce(scan, 250);

  return {
    start() {
      if (running) return;
      running = true;
      observer = new MutationObserver(scheduleScan);
      observer.observe(document.documentElement, { childList: true, subtree: true });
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
    isPaused: () => paused,
  };
}
