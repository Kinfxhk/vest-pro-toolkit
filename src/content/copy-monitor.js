// Independent Floating "Trade Copy Monitor" Window.
// Supports 3 modes (Expanded / Mini Pill / Hidden), draggable saved position, combined Total uPnL,
// All BE, 2-click 4s-confirm Flatten All, per-account BE / 2-click Close / Pause / Daily Max Loss & Profit Lock Guards,
// and realistic Dry-Run sample preview data. Pure DOM construction, zero top-level DOM/chrome access.
import { DEFAULT_THEME, DEFAULT_COPY_MONITOR_MODE } from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import { fmtUsd, fmtNum, fmtQty, parseNumber } from '../shared/format.js';
import {
  summarizeAccounts,
  applyAccountAction,
  createSampleMonitorAccounts,
  buildAccountsFromCopierSettings,
} from '../shared/copy-monitor-state.js';
import { h, debounce, showToast } from './dom-utils.js';
import { clampHudPosition } from './risk-panel.js';

const DRAG_THRESHOLD_PX = 4;
const CONFIRM_TIMEOUT_MS = 4000;

/**
 * Create the floating Trade Copy Monitor controller.
 * @param {{ saveSettings:(patch:object)=>Promise<void> }} deps
 */
export function createCopyMonitor({ saveSettings }) {
  let settings = null;
  let root = null;
  let localPosition = null;
  let mode = DEFAULT_COPY_MONITOR_MODE; // 'expanded' | 'mini' | 'hidden'
  let sampleAccounts = createSampleMonitorAccounts();
  let liveAccounts = [];
  let expandedGuards = new Set(); // accountIds with guard config drawer open

  // 2-click safety confirm state (4s auto-reset)
  let flattenArmed = false;
  let flattenTimer = null;
  const closeArmed = new Map(); // accountId -> timeoutId

  const loc = () => settings?.locale || 'zh-HK';
  const tr = (k, v) => t(loc(), k, v);

  function isSamplePreview() {
    if (!settings) return true;
    const isLive = settings.copier?.liveExecution === true;
    return !isLive && settings.copyMonitorSamplePreview !== false;
  }

  function getActiveAccounts() {
    return isSamplePreview() ? sampleAccounts : liveAccounts;
  }

  function setActiveAccounts(next) {
    if (isSamplePreview()) sampleAccounts = next;
    else liveAccounts = next;
  }

  function clearConfirmTimers() {
    if (flattenTimer) clearTimeout(flattenTimer);
    flattenTimer = null;
    flattenArmed = false;
    for (const tid of closeArmed.values()) clearTimeout(tid);
    closeArmed.clear();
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
    const rect = root.getBoundingClientRect?.() || {
      width: mode === 'mini' ? 280 : 520,
      height: mode === 'mini' ? 36 : 320,
    };
    const w = rect.width || (mode === 'mini' ? 280 : 520);
    const hVal = rect.height || (mode === 'mini' ? 36 : 320);
    const clamped = clampHudPosition(pos, {
      viewportWidth: globalThis.window?.innerWidth || 1512,
      viewportHeight: globalThis.window?.innerHeight || 770,
      width: w,
      height: hVal,
      margin: 8,
    });
    if (!clamped) return;
    localPosition = clamped;
    root.dataset.positioned = '1';
    root.style.left = `${clamped.x}px`;
    root.style.top = `${clamped.y}px`;
    root.style.right = 'auto';
    root.style.bottom = 'auto';
  }

  function attachDrag(handleEl, { onClick } = {}) {
    let dragging = false;
    let moved = false;
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let origX = 0;
    let origY = 0;

    const onPointerDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (e.target?.closest?.('button, input, select')) return;
      const rect = root.getBoundingClientRect();
      dragging = true;
      moved = false;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      origX = rect.left;
      origY = rect.top;
      if (typeof handleEl.setPointerCapture === 'function' && pointerId !== undefined) {
        try {
          handleEl.setPointerCapture(pointerId);
        } catch {
          /* ignore */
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
      applyPosition({ x: origX + dx, y: origY + dy });
    };

    const finish = (e) => {
      if (!dragging) return;
      dragging = false;
      root.classList.remove('vpt-dragging');
      if (typeof handleEl.releasePointerCapture === 'function' && pointerId !== undefined) {
        try {
          handleEl.releasePointerCapture(pointerId);
        } catch {
          /* ignore */
        }
      }
      if (moved) {
        if (localPosition) saveSettings({ copyMonitorPosition: localPosition });
      } else if (onClick) {
        onClick(e);
      }
    };

    handleEl.addEventListener('pointerdown', onPointerDown);
    handleEl.addEventListener('pointermove', onPointerMove);
    handleEl.addEventListener('pointerup', finish);
    handleEl.addEventListener('pointercancel', finish);
  }

  function persistFollowerGuardPatch(accountId, patch) {
    if (!settings?.copier?.followers) return;
    const idx = settings.copier.followers.findIndex((f) => f.accountId === accountId);
    if (idx < 0) return;
    const nextFollowers = settings.copier.followers.map((f, i) => (i === idx ? { ...f, ...patch } : f));
    saveSettings({ copier: { ...settings.copier, followers: nextFollowers } });
  }

  function dispatchAction(action) {
    const res = applyAccountAction(getActiveAccounts(), action);
    setActiveAccounts(res.accounts);

    if (action.type === 'be') {
      if (res.affectedIds.length) {
        const acc = res.accounts.find((a) => a.accountId === action.accountId);
        showToast({ message: tr('cm.toast.be', { account: acc?.name || action.accountId }), tone: 'success', timeoutMs: 3500 });
      } else {
        showToast({ message: tr('cm.noOpenPositions'), timeoutMs: 3000 });
      }
    } else if (action.type === 'all_be') {
      if (res.affectedIds.length) {
        showToast({ message: tr('cm.toast.allBe', { n: res.affectedIds.length }), tone: 'success', timeoutMs: 3500 });
      } else {
        showToast({ message: tr('cm.noOpenPositions'), timeoutMs: 3000 });
      }
    } else if (action.type === 'close') {
      if (res.affectedIds.length) {
        const acc = res.accounts.find((a) => a.accountId === action.accountId);
        showToast({ message: tr('cm.toast.closed', { account: acc?.name || action.accountId }), tone: 'success', timeoutMs: 3500 });
      } else {
        showToast({ message: tr('cm.noOpenPositions'), timeoutMs: 3000 });
      }
    } else if (action.type === 'flatten_all') {
      if (res.affectedIds.length) {
        showToast({ message: tr('cm.toast.flattened', { n: res.affectedIds.length }), tone: 'success', timeoutMs: 4000 });
      } else {
        showToast({ message: tr('cm.noOpenPositions'), timeoutMs: 3000 });
      }
    } else if (action.type === 'toggle_pause') {
      const acc = res.accounts.find((a) => a.accountId === action.accountId);
      if (!isSamplePreview() && acc) persistFollowerGuardPatch(acc.accountId, { paused: acc.paused });
    } else if (action.type === 'set_guards') {
      const acc = res.accounts.find((a) => a.accountId === action.accountId);
      if (!isSamplePreview() && acc) {
        persistFollowerGuardPatch(acc.accountId, {
          maxDailyLossUsd: acc.maxDailyLossUsd,
          dailyProfitLockUsd: acc.dailyProfitLockUsd,
        });
      }
    }

    render();
  }

  function onFlattenAllClick() {
    if (!flattenArmed) {
      flattenArmed = true;
      if (flattenTimer) clearTimeout(flattenTimer);
      flattenTimer = setTimeout(() => {
        flattenArmed = false;
        flattenTimer = null;
        render();
      }, CONFIRM_TIMEOUT_MS);
      render();
      return;
    }
    if (flattenTimer) clearTimeout(flattenTimer);
    flattenTimer = null;
    flattenArmed = false;
    dispatchAction({ type: 'flatten_all' });
  }

  function onRowCloseClick(accountId) {
    if (!closeArmed.has(accountId)) {
      const tid = setTimeout(() => {
        closeArmed.delete(accountId);
        render();
      }, CONFIRM_TIMEOUT_MS);
      closeArmed.set(accountId, tid);
      render();
      return;
    }
    clearTimeout(closeArmed.get(accountId));
    closeArmed.delete(accountId);
    dispatchAction({ type: 'close', accountId });
  }

  function setMode(nextMode) {
    if (nextMode === 'hidden') {
      saveSettings({ copyMonitorEnabled: false });
      return;
    }
    mode = nextMode;
    saveSettings({ copyMonitorMode: nextMode });
    render();
    if (localPosition) applyPosition(localPosition);
  }

  function renderAccountRow(acc) {
    const isLive = settings?.copier?.liveExecution === true;
    const pnlClass = acc.unrealizedPnlUsd > 0 ? 'vpt-pos' : acc.unrealizedPnlUsd < 0 ? 'vpt-neg' : 'vpt-muted';
    const sideKey = acc.isOpen ? (acc.side === 'long' ? 'long' : 'short') : 'flat';
    const sideCls = sideKey === 'long' ? 'vpt-cm-side-long' : sideKey === 'short' ? 'vpt-cm-side-short' : 'vpt-cm-side-flat';
    const roleCls = acc.role === 'master' ? 'vpt-cm-role-master' : 'vpt-cm-role-follower';

    const symShort = acc.displaySymbol || acc.symbol || '';
    const posText = acc.isOpen ? `${symShort} × ${fmtQty(acc.qty, 2)}` : '—';

    // Protection state badge
    let stateBadge;
    if (acc.guard.protected) {
      stateBadge = h('span', { class: 'vpt-cm-state vpt-cm-state-protected' }, tr('cm.badge.protected'));
    } else if (acc.guard.paused) {
      stateBadge = h('span', { class: 'vpt-cm-state vpt-cm-state-paused' }, tr('cm.badge.paused'));
    } else if (acc.beApplied) {
      stateBadge = h('span', { class: 'vpt-cm-state vpt-cm-state-be' }, tr('cm.badge.be'));
    } else {
      stateBadge = h('span', { class: 'vpt-cm-state vpt-cm-state-active' }, tr('cm.badge.active'));
    }

    const armedClose = closeArmed.has(acc.accountId);
    const beBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-xs vpt-cm-act',
        disabled: !acc.isOpen || acc.beApplied,
        onClick: () => dispatchAction({ type: 'be', accountId: acc.accountId }),
      },
      tr('cm.be'),
    );
    const closeBtn = h(
      'button',
      {
        type: 'button',
        class: `vpt-btn vpt-btn-xs vpt-cm-act ${armedClose ? 'vpt-btn-danger vpt-cm-armed' : ''}`,
        disabled: !acc.isOpen,
        onClick: () => onRowCloseClick(acc.accountId),
      },
      armedClose ? tr('cm.confirmClose') : tr('cm.close'),
    );
    const pauseBtn = h(
      'button',
      {
        type: 'button',
        class: `vpt-btn vpt-btn-xs vpt-cm-act ${acc.paused ? 'vpt-btn-primary' : 'vpt-btn-ghost'}`,
        onClick: () => dispatchAction({ type: 'toggle_pause', accountId: acc.accountId }),
      },
      acc.paused ? tr('cm.resume') : tr('cm.pause'),
    );
    const guardBtn = h(
      'button',
      {
        type: 'button',
        class: `vpt-btn vpt-btn-xs vpt-cm-act ${expandedGuards.has(acc.accountId) ? 'vpt-btn-primary' : 'vpt-btn-ghost'}`,
        onClick: () => {
          if (expandedGuards.has(acc.accountId)) expandedGuards.delete(acc.accountId);
          else expandedGuards.add(acc.accountId);
          render();
        },
      },
      tr('cm.guard'),
    );

    const detailLine = h(
      'div',
      { class: 'vpt-cm-meta' },
      acc.isOpen
        ? `${tr('cm.entry')} ${fmtNum(acc.entryPrice, 1)}${acc.stopPrice ? ` · ${tr('cm.stop')} ${fmtNum(acc.stopPrice, 1)}` : ''}`
        : `${tr('cm.dailyPnl')} ${fmtUsd(acc.guard.effectiveDailyPnl, { sign: true })}`,
    );

    const rowMain = h(
      'div',
      { class: 'vpt-cm-row-main' },
      h(
        'div',
        { class: 'vpt-cm-col-acct' },
        h('div', { class: 'vpt-cm-acct-top' }, h('span', { class: 'vpt-cm-acct-name' }, acc.name || acc.accountId), h('span', { class: `vpt-cm-role ${roleCls}` }, tr(acc.role === 'master' ? 'cm.role.master' : 'cm.role.follower'))),
        h('div', { class: 'vpt-cm-acct-sub' }, stateBadge, detailLine),
      ),
      h(
        'div',
        { class: 'vpt-cm-col-pos' },
        h('span', { class: `vpt-cm-side ${sideCls}` }, tr(`cm.side.${sideKey}`)),
        h('span', { class: 'vpt-cm-qty' }, posText),
      ),
      h(
        'div',
        { class: `vpt-cm-col-pnl ${pnlClass}` },
        acc.isOpen ? fmtUsd(acc.unrealizedPnlUsd, { sign: true }) : '$0.00',
      ),
      h('div', { class: 'vpt-cm-col-acts' }, beBtn, closeBtn, pauseBtn, guardBtn),
    );

    let guardDrawer = null;
    if (expandedGuards.has(acc.accountId)) {
      const lossInput = h('input', {
        class: 'vpt-input vpt-cm-guard-input',
        type: 'text',
        inputmode: 'decimal',
        value: String(acc.maxDailyLossUsd || 0),
        onChange: (e) => {
          const v = parseNumber(e.target.value);
          if (v >= 0) dispatchAction({ type: 'set_guards', accountId: acc.accountId, maxDailyLossUsd: v });
        },
      });
      const profitInput = h('input', {
        class: 'vpt-input vpt-cm-guard-input',
        type: 'text',
        inputmode: 'decimal',
        value: String(acc.dailyProfitLockUsd || 0),
        onChange: (e) => {
          const v = parseNumber(e.target.value);
          if (v >= 0) dispatchAction({ type: 'set_guards', accountId: acc.accountId, dailyProfitLockUsd: v });
        },
      });
      guardDrawer = h(
        'div',
        { class: 'vpt-cm-guard-drawer' },
        h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('cm.maxDailyLoss')), lossInput),
        h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('cm.profitLock')), profitInput),
        h(
          'div',
          { class: 'vpt-cm-guard-stat' },
          `${tr('cm.dailyPnl')}: ${fmtUsd(acc.guard.effectiveDailyPnl, { sign: true })}${isLive ? '' : ' (DRY)'}`,
        ),
      );
    }

    return h('div', { class: `vpt-cm-row ${acc.guard.protected ? 'vpt-cm-row-protected' : ''}` }, rowMain, guardDrawer);
  }

  function render() {
    if (!root || !settings) return;
    root.textContent = '';
    root.dataset.vptTheme = settings.theme || DEFAULT_THEME;
    root.classList.toggle('vpt-cm-mini', mode === 'mini');

    const summary = summarizeAccounts(getActiveAccounts());
    const totalPnlText = fmtUsd(summary.totalUnrealizedPnlUsd, { sign: true });
    const totalPnlCls = summary.totalUnrealizedPnlUsd > 0 ? 'vpt-pos' : summary.totalUnrealizedPnlUsd < 0 ? 'vpt-neg' : '';
    const isLive = settings.copier?.liveExecution === true;

    if (mode === 'mini') {
      const pill = h(
        'div',
        { class: 'vpt-cm-pill', title: tr('hud.capsule.dragHint') },
        h('span', { class: `vpt-cm-sync-dot ${isLive ? 'vpt-cm-dot-live' : 'vpt-cm-dot-dry'}` }),
        h('span', { class: 'vpt-cm-pill-label' }, `${tr('cm.totalUpnl')}: `),
        h('span', { class: `vpt-cm-pill-pnl ${totalPnlCls}` }, totalPnlText),
        h('span', { class: 'vpt-cm-pill-sep' }, '·'),
        h('span', { class: 'vpt-cm-pill-cnt' }, tr('cm.accountsCount', { n: summary.accountCount })),
        h('span', { class: `vpt-cm-mode-tag ${isLive ? 'vpt-mode-live' : 'vpt-mode-dry'}` }, isLive ? 'LIVE' : 'DRY-RUN'),
        h(
          'button',
          {
            type: 'button',
            class: 'vpt-icon-btn',
            title: tr('cm.mode.expanded'),
            onClick: () => setMode('expanded'),
          },
          '▾',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'vpt-icon-btn',
            title: tr('cm.mode.hide'),
            onClick: () => setMode('hidden'),
          },
          '×',
        ),
      );
      attachDrag(pill, { onClick: () => setMode('expanded') });
      root.append(pill);
      applyPosition(localPosition);
      return;
    }

    // Expanded view
    const header = h(
      'div',
      { class: 'vpt-cm-header', title: tr('hud.capsule.dragHint') },
      h(
        'div',
        { class: 'vpt-cm-head-left' },
        h('span', { class: 'vpt-cm-title' }, tr('cm.title')),
        h('span', { class: `vpt-cm-mode-tag ${isLive ? 'vpt-mode-live' : 'vpt-mode-dry'}` }, isLive ? 'LIVE' : 'DRY-RUN'),
        h('span', { class: `vpt-cm-total-pnl ${totalPnlCls}` }, `${tr('cm.totalUpnl')}: ${totalPnlText}`),
      ),
      h(
        'div',
        { class: 'vpt-cm-head-actions' },
        h(
          'button',
          {
            type: 'button',
            class: 'vpt-btn vpt-btn-xs',
            disabled: summary.openCount === 0,
            onClick: () => dispatchAction({ type: 'all_be' }),
          },
          tr('cm.allBe'),
        ),
        h(
          'button',
          {
            type: 'button',
            class: `vpt-btn vpt-btn-xs vpt-btn-danger ${flattenArmed ? 'vpt-cm-armed' : ''}`,
            disabled: summary.openCount === 0,
            onClick: onFlattenAllClick,
          },
          flattenArmed ? tr('cm.confirmFlatten') : tr('cm.flattenAll'),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'vpt-icon-btn',
            title: tr('cm.mode.mini'),
            onClick: () => setMode('mini'),
          },
          '–',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'vpt-icon-btn',
            title: tr('cm.mode.hide'),
            onClick: () => setMode('hidden'),
          },
          '×',
        ),
      ),
    );
    attachDrag(header);

    const rowsEl = h('div', { class: 'vpt-cm-rows' }, ...summary.accounts.map(renderAccountRow));

    const sampleBox = h('input', { type: 'checkbox' });
    sampleBox.checked = isSamplePreview();
    sampleBox.disabled = isLive;
    sampleBox.addEventListener('change', () => {
      saveSettings({ copyMonitorSamplePreview: sampleBox.checked });
    });

    const footer = h(
      'div',
      { class: 'vpt-cm-footer' },
      h('label', { class: 'vpt-check' }, sampleBox, h('span', {}, tr('cm.sampleToggle'))),
      isSamplePreview()
        ? h(
            'button',
            {
              type: 'button',
              class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
              onClick: () => {
                sampleAccounts = createSampleMonitorAccounts();
                clearConfirmTimers();
                render();
              },
            },
            tr('cm.sampleReset'),
          )
        : null,
      h('span', { class: 'vpt-spacer' }),
      h('span', { class: 'vpt-cm-foot-cnt' }, tr('cm.accountsCount', { n: summary.accountCount })),
    );

    const note = isSamplePreview() ? h('div', { class: 'vpt-cm-dry-note' }, tr('cm.dryRunNote')) : null;
    root.append(header, note, rowsEl, footer);
    applyPosition(localPosition);
  }

  const onResize = debounce(() => {
    if (localPosition) applyPosition(localPosition);
  }, 80);

  return {
    update(nextSettings) {
      settings = nextSettings;
      liveAccounts = buildAccountsFromCopierSettings(settings.copier);
      mode = settings.copyMonitorMode === 'mini' ? 'mini' : 'expanded';
      if (!root) {
        root = h('div', {
          id: 'vpt-copy-monitor',
          class: 'vpt-cm',
          'data-vpt-ui': '1',
          'data-vpt-theme': settings.theme || DEFAULT_THEME,
        });
        document.documentElement.append(root);
        globalThis.addEventListener?.('resize', onResize);
      }
      localPosition = settings.copyMonitorPosition || null;
      render();
    },
    destroy() {
      clearConfirmTimers();
      globalThis.removeEventListener?.('resize', onResize);
      root?.remove();
      root = null;
      expandedGuards.clear();
    },
  };
}
