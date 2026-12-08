// Live DOM Layout & Collision Coordinator for Vest Pro Toolkit.
// Zero top-level DOM / chrome.* access (importable cleanly in Node).
// Uses ResizeObserver + window.resize + requestAnimationFrame to keep all active
// extension overlays non-overlapping, inside Vest's safe zones, and viewport-clamped.
import {
  detectVestSafeZones,
  computeResponsiveLayout,
  LAYOUT_REFLOW_EVENT,
  LAYOUT_COLLAPSE_ALL_EVENT,
  LAYOUT_RESET_EVENT,
} from '../shared/layout-manager.js';

function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  const style = globalThis.getComputedStyle?.(el);
  if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
  const r = el.getBoundingClientRect?.();
  return Boolean(r && r.width > 0 && r.height > 0);
}

/** Notify the active layout coordinator that a panel mounted, resized, or toggled state. */
export function requestLayoutReflow(reason = 'panel-update') {
  try {
    globalThis.window?.dispatchEvent?.(new CustomEvent(LAYOUT_REFLOW_EVENT, { detail: { reason } }));
  } catch {
    /* ignore */
  }
}

/**
 * Keep an already-applied panel anchor when the only difference is content-height noise.
 * Auto-docked Copy Monitor y is `safeBottom - measuredHeight`, so an open/close/drift
 * tick would otherwise move `top` and, via ResizeObserver, flip the panel tall/short.
 * Manual drags and real viewport/mode changes still apply.
 */
export function shouldKeepStablePanelAnchor(prev, next, { modeChanged = false, viewportChanged = false } = {}) {
  if (!prev || !next || modeChanged || viewportChanged) return false;
  if (Boolean(prev.manual) !== Boolean(next.manual)) return false;
  const xDelta = Math.abs((Number(prev.x) || 0) - (Number(next.x) || 0));
  const yDelta = Math.abs((Number(prev.y) || 0) - (Number(next.y) || 0));
  const maxWDelta = Math.abs((Number(prev.maxWidth) || 0) - (Number(next.maxWidth) || 0));
  const maxHDelta = Math.abs((Number(prev.maxHeight) || 0) - (Number(next.maxHeight) || 0));
  if (prev.manual || next.manual) {
    return xDelta <= 1 && yDelta <= 1 && maxWDelta <= 1 && maxHDelta <= 1;
  }
  // Ignore bottom-align y that tracks content height. Follow a real side swap.
  if (xDelta > 32 || maxWDelta > 16 || maxHDelta > 16) return false;
  return true;
}

/** Trigger 1-click Collapse All across all open toolkit panels. */
export function triggerCollapseAll() {
  try {
    globalThis.window?.dispatchEvent?.(new CustomEvent(LAYOUT_COLLAPSE_ALL_EVENT));
  } catch {
    /* ignore */
  }
}

/** Trigger 1-click Reset Layout across all toolkit panels. */
export function triggerResetLayout() {
  try {
    globalThis.window?.dispatchEvent?.(new CustomEvent(LAYOUT_RESET_EVENT));
  } catch {
    /* ignore */
  }
}

/**
 * Create the page-wide Layout & Collision Coordinator.
 * @param {{ getSettings?: () => object|null, onCollapseAll?: () => void, onResetLayout?: () => void }} deps
 */
