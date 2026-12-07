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
  let resizeObserver = null;
  let observedEls = new Set();
  let isApplying = false;
  let settleTimer = null;
  let lastViewportKey = '';
  const appliedAnchors = { copyMonitor: null };
  const appliedModes = { copyMonitor: null };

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
    const docEl = globalThis.document?.documentElement;
    if (docEl) nextSet.add(docEl);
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

    el.dataset.vptManaged = '1';
    el.style.left = `${placement.x}px`;
    el.style.right = 'auto';
    if (typeof placement.bottom === 'number') {
      el.style.top = 'auto';
      el.style.bottom = `${placement.bottom}px`;
    } else {
      el.style.top = `${placement.y}px`;
      el.style.bottom = 'auto';
    }

    if (typeof placement.maxWidth === 'number' && placement.maxWidth > 0) {
      el.style.maxWidth = `${placement.maxWidth}px`;
    } else if (!isExpanded) {
      el.style.maxWidth = '';
    }

    if (typeof placement.maxHeight === 'number' && placement.maxHeight > 0) {
      el.style.maxHeight = `${placement.maxHeight}px`;
    } else if (!isExpanded) {
      el.style.maxHeight = '';
    }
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
      applyPlacement(els.hud, layout.placements.hud, { isExpanded: hudMode === 'expanded' });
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
      // Skip Copy Monitor once its anchor is locked — chasing measured height is the tall/short shake.
      const S = layout.safeZones.chartSafeRect;
      for (const [key, el, isExp] of [
        ['hud', els.hud, hudMode === 'expanded'],
        ['copyMonitor', els.copyMonitor, cmMode === 'expanded'],
      ]) {
        if (key === 'copyMonitor' && keepCmAnchor) continue;
        const pl = layout.placements[key];
        if (!el || !pl || !isExp || pl.manual || el.classList?.contains?.('vpt-dragging')) continue;
        const r = el.getBoundingClientRect?.();
        if (r && r.bottom > S.bottom + 4) {
          const adjustedY = Math.round(Math.max(S.top, S.bottom - r.height));
          el.style.top = `${adjustedY}px`;
        }
        if (r && r.right > S.right + 4) {
          const adjustedX = Math.round(Math.max(S.left, S.right - r.width));
          el.style.left = `${adjustedX}px`;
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
    // Use a 16ms timer rather than rAF alone so background/throttled tabs still reflow immediately.
    rafId = setTimeout(() => {
      rafId = null;
      reflowNow();
    }, 16);
  }

  const onWindowResize = () => scheduleReflow();
  const onReflowEvent = () => scheduleReflow();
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
        clearTimeout(rafId);
        rafId = null;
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
