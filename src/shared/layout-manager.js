// Pure Viewport-Aware Layout & Collision Manager for Vest Pro Toolkit.
// Zero top-level DOM / chrome.* access (100% unit-testable in Node).
// Detects Vest's live trading landmarks (Header, Ticker, Left TV Toolbar, Right Order Ticket,
// Bottom Positions Panel) and resolves non-overlapping, viewport-clamped placements across
// 1280x720, 1440x900, 1920x1080, 2560x1440, and arbitrary resized windows.

import { ZERO_OBSTRUCTION_LAYOUT } from './constants.js';

export const LAYOUT_REFLOW_EVENT = 'vpt:layout-reflow';
export const LAYOUT_COLLAPSE_ALL_EVENT = 'vpt:collapse-all';
export const LAYOUT_RESET_EVENT = 'vpt:reset-layout';

export const DEFAULT_MARGIN = 12;
export const PANEL_GAP = 12;
export const PILL_GAP = 8;
export const HEADER_DESKTOP_MIN_W = 1100;
export const HUD_DEFAULT_W = 348;
export const HUD_MIN_W = 300;
export const CM_DEFAULT_W = 680;
export const CM_MIN_W = 420;
export const SIDE_BY_SIDE_MIN_W = HUD_MIN_W + PANEL_GAP + CM_MIN_W; // 732px
export const CM_AUTO_MAX_H_CAP = 368;
export const HUD_AUTO_MAX_H_CAP = 404;

function toFinite(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  if (max < min) return min;
  return Math.min(max, Math.max(min, v));
}

/** Compute intersection area (px^2) between two `{ x, y, width, height }` rectangles. */
export function computeRectOverlapArea(a, b, gap = 0) {
  if (!a || !b) return 0;
  const ax1 = toFinite(a.x, 0) - gap;
  const ay1 = toFinite(a.y, 0) - gap;
  const ax2 = ax1 + Math.max(0, toFinite(a.width, 0)) + gap * 2;
  const ay2 = ay1 + Math.max(0, toFinite(a.height, 0)) + gap * 2;
  const bx1 = toFinite(b.x, 0);
  const by1 = toFinite(b.y, 0);
  const bx2 = bx1 + Math.max(0, toFinite(b.width, 0));
  const by2 = by1 + Math.max(0, toFinite(b.height, 0));
  const ox = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1));
  const oy = Math.max(0, Math.min(ay2, by2) - Math.max(ay1, by1));
  return ox * oy;
}

/** Return true if two `{ x, y, width, height }` rectangles overlap (optionally with a minimum gap). */
export function rectsOverlap(a, b, gap = 0) {
  return computeRectOverlapArea(a, b, gap) > 0;
}

/** Clamp a rectangle strictly within `[margin, viewport - margin]`. */
export function clampRectToViewport(rect, { viewportWidth = 1440, viewportHeight = 900, margin = DEFAULT_MARGIN, minTop = 4 } = {}) {
  const vw = Math.max(320, toFinite(viewportWidth, 1440));
  const vh = Math.max(320, toFinite(viewportHeight, 900));
  const m = Math.max(0, toFinite(margin, DEFAULT_MARGIN));
  const w = Math.min(Math.max(40, toFinite(rect?.width, 160)), Math.max(40, vw - m * 2));
  const h = Math.min(Math.max(24, toFinite(rect?.height, 32)), Math.max(24, vh - m - minTop));
  const maxX = Math.max(m, vw - w - m);
  const maxY = Math.max(minTop, vh - h - m);
  return {
    x: Math.round(clamp(toFinite(rect?.x, m), m, maxX)),
    y: Math.round(clamp(toFinite(rect?.y, minTop), minTop, maxY)),
    width: Math.round(w),
    height: Math.round(h),
  };
}

/**
 * Default collapsed Settings/HUD placement: a slim left-edge tab.
 * Prefers `bottom: 120`, and never sits above `50% + 90px`, so it cannot cover
 * Vest's mid-left Feedback tab. Copy Monitor is not placed here.
 */
