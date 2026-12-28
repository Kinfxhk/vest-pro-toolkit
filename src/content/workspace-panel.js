import { pageStorage } from '../shared/page-storage.js';
// Named Workspaces UI: HUD Workspaces tab + compact 1-click capsule switcher popover.
// Pure DOM construction via h()/textContent only (zero top-level DOM/chrome access).
import { DEFAULT_THEME, DEFAULT_VIEWPORT_MODE, DEFAULT_COPY_MONITOR_MODE } from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import {
  MAX_WORKSPACES,
  WORKSPACE_COLORS,
  DEFAULT_WORKSPACE_COLOR,
  getWorkspaceColorHex,
  createWorkspace,
  upsertWorkspace,
  deleteWorkspace,
  exportWorkspacesJson,
  importWorkspacesJson,
  sanitizeChartSnapshot,
} from '../shared/workspaces.js';
import { buildTradeUrl, normalizeWatchlistSymbol } from '../shared/watchlist-presets.js';
import { parseNumber } from '../shared/format.js';
import { h, showToast } from './dom-utils.js';

export const ACTIVE_WORKSPACE_SESSION_KEY = 'vpt_active_workspace_id';

export function readActiveWorkspaceId(sessionStore = pageStorage('sessionStorage')) {
  try {
    const val = sessionStore?.getItem?.(ACTIVE_WORKSPACE_SESSION_KEY);
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function writeActiveWorkspaceId(id, sessionStore = pageStorage('sessionStorage')) {
  try {
    if (!sessionStore) return;
    if (typeof id === 'string' && id.trim()) {
      sessionStore.setItem(ACTIVE_WORKSPACE_SESSION_KEY, id.trim());
    } else {
      sessionStore.removeItem(ACTIVE_WORKSPACE_SESSION_KEY);
    }
  } catch {
    /* ignore restricted storage contexts */
  }
}

/**
 * Apply a saved workspace: updates theme, viewport, Copy Monitor mode, compact mode,
 * risk preset, optional account lock, optional Vest chart snapshot, and navigates if symbol changed.
 */
export async function applyWorkspaceToSession(
  ws,
  {
    getSettings,
    saveSettings,
    setActiveWorkspaceId,
    getCurrentSymbol,
    setRiskUsd,
    liveAdapter = null,
    getHasSession = () => false,
    accountLock = null,
  },
) {
  if (!ws || typeof ws !== 'object') return { ok: false };
  const s = getSettings();
  const loc = s?.locale || 'zh-HK';
  const tr = (k, v) => t(loc, k, v);

  setActiveWorkspaceId?.(ws.id);

  // 1. Apply settings (theme, viewport, copy monitor mode, compactMode)
  await saveSettings({
    theme: ws.theme || DEFAULT_THEME,
    viewportMode: ws.viewportMode || DEFAULT_VIEWPORT_MODE,
    copyMonitorMode: ws.copyMonitorMode || DEFAULT_COPY_MONITOR_MODE,
    uiTweaks: {
      ...(s?.uiTweaks || {}),
      compactMode: ws.compactMode === true,
    },
  });

  // 2. Apply risk preset if defined
  if (typeof ws.riskPresetUsd === 'number' && Number.isFinite(ws.riskPresetUsd) && ws.riskPresetUsd > 0) {
    setRiskUsd?.(String(ws.riskPresetUsd));
  }

  // 3. Apply per-tab account lock if workspace specifies an accountId
  if (ws.accountId && accountLock?.lockAccount) {
    accountLock.lockAccount({
      accountId: ws.accountId,
      label: ws.accountLabel || ws.name,
      color: ws.color || DEFAULT_WORKSPACE_COLOR,
    });
  }

  // 4. Optional Vest chart layout & drawings snapshot restore
  let chartRestored = false;
  if (ws.chartSnapshot && liveAdapter?.saveChartState) {
    const targetSym = ws.chartSnapshot.symbol || ws.symbol;
    if (!getHasSession()) {
      showToast({ message: tr('ws.chartGuestSkip'), timeoutMs: 3500 });
    } else if (targetSym) {
      try {
        const res = await liveAdapter.saveChartState(targetSym, {
          layout: ws.chartSnapshot.layout,
          drawings: ws.chartSnapshot.drawings,
        });
        if (res?.ok) {
          chartRestored = true;
        } else if (res?.error === 'SNAPSHOT_TOO_LARGE') {
          showToast({ message: tr('ws.chartTooLarge'), timeoutMs: 4000 });
        } else if (res?.status === 401 || res?.error === 'NO_VEST_SESSION') {
          showToast({ message: tr('ws.chartGuestSkip'), timeoutMs: 3500 });
        } else {
          showToast({ message: tr('ws.chartRestoreFailed', { error: res?.error || `HTTP ${res?.status || 0}` }), timeoutMs: 4000 });
        }
      } catch (err) {
        showToast({ message: tr('ws.chartRestoreFailed', { error: String(err?.message || err) }), timeoutMs: 4000 });
      }
    }
  }

  showToast({
    message: tr(chartRestored ? 'ws.appliedWithChart' : 'ws.applied', { name: ws.name }),
    tone: 'success',
    timeoutMs: 3000,
  });

  // 5. Navigate if symbol differs from current page symbol
  if (ws.symbol && globalThis.location) {
    const currentNorm = normalizeWatchlistSymbol(getCurrentSymbol?.() || '');
    const targetNorm = normalizeWatchlistSymbol(ws.symbol);
    if (targetNorm && targetNorm !== currentNorm) {
      globalThis.location.assign(buildTradeUrl(ws.symbol));
    }
  }

  return { ok: true, chartRestored };
}

/**
 * Build the HUD Named Workspaces tab.
 */
export function buildWorkspacesTab({
  getSettings,
  saveSettings,
  getWorkspaces,
  persistWorkspaces,
  getActiveWorkspaceId,
  setActiveWorkspaceId,
  getCurrentSymbol,
  getCurrentRiskUsd,
  setRiskUsd,
  liveAdapter = null,
  getHasSession = () => false,
  accountLock = null,
}) {
  const loc = () => getSettings()?.locale || 'zh-HK';
  const tr = (k, v) => t(loc(), k, v);

  let selectedColor = DEFAULT_WORKSPACE_COLOR;
  let importOpen = false;

  const nameInput = h('input', {
    class: 'vpt-input',
    type: 'text',
    maxlength: '40',
    placeholder: tr('ws.namePlaceholder'),
    autocomplete: 'off',
  });
  const accountLabelInput = h('input', {
    class: 'vpt-input',
    type: 'text',
    maxlength: '40',
    placeholder: tr('ws.accountLabelPlaceholder'),
    autocomplete: 'off',
  });

  const colorBtns = {};
  const colorRow = h(
    'div',
    { class: 'vpt-ws-colors', role: 'radiogroup', 'aria-label': tr('ws.color') },
    ...WORKSPACE_COLORS.map((c) => {
      const btn = h('button', {
        type: 'button',
        class: `vpt-ws-color-btn${c === selectedColor ? ' vpt-ws-color-btn-on' : ''}`,
        style: { background: getWorkspaceColorHex(c) },
        title: c,
        'aria-label': c,
        onClick: () => {
          selectedColor = c;
          for (const [k, elBtn] of Object.entries(colorBtns)) {
            elBtn.classList.toggle('vpt-ws-color-btn-on', k === selectedColor);
          }
        },
      });
      colorBtns[c] = btn;
      return btn;
    }),
  );

  const includeChartBox = h('input', { type: 'checkbox' });
  const saveBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-primary',
      onClick: async () => {
        const s = getSettings();
        const name = nameInput.value.trim();
        if (!name) {
          showToast({ message: tr('ws.nameRequired'), timeoutMs: 3000 });
          nameInput.focus();
          return;
        }
        const currentSym = getCurrentSymbol?.() || '';
        const riskVal = parseNumber(getCurrentRiskUsd?.());
        const lockState = accountLock?.getState?.();
        const currentAccountId = lockState?.lockedAccountId || lockState?.currentAccountId || null;
        const accountLabel = accountLabelInput.value.trim() || lockState?.label || '';

        let chartSnapshot = null;
        if (includeChartBox.checked) {
          if (!liveAdapter?.fetchChartState || !getHasSession()) {
            showToast({ message: tr('ws.chartGuestSkip'), timeoutMs: 3500 });
          } else if (currentSym) {
            saveBtn.disabled = true;
            try {
              const res = await liveAdapter.fetchChartState(currentSym);
              if (res?.error === 'SNAPSHOT_TOO_LARGE') {
                chartSnapshot = null;
                showToast({ message: tr('ws.chartTooLarge'), timeoutMs: 4000 });
              } else if (res?.ok && res.data && typeof res.data === 'object') {
                const rawLayout = res.data.layout ?? res.data.data?.layout ?? null;
                const rawDrawings = res.data.drawings ?? res.data.data?.drawings ?? null;
                chartSnapshot = sanitizeChartSnapshot({
                  symbol: currentSym,
                  layout: rawLayout,
                  drawings: rawDrawings,
                  savedAt: new Date().toISOString(),
                });
                if (!chartSnapshot) {
                  showToast({ message: tr('ws.chartTooLarge'), timeoutMs: 3500 });
                }
              } else if (res?.status === 401 || res?.error === 'NO_VEST_SESSION') {
                showToast({ message: tr('ws.chartGuestSkip'), timeoutMs: 3500 });
              } else {
                showToast({ message: tr('ws.chartSaveFailed', { error: res?.error || `HTTP ${res?.status || 0}` }), timeoutMs: 4000 });
              }
            } catch (err) {
              showToast({ message: tr('ws.chartSaveFailed', { error: String(err?.message || err) }), timeoutMs: 4000 });
            } finally {
              saveBtn.disabled = false;
            }
          }
        }

        const existing = getWorkspaces();
        const ws = createWorkspace({
          name,
          color: selectedColor,
          accountId: currentAccountId,
          accountLabel,
          symbol: currentSym,
          riskPresetUsd: Number.isFinite(riskVal) && riskVal > 0 ? riskVal : null,
          theme: s.theme || DEFAULT_THEME,
          viewportMode: s.viewportMode || DEFAULT_VIEWPORT_MODE,
          copyMonitorMode: s.copyMonitorMode || DEFAULT_COPY_MONITOR_MODE,
          compactMode: s.uiTweaks?.compactMode === true,
          chartSnapshot,
        });

        const up = upsertWorkspace(existing, ws);
        if (up.capped) {
          showToast({ message: tr('ws.maxReached', { max: MAX_WORKSPACES }), timeoutMs: 3500 });
          return;
        }
        await persistWorkspaces(up.workspaces);
        setActiveWorkspaceId?.(ws.id);
        nameInput.value = '';
        accountLabelInput.value = '';
        includeChartBox.checked = false;
        showToast({ message: tr('ws.saved', { name: ws.name }), tone: 'success', timeoutMs: 3000 });
        renderList();
      },
    },
    tr('ws.saveCurrent'),
  );

  const countEl = h('span', { class: 'vpt-wl-count' }, '');
  const listEl = h('div', { class: 'vpt-ws-list' });

  // Import / Export controls
  const importTextarea = h('textarea', {
    class: 'vpt-input vpt-ws-textarea',
    placeholder: tr('ws.importPlaceholder'),
    spellcheck: 'false',
  });
  const importBox = h(
    'div',
    { class: 'vpt-ws-import-box', style: { display: 'none' } },
    importTextarea,
    h(
      'div',
      { class: 'vpt-row' },
      h(
        'button',
        {
          type: 'button',
          class: 'vpt-btn vpt-btn-primary vpt-btn-xs',
          onClick: async () => {
            const res = importWorkspacesJson(importTextarea.value, getWorkspaces());
            if (!res.ok) {
              showToast({ message: tr('ws.importInvalid'), timeoutMs: 4000 });
              return;
            }
            await persistWorkspaces(res.workspaces);
            importTextarea.value = '';
            importOpen = false;
            importBox.style.display = 'none';
            showToast({ message: tr('ws.imported', { n: res.importedCount }), tone: 'success', timeoutMs: 3500 });
            renderList();
          },
        },
        tr('ws.importConfirm'),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
          onClick: () => {
            importOpen = false;
            importBox.style.display = 'none';
          },
        },
        tr('ws.cancel'),
      ),
    ),
  );

  const exportBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs',
      onClick: async () => {
        const json = exportWorkspacesJson(getWorkspaces());
        let copied = false;
        try {
          if (globalThis.navigator?.clipboard?.writeText) {
            await globalThis.navigator.clipboard.writeText(json);
            copied = true;
          }
        } catch {
          copied = false;
        }
        try {
          if (typeof Blob !== 'undefined' && globalThis.URL?.createObjectURL) {
            const blob = new Blob([json], { type: 'application/json' });
            const url = globalThis.URL.createObjectURL(blob);
            const a = h('a', { href: url, download: 'vest-pro-workspaces.json', style: { display: 'none' } });
            document.body?.append(a);
            a.click();
            a.remove();
            setTimeout(() => globalThis.URL.revokeObjectURL(url), 1000);
          }
        } catch {
          /* ignore download fallback errors */
        }
        showToast({ message: tr(copied ? 'ws.exportedCopied' : 'ws.exported'), tone: 'success', timeoutMs: 3000 });
      },
    },
    tr('ws.exportJson'),
  );

  const importBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs',
      onClick: () => {
        importOpen = !importOpen;
        importBox.style.display = importOpen ? 'flex' : 'none';
        if (importOpen) importTextarea.focus();
      },
    },
    tr('ws.importJson'),
  );

  function renderList() {
    const items = getWorkspaces();
    const activeId = getActiveWorkspaceId?.() || null;
    countEl.textContent = `${items.length} / ${MAX_WORKSPACES}`;
    listEl.textContent = '';

    if (!items.length) {
      listEl.append(h('p', { class: 'vpt-note vpt-wl-empty' }, tr('ws.empty')));
      return;
    }

    for (const ws of items) {
      const isActive = activeId === ws.id;
      const tags = [];
      if (ws.symbol) tags.push(h('span', { class: 'vpt-ws-tag' }, ws.symbol));
      if (ws.accountLabel || ws.accountId) tags.push(h('span', { class: 'vpt-ws-tag' }, ws.accountLabel || ws.accountId));
      if (ws.riskPresetUsd) tags.push(h('span', { class: 'vpt-ws-tag' }, `$${ws.riskPresetUsd}`));
      if (ws.chartSnapshot) tags.push(h('span', { class: 'vpt-ws-tag' }, tr('ws.hasChart')));

      const applyBtn = h(
        'button',
        {
          type: 'button',
          class: 'vpt-btn vpt-btn-primary vpt-btn-xs',
          onClick: () =>
            void applyWorkspaceToSession(ws, {
              getSettings,
              saveSettings,
              setActiveWorkspaceId,
              getCurrentSymbol,
              setRiskUsd,
              liveAdapter,
              getHasSession,
              accountLock,
            }),
        },
        tr('ws.apply'),
      );

      const delBtn = h(
        'button',
        {
          type: 'button',
          class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
          title: tr('ws.delete'),
          onClick: async () => {
            const next = deleteWorkspace(getWorkspaces(), ws.id);
            await persistWorkspaces(next);
            if (getActiveWorkspaceId?.() === ws.id) setActiveWorkspaceId?.(null);
            showToast({ message: tr('ws.deleted', { name: ws.name }), timeoutMs: 2500 });
            renderList();
          },
        },
        tr('ws.delete'),
      );

      listEl.append(
        h(
          'div',
          { class: `vpt-ws-item${isActive ? ' vpt-ws-item-active' : ''}` },
          h(
            'div',
            { class: 'vpt-ws-item-head' },
            h('span', { class: 'vpt-ws-dot', style: { background: getWorkspaceColorHex(ws.color) } }),
            h('span', { class: 'vpt-ws-item-name' }, ws.name),
            h('span', { class: 'vpt-spacer' }),
            applyBtn,
            delBtn,
          ),
          tags.length ? h('div', { class: 'vpt-ws-meta' }, ...tags) : null,
        ),
      );
    }
  }

  const el = h(
    'div',
    { class: 'vpt-tab-body' },
    h(
      'div',
      { class: 'vpt-section-card' },
      h('h4', { class: 'vpt-section-title' }, tr('ws.createTitle')),
      h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('ws.name')), nameInput),
      h('label', { class: 'vpt-field' }, h('span', { class: 'vpt-field-label' }, tr('ws.accountLabel')), accountLabelInput),
      h('div', { class: 'vpt-row vpt-row-between' }, h('span', { class: 'vpt-field-label' }, tr('ws.color')), colorRow),
      h('label', { class: 'vpt-check' }, includeChartBox, h('span', {}, tr('ws.includeChart'))),
      saveBtn,
    ),
    h(
      'div',
      { class: 'vpt-row vpt-row-between' },
      h('h4', { class: 'vpt-sub' }, tr('ws.savedList')),
      countEl,
    ),
    listEl,
    h('div', { class: 'vpt-row' }, exportBtn, importBtn),
    importBox,
  );

  renderList();
  return { el, sync: renderList, destroy() {} };
}