export function createLayoutCoordinator({
  getSettings = () => null,
  onCollapseAll = () => {},
  onResetLayout = () => {},
} = {}) {
  let active = false;
  let rafId = null;
  let rafKind = null;
  let resizeObserver = null;
  let observedEls = new Set();
  let isApplying = false;
  let settleTimer = null;
  let lastViewportKey = '';
  const appliedAnchors = { hud: null, copyMonitor: null };
  const appliedModes = { hud: null, copyMonitor: null };
  const appliedStyleCache = new WeakMap();

  function queryElements() {
    const doc = globalThis.document;
    if (!doc) return {};
    return {
      hud: doc.getElementById('vpt-hud'),
      copyMonitor: doc.getElementById('vpt-copy-monitor'),
      redFolder: doc.querySelector('.vpt-rf-bar'),
      redFolderWarn: doc.querySelector('.vpt-rf-warn'),
      lockPill: doc.getElementById('vpt-lock-pill'),
      lockBanner: doc.getElementById('vpt-lock-banner'),
    };
  }

  function syncObservedElements(els) {
    if (!resizeObserver) return;
    const nextSet = new Set();
    // Only observe extension overlay elements (window 'resize' handles viewport changes;
    // observing documentElement triggers constant reflows from Vest/TradingView DOM updates).
    for (const el of Object.values(els)) {
      if (el && el.isConnected) nextSet.add(el);
    }
    for (const prev of observedEls) {
      if (!nextSet.has(prev)) {
        try {
          resizeObserver.unobserve(prev);
        } catch {
          /* ignore */
        }
      }
    }
    for (const next of nextSet) {
      if (!observedEls.has(next)) {
        try {
          resizeObserver.observe(next);
        } catch {
          /* ignore */
        }
      }
    }
    observedEls = nextSet;
  }

  function applyPlacement(el, placement, { isExpanded = false } = {}) {
    if (!el || !placement) return;
    if (el.classList?.contains?.('vpt-dragging')) return;

    const nextLeft = `${Math.round(placement.x)}px`;
    const nextRight = 'auto';
    const hasBottom = typeof placement.bottom === 'number';
    const nextTop = hasBottom ? 'auto' : `${Math.round(placement.y)}px`;
    const nextBottom = hasBottom ? `${Math.round(placement.bottom)}px` : 'auto';
    const nextMaxWidth =
      typeof placement.maxWidth === 'number' && placement.maxWidth > 0
        ? `${Math.round(placement.maxWidth)}px`
        : !isExpanded
          ? ''
          : null;
    const nextMaxHeight =
      typeof placement.maxHeight === 'number' && placement.maxHeight > 0
        ? `${Math.round(placement.maxHeight)}px`
        : !isExpanded
          ? ''
          : null;

    const prev = appliedStyleCache.get(el);
    if (
      prev &&
      el.dataset.vptManaged === '1' &&
      prev.left === nextLeft &&
      prev.right === nextRight &&
      prev.top === nextTop &&
      prev.bottom === nextBottom &&
      prev.maxWidth === nextMaxWidth &&
      prev.maxHeight === nextMaxHeight &&
      el.style.left === nextLeft &&
      el.style.top === nextTop &&
      el.style.bottom === nextBottom
    ) {
      return;
    }

    el.dataset.vptManaged = '1';
    el.style.left = nextLeft;
    el.style.right = nextRight;
    el.style.top = nextTop;
    el.style.bottom = nextBottom;

    if (nextMaxWidth !== null) {
      el.style.maxWidth = nextMaxWidth;
    }
    if (nextMaxHeight !== null) {
      el.style.maxHeight = nextMaxHeight;
    }

    appliedStyleCache.set(el, {
      left: nextLeft,
      right: nextRight,
      top: nextTop,
      bottom: nextBottom,
      maxWidth: nextMaxWidth,
      maxHeight: nextMaxHeight,
    });
  }

  function reflowNow() {
    if (!active || isApplying) return;
    const doc = globalThis.document;
    const win = globalThis.window;
    if (!doc || !win) return;

    const els = queryElements();
    syncObservedElements(els);

    const s = getSettings() || {};
    const safeZones = detectVestSafeZones(doc, win);

    const measure = (el) => {
      if (!isElementVisible(el)) return null;
      const ow = el.offsetWidth;
      const oh = el.offsetHeight;
      if (ow > 0 && oh > 0) return { width: ow, height: oh };
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height };
    };

    const hudSize = measure(els.hud);
    const cmSize = measure(els.copyMonitor);
    const rfSize = measure(els.redFolder);
    const rfWarnSize = measure(els.redFolderWarn);
    const lockPillSize = measure(els.lockPill);
    const lockBannerSize = measure(els.lockBanner);

    const hudMode = els.hud?.classList?.contains?.('vpt-collapsed') ? 'capsule' : 'expanded';
    const cmMode = els.copyMonitor?.classList?.contains?.('vpt-cm-mini') ? 'mini' : 'expanded';

    const panels = {
      hud: hudSize
        ? {
            visible: true,
            mode: hudMode,
            width: hudSize.width,
            height: hudSize.height,
            dock: els.hud?.dataset?.dock || s.hudDock || 'bottom-right',
            manualPos: s.hudPosition || null,
          }
        : { visible: false },
      copyMonitor: cmSize
        ? {
            visible: true,
            mode: cmMode,
            width: cmSize.width,
            height: cmSize.height,
            manualPos: s.copyMonitorPosition || null,
          }
        : { visible: false },
      redFolder: rfSize ? { visible: true, width: rfSize.width, height: rfSize.height } : { visible: false },
      redFolderWarn: rfWarnSize ? { visible: true, width: rfWarnSize.width, height: rfWarnSize.height } : { visible: false },
      lockPill: lockPillSize ? { visible: true, width: lockPillSize.width, height: lockPillSize.height } : { visible: false },
      lockBanner: lockBannerSize ? { visible: true, width: lockBannerSize.width, height: lockBannerSize.height } : { visible: false },
    };

    const layout = computeResponsiveLayout({
      viewportWidth: win.innerWidth || 1440,
      viewportHeight: win.innerHeight || 900,
      safeZones,
      panels,
    });

    const viewportKey = `${win.innerWidth || 0}x${win.innerHeight || 0}`;
    const viewportChanged = viewportKey !== lastViewportKey;
    lastViewportKey = viewportKey;

    const hudPlacement = layout.placements.hud || null;
    const hudHasAnchor = Boolean(
      els.hud?.style?.top || els.hud?.style?.bottom || els.hud?.style?.left,
    );
    const keepHudAnchor =
      hudHasAnchor &&
      shouldKeepStablePanelAnchor(appliedAnchors.hud, hudPlacement, {
        modeChanged: appliedModes.hud !== hudMode,
        viewportChanged,
      });

    const cmPlacement = layout.placements.copyMonitor || null;
    const cmHasAnchor = Boolean(
      els.copyMonitor?.style?.top || els.copyMonitor?.style?.bottom || els.copyMonitor?.style?.left,
    );
    const keepCmAnchor =
      cmHasAnchor &&
      shouldKeepStablePanelAnchor(appliedAnchors.copyMonitor, cmPlacement, {
        modeChanged: appliedModes.copyMonitor !== cmMode,
        viewportChanged,
      });

    isApplying = true;
    try {
      if (!keepHudAnchor) {
        applyPlacement(els.hud, hudPlacement, { isExpanded: hudMode === 'expanded' });
        appliedAnchors.hud = hudPlacement ? { ...hudPlacement } : null;
        appliedModes.hud = hudSize ? hudMode : null;
      }
      if (!keepCmAnchor) {
        applyPlacement(els.copyMonitor, cmPlacement, { isExpanded: cmMode === 'expanded' });
        appliedAnchors.copyMonitor = cmPlacement ? { ...cmPlacement } : null;
        appliedModes.copyMonitor = cmSize ? cmMode : null;
      }
      applyPlacement(els.redFolder, layout.placements.redFolder);
      applyPlacement(els.redFolderWarn, layout.placements.redFolderWarn);
      applyPlacement(els.lockPill, layout.placements.lockPill);
      applyPlacement(els.lockBanner, layout.placements.lockBanner);

      // Re-measure heights after maxWidth/maxHeight constraints settle so bottom-aligned
      // expanded panels stay flush inside chartSafeRect without ever dipping below safeBottom.
      // Skip once anchor is locked — chasing measured height is the tall/short shake.
      const S = layout.safeZones.chartSafeRect;
      for (const [key, el, isExp, keepAnchor] of [
        ['hud', els.hud, hudMode === 'expanded', keepHudAnchor],
        ['copyMonitor', els.copyMonitor, cmMode === 'expanded', keepCmAnchor],
      ]) {
        if (keepAnchor) continue;
        const pl = layout.placements[key];
        if (!el || !pl || !isExp || pl.manual || el.classList?.contains?.('vpt-dragging')) continue;
        const r = el.getBoundingClientRect?.();
        const cached = appliedStyleCache.get(el);
        if (r && r.bottom > S.bottom + 4) {
          const adjustedY = Math.round(Math.max(S.top, S.bottom - r.height));
          el.style.top = `${adjustedY}px`;
          el.style.bottom = 'auto';
          if (cached) {
            cached.top = `${adjustedY}px`;
            cached.bottom = 'auto';
          }
        }
        if (r && r.right > S.right + 4) {
          const adjustedX = Math.round(Math.max(S.left, S.right - r.width));
          el.style.left = `${adjustedX}px`;
          el.style.right = 'auto';
          if (cached) {
            cached.left = `${adjustedX}px`;
            cached.right = 'auto';
          }
        }
      }
    } finally {
      // Hold isApplying briefly across the current frame so ResizeObserver ignores our own style write
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        isApplying = false;
      }, 32);
    }
  }

  function scheduleReflow() {
    if (!active) return;
    if (rafId !== null) return;
    const useRaf =
      !globalThis.document?.hidden && typeof globalThis.requestAnimationFrame === 'function';
    if (useRaf) {
      rafKind = 'raf';
      rafId = globalThis.requestAnimationFrame(() => {
        rafId = null;
        rafKind = null;
        reflowNow();
      });
    } else {
      rafKind = 'timeout';
      rafId = setTimeout(() => {
        rafId = null;
        rafKind = null;
        reflowNow();
      }, 16);
    }
  }

  const onWindowResize = () => scheduleReflow();
  const onReflowEvent = (e) => {
    const reason = e?.detail?.reason;
    if (reason === 'hud-expand' || reason === 'hud-collapse') {
      reflowNow();
      return;
    }
    scheduleReflow();
  };
  const onCollapseEvent = () => {
    try {
      onCollapseAll();
    } finally {
      scheduleReflow();
    }
  };
  const onResetEvent = () => {
    try {
      onResetLayout();
    } finally {
      scheduleReflow();
    }
  };

  return {
    start() {
      if (active) {
        scheduleReflow();
        return;
      }
      active = true;
      if (typeof globalThis.ResizeObserver === 'function') {
        resizeObserver = new globalThis.ResizeObserver(() => {
          if (!isApplying) scheduleReflow();
        });
      }
      globalThis.window?.addEventListener?.('resize', onWindowResize);
      globalThis.window?.addEventListener?.(LAYOUT_REFLOW_EVENT, onReflowEvent);
      globalThis.window?.addEventListener?.(LAYOUT_COLLAPSE_ALL_EVENT, onCollapseEvent);
      globalThis.window?.addEventListener?.(LAYOUT_RESET_EVENT, onResetEvent);
      reflowNow();
      scheduleReflow();
    },
    reflow: scheduleReflow,
    reflowNow,
    stop() {
      active = false;
      if (rafId !== null) {
        if (rafKind === 'raf' && typeof globalThis.cancelAnimationFrame === 'function') {
          globalThis.cancelAnimationFrame(rafId);
        } else {
          clearTimeout(rafId);
        }
        rafId = null;
        rafKind = null;
      }
      if (settleTimer) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
      isApplying = false;
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      observedEls.clear();
      globalThis.window?.removeEventListener?.('resize', onWindowResize);
      globalThis.window?.removeEventListener?.(LAYOUT_REFLOW_EVENT, onReflowEvent);
      globalThis.window?.removeEventListener?.(LAYOUT_COLLAPSE_ALL_EVENT, onCollapseEvent);
      globalThis.window?.removeEventListener?.(LAYOUT_RESET_EVENT, onResetEvent);
    },
  };
}
