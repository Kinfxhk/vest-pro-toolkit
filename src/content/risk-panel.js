// Floating glassmorphic HUD: Draggable Capsule + Risk Calculator, Auto-BE, Copier, and Quick Settings tabs.
// Passive by design: reads Vest's order form through ordinary DOM queries and never mutates Vest's React tree.
// The only write into the page is the explicit "Fill Qty" button, via React's native value setter.
import {
  EXT_VERSION,
  SUPPORT_CODE,
  THEMES,
  DEFAULT_THEME,
  NEWS_TRANSLATE_ENGINES,
  DEFAULT_NEWS_TRANSLATE_ENGINE,
  ZERO_OBSTRUCTION_LAYOUT,
} from '../shared/constants.js';
import { t, SUPPORTED_LOCALES, LOCALE_LABELS, normalizeLocale } from '../shared/i18n.js';
import { calcRiskMetrics, calcQtyFromRisk, calcRiskBudgetUsd, getSizeDecimals, getPriceDecimals } from '../shared/risk-math.js';
import { fmtUsd, fmtNum, fmtPct, fmtQty, parseNumber } from '../shared/format.js';
import {
  DISPLAY_CURRENCIES,
  DEFAULT_FX_RATES,
  CURRENCY_SYMBOLS,
  normalizeDisplayCurrency,
  sanitizeCustomFxRates,
  formatRefCurrency,
} from '../shared/currency.js';
import {
  computeMagneticSnap,
  computeLinkedPairPositions,
  readMagneticDockState,
  writeMagneticDockState,
  detectVestDockLandmarks,
  MAGNETIC_DOCK_SYNC_EVENT,
} from '../shared/magnetic-dock.js';
import { findSymbolSpec } from '../shared/data-sources.js';
import {
  isFeatureActive,
  isCopierLive,
  isAutoBeLive,
  DOCK_POSITIONS,
  buildExecutionModePatch,
  buildFeatureTogglePatch,
  buildWithdrawPatch,
} from '../shared/settings.js';
import { buildSanitizedDiagnostics, formatDiagnosticsMarkdown, buildGitHubIssueUrl, MAX_DIAGNOSTICS_ERRORS } from '../shared/diagnostics.js';
import { getErrorLog, clearErrorLog } from '../shared/error-log.js';
import {
  WATCHLIST_PRESETS,
  applyPresetPack,
  mergeWatchlistSymbols,
  removeWatchlistSymbol,
  filterWatchlistSymbols,
  formatWatchlistLabel,
  buildTradeUrl,
  normalizeWatchlistSymbol,
  buildOfficialFavoritesPatch,
} from '../shared/watchlist-presets.js';
import { h, setNativeValue, debounce, showToast, showSnapGhost, hideSnapGhost } from './dom-utils.js';
import { requestLayoutReflow, triggerCollapseAll, triggerResetLayout } from './layout-coordinator.js';
import { findOrderInputs, detectSymbolFromPage } from './page-readers.js';
import {
  buildAutoBeTab,
  buildCopierTab,
  buildUpdateBanner,
  buildChartVisualsSection,
  buildCopyMonitorSettingsSection,
  buildPartnerCodesSection,
  buildLayoutAndDeviceSection,
  buildKeepAwakeSection,
  buildMcpSection,
  DEFAULT_SETTINGS_SUBTAB,
  createSettingsSubtabState,
  buildSettingsSubtabsBar,
  buildToggleRow,
} from './phase2-panels.js';
import {
  buildWorkspacesTab,
  buildCapsuleWorkspaceSwitcher,
  applyWorkspaceToSession,
} from './workspace-panel.js';
import { shouldShowUpdateBanner } from '../shared/update-checker.js';

const FIELDS = [
  ['entry', 'price', 'risk.entry'],
  ['stop', 'stop', 'risk.stop'],
  ['tp', 'tp', 'risk.tp'],
  ['qty', 'qty', 'risk.qty'],
];
const PRESETS = [50, 100, 200];
const PCT_PRESETS = [0.5, 1, 2];
const DRAG_THRESHOLD_PX = 4;

const THEME_SWATCHES = Object.freeze({
  vest_native: 'linear-gradient(135deg, oklch(19.81% .0097 159.06) 45%, oklch(72% .12 160) 45%)',
  midnight: 'linear-gradient(135deg, #0d121e 45%, #22d3ee 45%)',
  oled: 'linear-gradient(135deg, #000000 45%, #f59e0b 45%)',
  institutional: 'linear-gradient(135deg, #0a1226 45%, #d4af37 45%)',
  emerald: 'linear-gradient(135deg, #071714 45%, #34d399 45%)',
  light: 'linear-gradient(135deg, #f8fafc 45%, #0f766e 45%)',
});

/**
 * Pure zero-obstruction default dock for the collapsed Settings/HUD edge tab (unit-testable in Node).
 * Flush to the left viewport edge (`left: 0`, `bottom: 120`) on every width so it never covers
 * Vest's mid-left Feedback tab or the header Copy Monitor pill.
 */
export function getCapsuleDefaultDock(viewportWidth = 1440) {
  const isDesktop = typeof viewportWidth === 'number' && viewportWidth >= ZERO_OBSTRUCTION_LAYOUT.desktopMinWidth;
  return isDesktop ? ZERO_OBSTRUCTION_LAYOUT.capsule.desktop : ZERO_OBSTRUCTION_LAYOUT.capsule.narrow;
}

export { getDefaultCapsuleLayout } from '../shared/layout-manager.js';

/**
 * Determine whether the HUD shell renders as 'expanded', compact persistent 'capsule', or 'hidden'.
 * Even when hudVisible === false (all floating windows closed), the compact capsule remains visible
 * whenever features.floatingCapsule === true.
 */
export function resolveHudDisplayState(settings) {
  const hudVisible = settings?.hudVisible === true;
  const hudCollapsed = settings?.hudCollapsed === true;
  const floatingCapsule = settings?.features?.floatingCapsule !== false;
  if (hudVisible && !hudCollapsed) return { mode: 'expanded', visible: true };
  if (floatingCapsule) return { mode: 'capsule', visible: true };
  return { mode: 'hidden', visible: false };
}

/**
 * Clamp a saved or dragged HUD position { x, y } within viewport bounds.
 * Pure helper (unit-testable in Node).
 */
export function clampHudPosition(pos, { viewportWidth = 1280, viewportHeight = 800, width = 356, height = 420, margin = 12 } = {}) {
  if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number' || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
    return null;
  }
  const m = Math.max(0, margin);
  const maxX = Math.max(m, viewportWidth - Math.max(40, width) - m);
  const maxY = Math.max(m, viewportHeight - Math.max(32, height) - m);
  return {
    x: Math.round(Math.min(Math.max(m, pos.x), maxX)),
    y: Math.round(Math.min(Math.max(m, pos.y), maxY)),
  };
}

function getManifestVersion() {
  try {
    return globalThis.chrome?.runtime?.getManifest?.()?.version || EXT_VERSION;
  } catch {
    return EXT_VERSION;
  }
}

async function copyTextToClipboard(text) {
  if (globalThis.navigator?.clipboard?.writeText) {
    await globalThis.navigator.clipboard.writeText(text);
    return true;
  }
  return false;
}

/**
 * @param {{ saveSettings:(patch:object)=>Promise<void>, liveAdapter?:object|null, getHasSession?:()=>boolean }} deps
 */