/**
 * Compact 1-click workspace switcher pill embedded in the collapsed floating capsule bar.
 */
export function buildCapsuleWorkspaceSwitcher({
  getSettings,
  getWorkspaces,
  getActiveWorkspaceId,
  onApplyWorkspace,
  onOpenManage,
}) {
  let open = false;
  const loc = () => getSettings()?.locale || 'zh-HK';
  const tr = (k, v) => t(loc(), k, v);

  const dotEl = h('span', { class: 'vpt-ws-dot', 'aria-hidden': 'true' });
  const nameEl = h('span', { class: 'vpt-capsule-ws-name' }, '');
  const popoverEl = h('div', { class: 'vpt-ws-popover', style: { display: 'none' }, role: 'menu' });

  const toggleBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-capsule-ws-btn',
      title: tr('ws.quickSwitch'),
      onClick: (e) => {
        e.stopPropagation();
        open = !open;
        renderPopover();
      },
    },
    dotEl,
    nameEl,
  );

  const onDocClick = (e) => {
    if (!open) return;
    if (e.target?.closest?.('.vpt-capsule-wrap')) return;
    open = false;
    popoverEl.style.display = 'none';
  };
  globalThis.document?.addEventListener?.('click', onDocClick);

  function renderPopover() {
    popoverEl.style.display = open ? 'flex' : 'none';
    if (!open) return;
    const list = getWorkspaces();
    const activeId = getActiveWorkspaceId?.() || null;
    popoverEl.textContent = '';

    if (!list.length) {
      popoverEl.append(h('div', { class: 'vpt-note', style: { padding: '4px 6px' } }, tr('ws.emptyShort')));
    } else {
      for (const ws of list) {
        popoverEl.append(
          h(
            'button',
            {
              type: 'button',
              class: `vpt-ws-pop-item${ws.id === activeId ? ' vpt-ws-pop-item-active' : ''}`,
              role: 'menuitem',
              onClick: (e) => {
                e.stopPropagation();
                open = false;
                popoverEl.style.display = 'none';
                onApplyWorkspace?.(ws);
              },
            },
            h('span', { class: 'vpt-ws-dot', style: { background: getWorkspaceColorHex(ws.color) } }),
            h('span', {}, ws.name),
            ws.symbol ? h('span', { class: 'vpt-ws-pop-sym' }, ws.symbol) : null,
          ),
        );
      }
    }

    popoverEl.append(
      h(
        'button',
        {
          type: 'button',
          class: 'vpt-ws-pop-item',
          role: 'menuitem',
          onClick: (e) => {
            e.stopPropagation();
            open = false;
            popoverEl.style.display = 'none';
            onOpenManage?.();
          },
        },
        `⚙ ${tr('ws.manage')}`,
      ),
    );
  }

  function sync() {
    const list = getWorkspaces();
    const activeId = getActiveWorkspaceId?.() || null;
    const active = list.find((w) => w.id === activeId) || null;
    if (active) {
      dotEl.style.background = getWorkspaceColorHex(active.color);
      nameEl.textContent = active.name;
    } else {
      dotEl.style.background = 'var(--vpt-accent)';
      nameEl.textContent = list.length ? tr('ws.pillCount', { n: list.length }) : tr('hud.tab.workspaces');
    }
    if (open) renderPopover();
  }

  sync();

  return {
    buttonEl: toggleBtn,
    popoverEl,
    sync,
    destroy() {
      globalThis.document?.removeEventListener?.('click', onDocClick);
    },
  };
}