export function getDefaultCapsuleLayout(viewportWidth = 1440, viewportHeight = 900, size = {}) {
  const vw = Math.max(320, toFinite(viewportWidth, 1440));
  const vh = Math.max(320, toFinite(viewportHeight, 900));
  const spec =
    vw >= ZERO_OBSTRUCTION_LAYOUT.desktopMinWidth
      ? ZERO_OBSTRUCTION_LAYOUT.capsule.desktop
      : ZERO_OBSTRUCTION_LAYOUT.capsule.narrow;
  const width = Math.min(48, Math.max(28, toFinite(size.width, spec.width)));
  const height = Math.min(Math.max(72, vh - 16), Math.max(72, toFinite(size.height, spec.height)));
  const bottomGap = toFinite(spec.bottom, 120);
  const feedbackClearTop = Math.round(vh / 2 + 90);
  const preferredTop = Math.round(vh - bottomGap - height);
  const maxTop = Math.max(8, vh - height - 8);
  const y = Math.round(clamp(Math.max(preferredTop, feedbackClearTop), 8, maxTop));
  return {
    x: toFinite(spec.left, 0),
    y,
    width,
    height,
    bottom: Math.round(vh - y - height),
    edge: 'left',
    maxWidth: width,
  };
}

/**
 * Inspect live Vest DOM landmarks non-destructively to derive safe non-blocking zones.
 * Safe to call in Node/headless environments (falls back to standard Vest desktop proportions).
 */
export function detectVestSafeZones(doc = globalThis.document, win = globalThis.window) {
  const vw = Math.max(320, toFinite(win?.innerWidth, 1440));
  const vh = Math.max(320, toFinite(win?.innerHeight, 900));

  let headerRect = {
    left: 0,
    top: 0,
    width: vw,
    height: 50,
    right: vw,
    bottom: 50,
    navRight: Math.round(Math.min(460, vw * 0.34)),
    accountLeft: Math.round(Math.max(520, vw - 310)),
  };
  let tickerBottom = 102;
  let leftToolbarRight = 52;
  let rightTicketLeft = vw >= 1024 ? vw - 320 : vw;
  let bottomPanelTop = vh >= 600 ? vh - 220 : vh - 44;

  if (doc && typeof doc.querySelector === 'function') {
    try {
      // 1. Top Header + Nav links + Right Account/Deposit buttons
      const hdrEl = doc.querySelector('header, nav[role="banner"], [data-testid="header"]');
      if (hdrEl && typeof hdrEl.getBoundingClientRect === 'function') {
        const r = hdrEl.getBoundingClientRect();
        if (r && r.width > 300 && r.height >= 28 && r.height <= 80 && r.top <= 16) {
          let navRight = null;
          let accountLeft = null;
          const leftItems = hdrEl.querySelectorAll?.('a, nav') || [];
          for (const el of leftItems) {
            if (el.closest?.('[data-vpt-ui]')) continue;
            const lr = el.getBoundingClientRect?.();
            if (lr && lr.width > 0 && lr.right < vw * 0.58) {
              navRight = navRight === null ? lr.right : Math.max(navRight, lr.right);
            }
          }
          const rightItems = hdrEl.querySelectorAll?.('button') || [];
          for (const el of rightItems) {
            if (el.closest?.('[data-vpt-ui]')) continue;
            const br = el.getBoundingClientRect?.();
            if (br && br.width > 0 && br.left > vw * 0.55) {
              accountLeft = accountLeft === null ? br.left : Math.min(accountLeft, br.left);
            }
          }
          headerRect = {
            left: Math.round(r.left),
            top: Math.round(r.top),
            width: Math.round(r.width),
            height: Math.round(r.height),
            right: Math.round(r.right),
            bottom: Math.round(r.bottom),
            navRight: navRight !== null ? Math.round(navRight + 14) : headerRect.navRight,
            accountLeft: accountLeft !== null ? Math.round(accountLeft - 14) : headerRect.accountLeft,
          };
          tickerBottom = Math.max(tickerBottom, headerRect.bottom + 48);
        }
      }

      // 2. TradingView Chart iframe gives exact chart safe bounds when present
      const tvIframe = doc.querySelector('iframe[id^="tradingview_"]');
      if (tvIframe && typeof tvIframe.getBoundingClientRect === 'function') {
        const tr = tvIframe.getBoundingClientRect();
        if (tr && tr.width > 200 && tr.height > 140) {
          if (tr.left >= 0 && tr.left <= 120) leftToolbarRight = Math.round(tr.left);
          if (tr.top >= headerRect.bottom && tr.top <= 160) tickerBottom = Math.round(tr.top);
          if (tr.right > 300 && tr.right < vw - 120) rightTicketLeft = Math.round(tr.right);
          if (tr.bottom > 240 && tr.bottom < vh - 80) bottomPanelTop = Math.round(tr.bottom);
        }
      }

      // 3. Explicit Right Order Ticket fallback
      const ticketEl = doc.querySelector('aside[data-testid="order-ticket"], [data-testid="order-form"]');
      if (ticketEl && typeof ticketEl.getBoundingClientRect === 'function') {
        const kr = ticketEl.getBoundingClientRect();
        if (kr && kr.width >= 200 && kr.left > vw * 0.5) {
          rightTicketLeft = Math.min(rightTicketLeft, Math.round(kr.left));
        }
      }

      // 4. Explicit Bottom Positions/Orders panel fallback
      const posEl = doc.querySelector('section[data-testid="positions-panel"], [data-testid="positions-table"]');
      if (posEl && typeof posEl.getBoundingClientRect === 'function') {
        const pr = posEl.getBoundingClientRect();
        if (pr && pr.height >= 100 && pr.top > vh * 0.45 && pr.bottom >= vh - 20) {
          bottomPanelTop = Math.min(bottomPanelTop, Math.round(pr.top));
        }
      }

      // 5. Explicit Left TV drawing toolbar fallback
      const tvBar = doc.querySelector('[data-testid="tv-toolbar"]');
      if (tvBar && typeof tvBar.getBoundingClientRect === 'function') {
        const br = tvBar.getBoundingClientRect();
        if (br && br.width >= 24 && br.width <= 90 && br.left <= 10) {
          leftToolbarRight = Math.max(leftToolbarRight, Math.round(br.right));
        }
      }
    } catch {
      /* ignore DOM read errors */
    }
  }

  // Derive chartSafeRect: strictly clear of Header, Ticker, Left TV Toolbar, Right Order Ticket, Bottom Positions Panel
  const safeLeft = Math.round(clamp(leftToolbarRight + 8, DEFAULT_MARGIN, Math.max(DEFAULT_MARGIN, vw - 280)));
  const safeTop = Math.round(clamp(tickerBottom + 8, headerRect.bottom + 8, Math.max(headerRect.bottom + 8, vh - 200)));
  const safeRight = Math.round(clamp(rightTicketLeft - 8, safeLeft + 260, vw - DEFAULT_MARGIN));
  const safeBottom = Math.round(clamp(bottomPanelTop - 8, safeTop + 180, vh - 48));

  return {
    viewportWidth: vw,
    viewportHeight: vh,
    headerRect,
    tickerBottom,
    leftToolbarRight,
    rightTicketLeft,
    bottomPanelTop,
    chartSafeRect: {
      left: safeLeft,
      top: safeTop,
      right: safeRight,
      bottom: safeBottom,
      width: Math.max(240, safeRight - safeLeft),
      height: Math.max(160, safeBottom - safeTop),
    },
  };
}