export function createHud({
  saveSettings,
  liveAdapter = null,
  getHasSession = () => false,
  getBridgeStatus = null,
  persistWorkspaces = async () => {},
  setActiveWorkspaceId = () => {},
  getAccountLock = () => null,
  getMcpStatus = () => 'disconnected',
}) {
  let ctx = { settings: null, symbols: [], updateState: null, workspaces: [], activeWorkspaceId: null };
  let root = null;
  let uiKey = '';
  let activeTab = 'risk';
  const settingsSubtabState = createSettingsSubtabState(DEFAULT_SETTINGS_SUBTAB);
  let collapsed = false;
  let timer = null;
  let riskApi = null;
  let watchlistApi = null;
  let workspacesApi = null;
  let capsuleWsApi = null;
  let settingsApi = null;
  let updateBannerApi = null;
  let capsuleRiskEl = null;
  let capsuleUpdateEl = null;
  let capsuleDetachBtn = null;
  let localPosition = null; // { x, y } | null
  let dockState = readMagneticDockState();

  const state = {
    symbol: null,
    symbolOverride: false,
    side: 'auto',
    vals: { entry: '', stop: '', tp: '', qty: '' },
    manual: { entry: false, stop: false, tp: false, qty: false },
    riskUsd: '100',
    includeFees: true,
    lastRiskBadge: '',
    lastRiskNeg: false,
  };

  const getSymbolSpec = (s) => findSymbolSpec(ctx.symbols, s);
  const loc = () => ctx.settings.locale;
  const tr = (k, v) => t(loc(), k, v);

  let lastCapsuleUpdateSig = '';

  function updateCapsuleBadge() {
    if (capsuleRiskEl) {
      if (capsuleRiskEl.textContent !== state.lastRiskBadge) {
        capsuleRiskEl.textContent = state.lastRiskBadge;
      }
      capsuleRiskEl.classList.toggle('vpt-neg', state.lastRiskNeg);
    }
    if (capsuleUpdateEl) {
      const showUpdate = shouldShowUpdateBanner(ctx.settings, ctx.updateState);
      const badgeText = showUpdate ? tr('update.badge', { version: ctx.updateState.latestTag }) : '';
      const badgeTitle = showUpdate ? tr('update.available', { version: ctx.updateState.latestTag }) : '';
      const nextSig = `${showUpdate ? 1 : 0}|${badgeText}|${badgeTitle}`;
      if (nextSig !== lastCapsuleUpdateSig || (showUpdate && !capsuleUpdateEl.childNodes.length)) {
        lastCapsuleUpdateSig = nextSig;
        capsuleUpdateEl.classList.toggle('vpt-capsule-update-active', showUpdate);
        if (showUpdate) {
          let dot = capsuleUpdateEl.querySelector?.('.vpt-capsule-update-dot');
          let txt = capsuleUpdateEl.querySelector?.('.vpt-capsule-update-text');
          if (!dot || !txt) {
            capsuleUpdateEl.textContent = '';
            dot = h('span', { class: 'vpt-capsule-update-dot', 'aria-hidden': 'true' });
            txt = h('span', { class: 'vpt-capsule-update-text' }, badgeText);
            capsuleUpdateEl.append(dot, txt);
          } else if (txt.textContent !== badgeText) {
            txt.textContent = badgeText;
          }
          if (capsuleUpdateEl.title !== badgeTitle) capsuleUpdateEl.title = badgeTitle;
        } else {
          if (capsuleUpdateEl.childNodes.length) capsuleUpdateEl.textContent = '';
          capsuleUpdateEl.removeAttribute?.('title');
        }
      }
    }
    if (capsuleDetachBtn) {
      const nextDisplay = dockState.linked ? 'inline-flex' : 'none';
      if (capsuleDetachBtn.style.display !== nextDisplay) {
        capsuleDetachBtn.style.display = nextDisplay;
      }
    }
  }

  function emitDockSync(payload) {
    try {
      globalThis.window?.dispatchEvent?.(new CustomEvent(MAGNETIC_DOCK_SYNC_EVENT, { detail: { source: 'hud', ...payload } }));
    } catch {
      /* ignore */
    }
  }

  function getPeerPillEl() {
    const el = globalThis.document?.getElementById?.('vpt-copy-monitor');
    if (!el || !el.classList?.contains?.('vpt-cm-mini')) return null;
    return el;
  }

  function getPeerPillRect() {
    const el = getPeerPillEl();
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const r = el.getBoundingClientRect();
    return r && r.width > 0 && r.height > 0 ? r : null;
  }

  function detachLinkedPair({ notify = true } = {}) {
    dockState = writeMagneticDockState({ linked: false });
    updateCapsuleBadge();
    emitDockSync({ type: 'unlink', linked: false });
    if (notify) {
      showToast({ message: tr('dock.detachedToast'), tone: 'info', timeoutMs: 2600 });
    }
  }

  function onExternalDockSync(e) {
    const detail = e?.detail;
    if (!detail || detail.source === 'hud') return;
    dockState = readMagneticDockState();
    if (typeof detail.linked === 'boolean') {
      dockState = { ...dockState, linked: detail.linked };
    }
    if (detail.peerPos && typeof detail.peerPos.x === 'number' && typeof detail.peerPos.y === 'number') {
      applyPosition(detail.peerPos);
    }
    updateCapsuleBadge();
  }

  function applyPosition(pos = localPosition) {
    if (!root) return;
    if (!pos) {
      delete root.dataset.positioned;
      root.style.left = '';
      root.style.top = '';
      root.style.right = '';
      root.style.bottom = '';
      return;
    }
    const rect = root.getBoundingClientRect?.() || { width: collapsed ? 170 : 356, height: collapsed ? 36 : 420 };
    const w = rect.width || (collapsed ? 170 : 356);
    const hVal = rect.height || (collapsed ? 36 : 420);
    const clamped = clampHudPosition(pos, {
      viewportWidth: globalThis.window?.innerWidth || 1280,
      viewportHeight: globalThis.window?.innerHeight || 800,
      width: w,
      height: hVal,
      margin: 10,
    });
    if (!clamped) return;
    localPosition = clamped;
    root.dataset.positioned = '1';
    root.style.left = `${clamped.x}px`;
    root.style.top = `${clamped.y}px`;
    root.style.right = 'auto';
    root.style.bottom = 'auto';
  }

  function attachDrag(handleEl, { onClick, isCapsule = false } = {}) {
    let dragging = false;
    let moved = false;
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let origX = 0;
    let origY = 0;
    let dragRect = null;
    let peerStartRect = null;
    let dragOrder = 'hud-left';
    let lastSnap = null;

    const onPointerDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target?.closest?.('.vpt-icon-btn, .vpt-link-detach-btn')) return;
      const rect = root.getBoundingClientRect();
      dockState = readMagneticDockState();
      dragging = true;
      moved = false;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      origX = rect.left;
      origY = rect.top;
      dragRect = rect;
      peerStartRect = isCapsule ? getPeerPillRect() : null;
      dragOrder = peerStartRect && peerStartRect.left < rect.left ? 'cm-left' : dockState.order || 'hud-left';
      lastSnap = null;
      if (typeof handleEl.setPointerCapture === 'function' && pointerId !== undefined) {
        try {
          handleEl.setPointerCapture(pointerId);
        } catch {
          /* ignore synthetic events */
        }
      }
    };

    const onPointerMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        moved = true;
        root.classList.add('vpt-dragging');
      }
      if (!moved) return;

      const nextX = origX + dx;
      const nextY = origY + dy;

      if (isCapsule && collapsed) {
        if (dockState.linked && e.altKey) {
          detachLinkedPair({ notify: false });
        }
        const effectiveLinked = dockState.linked && !e.altKey && Boolean(peerStartRect);
        const landmarks = detectVestDockLandmarks();
        const groupX = effectiveLinked && dragOrder === 'cm-left' && peerStartRect ? peerStartRect.left + dx : nextX;
        lastSnap = computeMagneticSnap({
          x: groupX,
          y: nextY,
          width: dragRect?.width || 148,
          height: dragRect?.height || 32,
          ...landmarks,
          peerRect: peerStartRect,
          isLinked: effectiveLinked,
          altKey: e.altKey === true,
        });
        if (lastSnap.ghostRect) showSnapGhost(lastSnap.ghostRect, lastSnap.snappedZone);
        else hideSnapGhost();

        applyPosition({ x: nextX, y: nextY });
        if (effectiveLinked && peerStartRect) {
          emitDockSync({
            type: 'drag-move',
            linked: true,
            peerPos: { x: Math.round(peerStartRect.left + dx), y: Math.round(nextY) },
          });
        }
        return;
      }

      applyPosition({ x: nextX, y: nextY });
    };

    const finish = (e) => {
      if (!dragging) return;
      dragging = false;
      root.classList.remove('vpt-dragging');
      hideSnapGhost();
      if (typeof handleEl.releasePointerCapture === 'function' && pointerId !== undefined) {
        try {
          handleEl.releasePointerCapture(pointerId);
        } catch {
          /* ignore */
        }
      }
      if (moved) {
        if (isCapsule && collapsed) {
          const dx = (e?.clientX ?? startX) - startX;
          const dy = (e?.clientY ?? startY) - startY;
          const nextX = origX + dx;
          const nextY = origY + dy;
          const landmarks = detectVestDockLandmarks();
          const effectiveLinked = dockState.linked && !e?.altKey && Boolean(peerStartRect);
          const groupX = effectiveLinked && dragOrder === 'cm-left' && peerStartRect ? peerStartRect.left + dx : nextX;
          const snap = computeMagneticSnap({
            x: groupX,
            y: nextY,
            width: dragRect?.width || 148,
            height: dragRect?.height || 32,
            ...landmarks,
            peerRect: peerStartRect,
            isLinked: effectiveLinked,
            altKey: e?.altKey === true,
          });

          if (snap.shouldLink && peerStartRect) {
            if (effectiveLinked) {
              const pair = computeLinkedPairPositions({
                groupX: snap.x,
                groupY: snap.y,
                hudWidth: dragRect?.width || 148,
                cmWidth: peerStartRect.width || 240,
                order: dragOrder,
                viewportWidth: landmarks.viewportWidth,
                viewportHeight: landmarks.viewportHeight,
                height: Math.max(dragRect?.height || 32, peerStartRect.height || 34),
              });
              applyPosition(pair.hudPos);
              dockState = writeMagneticDockState({ zone: snap.snappedZone, linked: true, order: dragOrder });
              updateCapsuleBadge();
              emitDockSync({ type: 'sync', linked: true, zone: snap.snappedZone, order: dragOrder, peerPos: pair.cmPos });
              saveSettings({ hudPosition: pair.hudPos, copyMonitorPosition: pair.cmPos });
            } else {
              const nextOrder = snap.x < peerStartRect.left ? 'hud-left' : 'cm-left';
              applyPosition({ x: snap.x, y: snap.y });
              dockState = writeMagneticDockState({ zone: 'peer_link', linked: true, order: nextOrder });
              updateCapsuleBadge();
              emitDockSync({ type: 'link', linked: true, zone: 'peer_link', order: nextOrder });
              if (localPosition) saveSettings({ hudPosition: localPosition });
              showToast({ message: tr('dock.linkedToast'), tone: 'success', timeoutMs: 2800 });
            }
          } else {
            applyPosition({ x: snap.x, y: snap.y });
            dockState = writeMagneticDockState({ zone: snap.snappedZone, linked: false });
            updateCapsuleBadge();
            if (localPosition) saveSettings({ hudPosition: localPosition });
          }
          return;
        }
        if (localPosition) saveSettings({ hudPosition: localPosition });
      } else if (onClick) {
        onClick(e);
      }
    };

    handleEl.addEventListener('pointerdown', onPointerDown);
    handleEl.addEventListener('pointermove', onPointerMove);
    handleEl.addEventListener('pointerup', finish);
    handleEl.addEventListener('pointercancel', finish);
    handleEl.addEventListener('lostpointercapture', finish);
  }

  // ------------------------------------------------------------------ risk tab
  function buildRiskTab() {
    const inputs = {};
    const autoTags = {};
    let lastOrderInputs = null;
    let statusTimer = null;

    const symbolSel = h('select', { class: 'vpt-select', onChange: (e) => { state.symbol = e.target.value; state.symbolOverride = true; compute(); } });
    const sideSel = h(
      'select',
      { class: 'vpt-select', onChange: (e) => { state.side = e.target.value; compute(); } },
      ...[['auto', 'risk.side.auto'], ['long', 'risk.side.long'], ['short', 'risk.side.short']].map(([v, k]) => h('option', { value: v }, tr(k))),
    );
    sideSel.value = state.side;

    const fieldEls = FIELDS.map(([f, , labelKey]) => {
      const input = h('input', { class: 'vpt-input', type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', value: state.vals[f] });
      input.addEventListener('input', () => {
        state.vals[f] = input.value;
        state.manual[f] = true;
        autoTags[f].style.visibility = 'hidden';
        compute();
      });
      inputs[f] = input;
      autoTags[f] = h('span', { class: 'vpt-auto-tag', style: { visibility: 'hidden' } }, tr('risk.auto'));
      return h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr(labelKey), autoTags[f]), input);
    });

    const balanceInput = h('input', { class: 'vpt-input', type: 'text', inputmode: 'decimal', value: String(ctx.settings.accountBalance) });
    balanceInput.addEventListener('change', () => {
      const v = parseNumber(balanceInput.value);
      if (v >= 0) saveSettings({ accountBalance: v });
    });
    const typeSel = h('select', { class: 'vpt-select' }, h('option', { value: 'primary' }, tr('risk.primary')), h('option', { value: 'funded' }, tr('risk.funded')));
    typeSel.value = ctx.settings.isFunded ? 'funded' : 'primary';
    typeSel.addEventListener('change', () => saveSettings({ isFunded: typeSel.value === 'funded' }));

    const out = {};
    const rows = [
      ['perPoint', 'risk.perPoint'],
      ['slRisk', 'risk.slRisk'],
      ['margin', 'risk.margin'],
      ['fees', 'risk.fees'],
      ['rr', 'risk.rr'],
      ['reward', 'risk.reward'],
      ['liq', 'risk.liq'],
    ].map(([id, key]) => {
      out[id] = h('span', { class: 'vpt-out-val' }, '—');
      return h('div', { class: `vpt-out-row vpt-out-${id}` }, h('span', { class: 'vpt-out-label' }, tr(key)), out[id]);
    });
    const warnEl = h('ul', { class: 'vpt-warns' });

    // reverse calculator
    const riskInput = h('input', { class: 'vpt-input', type: 'text', inputmode: 'decimal', value: state.riskUsd });
    const presetBtns = [
      ...PRESETS.map((p) =>
        h('button', { type: 'button', class: 'vpt-chip', onClick: () => { state.riskUsd = String(p); riskInput.value = String(p); compute(); } }, `$${p}`),
      ),
      ...PCT_PRESETS.map((pct) =>
        h('button', {
          type: 'button',
          class: 'vpt-chip',
          onClick: () => {
            const usd = calcRiskBudgetUsd({ accountBalance: ctx.settings?.accountBalance, riskPct: pct });
            if (usd > 0) {
              const formatted = String(Number(usd.toFixed(2)));
              state.riskUsd = formatted;
              riskInput.value = formatted;
              compute();
            }
          },
        }, `${pct}%`),
      ),
    ];
    riskInput.addEventListener('input', () => { state.riskUsd = riskInput.value; compute(); });
    const feesBox = h('input', { type: 'checkbox' });
    feesBox.checked = state.includeFees;
    feesBox.addEventListener('change', () => { state.includeFees = feesBox.checked; compute(); });
    const qtyOut = h('span', { class: 'vpt-qty-out' }, '—');
    const qtyRisk = h('span', { class: 'vpt-qty-risk' }, '');
    const useBtn = h('button', { type: 'button', class: 'vpt-btn vpt-btn-ghost', onClick: () => useCalculatedQty() }, tr('risk.useQty'));
    const fillBtn = h('button', { type: 'button', class: 'vpt-btn vpt-btn-primary', onClick: () => fillQty() }, tr('risk.fill'));
    const statusEl = h('div', { class: 'vpt-status' });
    let calculatedQty = 0;

    function setStatus(text, tone = 'ok') {
      statusEl.textContent = text;
      statusEl.className = `vpt-status vpt-status-${tone}`;
      if (statusTimer) clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { statusEl.textContent = ''; }, 5000);
    }

    function qtyText(q, spec) {
      return fmtQty(q, getSizeDecimals(spec));
    }

    function useCalculatedQty() {
      if (!(calculatedQty > 0)) return;
      const spec = getSymbolSpec(state.symbol);
      state.vals.qty = qtyText(calculatedQty, spec);
      state.manual.qty = true;
      inputs.qty.value = state.vals.qty;
      autoTags.qty.style.visibility = 'hidden';
      compute();
    }

    function fillQty() {
      if (!(calculatedQty > 0)) return;
      const spec = getSymbolSpec(state.symbol);
      const target = (lastOrderInputs || findOrderInputs(document)).qty;
      if (!target) return setStatus(tr('risk.noOrderForm'), 'warn');
      const text = qtyText(calculatedQty, spec);
      setNativeValue(target, text);
      useCalculatedQty();
      setStatus(tr('risk.filled', { qty: text }));
    }

    let lastSlRiskSig = '';
    let lastWarnSig = '';
    let lastQtyRiskSig = '';

    function setOutText(el, val) {
      if (el.textContent !== val) el.textContent = val;
    }

    function compute() {
      const spec = getSymbolSpec(state.symbol);
      const entry = parseNumber(state.vals.entry);
      const stop = parseNumber(state.vals.stop);
      const tp = parseNumber(state.vals.tp);
      const qty = parseNumber(state.vals.qty);
      const settings = ctx.settings;
      const sideArg = state.side === 'auto' ? undefined : state.side;
      const pd = getPriceDecimals(spec);

      const m = calcRiskMetrics({ entryPrice: entry, stopPrice: stop, takeProfitPrice: tp, qty, side: sideArg, symbolSpec: spec, isFunded: settings.isFunded, accountBalance: settings.accountBalance });
      const dash = '—';
      setOutText(out.perPoint, m.dollarPerPoint ? `${fmtUsd(m.dollarPerPoint, { decimals: m.dollarPerPoint < 0.01 ? 4 : 2 })} / pt` : dash);

      const slRiskBase = m.totalRiskUsd !== null ? `${fmtUsd(-m.totalRiskUsd)}${m.riskPct !== null ? ` (${fmtPct(m.riskPct)} ${tr('risk.ofBalance')})` : ''}` : dash;
      const refRisk = m.totalRiskUsd !== null ? formatRefCurrency(m.totalRiskUsd, settings.displayCurrency, settings.customFxRates) : '';
      const slRiskSig = `${slRiskBase}|${refRisk || ''}`;
      if (slRiskSig !== lastSlRiskSig) {
        lastSlRiskSig = slRiskSig;
        out.slRisk.textContent = slRiskBase;
        if (refRisk) {
          out.slRisk.append(' ', h('span', { class: 'vpt-ref-ccy' }, `(${refRisk})`));
        }
      }

      setOutText(out.margin, m.requiredMarginUsd !== null ? `${fmtUsd(m.requiredMarginUsd)} · ${fmtNum(m.leverageUsed, 1)}x` : dash);
      setOutText(out.fees, m.estFeesUsd !== null ? fmtUsd(m.estFeesUsd) : dash);
      setOutText(out.rr, m.rrRatio !== null ? `1 : ${fmtNum(m.rrRatio, 2)}` : dash);
      setOutText(out.reward, m.rewardUsd !== null ? fmtUsd(m.rewardUsd, { sign: true }) : dash);
      setOutText(out.liq, m.approxLiqPrice !== null ? fmtNum(m.approxLiqPrice, pd) : dash);
      out.slRisk.classList.toggle('vpt-neg', m.totalRiskUsd !== null);
      out.reward.classList.toggle('vpt-pos', m.rewardUsd !== null);

      // Compact risk badge for collapsed floating capsule
      if (m.totalRiskUsd !== null && m.valid) {
        state.lastRiskBadge = m.riskPct !== null ? `${fmtUsd(-m.totalRiskUsd)} · ${fmtPct(m.riskPct)}` : fmtUsd(-m.totalRiskUsd);
        state.lastRiskNeg = true;
      } else {
        state.lastRiskBadge = '';
        state.lastRiskNeg = false;
      }
      updateCapsuleBadge();

      const sideLabel = m.side ? tr(`risk.side.${m.side}`) : '';
      const warnItems = [];
      if (!(qty > 0) || !(entry > 0) || !(stop > 0)) warnItems.push({ cls: 'vpt-warn-info', text: tr('risk.noData') });
      for (const w of m.warnings) {
        if (w === 'stop_wrong_side') warnItems.push({ cls: '', text: tr('risk.warn.stopSide', { side: sideLabel }) });
        else if (w === 'tp_wrong_side') warnItems.push({ cls: '', text: tr('risk.warn.tpSide', { side: sideLabel }) });
        else if (w === 'no_margin_spec') warnItems.push({ cls: '', text: tr('risk.warn.noSpec') });
        else if (w === 'no_fee_spec' && spec) warnItems.push({ cls: '', text: tr('risk.warn.feesUnknown') });
      }
      const warnSig = warnItems.map((item) => `${item.cls}:${item.text}`).join('|');
      if (warnSig !== lastWarnSig) {
        lastWarnSig = warnSig;
        warnEl.textContent = '';
        for (const item of warnItems) {
          warnEl.append(h('li', item.cls ? { class: item.cls } : {}, item.text));
        }
      }

      // reverse calculator
      calculatedQty = calcQtyFromRisk({ entryPrice: entry, stopPrice: stop, maxRiskUsd: parseNumber(state.riskUsd), symbolSpec: spec, includeFees: state.includeFees });
      setOutText(qtyOut, calculatedQty > 0 ? qtyText(calculatedQty, spec) : dash);
      if (calculatedQty > 0) {
        const back = calcRiskMetrics({ entryPrice: entry, stopPrice: stop, qty: calculatedQty, symbolSpec: spec, isFunded: settings.isFunded, accountBalance: settings.accountBalance });
        const risk = state.includeFees ? back.totalRiskUsd : back.grossRiskUsd;
        const qtyRiskBase = `≈ ${fmtUsd(-risk)} · ${fmtUsd(calculatedQty, { decimals: calculatedQty < 0.01 ? 4 : 2 })} / pt`;
        const refBackRisk = formatRefCurrency(risk, settings.displayCurrency, settings.customFxRates);
        const qtyRiskSig = `${qtyRiskBase}|${refBackRisk || ''}`;
        if (qtyRiskSig !== lastQtyRiskSig) {
          lastQtyRiskSig = qtyRiskSig;
          qtyRisk.textContent = qtyRiskBase;
          if (refBackRisk) {
            qtyRisk.append(' ', h('span', { class: 'vpt-ref-ccy' }, `(${refBackRisk})`));
          }
        }
      } else if (lastQtyRiskSig !== '') {
        lastQtyRiskSig = '';
        qtyRisk.textContent = '';
      }
      useBtn.disabled = !(calculatedQty > 0);
      fillBtn.disabled = !(calculatedQty > 0);
      const currentRiskNum = parseNumber(state.riskUsd);
      presetBtns.forEach((b, i) => {
        if (i < PRESETS.length) {
          b.classList.toggle('vpt-chip-on', currentRiskNum === PRESETS[i]);
        } else {
          const pct = PCT_PRESETS[i - PRESETS.length];
          const expected = calcRiskBudgetUsd({ accountBalance: settings?.accountBalance, riskPct: pct });
          b.classList.toggle('vpt-chip-on', expected > 0 && Math.abs(currentRiskNum - expected) < 0.01);
        }
      });
    }

    function refreshSymbolOptions() {
      const symbols = ctx.symbols || [];
      const signature = symbols.map((s) => s.symbol).join(',');
      if (symbolSel.dataset.sig !== signature) {
        symbolSel.dataset.sig = signature;
        symbolSel.textContent = '';
        if (!symbols.length) symbolSel.append(h('option', { value: '' }, '—'));
        for (const s of symbols) symbolSel.append(h('option', { value: s.symbol }, s.displaySymbol || s.symbol));
      }
      if (!state.symbol && symbols.length) state.symbol = symbols[0].symbol;
      if (state.symbol) symbolSel.value = state.symbol;
    }

    function sync() {
      refreshSymbolOptions();
      if (!state.symbolOverride) {
        const detected = detectSymbolFromPage(ctx.symbols);
        if (detected && detected !== state.symbol) {
          state.symbol = detected;
          symbolSel.value = detected;
        }
      }
      lastOrderInputs = findOrderInputs(document);
      for (const [f, role] of FIELDS.map(([a, b]) => [a, b])) {
        const el = lastOrderInputs[role];
        autoTags[f].style.visibility = el && !state.manual[f] ? 'visible' : 'hidden';
        if (el && !state.manual[f] && document.activeElement !== inputs[f] && el.value !== state.vals[f]) {
          state.vals[f] = el.value;
          inputs[f].value = el.value;
        }
      }
      if (document.activeElement !== balanceInput) balanceInput.value = String(ctx.settings.accountBalance);
      typeSel.value = ctx.settings.isFunded ? 'funded' : 'primary';
      compute();
    }

    function resync() {
      state.symbolOverride = false;
      for (const f of Object.keys(state.manual)) state.manual[f] = false;
      sync();
    }

    const el = h(
      'div',
      { class: 'vpt-tab-body' },
      h('div', { class: 'vpt-row vpt-row-between' }, h('h4', { class: 'vpt-sub' }, tr('risk.title')), h('button', { type: 'button', class: 'vpt-btn vpt-btn-ghost vpt-btn-xs', onClick: resync }, `↺ ${tr('risk.sync')}`)),
      h('div', { class: 'vpt-grid' }, h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('risk.symbol')), symbolSel), h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('risk.side')), sideSel)),
      h('div', { class: 'vpt-grid vpt-grid-4' }, ...fieldEls),
      h('div', { class: 'vpt-grid' }, h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('risk.balance')), balanceInput), h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('risk.accountType')), typeSel)),
      h('div', { class: 'vpt-outputs' }, ...rows),
      warnEl,
      h('h4', { class: 'vpt-sub' }, tr('risk.reverse')),
      h('div', { class: 'vpt-row vpt-row-wrap' }, ...presetBtns, h('label', { class: 'vpt-inline' }, h('span', {}, tr('risk.custom')), riskInput)),
      h('label', { class: 'vpt-check' }, feesBox, h('span', {}, tr('risk.includeFees'))),
      h('div', { class: 'vpt-qty-box' }, h('span', { class: 'vpt-field-label' }, tr('risk.calcQty')), qtyOut, qtyRisk),
      h('div', { class: 'vpt-row' }, useBtn, fillBtn),
      statusEl,
      h('p', { class: 'vpt-edu' }, `💡 ${tr('risk.education')}`),
    );

    function setRiskUsd(nextVal) {
      state.riskUsd = String(nextVal ?? '');
      riskInput.value = state.riskUsd;
      compute();
    }

    return { el, sync, compute, setRiskUsd, destroy: () => statusTimer && clearTimeout(statusTimer) };
  }

  // ------------------------------------------------------------------ watchlist tab
  function buildWatchlistTab() {
    let packMode = 'merge'; // 'merge' | 'replace'
    let query = '';
    let localSymbols = [...(ctx.settings.watchlistSymbols || [])];

    const listEl = h('div', { class: 'vpt-wl-list' });
    const countEl = h('span', { class: 'vpt-wl-count' });
    const noteEl = h('p', { class: 'vpt-note vpt-wl-note' }, tr('wl.note.xrpPrimaryOnly'));
    const searchInput = h('input', {
      class: 'vpt-input',
      type: 'search',
      placeholder: tr('wl.searchPlaceholder'),
      autocomplete: 'off',
      spellcheck: 'false',
    });
    searchInput.addEventListener('input', () => {
      query = searchInput.value;
      renderList();
    });

    const mergeBtn = h('button', {
      type: 'button',
      class: 'vpt-seg-btn vpt-seg-btn-on',
      onClick: () => {
        packMode = 'merge';
        mergeBtn.classList.add('vpt-seg-btn-on');
        replaceBtn.classList.remove('vpt-seg-btn-on');
      },
    }, tr('wl.modeMerge'));
    const replaceBtn = h('button', {
      type: 'button',
      class: 'vpt-seg-btn',
      onClick: () => {
        packMode = 'replace';
        replaceBtn.classList.add('vpt-seg-btn-on');
        mergeBtn.classList.remove('vpt-seg-btn-on');
      },
    }, tr('wl.modeReplace'));

    const persist = (next) => {
      localSymbols = next;
      renderList();
      saveSettings({ watchlistSymbols: next });
    };

    const presetBtns = WATCHLIST_PRESETS.map((pack) =>
      h(
        'button',
        {
          type: 'button',
          class: 'vpt-chip vpt-wl-pack-btn',
          onClick: () => {
            const next = applyPresetPack(localSymbols, pack.id, { mode: packMode });
            persist(next);
            showToast({ message: tr('wl.loadedPack', { pack: tr(pack.labelKey) }), tone: 'success', timeoutMs: 2500 });
          },
        },
        tr(pack.labelKey),
      ),
    );

    const addCurrentBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
        onClick: () => {
          const detected = detectSymbolFromPage(ctx.symbols) || state.symbol;
          if (!detected) return;
          const next = mergeWatchlistSymbols(localSymbols, [detected]);
          persist(next);
        },
      },
      tr('wl.addCurrent'),
    );

    const clearBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
        onClick: () => persist([]),
      },
      tr('wl.clear'),
    );

    const syncOfficialBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-primary vpt-btn-xs vpt-wl-sync-btn',
        onClick: async () => {
          const count = localSymbols.length;
          if (!liveAdapter) {
            showToast({ message: tr('wl.syncLocalFallback', { n: count }), timeoutMs: 3500 });
            return;
          }
          syncOfficialBtn.disabled = true;
          syncOfficialBtn.textContent = tr('wl.syncing');
          try {
            const acctRes = await liveAdapter.fetchActiveAccounts();
            if (!acctRes?.ok || acctRes.status === 401 || acctRes.error === 'NO_VEST_SESSION') {
              showToast({ message: tr('wl.syncLocalFallback', { n: count }), timeoutMs: 3500 });
              return;
            }
            const rawAccounts = Array.isArray(acctRes.data)
              ? acctRes.data
              : acctRes.data?.accounts || acctRes.data?.items || acctRes.data?.data || [];
            const primaryAcct = rawAccounts[0];
            const accountId = primaryAcct?.accountId || primaryAcct?.id || primaryAcct?.account_id || ctx.settings.copier?.masterAccountId;
            if (!accountId) {
              showToast({ message: tr('wl.syncLocalFallback', { n: count }), timeoutMs: 3500 });
              return;
            }
            const patch = buildOfficialFavoritesPatch(localSymbols, []);
            const res = await liveAdapter.syncOfficialFavorites({
              accountId: String(accountId),
              add: patch.add,
              remove: patch.remove,
            });
            if (res?.ok) {
              showToast({ message: tr('wl.syncedOfficial', { n: patch.add.length }), tone: 'success', timeoutMs: 3500 });
            } else if (res?.status === 401 || res?.error === 'NO_VEST_SESSION') {
              showToast({ message: tr('wl.syncLocalFallback', { n: count }), timeoutMs: 3500 });
            } else {
              showToast({ message: tr('wl.syncFailed', { error: res?.error || `HTTP ${res?.status || 0}` }), timeoutMs: 4000 });
            }
          } catch (err) {
            showToast({ message: tr('wl.syncFailed', { error: String(err?.message || err) }), timeoutMs: 4000 });
          } finally {
            syncOfficialBtn.disabled = false;
            syncOfficialBtn.textContent = tr('wl.syncOfficial');
          }
        },
      },
      tr('wl.syncOfficial'),
    );

    function renderList() {
      const currentSym = normalizeWatchlistSymbol(detectSymbolFromPage(ctx.symbols) || state.symbol || '');
      const filtered = filterWatchlistSymbols(localSymbols, query);
      countEl.textContent = tr('wl.count', { n: localSymbols.length });
      listEl.textContent = '';

      if (!filtered.length) {
        listEl.append(h('p', { class: 'vpt-note vpt-wl-empty' }, tr('wl.empty')));
        return;
      }

      for (const sym of filtered) {
        const canon = normalizeWatchlistSymbol(sym);
        const label = formatWatchlistLabel(canon);
        const url = buildTradeUrl(canon);
        const isActive = currentSym && canon === currentSym;

        const openBtn = h(
          'button',
          {
            type: 'button',
            class: 'vpt-wl-open',
            title: tr('wl.openTrade'),
            onClick: () => {
              if (globalThis.location) globalThis.location.assign(url);
            },
          },
          h('span', { class: 'vpt-wl-sym' }, label),
          h('span', { class: 'vpt-wl-arrow' }, '↗'),
        );
        const rmBtn = h(
          'button',
          {
            type: 'button',
            class: 'vpt-icon-btn vpt-wl-rm',
            title: tr('wl.remove'),
            onClick: () => persist(removeWatchlistSymbol(localSymbols, canon)),
          },
          '×',
        );
        listEl.append(h('div', { class: `vpt-wl-item ${isActive ? 'vpt-wl-item-active' : ''}` }, openBtn, rmBtn));
      }
    }

    function sync() {
      localSymbols = [...(ctx.settings.watchlistSymbols || [])];
      renderList();
    }

    const el = h(
      'div',
      { class: 'vpt-tab-body' },
      h(
        'div',
        { class: 'vpt-row vpt-row-between' },
        h('h4', { class: 'vpt-sub' }, tr('wl.title')),
        h('div', { class: 'vpt-row' }, addCurrentBtn, clearBtn),
      ),
      h(
        'div',
        { class: 'vpt-section-card' },
        h(
          'div',
          { class: 'vpt-row vpt-row-between' },
          h('span', { class: 'vpt-section-title' }, tr('wl.presets')),
          h('div', { class: 'vpt-seg vpt-seg-2' }, mergeBtn, replaceBtn),
        ),
        h('div', { class: 'vpt-row vpt-row-wrap' }, ...presetBtns),
        noteEl,
      ),
      h('div', { class: 'vpt-row vpt-row-between' }, searchInput, countEl),
      h('div', { class: 'vpt-row' }, syncOfficialBtn),
      listEl,
    );

    sync();
    return { el, sync, destroy() {} };
  }

  // ------------------------------------------------------------------ quick settings tab (4 categorized sub-tabs)
  function buildSettingsTab() {
    // ---- General sub-tab controls ----
    const execModeBadge = h('span', { class: 'vpt-mode-badge vpt-mode-dry' }, tr('mode.dryRun'));
    const execSessionTag = h('span', { class: 'vpt-exec-session' }, '');
    const execSwitchBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-xs',
        onClick: () => {
          const nextLive = !(isCopierLive(ctx.settings) || isAutoBeLive(ctx.settings));
          saveSettings(buildExecutionModePatch(ctx.settings, nextLive));
          showToast({
            message: tr(nextLive ? 'mode.switchedLive' : 'mode.switchedDryRun'),
            tone: nextLive ? 'success' : 'info',
            timeoutMs: 3500,
          });
        },
      },
      tr('mode.switchToLive'),
    );

    const langSel = h(
      'select',
      {
        class: 'vpt-select',
        onChange: (e) => saveSettings({ locale: normalizeLocale(e.target.value) }),
      },
      ...SUPPORTED_LOCALES.map((l) => h('option', { value: l }, LOCALE_LABELS[l])),
    );

    const themeBtns = {};
    const themeGrid = h(
      'div',
      { class: 'vpt-theme-grid' },
      ...THEMES.map((id) => {
        const btn = h(
          'button',
          {
            type: 'button',
            class: 'vpt-theme-pill',
            onClick: () => saveSettings({ theme: id }),
          },
          h('span', { class: 'vpt-theme-dot', style: { background: THEME_SWATCHES[id] } }),
          h('span', { class: 'vpt-theme-name' }, tr(`theme.${id}`)),
        );
        themeBtns[id] = btn;
        return btn;
      }),
    );

    const resetPosBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
        onClick: () => {
          localPosition = null;
          dockState = writeMagneticDockState({ zone: null, linked: false, order: 'hud-left' });
          updateCapsuleBadge();
          emitDockSync({ type: 'unlink', linked: false });
          applyPosition(null);
          saveSettings({ hudPosition: null, copyMonitorPosition: null });
        },
      },
      tr('hud.resetPos'),
    );

    // Multi-Currency Reference Display (General tab)
    const currencySel = h(
      'select',
      {
        class: 'vpt-select',
        'aria-label': tr('currency.label'),
        onChange: (e) => {
          saveSettings({ displayCurrency: normalizeDisplayCurrency(e.target.value) });
        },
      },
      ...DISPLAY_CURRENCIES.map((code) => h('option', { value: code }, `${code} (${CURRENCY_SYMBOLS[code]})`)),
    );
    const customFxInput = h('input', {
      class: 'vpt-input vpt-fx-rate-input',
      type: 'text',
      inputmode: 'decimal',
      autocomplete: 'off',
      spellcheck: 'false',
    });
    customFxInput.addEventListener('change', () => {
      const code = normalizeDisplayCurrency(ctx.settings?.displayCurrency);
      if (code === 'USD') return;
      const nextRates = sanitizeCustomFxRates(ctx.settings?.customFxRates);
      const rawStr = customFxInput.value.trim();
      if (!rawStr) {
        delete nextRates[code];
      } else {
        const n = parseNumber(rawStr);
        if (Number.isFinite(n) && n > 0 && n <= 1_000_000) {
          nextRates[code] = Number(n.toFixed(6));
        } else {
          delete nextRates[code];
        }
      }
      saveSettings({ customFxRates: nextRates });
    });
    const resetFxBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
        onClick: () => {
          const code = normalizeDisplayCurrency(ctx.settings?.displayCurrency);
          if (code === 'USD') return;
          const nextRates = sanitizeCustomFxRates(ctx.settings?.customFxRates);
          delete nextRates[code];
          customFxInput.value = '';
          saveSettings({ customFxRates: nextRates });
        },
      },
      tr('currency.resetRate'),
    );
    const customFxRow = h(
      'div',
      { class: 'vpt-field vpt-fx-rate-field' },
      h('span', { class: 'vpt-field-label' }, tr('currency.customRate')),
      h('div', { class: 'vpt-row vpt-fx-rate-row' }, customFxInput, resetFxBtn),
    );
    const currencyCard = h(
      'div',
      { class: 'vpt-section-card vpt-currency-card' },
      h('h4', { class: 'vpt-section-title' }, tr('currency.title')),
      h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('currency.label')), currencySel),
      customFxRow,
      h('p', { class: 'vpt-note vpt-currency-disclaimer' }, tr('currency.disclaimer')),
    );

    const layoutAndDeviceSection = buildLayoutAndDeviceSection({
      getSettings: () => ctx.settings,
      saveSettings,
      showCapsuleToggle: false,
    });
    const copyMonitorSettingsSection = buildCopyMonitorSettingsSection({
      getSettings: () => ctx.settings,
      saveSettings,
    });
    const keepAwakeSection = buildKeepAwakeSection({
      getSettings: () => ctx.settings,
      saveSettings,
    });

    // News translator engine & optional DeepL key (compact card in General)
    const ntEngineSel = h(
      'select',
      {
        class: 'vpt-select',
        onChange: (e) => saveSettings({ newsTranslateEngine: e.target.value }),
      },
      ...NEWS_TRANSLATE_ENGINES.map((eng) => h('option', { value: eng }, tr(`nt.engine.${eng}`))),
    );
    const deeplKeyInput = h('input', {
      class: 'vpt-input',
      type: 'password',
      autocomplete: 'off',
      placeholder: tr('nt.deeplKeyPlaceholder'),
    });
    deeplKeyInput.addEventListener('change', () => saveSettings({ deeplApiKey: deeplKeyInput.value.trim() }));
    const deeplField = h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('nt.deeplKey')), deeplKeyInput);
    const ntPermHint = h('p', { class: 'vpt-note' }, tr('nt.permMissing'));

    // ---- Modules sub-tab controls (Core + Optional) ----
    const toggleBoxes = {};
    const makeFlagToggle = (flag, label) => {
      const { row, input } = buildToggleRow(label, false, (checked) => {
        saveSettings(buildFeatureTogglePatch(ctx.settings, flag, checked));
      });
      toggleBoxes[flag] = input;
      return row;
    };
    const makeFeatToggle = (featKey, label) => {
      const { row, input } = buildToggleRow(label, false, (checked) => {
        saveSettings(buildFeatureTogglePatch(ctx.settings, featKey, checked));
      });
      return { row, input };
    };

    const floatingCapsuleToggle = makeFeatToggle('floatingCapsule', tr('popup.feat.floatingCapsule'));
    const chartVisualsToggle = makeFeatToggle('chartVisuals', tr('popup.feat.chartVisuals'));
    const coreModuleRows = [
      makeFlagToggle('tradeCopierEnabled', tr('popup.feat.copier')),
      makeFlagToggle('copyMonitorEnabled', tr('popup.feat.copyMonitor')),
      floatingCapsuleToggle.row,
      chartVisualsToggle.row,
    ];

    const workspacesToggle = makeFeatToggle('workspaces', tr('popup.feat.workspaces'));
    const accountLockToggle = makeFeatToggle('accountLock', tr('popup.feat.accountLock'));
    const compactModeToggle = buildToggleRow(tr('tweaks.compactMode'), false, (checked) => {
      saveSettings({ uiTweaks: { ...(ctx.settings?.uiTweaks || {}), compactMode: checked } });
    });
    const accountAccentBarToggle = buildToggleRow(tr('tweaks.accountAccentBar'), false, (checked) => {
      saveSettings({ uiTweaks: { ...(ctx.settings?.uiTweaks || {}), accountAccentBar: checked } });
    });

    // Per-tab Account Lock quick control (shown inside Modules when Account Lock is ON)
    const lockStatusEl = h('span', { class: 'vpt-note vpt-lock-inline-status' }, '');
    const lockToggleBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-xs',
        onClick: () => {
          const lockCtrl = getAccountLock?.();
          if (!lockCtrl) return;
          const st = lockCtrl.getState();
          if (st.locked) {
            lockCtrl.unlock();
          } else {
            lockCtrl.lockAccount({});
          }
          sync();
        },
      },
      tr('lock.lockCurrent'),
    );
    const lockActionRow = h('div', { class: 'vpt-field-row vpt-lock-inline-row' }, lockStatusEl, lockToggleBtn);

    const optionalModuleRows = [
      makeFlagToggle('riskPanelEnabled', tr('popup.feat.risk')),
      makeFlagToggle('translationEnabled', tr('popup.feat.translation')),
      makeFlagToggle('newsTranslateEnabled', tr('popup.feat.newsTranslate')),
      makeFlagToggle('redFolderEnabled', tr('popup.feat.redFolder')),
      makeFlagToggle('watchlistEnabled', tr('popup.feat.watchlist')),
      workspacesToggle.row,
      accountLockToggle.row,
      lockActionRow,
      makeFlagToggle('autoBeEnabled', tr('popup.feat.autoBe')),
      compactModeToggle.row,
      accountAccentBarToggle.row,
    ];

    // ---- Chart sub-tab controls ----
    const chartVisualsSection = buildChartVisualsSection({
      getSettings: () => ctx.settings,
      saveSettings,
    });

    // ---- Support & Diagnostics sub-tab controls ----
    const couponSwapRow = makeFlagToggle('couponSwapEnabled', tr('popup.feat.coupon', { code: SUPPORT_CODE }));
    const partnerCodesToggle = makeFeatToggle('partnerCodes', tr('popup.feat.partnerCodes'));
    const updateNotifierToggle = makeFeatToggle('updateNotifier', tr('popup.feat.updateNotifier'));
    const partnerCodesSection = buildPartnerCodesSection({
      getSettings: () => ctx.settings,
    });
    const mcpSection = buildMcpSection({
      getSettings: () => ctx.settings,
      saveSettings,
      getMcpStatus,
    });

    const makeDiag = async () => {
      const [recentErrors, bridgeStatus] = await Promise.all([
        getErrorLog(MAX_DIAGNOSTICS_ERRORS),
        typeof getBridgeStatus === 'function' ? Promise.resolve(getBridgeStatus()).catch(() => null) : Promise.resolve(null),
      ]);
      return buildSanitizedDiagnostics({
        settings: ctx.settings,
        manifestVersion: getManifestVersion(),
        userAgent: globalThis.navigator?.userAgent || '',
        currentPath: globalThis.location?.pathname || '',
        recentErrors,
        bridgeStatus,
      });
    };

    const reportGithubBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-primary',
        onClick: async () => {
          const url = buildGitHubIssueUrl(await makeDiag());
          globalThis.open?.(url, '_blank', 'noopener,noreferrer');
        },
      },
      tr('report.github'),
    );

    const copyDiagBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn',
        onClick: async () => {
          try {
            const md = formatDiagnosticsMarkdown(await makeDiag());
            const ok = await copyTextToClipboard(md);
            showToast({
              message: tr(ok ? 'report.copied' : 'report.copyFailed'),
              tone: ok ? 'success' : 'info',
              timeoutMs: 4000,
            });
          } catch {
            showToast({ message: tr('report.copyFailed'), timeoutMs: 4000 });
          }
        },
      },
      tr('report.copy'),
    );

    // Local PII-scrubbed Error Log viewer & clear control
    let errLogOpen = false;
    let errLogEntries = [];
    const errLogList = h('ul', { class: 'vpt-errlog-list', style: { display: 'none' } });
    const errLogToggleBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
        onClick: async () => {
          errLogOpen = !errLogOpen;
          await refreshErrorLog();
        },
      },
      tr('errlog.view', { n: 0 }),
    );
    const errLogClearBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
        onClick: async () => {
          await clearErrorLog();
          await refreshErrorLog();
          showToast({ message: tr('errlog.cleared'), tone: 'info', timeoutMs: 3000 });
        },
      },
      tr('errlog.clear'),
    );

    const withdrawBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-danger vpt-btn-full',
        onClick: async () => {
          await saveSettings(buildWithdrawPatch());
          showToast({ message: tr('popup.withdrawn'), timeoutMs: 4000 });
        },
      },
      tr('popup.withdraw'),
    );

    async function refreshErrorLog() {
      errLogEntries = await getErrorLog();
      const count = errLogEntries.length;
      errLogToggleBtn.textContent = tr(errLogOpen ? 'errlog.hide' : 'errlog.view', { n: count });
      errLogClearBtn.disabled = count === 0;
      errLogList.style.display = errLogOpen ? 'block' : 'none';
      if (!errLogOpen) return;
      errLogList.textContent = '';
      if (!count) {
        errLogList.append(h('li', { class: 'vpt-errlog-empty' }, tr('errlog.empty')));
        return;
      }
      const recent = errLogEntries.slice(-MAX_DIAGNOSTICS_ERRORS).reverse();
      for (const entry of recent) {
        const meta = `${entry.ts.slice(11, 19)} [${entry.module}] ${entry.type}`;
        errLogList.append(
          h(
            'li',
            { class: 'vpt-errlog-item' },
            h('div', { class: 'vpt-errlog-meta' }, meta, entry.source ? ` · ${entry.source}` : ''),
            h('div', { class: 'vpt-errlog-msg' }, entry.message || '—'),
          ),
        );
      }
    }

    // ---- 4 Categorized Settings Panes ----
    const generalPane = h(
      'div',
      { class: 'vpt-settings-pane', 'data-settings-pane': 'general' },
      h(
        'div',
        { class: 'vpt-section-card vpt-exec-card' },
        h(
          'div',
          { class: 'vpt-field-row' },
          h('div', { class: 'vpt-row vpt-row-wrap' }, h('h4', { class: 'vpt-section-title' }, tr('mode.label')), execModeBadge),
          execSwitchBtn,
        ),
        execSessionTag,
      ),
      h(
        'div',
        { class: 'vpt-section-card' },
        h('div', { class: 'vpt-field-row' }, h('h4', { class: 'vpt-section-title' }, tr('hud.settings.appearance')), resetPosBtn),
        h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('popup.language')), langSel),
        h('div', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('theme.label')), themeGrid),
      ),
      currencyCard,
      layoutAndDeviceSection.el,
      keepAwakeSection.el,
      copyMonitorSettingsSection.el,
      h(
        'div',
        { class: 'vpt-section-card' },
        h('h4', { class: 'vpt-section-title' }, tr('nt.title')),
        h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('nt.engine')), ntEngineSel),
        deeplField,
        ntPermHint,
      ),
    );

    const modulesPane = h(
      'div',
      { class: 'vpt-settings-pane', 'data-settings-pane': 'modules' },
      h(
        'div',
        { class: 'vpt-section-card' },
        h('h4', { class: 'vpt-section-title' }, tr('settings.modules.core')),
        ...coreModuleRows,
      ),
      h(
        'div',
        { class: 'vpt-section-card' },
        h('h4', { class: 'vpt-section-title' }, tr('settings.modules.optional')),
        ...optionalModuleRows,
      ),
    );

    const chartPane = h(
      'div',
      { class: 'vpt-settings-pane', 'data-settings-pane': 'chart' },
      chartVisualsSection.el,
    );

    const supportPane = h(
      'div',
      { class: 'vpt-settings-pane', 'data-settings-pane': 'support' },
      h(
        'div',
        { class: 'vpt-section-card' },
        h('h4', { class: 'vpt-section-title' }, tr('settings.support.toggles')),
        couponSwapRow,
        partnerCodesToggle.row,
        updateNotifierToggle.row,
      ),
      partnerCodesSection.el,
      mcpSection.el,
      h(
        'div',
        { class: 'vpt-section-card' },
        h('h4', { class: 'vpt-section-title' }, tr('report.title')),
        h('div', { class: 'vpt-report-actions' }, reportGithubBtn, copyDiagBtn),
        h('p', { class: 'vpt-note' }, tr('report.privacyHint')),
        h(
          'div',
          { class: 'vpt-errlog-box' },
          h('div', { class: 'vpt-field-row' }, errLogToggleBtn, errLogClearBtn),
          errLogList,
          h('p', { class: 'vpt-note' }, tr('errlog.privacyNote')),
        ),
      ),
      h(
        'div',
        { class: 'vpt-section-card' },
        h('h4', { class: 'vpt-section-title' }, tr('settings.consent.title')),
        h('p', { class: 'vpt-note' }, tr('legal.mtDisclaimer')),
        withdrawBtn,
      ),
    );

    const panes = {
      general: generalPane,
      modules: modulesPane,
      chart: chartPane,
      support: supportPane,
    };

    const showSubtab = (id) => {
      const resolved = settingsSubtabState.setActive(id);
      subtabsBar.setActive(resolved);
      for (const [k, pane] of Object.entries(panes)) {
        pane.style.display = k === resolved ? 'flex' : 'none';
      }
      if (resolved === 'support') void refreshErrorLog();
    };

    const subtabsBar = buildSettingsSubtabsBar({
      locale: loc(),
      activeTab: settingsSubtabState.getActive(),
      onSelect: showSubtab,
    });

    function sync() {
      const s = ctx.settings;
      const isLive = isCopierLive(s) || isAutoBeLive(s);
      execModeBadge.textContent = isLive ? tr('mode.live') : tr('mode.dryRun');
      execModeBadge.className = `vpt-mode-badge ${isLive ? 'vpt-mode-live' : 'vpt-mode-dry'}`;
      execSwitchBtn.textContent = isLive ? tr('mode.switchToDryRun') : tr('mode.switchToLive');
      execSwitchBtn.className = `vpt-btn vpt-btn-xs ${isLive ? '' : 'vpt-btn-primary'}`;
      execSessionTag.textContent = isLive ? (getHasSession() ? tr('mode.liveConnected') : tr('mode.liveLoggedOut')) : '';
      execSessionTag.style.display = isLive ? 'block' : 'none';
      langSel.value = s.locale;
      const activeCcy = normalizeDisplayCurrency(s.displayCurrency);
      currencySel.value = activeCcy;
      customFxRow.style.display = activeCcy === 'USD' ? 'none' : 'flex';
      if (activeCcy !== 'USD') {
        const customVal = s.customFxRates?.[activeCcy];
        customFxInput.placeholder = `${DEFAULT_FX_RATES[activeCcy]}`;
        if (document.activeElement !== customFxInput) {
          customFxInput.value = typeof customVal === 'number' && customVal > 0 ? String(customVal) : '';
        }
        resetFxBtn.disabled = !(typeof customVal === 'number' && customVal > 0);
      }
      for (const [id, btn] of Object.entries(themeBtns)) {
        btn.classList.toggle('vpt-theme-pill-on', (s.theme || DEFAULT_THEME) === id);
      }
      for (const [flag, box] of Object.entries(toggleBoxes)) {
        box.checked = s[flag] === true;
      }
      floatingCapsuleToggle.input.checked = s.features?.floatingCapsule !== false;
      chartVisualsToggle.input.checked = s.features?.chartVisuals === true;
      workspacesToggle.input.checked = s.features?.workspaces === true;
      accountLockToggle.input.checked = s.features?.accountLock === true;
      partnerCodesToggle.input.checked = s.features?.partnerCodes === true;
      updateNotifierToggle.input.checked = s.features?.updateNotifier === true;
      compactModeToggle.input.checked = s.uiTweaks?.compactMode === true;
      accountAccentBarToggle.input.checked = s.uiTweaks?.accountAccentBar === true;

      layoutAndDeviceSection.sync();
      keepAwakeSection.sync();
      chartVisualsSection.sync();
      copyMonitorSettingsSection.sync();
      partnerCodesSection.sync();
      mcpSection.sync();

      const lockActive = isFeatureActive(s, 'accountLock');
      lockActionRow.style.display = lockActive ? 'flex' : 'none';
      const lockCtrl = getAccountLock?.();
      const lockState = lockCtrl?.getState?.();
      if (lockState?.locked) {
        lockStatusEl.textContent = tr('lock.statusLocked', { account: lockState.label || lockState.lockedAccountId });
        lockToggleBtn.textContent = tr('lock.unlockTab');
        lockToggleBtn.className = 'vpt-btn vpt-btn-xs';
      } else {
        lockStatusEl.textContent = lockState?.currentAccountId
          ? tr('lock.statusUnlocked', { account: lockState.currentAccountId })
          : tr('lock.statusNone');
        lockToggleBtn.textContent = tr('lock.lockCurrent');
        lockToggleBtn.className = 'vpt-btn vpt-btn-primary vpt-btn-xs';
      }
      lockToggleBtn.disabled = !lockActive;

      const eng = s.newsTranslateEngine || DEFAULT_NEWS_TRANSLATE_ENGINE;
      ntEngineSel.value = eng;
      deeplField.style.display = eng === 'deepl_free' ? 'flex' : 'none';
      ntPermHint.style.display = eng === 'chrome_builtin' ? 'none' : 'block';
      if (document.activeElement !== deeplKeyInput) deeplKeyInput.value = s.deeplApiKey || '';
      void refreshErrorLog();
    }

    const el = h(
      'div',
      { class: 'vpt-tab-body vpt-settings-root' },
      subtabsBar.el,
      generalPane,
      modulesPane,
      chartPane,
      supportPane,
    );

    showSubtab(settingsSubtabState.getActive());
    sync();
    return {
      el,
      sync,
      destroy() {
        layoutAndDeviceSection.destroy();
        keepAwakeSection.destroy();
        chartVisualsSection.destroy();
        copyMonitorSettingsSection.destroy();
        partnerCodesSection.destroy();
        mcpSection.destroy();
      },
    };
  }

  // ------------------------------------------------------------------ shell
  const onPageInput = debounce((e) => {
    if (e.target?.closest?.('[data-vpt-ui]')) return;
    if (!collapsed && activeTab === 'risk') riskApi?.sync();
  }, 150);

  const onResize = debounce(() => {
    if (localPosition) applyPosition(localPosition);
  }, 80);

  function applyDisplayState(s) {
    if (!root || !s) return;
    const display = resolveHudDisplayState(s);
    collapsed = display.mode !== 'expanded';
    root.classList.toggle('vpt-collapsed', collapsed);
    root.style.display = display.visible ? '' : 'none';
  }

  function setCollapsed(nextCollapsed) {
    const next = !!nextCollapsed;
    if (!root) return;
    if (!next) {
      collapsed = false;
      root.classList.remove('vpt-collapsed');
      root.style.display = '';
      if (localPosition) applyPosition(localPosition);
      saveSettings({ hudVisible: true, hudCollapsed: false });
      requestLayoutReflow('hud-expand');
      if (activeTab === 'risk') riskApi?.sync();
      if (activeTab === 'watchlist') watchlistApi?.sync();
      if (activeTab === 'workspaces') workspacesApi?.sync();
      if (activeTab === 'settings') settingsApi?.sync();
      return;
    }
    const nextState = resolveHudDisplayState({ ...ctx.settings, hudCollapsed: true });
    collapsed = true;
    root.classList.toggle('vpt-collapsed', true);
    root.style.display = nextState.visible ? '' : 'none';
    if (localPosition) applyPosition(localPosition);
    saveSettings({ hudCollapsed: true });
    requestLayoutReflow('hud-collapse');
  }

  function build() {
    const s = ctx.settings;
    const tabs = [];
    if (isFeatureActive(s, 'riskPanel')) tabs.push(['risk', tr('hud.tab.risk')]);
    if (isFeatureActive(s, 'watchlist')) tabs.push(['watchlist', tr('hud.tab.watchlist')]);
    if (isFeatureActive(s, 'workspaces')) tabs.push(['workspaces', tr('hud.tab.workspaces')]);
    if (isFeatureActive(s, 'autoBe')) tabs.push(['autoBe', tr('hud.tab.autoBe')]);
    if (isFeatureActive(s, 'tradeCopier')) tabs.push(['copier', tr('hud.tab.copier')]);
    tabs.push(['settings', tr('hud.tab.settings')]);
    if (!tabs.some(([id]) => id === activeTab)) activeTab = tabs[0][0];

    riskApi?.destroy();
    riskApi = null;
    watchlistApi?.destroy();
    watchlistApi = null;
    workspacesApi?.destroy();
    workspacesApi = null;
    capsuleWsApi?.destroy();
    capsuleWsApi = null;
    settingsApi?.destroy();
    settingsApi = null;
    updateBannerApi?.destroy();
    updateBannerApi = null;
    root.textContent = '';

    localPosition = s.hudPosition || null;
    root.dataset.dock = s.hudDock;
    root.dataset.vptTheme = s.theme || DEFAULT_THEME;
    applyDisplayState(s);

    const deps = {
      getSettings: () => ctx.settings,
      saveSettings,
      getSymbol: () => state.symbol,
      getSymbolSpec,
      liveAdapter,
      getHasSession,
    };
    const panels = {};
    if (tabs.some(([id]) => id === 'risk')) {
      riskApi = buildRiskTab();
      panels.risk = riskApi;
    }
    if (tabs.some(([id]) => id === 'watchlist')) {
      watchlistApi = buildWatchlistTab();
      panels.watchlist = watchlistApi;
    }
    const wsDeps = {
      getSettings: () => ctx.settings,
      saveSettings,
      getWorkspaces: () => ctx.workspaces || [],
      persistWorkspaces,
      getActiveWorkspaceId: () => ctx.activeWorkspaceId || null,
      setActiveWorkspaceId,
      getCurrentSymbol: () => detectSymbolFromPage(ctx.symbols) || state.symbol || '',
      getCurrentRiskUsd: () => state.riskUsd,
      setRiskUsd: (v) => {
        state.riskUsd = String(v);
        riskApi?.setRiskUsd?.(v);
      },
      liveAdapter,
      getHasSession,
      accountLock: getAccountLock?.() || null,
    };
    if (tabs.some(([id]) => id === 'workspaces')) {
      workspacesApi = buildWorkspacesTab(wsDeps);
      panels.workspaces = workspacesApi;
    }
    if (tabs.some(([id]) => id === 'autoBe')) panels.autoBe = buildAutoBeTab(deps);
    if (tabs.some(([id]) => id === 'copier')) panels.copier = buildCopierTab(deps);
    settingsApi = buildSettingsTab();
    panels.settings = settingsApi;

    const bodies = {};
    const tabBtns = {};
    const show = (id) => {
      activeTab = id;
      for (const [k, el] of Object.entries(bodies)) el.style.display = k === id ? 'block' : 'none';
      for (const [k, el] of Object.entries(tabBtns)) el.classList.toggle('vpt-tab-on', k === id);
      if (id === 'risk') riskApi?.sync();
      if (id === 'watchlist') watchlistApi?.sync();
      if (id === 'workspaces') workspacesApi?.sync();
      if (id === 'settings') settingsApi?.sync();
    };

    // Collapsed draggable floating capsule + optional 1-click workspace switcher pill + linked detach button
    capsuleRiskEl = h('span', { class: 'vpt-capsule-badge' }, state.lastRiskBadge);
    capsuleUpdateEl = h('span', { class: 'vpt-capsule-update' }, '');
    capsuleDetachBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-link-detach-btn',
        title: tr('dock.linkedTitle'),
        'aria-label': tr('dock.linkedTitle'),
        style: { display: dockState.linked ? 'inline-flex' : 'none' },
        onClick: (e) => {
          e.stopPropagation();
          detachLinkedPair({ notify: true });
        },
      },
      '🔗',
    );
    updateCapsuleBadge();
    const capsule = h(
      'button',
      {
        id: 'vpt-capsule',
        type: 'button',
        class: 'vpt-capsule',
        title: tr('hud.capsule.dragHint'),
        'aria-label': tr('hud.expand'),
      },
      h('span', { class: 'vpt-capsule-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'vpt-capsule-label' }, tr('hud.capsule.label')),
      capsuleUpdateEl,
      capsuleRiskEl,
      h('span', { class: 'vpt-capsule-chevron', 'aria-hidden': 'true' }, '▴'),
    );
    attachDrag(capsule, { onClick: () => setCollapsed(false), isCapsule: true });

    if (isFeatureActive(s, 'workspaces')) {
      capsuleWsApi = buildCapsuleWorkspaceSwitcher({
        getSettings: () => ctx.settings,
        getWorkspaces: () => ctx.workspaces || [],
        getActiveWorkspaceId: () => ctx.activeWorkspaceId || null,
        onApplyWorkspace: (ws) => void applyWorkspaceToSession(ws, wsDeps),
        onOpenManage: () => {
          setCollapsed(false);
          show('workspaces');
        },
      });
    }
    const capsuleWrap = h(
      'div',
      { class: 'vpt-capsule-wrap' },
      capsule,
      capsuleDetachBtn,
      capsuleWsApi ? capsuleWsApi.buttonEl : null,
      capsuleWsApi ? capsuleWsApi.popoverEl : null,
    );

    // Expanded panel header (also draggable)
    const collapseAllBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-icon-btn',
        title: tr('hud.collapseAll'),
        'aria-label': tr('hud.collapseAll'),
        onClick: () => triggerCollapseAll(),
      },
      '⊟',
    );
    const resetLayoutBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-icon-btn',
        title: tr('hud.resetLayout'),
        'aria-label': tr('hud.resetLayout'),
        onClick: () => {
          localPosition = null;
          dockState = writeMagneticDockState({ zone: null, linked: false, order: 'hud-left' });
          updateCapsuleBadge();
          emitDockSync({ type: 'unlink', linked: false });
          applyPosition(null);
          triggerResetLayout();
        },
      },
      '↺',
    );
    const collapseBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-icon-btn',
        title: tr('hud.collapse'),
        'aria-label': tr('hud.collapse'),
        onClick: () => setCollapsed(true),
      },
      '–',
    );
    const dockBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-icon-btn',
        title: tr('hud.dock'),
        'aria-label': tr('hud.dock'),
        onClick: () => {
          localPosition = null;
          applyPosition(null);
          const next = DOCK_POSITIONS[(DOCK_POSITIONS.indexOf(root.dataset.dock) + 1) % DOCK_POSITIONS.length];
          root.dataset.dock = next;
          saveSettings({ hudDock: next, hudPosition: null });
          requestLayoutReflow('hud-dock');
        },
      },
      '⤢',
    );

    const hideBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-icon-btn',
        title: tr('hud.hide'),
        'aria-label': tr('hud.hide'),
        onClick: () => saveSettings({ hudVisible: false }),
      },
      '×',
    );

    const header = h(
      'div',
      { class: 'vpt-hud-header', title: tr('hud.capsule.dragHint') },
      h('span', { class: 'vpt-hud-logo' }, 'V'),
      h('span', { class: 'vpt-hud-title' }, t(loc(), 'app.name')),
      h('span', { class: 'vpt-spacer' }),
      resetLayoutBtn,
      collapseAllBtn,
      dockBtn,
      collapseBtn,
      hideBtn,
    );
    attachDrag(header);

    const tabBar = h('div', { class: 'vpt-tabs' });
    for (const [id, label] of tabs) {
      const isLiveTab = (id === 'autoBe' && isAutoBeLive(s)) || (id === 'copier' && isCopierLive(s));
      tabBtns[id] = h(
        'button',
        { type: 'button', class: 'vpt-tab', onClick: () => show(id) },
        label,
        id === 'autoBe' || id === 'copier'
          ? h('span', { class: `vpt-tab-beta ${isLiveTab ? 'vpt-tab-live' : 'vpt-tab-dry'}` }, isLiveTab ? 'LIVE' : 'DRY')
          : null,
      );
      tabBar.append(tabBtns[id]);
    }
    updateBannerApi = buildUpdateBanner({
      getSettings: () => ctx.settings,
      getUpdateState: () => ctx.updateState,
      saveSettings,
    });

    const body = h('div', { class: 'vpt-hud-body' });
    for (const [id] of tabs) {
      bodies[id] = h('div', { class: 'vpt-tab-pane' }, panels[id].el);
      body.append(bodies[id]);
    }
    root.append(capsuleWrap, header, updateBannerApi.el, tabBar, body);
    show(activeTab);
    applyPosition(localPosition);
    requestLayoutReflow('hud-build');
  }

  return {
    update(next) {
      ctx = next;
      const s = ctx.settings;
      if (!root) {
        root = h('div', { id: 'vpt-hud', class: 'vpt-hud', 'data-vpt-ui': '1', 'data-vpt-theme': s.theme || DEFAULT_THEME });
        document.documentElement.append(root);
        document.addEventListener('input', onPageInput, true);
        globalThis.addEventListener?.('resize', onResize);
        globalThis.window?.addEventListener?.(MAGNETIC_DOCK_SYNC_EVENT, onExternalDockSync);
        timer = setInterval(() => {
          if (!collapsed && activeTab === 'risk') riskApi?.sync();
        }, 1000);
      }
      const key = [
        s.locale,
        isFeatureActive(s, 'riskPanel'),
        isFeatureActive(s, 'watchlist'),
        isFeatureActive(s, 'workspaces'),
        isFeatureActive(s, 'accountLock'),
        isFeatureActive(s, 'autoBe'),
        isFeatureActive(s, 'tradeCopier'),
        s.executionMode,
        isAutoBeLive(s),
        isCopierLive(s),
      ].join('|');
      if (key !== uiKey) {
        uiKey = key;
        build();
      } else {
        // settings changed in popup/settings tab: keep focus & inputs, refresh derived values
        root.dataset.dock = s.hudDock;
        root.dataset.vptTheme = s.theme || DEFAULT_THEME;
        applyDisplayState(s);
        const posChanged =
          (!!localPosition !== !!s.hudPosition) ||
          (localPosition && s.hudPosition && (localPosition.x !== s.hudPosition.x || localPosition.y !== s.hudPosition.y));
        if (posChanged) {
          localPosition = s.hudPosition || null;
          applyPosition(localPosition);
        }
        riskApi?.sync();
        watchlistApi?.sync();
        workspacesApi?.sync();
        capsuleWsApi?.sync();
        settingsApi?.sync();
        updateBannerApi?.sync();
        updateCapsuleBadge();
      }
    },
    destroy() {
      if (timer) clearInterval(timer);
      timer = null;
      document.removeEventListener('input', onPageInput, true);
      globalThis.removeEventListener?.('resize', onResize);
      globalThis.window?.removeEventListener?.(MAGNETIC_DOCK_SYNC_EVENT, onExternalDockSync);
      hideSnapGhost();
      riskApi?.destroy();
      watchlistApi?.destroy();
      workspacesApi?.destroy();
      capsuleWsApi?.destroy();
      settingsApi?.destroy();
      updateBannerApi?.destroy();
      root?.remove();
      root = null;
      capsuleRiskEl = null;
      capsuleUpdateEl = null;
      capsuleDetachBtn = null;
      uiKey = '';
    },
  };
}
