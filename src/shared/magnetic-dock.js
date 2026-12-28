import { pageStorage } from './page-storage.js';
// Pure Magnetic Dock Zones + Linked Capsules geometry & persistence module.
// Zero top-level DOM / chrome.* access (100% unit-testable in Node).

export const MAGNETIC_DOCK_STORAGE_KEY = 'vpt_magnetic_dock_v1';
export const MAGNETIC_DOCK_SYNC_EVENT = 'vpt:magnetic-dock-sync';

export const PEER_LINK_GAP = 8;
export const PEER_LINK_THRESHOLD_X = 24;
export const PEER_LINK_THRESHOLD_Y = 20;
export const HEADER_ZONE_MAX_Y = 68;
export const TICKER_ZONE_MAX_Y = 132;
export const EDGE_SNAP_THRESHOLD = 14;
export const VIEWPORT_MARGIN = 12;

export const VALID_DOCK_ZONES = Object.freeze(['header_center', 'ticker_right', 'peer_link', 'edge']);

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  if (max < min) return min;
  return Math.min(max, Math.max(min, v));
}

function toFiniteNumber(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/**
 * Compute magnetic snap target, zone classification, ghost drop zone rectangle, and peer-link intent.
 *
 * Golden Magnetic Zones:
 * 1. `header_center` (`y <= 68`): centered vertically in Vest's top header (~9px) and horizontally
 *    between Vest nav links and the right-side Account button.
 * 2. `ticker_right` (`y > 68 && y <= 132`): centered vertically in the second-row ticker bar (~64px),
 *    right-aligned cleanly left of the Order Book panel.
 * 3. `peer_link`: when `!altKey && !isLinked && peerRect` and within `<= 24px` horizontally and
 *    `<= 20px` vertically of the peer pill, snaps side-by-side (`gap = 8px`, identical `y`) with `shouldLink: true`.
 * 4. `edge`: subtle snap when within 14px of viewport left/right/bottom margins.
 *
 * When `isLinked === true`, `header_center` centers the combined pair width (`w1 + 8 + w2`) and
 * `ticker_right` right-aligns the combined pair cleanly.
 * When `altKey === true`, all magnetic zones and peer linking are bypassed.
 */
export function computeMagneticSnap({
  x = 0,
  y = 0,
  width = 160,
  height = 32,
  viewportWidth = 1440,
  viewportHeight = 900,
  headerRect = null,
  tickerRect = null,
  orderBookLeft = null,
  peerRect = null,
  isLinked = false,
  altKey = false,
} = {}) {
  const vw = Math.max(320, toFiniteNumber(viewportWidth, 1440));
  const vh = Math.max(320, toFiniteNumber(viewportHeight, 900));
  const w = Math.max(40, toFiniteNumber(width, 160));
  const hVal = Math.max(24, toFiniteNumber(height, 32));
  const curX = toFiniteNumber(x, VIEWPORT_MARGIN);
  const curY = toFiniteNumber(y, VIEWPORT_MARGIN);

  const peerW = peerRect && typeof peerRect === 'object' ? Math.max(0, toFiniteNumber(peerRect.width, 0)) : 0;
  const peerH = peerRect && typeof peerRect === 'object' ? Math.max(0, toFiniteNumber(peerRect.height, hVal)) : hVal;
  const linkedActive = isLinked === true && altKey !== true;
  const combinedW = linkedActive && peerW > 0 ? w + PEER_LINK_GAP + peerW : w;
  const combinedH = linkedActive && peerW > 0 ? Math.max(hVal, peerH) : hVal;

  const maxFreeX = Math.max(VIEWPORT_MARGIN, vw - w - VIEWPORT_MARGIN);
  const maxGroupX = Math.max(VIEWPORT_MARGIN, vw - combinedW - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, vh - combinedH - VIEWPORT_MARGIN);

  // Alt key explicitly bypasses all magnetic snapping & breaks/prevents peer linking
  if (altKey === true) {
    return {
      x: Math.round(clamp(curX, VIEWPORT_MARGIN, maxFreeX)),
      y: Math.round(clamp(curY, VIEWPORT_MARGIN, maxY)),
      snappedZone: null,
      ghostRect: null,
      shouldLink: false,
    };
  }

  // 1. Peer Magnetic Pairing (`peer_link`) when dragging an unlinked pill close to its peer
  if (!linkedActive && peerRect && typeof peerRect === 'object' && peerW > 0) {
    const peerLeft = toFiniteNumber(peerRect.left ?? peerRect.x, NaN);
    const peerTop = toFiniteNumber(peerRect.top ?? peerRect.y, NaN);
    if (Number.isFinite(peerLeft) && Number.isFinite(peerTop)) {
      const peerRight = toFiniteNumber(peerRect.right, peerLeft + peerW);
      const dy = Math.abs(curY - peerTop);

      if (dy <= PEER_LINK_THRESHOLD_Y) {
        const dragRight = curX + w;
        // Distance to attach on peer's RIGHT side (gap = 8px)
        const gapRight = curX - peerRight;
        const distRightEdge = Math.min(Math.abs(gapRight), Math.abs(gapRight - PEER_LINK_GAP));
        const canSnapRight = gapRight >= -PEER_LINK_THRESHOLD_X && gapRight <= PEER_LINK_THRESHOLD_X;

        // Distance to attach on peer's LEFT side (gap = 8px)
        const gapLeft = peerLeft - dragRight;
        const distLeftEdge = Math.min(Math.abs(gapLeft), Math.abs(gapLeft - PEER_LINK_GAP));
        const canSnapLeft = gapLeft >= -PEER_LINK_THRESHOLD_X && gapLeft <= PEER_LINK_THRESHOLD_X;

        if (canSnapRight || canSnapLeft) {
          const chooseRight = canSnapRight && (!canSnapLeft || distRightEdge <= distLeftEdge);
          let snapX = chooseRight ? peerRight + PEER_LINK_GAP : peerLeft - PEER_LINK_GAP - w;
          // If chosen side overflows viewport, flip to the opposite side if it fits
          if (chooseRight && snapX + w > vw - VIEWPORT_MARGIN && peerLeft - PEER_LINK_GAP - w >= VIEWPORT_MARGIN) {
            snapX = peerLeft - PEER_LINK_GAP - w;
          } else if (!chooseRight && snapX < VIEWPORT_MARGIN && peerRight + PEER_LINK_GAP + w <= vw - VIEWPORT_MARGIN) {
            snapX = peerRight + PEER_LINK_GAP;
          }
          const finalX = Math.round(clamp(snapX, VIEWPORT_MARGIN, maxFreeX));
          const finalY = Math.round(clamp(peerTop, 4, maxY));
          return {
            x: finalX,
            y: finalY,
            snappedZone: 'peer_link',
            ghostRect: {
              x: finalX,
              y: finalY,
              width: Math.round(w),
              height: Math.round(hVal),
            },
            shouldLink: true,
          };
        }
      }
    }
  }

  // 2. Golden Zone 1: `header_center` (top navigation bar open center space, y <= 68)
  if (curY <= HEADER_ZONE_MAX_Y) {
    const hdrTop = headerRect && typeof headerRect === 'object' ? toFiniteNumber(headerRect.top, 0) : 0;
    const hdrHeight = headerRect && typeof headerRect === 'object' ? toFiniteNumber(headerRect.height, 50) : 50;
    const hdrLeft = headerRect && typeof headerRect === 'object' ? toFiniteNumber(headerRect.left, 0) : 0;
    const hdrWidth = headerRect && typeof headerRect === 'object' ? toFiniteNumber(headerRect.width, vw) : vw;

    const snapY = headerRect
      ? Math.round(Math.max(4, hdrTop + Math.max(0, (hdrHeight - combinedH) / 2)))
      : 9;

    const defaultNavRight = Math.round(hdrLeft + Math.min(480, hdrWidth * 0.34));
    const openLeft = headerRect && typeof headerRect.navRight === 'number' && Number.isFinite(headerRect.navRight)
      ? headerRect.navRight
      : defaultNavRight;
    const defaultAccountLeft = Math.round(hdrLeft + Math.max(openLeft - hdrLeft + combinedW + 24, hdrWidth - 280));
    const openRight = headerRect && typeof headerRect.accountLeft === 'number' && Number.isFinite(headerRect.accountLeft)
      ? headerRect.accountLeft
      : defaultAccountLeft;

    const rawCenterX = openLeft + (Math.max(combinedW, openRight - openLeft) - combinedW) / 2;
    const snapX = Math.round(clamp(rawCenterX, VIEWPORT_MARGIN, maxGroupX));

    return {
      x: snapX,
      y: snapY,
      snappedZone: 'header_center',
      ghostRect: {
        x: snapX,
        y: snapY,
        width: Math.round(combinedW),
        height: Math.round(combinedH),
      },
      shouldLink: linkedActive,
    };
  }

  // 3. Golden Zone 2: `ticker_right` (second-row market ticker bar right open space, 68 < y <= 132)
  if (curY > HEADER_ZONE_MAX_Y && curY <= TICKER_ZONE_MAX_Y) {
    const snapY =
      tickerRect && typeof tickerRect === 'object'
        ? Math.round(
            Math.max(
              HEADER_ZONE_MAX_Y - 16,
              toFiniteNumber(tickerRect.top, 50) +
                Math.max(0, (toFiniteNumber(tickerRect.height, 60) - combinedH) / 2),
            ),
          )
        : 64;

    let rightBound;
    if (typeof orderBookLeft === 'number' && Number.isFinite(orderBookLeft) && orderBookLeft > 100) {
      rightBound = orderBookLeft - VIEWPORT_MARGIN;
    } else if (tickerRect && typeof tickerRect === 'object' && typeof tickerRect.right === 'number' && Number.isFinite(tickerRect.right)) {
      rightBound = tickerRect.right - VIEWPORT_MARGIN;
    } else {
      rightBound = vw - 340;
    }

    const snapX = Math.round(clamp(rightBound - combinedW, VIEWPORT_MARGIN, maxGroupX));
    return {
      x: snapX,
      y: snapY,
      snappedZone: 'ticker_right',
      ghostRect: {
        x: snapX,
        y: snapY,
        width: Math.round(combinedW),
        height: Math.round(combinedH),
      },
      shouldLink: linkedActive,
    };
  }

  // 4. Subtle viewport edge snap (`edge`)
  let edgeX = clamp(curX, VIEWPORT_MARGIN, maxGroupX);
  let edgeY = clamp(curY, VIEWPORT_MARGIN, maxY);
  let snappedEdge = false;

  if (curX <= VIEWPORT_MARGIN + EDGE_SNAP_THRESHOLD) {
    edgeX = VIEWPORT_MARGIN;
    snappedEdge = true;
  } else if (curX + combinedW >= vw - VIEWPORT_MARGIN - EDGE_SNAP_THRESHOLD) {
    edgeX = maxGroupX;
    snappedEdge = true;
  }

  if (curY + combinedH >= vh - VIEWPORT_MARGIN - EDGE_SNAP_THRESHOLD) {
    edgeY = maxY;
    snappedEdge = true;
  }

  if (snappedEdge) {
    const finalX = Math.round(edgeX);
    const finalY = Math.round(edgeY);
    return {
      x: finalX,
      y: finalY,
      snappedZone: 'edge',
      ghostRect: {
        x: finalX,
        y: finalY,
        width: Math.round(combinedW),
        height: Math.round(combinedH),
      },
      shouldLink: linkedActive,
    };
  }

  return {
    x: Math.round(clamp(curX, VIEWPORT_MARGIN, maxGroupX)),
    y: Math.round(clamp(curY, VIEWPORT_MARGIN, maxY)),
    snappedZone: null,
    ghostRect: null,
    shouldLink: linkedActive,
  };
}

/**
 * Compute side-by-side `{ hudPos, cmPos }` coordinates for a linked pair anchored at `(groupX, groupY)`.
 */
export function computeLinkedPairPositions({
  groupX = VIEWPORT_MARGIN,
  groupY = 9,
  hudWidth = 148,
  cmWidth = 260,
  gap = PEER_LINK_GAP,
  order = 'hud-left',
  viewportWidth = 1440,
  viewportHeight = 900,
  height = 34,
} = {}) {
  const vw = Math.max(320, toFiniteNumber(viewportWidth, 1440));
  const vh = Math.max(320, toFiniteNumber(viewportHeight, 900));
  const hw = Math.max(40, toFiniteNumber(hudWidth, 148));
  const cw = Math.max(40, toFiniteNumber(cmWidth, 260));
  const totalW = hw + gap + cw;
  const clampedGroupX = Math.round(clamp(groupX, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - totalW - VIEWPORT_MARGIN)));
  const clampedY = Math.round(clamp(groupY, 4, Math.max(4, vh - height - VIEWPORT_MARGIN)));

  if (order === 'cm-left') {
    return {
      cmPos: { x: clampedGroupX, y: clampedY },
      hudPos: { x: Math.round(clampedGroupX + cw + gap), y: clampedY },
    };
  }
  return {
    hudPos: { x: clampedGroupX, y: clampedY },
    cmPos: { x: Math.round(clampedGroupX + hw + gap), y: clampedY },
  };
}