/**
 * Pure responsive layout & collision solver for all Vest Pro Toolkit overlays.
 * Guarantees:
 * - Collapsed HUD edge tab stays flush on the left viewport edge and does not overlap Copy Monitor mini
 * - Zero overlap between expanded panels (`hud` expanded + `copyMonitor` expanded)
 * - Zero overlap on bottom status pill rail (`redFolder` + `lockPill` + `redFolderWarn`)
 * - Zero obstruction of Vest's Header controls, Right Order Ticket, Left TV Toolbar, or Bottom Positions Panel
 * - Strict viewport clamping on every resize, with `maxHeight` caps for internal scrolling on 1280x720
 */
export function computeResponsiveLayout({
  viewportWidth = 1440,
  viewportHeight = 900,
  safeZones = null,
  panels = {},
} = {}) {
  const vw = Math.max(320, toFinite(viewportWidth, 1440));
  const vh = Math.max(320, toFinite(viewportHeight, 900));
  const zones =
    safeZones ||
    detectVestSafeZones(null, {
      innerWidth: vw,
      innerHeight: vh,
    });
  const S = zones.chartSafeRect;
  const placements = {};
  let collisionsResolved = 0;

  const hud = panels.hud?.visible ? panels.hud : null;
  const cm = panels.copyMonitor?.visible ? panels.copyMonitor : null;
  const rf = panels.redFolder?.visible ? panels.redFolder : null;
  const rfWarn = panels.redFolderWarn?.visible ? panels.redFolderWarn : null;
  const lockPill = panels.lockPill?.visible ? panels.lockPill : null;
  const lockBanner = panels.lockBanner?.visible ? panels.lockBanner : null;

  // ------------------------------------------------------------------
  // 1. Collapsed HUD edge tab (left viewport edge, below Feedback) +
  //    header Copy Monitor mini (unchanged header pill — never paired with the tab)
  // ------------------------------------------------------------------
  const hudIsCapsule = hud && hud.mode === 'capsule';
  const cmIsMini = cm && cm.mode === 'mini';
  const hudCapsuleAuto = hudIsCapsule && !hud.manualPos;
  const cmMiniAuto = cmIsMini && !cm.manualPos;

  if (hudIsCapsule && hud.manualPos) {
    const c = clampRectToViewport(
      { x: hud.manualPos.x, y: hud.manualPos.y, width: hud.width || 36, height: hud.height || 148 },
      { viewportWidth: vw, viewportHeight: vh, margin: 0, minTop: 4 },
    );
    placements.hud = { x: c.x, y: c.y, manual: true, maxWidth: Math.min(48, c.width) };
  }
  if (cmIsMini && cm.manualPos) {
    const c = clampRectToViewport(
      { x: cm.manualPos.x, y: cm.manualPos.y, width: cm.width || 240, height: cm.height || 34 },
      { viewportWidth: vw, viewportHeight: vh, margin: 8, minTop: 4 },
    );
    placements.copyMonitor = { x: c.x, y: c.y, manual: true };
  }

  if (hudCapsuleAuto) {
    const edge = getDefaultCapsuleLayout(vw, vh, { width: hud.width, height: hud.height });
    placements.hud = { x: edge.x, y: edge.y, maxWidth: edge.maxWidth, edge: edge.edge };
  }

  if (cmMiniAuto) {
    if (vw >= HEADER_DESKTOP_MIN_W) {
      const spanLeft = Math.max(DEFAULT_MARGIN, toFinite(zones.headerRect?.navRight, 440));
      const spanRight = Math.min(vw - DEFAULT_MARGIN, toFinite(zones.headerRect?.accountLeft, vw - 310));
      const spanW = Math.max(140, spanRight - spanLeft);
      const hdrTop = toFinite(zones.headerRect?.top, 0);
      const hdrH = toFinite(zones.headerRect?.height, 50);
      const centerY = (h) => Math.round(Math.max(4, hdrTop + Math.max(0, (hdrH - h) / 2)));
      const cmW = Math.min(Math.max(140, toFinite(cm.width, 250)), spanW);
      const cmH = toFinite(cm.height, 34);
      const x = Math.round(clamp(spanLeft + (spanW - cmW) / 2, spanLeft, Math.max(spanLeft, spanRight - cmW)));
      placements.copyMonitor = { x, y: centerY(cmH), maxWidth: Math.round(spanW) };
    } else {
      const cmW = Math.min(Math.max(140, toFinite(cm.width, 240)), vw - 24);
      const cmH = toFinite(cm.height, 34);
      placements.copyMonitor = { x: Math.round(vw - cmW - 12), y: Math.round(vh - 12 - cmH), maxWidth: Math.round(vw - 24) };
    }
  }

  // ------------------------------------------------------------------
  // 2. Bottom Status Pill Rail (`redFolder` + `lockPill` + `redFolderWarn`)
  //    Single non-overlapping horizontal rail at the very bottom-left,
  //    strictly left of the Right Order Ticket so zero buttons are blocked.
  // ------------------------------------------------------------------
  const railItems = [];
  if (rf) railItems.push({ id: 'redFolder', w: Math.min(Math.max(120, toFinite(rf.width, 260)), 300), h: Math.max(26, toFinite(rf.height, 30)) });
  if (lockPill) railItems.push({ id: 'lockPill', w: Math.min(Math.max(96, toFinite(lockPill.width, 155)), 240), h: Math.max(26, toFinite(lockPill.height, 28)) });
  if (rfWarn) railItems.push({ id: 'redFolderWarn', w: Math.min(Math.max(140, toFinite(rfWarn.width, 260)), 300), h: Math.max(26, Math.min(34, toFinite(rfWarn.height, 30))) });

  if (railItems.length > 0) {
    const railLeft = 16;
    const railRight = Math.max(railLeft + 200, Math.min(vw - 12, zones.rightTicketLeft - 12));
    let cursorX = railLeft;
    let rowBottom = vh - 8;

    for (const item of railItems) {
      let itemW = item.w;
      let maxW = item.id === 'redFolder' ? 300 : item.id === 'redFolderWarn' ? 300 : 240;

      if (cursorX + itemW > railRight) {
        const remaining = railRight - cursorX;
        if (remaining >= 150) {
          itemW = remaining;
          maxW = Math.round(remaining);
          collisionsResolved += 1;
        } else {
          // Wrap cleanly onto a second row directly above without overlapping
          cursorX = railLeft;
          rowBottom -= 36;
          maxW = Math.min(maxW, Math.round(railRight - railLeft));
          itemW = Math.min(itemW, maxW);
          collisionsResolved += 1;
        }
      }

      const y = Math.round(Math.max(4, rowBottom - item.h));
      const bottom = Math.round(Math.max(8, vh - rowBottom));
      placements[item.id] = {
        x: Math.round(cursorX),
        y,
        bottom,
        maxWidth: Math.round(maxW),
      };
      cursorX += itemW + PILL_GAP;
    }
  }

  // Account Lock Mismatch Banner -> top-right inside chartSafeRect (never covers right Order Ticket)
  if (lockBanner) {
    const bw = Math.min(Math.max(220, toFinite(lockBanner.width, 312)), S.width);
    const bh = Math.max(64, toFinite(lockBanner.height, 100));
    placements.lockBanner = {
      x: Math.round(clamp(S.right - bw, S.left, vw - bw - DEFAULT_MARGIN)),
      y: Math.round(S.top),
      maxWidth: Math.round(Math.min(312, S.width)),
    };
  }

  // ------------------------------------------------------------------
  // 3. Expanded Floating Panels (`hud` expanded, `copyMonitor` expanded)
  //    Strictly docked inside `chartSafeRect` so they NEVER cover:
  //    - Header / Account switcher
  //    - Right Order Ticket (Buy/Sell/Long/Short/Submit)
  //    - Bottom Positions / Orders tabs & Close/Cancel buttons
  //    - Left TradingView drawing toolbar
  // ------------------------------------------------------------------
  const hudExpanded = hud && hud.mode === 'expanded';
  const cmExpanded = cm && cm.mode === 'expanded';
  const hudExpAuto = hudExpanded && !hud.manualPos;
  const cmExpAuto = cmExpanded && !cm.manualPos;

  const safeMaxH = Math.max(180, Math.round(S.height));
  // Keep auto-docked expanded panels compact vertically so upper/lower chart candles remain visible.
  // Caps depend strictly on viewport safe-zone height (never content rows), preventing vertical jitter.
  const cmAutoMaxH = Math.min(safeMaxH, Math.max(300, Math.min(CM_AUTO_MAX_H_CAP, Math.round(S.height * 0.8))));
  const hudAutoMaxH = Math.min(safeMaxH, Math.max(300, Math.min(HUD_AUTO_MAX_H_CAP, Math.round(S.height * 0.86))));
  let manualRect = null;

  if (hudExpanded && hud.manualPos) {
    const maxH = Math.max(200, vh - 24);
    const w = Math.min(toFinite(hud.width, HUD_DEFAULT_W), vw - 24);
    const h = Math.min(toFinite(hud.height, 420), maxH);
    const c = clampRectToViewport(
      { x: hud.manualPos.x, y: hud.manualPos.y, width: w, height: h },
      { viewportWidth: vw, viewportHeight: vh, margin: 10, minTop: 8 },
    );
    placements.hud = { x: c.x, y: c.y, maxWidth: Math.round(vw - 24), maxHeight: Math.round(vh - c.y - 10), manual: true };
    manualRect = { x: c.x, y: c.y, width: c.width, height: c.height };
  }

  if (cmExpanded && cm.manualPos) {
    const maxH = Math.max(180, vh - 24);
    const w = Math.min(toFinite(cm.width, CM_DEFAULT_W), vw - 24);
    const h = Math.min(toFinite(cm.height, 320), maxH);
    const c = clampRectToViewport(
      { x: cm.manualPos.x, y: cm.manualPos.y, width: w, height: h },
      { viewportWidth: vw, viewportHeight: vh, margin: 8, minTop: 8 },
    );
    placements.copyMonitor = { x: c.x, y: c.y, maxWidth: Math.round(vw - 24), maxHeight: Math.round(vh - c.y - 8), manual: true };
    manualRect = { x: c.x, y: c.y, width: c.width, height: c.height };
  }

  if (hudExpAuto && cmExpAuto) {
    // Both expanded simultaneously -> intelligent side-by-side (or stacked on ultra-narrow screens)
    if (S.width >= SIDE_BY_SIDE_MIN_W) {
      const hudMaxW = Math.round(Math.min(HUD_DEFAULT_W, Math.max(HUD_MIN_W, S.width - CM_MIN_W - PANEL_GAP)));
      const availableCmW = Math.max(CM_MIN_W, S.width - hudMaxW - PANEL_GAP);
      const cmMaxW = Math.round(Math.min(CM_DEFAULT_W, availableCmW, Math.max(CM_MIN_W, Math.round(S.width * 0.59))));
      const cmW = Math.min(toFinite(cm.width, cmMaxW), cmMaxW);
      const hudW = Math.min(toFinite(hud.width, hudMaxW), hudMaxW);
      const cmH = Math.min(toFinite(cm.height, 320), cmAutoMaxH);
      const hudH = Math.min(toFinite(hud.height, 380), hudAutoMaxH);

      const cmX = Math.round(S.left);
      const cmY = Math.round(Math.max(S.top, S.bottom - cmH));
      const hudX = Math.round(Math.max(cmX + cmW + PANEL_GAP, S.right - hudW));
      // Top-anchor expanded HUD at S.top so opening/switching tabs never jumps vertically.
      const hudY = Math.round(S.top);

      placements.copyMonitor = {
        x: cmX,
        y: cmY,
        maxWidth: cmMaxW,
        maxHeight: cmAutoMaxH,
        stacked: false,
      };
      placements.hud = {
        x: hudX,
        y: hudY,
        maxWidth: hudMaxW,
        maxHeight: hudAutoMaxH,
        stacked: false,
      };
      collisionsResolved += 1;
    } else {
      // Ultra-narrow viewport: stack vertically inside chartSafeRect so zero overlap occurs
      const halfH = Math.max(140, Math.floor((S.height - PANEL_GAP) / 2));
      const cmMaxW = Math.round(Math.min(CM_DEFAULT_W, S.width));
      const hudMaxW = Math.round(Math.min(HUD_DEFAULT_W, S.width));
      placements.hud = {
        x: Math.round(S.right - Math.min(toFinite(hud.width, hudMaxW), hudMaxW)),
        y: Math.round(S.top),
        maxWidth: hudMaxW,
        maxHeight: halfH,
        stacked: true,
      };
      placements.copyMonitor = {
        x: Math.round(S.left),
        y: Math.round(S.top + halfH + PANEL_GAP),
        maxWidth: cmMaxW,
        maxHeight: halfH,
        stacked: true,
      };
      collisionsResolved += 1;
    }
  } else if (hudExpAuto) {
    const hudMaxW = Math.round(Math.min(HUD_DEFAULT_W, S.width));
    const hudW = Math.min(toFinite(hud.width, hudMaxW), hudMaxW);
    const hudH = Math.min(toFinite(hud.height, 380), hudAutoMaxH);
    const dock = hud.dock || 'bottom-right';
    let x = dock.endsWith('left') ? Math.round(S.left) : Math.round(S.right - hudW);
    // Top-anchor expanded HUD at S.top so its titlebar stays rock-solid across all tabs.
    let y = Math.round(S.top);

    // Avoid overlapping a manually dragged Copy Monitor if possible
    if (manualRect && rectsOverlap({ x, y, width: hudW, height: hudH }, manualRect, PANEL_GAP)) {
      const altX = dock.endsWith('left') ? Math.round(S.right - hudW) : Math.round(S.left);
      if (!rectsOverlap({ x: altX, y, width: hudW, height: hudH }, manualRect, PANEL_GAP)) {
        x = altX;
        collisionsResolved += 1;
      }
    }
    placements.hud = { x, y, maxWidth: hudMaxW, maxHeight: hudAutoMaxH };
  } else if (cmExpAuto) {
    // Keep auto-docked Copy Monitor from spanning the whole chart on medium screens while still expanding up to 680px on wide monitors.
    const cmMaxW = Math.round(Math.min(CM_DEFAULT_W, S.width, Math.max(600, Math.round(S.width * 0.65))));
    const cmW = Math.min(toFinite(cm.width, cmMaxW), cmMaxW);
    const cmH = Math.min(toFinite(cm.height, 320), cmAutoMaxH);
    let x = Math.round(S.left);
    let y = Math.round(Math.max(S.top, S.bottom - cmH));

    if (manualRect && rectsOverlap({ x, y, width: cmW, height: cmH }, manualRect, PANEL_GAP)) {
      const altX = Math.round(S.right - cmW);
      if (!rectsOverlap({ x: altX, y, width: cmW, height: cmH }, manualRect, PANEL_GAP)) {
        x = altX;
        collisionsResolved += 1;
      }
    }
    placements.copyMonitor = { x, y, maxWidth: cmMaxW, maxHeight: cmAutoMaxH };
  }

  return {
    placements,
    safeZones: zones,
    collisionsResolved,
  };
}