/** Read persisted magnetic dock metadata (`{ zone, linked, order }`) safely from localStorage. */
export function readMagneticDockState(storage = pageStorage('localStorage')) {
  const fallback = { zone: null, linked: false, order: 'hud-left' };
  try {
    if (!storage || typeof storage.getItem !== 'function') return fallback;
    const raw = storage.getItem(MAGNETIC_DOCK_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      zone: VALID_DOCK_ZONES.includes(parsed.zone) ? parsed.zone : null,
      linked: parsed.linked === true,
      order: parsed.order === 'cm-left' ? 'cm-left' : 'hud-left',
    };
  } catch {
    return fallback;
  }
}

/** Persist magnetic dock metadata (`{ zone, linked, order }`) safely into localStorage. */
export function writeMagneticDockState(patch, storage = pageStorage('localStorage')) {
  const prev = readMagneticDockState(storage);
  const next = {
    zone: patch && 'zone' in patch ? (VALID_DOCK_ZONES.includes(patch.zone) ? patch.zone : null) : prev.zone,
    linked: patch && typeof patch.linked === 'boolean' ? patch.linked : prev.linked,
    order: patch && (patch.order === 'cm-left' || patch.order === 'hud-left') ? patch.order : prev.order,
  };
  try {
    if (storage && typeof storage.setItem === 'function') {
      storage.setItem(MAGNETIC_DOCK_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    /* ignore unavailable storage */
  }
  return next;
}

/**
 * Inspect live Vest DOM landmarks (`headerRect`, `tickerRect`, `orderBookLeft`) with safe fallbacks.
 * Never mutates Vest's DOM. Safe to call in headless/Node environments.
 */
export function detectVestDockLandmarks(doc = globalThis.document, win = globalThis.window) {
  const vw = Math.max(320, toFiniteNumber(win?.innerWidth, 1440));
  const vh = Math.max(320, toFiniteNumber(win?.innerHeight, 900));
  let headerRect = null;
  let tickerRect = null;
  let orderBookLeft = null;

  if (!doc || typeof doc.querySelector !== 'function') {
    return { viewportWidth: vw, viewportHeight: vh, headerRect, tickerRect, orderBookLeft };
  }

  try {
    const hdrEl = doc.querySelector('header, nav[role="banner"], [data-testid="header"]');
    if (hdrEl && typeof hdrEl.getBoundingClientRect === 'function') {
      const r = hdrEl.getBoundingClientRect();
      if (r && r.width > 300 && r.height >= 28 && r.height <= 80 && r.top <= 16) {
        let navRight = null;
        let accountLeft = null;
        const navLinks = hdrEl.querySelectorAll?.('a, nav') || [];
        for (const el of navLinks) {
          if (el.closest?.('[data-vpt-ui]')) continue;
          const lr = el.getBoundingClientRect?.();
          if (lr && lr.width > 0 && lr.right < vw * 0.55) {
            navRight = navRight === null ? lr.right : Math.max(navRight, lr.right);
          }
        }
        const rightBtns = hdrEl.querySelectorAll?.('button') || [];
        for (const el of rightBtns) {
          if (el.closest?.('[data-vpt-ui]')) continue;
          const br = el.getBoundingClientRect?.();
          if (br && br.width > 0 && br.left > vw * 0.58) {
            accountLeft = accountLeft === null ? br.left : Math.min(accountLeft, br.left);
          }
        }
        headerRect = {
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
          right: r.right,
          bottom: r.bottom,
          ...(navRight !== null ? { navRight: Math.round(navRight + 16) } : {}),
          ...(accountLeft !== null ? { accountLeft: Math.round(accountLeft - 16) } : {}),
        };
      }
    }

    // Detect Order Book / right-side trading ticket boundary
    const tvIframe = doc.querySelector('iframe[id^="tradingview_"]');
    if (tvIframe && typeof tvIframe.getBoundingClientRect === 'function') {
      const tr = tvIframe.getBoundingClientRect();
      if (tr && tr.width > 200 && tr.right > 300 && tr.right < vw - 120) {
        orderBookLeft = Math.round(tr.right);
      }
    }

    // Detect second-row market ticker bar below header
    const hdrBottom = headerRect ? headerRect.bottom : 50;
    const candidates = doc.querySelectorAll?.('div, section') || [];
    const maxScan = Math.min(candidates.length, 160);
    for (let i = 0; i < maxScan; i += 1) {
      const el = candidates[i];
      if (!el || el.closest?.('[data-vpt-ui]')) continue;
      const r = el.getBoundingClientRect?.();
      if (
        r &&
        r.top >= hdrBottom - 6 &&
        r.top <= hdrBottom + 24 &&
        r.height >= 32 &&
        r.height <= 76 &&
        r.width >= vw * 0.45
      ) {
        tickerRect = {
          left: r.left,
          top: r.top,
          width: r.width,
          height: r.height,
          right: orderBookLeft ? Math.min(r.right, orderBookLeft) : r.right,
          bottom: r.bottom,
        };
        break;
      }
    }
  } catch {
    /* ignore DOM query errors */
  }

  return { viewportWidth: vw, viewportHeight: vh, headerRect, tickerRect, orderBookLeft };
}
