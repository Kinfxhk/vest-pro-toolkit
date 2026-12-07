// HUD tabs for the Phase 2 engines (Auto-BE / Trade Copier). The sandboxes here ALWAYS run in dry-run
// with their own engine instances, so testing in the HUD can never send anything to Vest.
import { MAX_FOLLOWERS } from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import { parseNumber, fmtNum } from '../shared/format.js';
import { h, showToast } from './dom-utils.js';
import { AutoBeEngine } from './auto-be.js';
import { TradeCopierEngine } from './trade-copier.js';
import {
  sanitizeFollower,
  isCopierLive,
  isAutoBeLive,
  buildFeatureTogglePatch,
  COPY_MONITOR_POLL_PRESETS,
  sanitizeCopyMonitorPollSec,
} from '../shared/settings.js';
import { shouldShowUpdateBanner, sanitizeReleaseUrl } from '../shared/update-checker.js';
import {
  CHART_MARKER_STYLES,
  CHART_COLOR_PRESETS,
  CHART_VISUALS_BOUNDS,
  DEFAULT_CHART_VISUALS,
  normalizeChartVisuals,
} from '../shared/chart-visuals.js';
import { PARTNER_CODES, sanitizePartnerUrl } from '../shared/partner-codes.js';
import {
  DEFAULT_MCP_PORT,
  generateMcpToken,
  sanitizeMcpSettings,
  buildMcpClientConfigJson,
} from '../shared/mcp-config.js';
import { CHROME_PERFORMANCE_SETTINGS_URL } from './keep-awake.js';
import { readVestActiveAccountFromStorage } from './account-lock.js';
import { buildSyncedCopierAccountsPatch } from './vest-live-adapter.js';
import { openRealDeviceWindow } from './viewport-mode.js';

export const SETTINGS_SUBTABS = Object.freeze(['general', 'modules', 'chart', 'support']);
export const DEFAULT_SETTINGS_SUBTAB = 'general';
export const SETTINGS_SUBTAB_DEFS = Object.freeze([
  Object.freeze({ id: 'general', labelKey: 'settings.tab.general' }),
  Object.freeze({ id: 'modules', labelKey: 'settings.tab.modules' }),
  Object.freeze({ id: 'chart', labelKey: 'settings.tab.chart' }),
  Object.freeze({ id: 'support', labelKey: 'settings.tab.support' }),
]);

/**
 * Pure in-memory state manager for the 4 categorized Settings sub-tabs (unit-testable in Node).
 * @param {string} [initialTab]
 */
export function createSettingsSubtabState(initialTab = DEFAULT_SETTINGS_SUBTAB) {
  let active = SETTINGS_SUBTABS.includes(initialTab) ? initialTab : DEFAULT_SETTINGS_SUBTAB;
  return {
    tabs: SETTINGS_SUBTABS,
    isValid(id) {
      return SETTINGS_SUBTABS.includes(id);
    },
    getActive() {
      return active;
    },
    setActive(id) {
      if (SETTINGS_SUBTABS.includes(id)) active = id;
      return active;
    },
  };
}

/**
 * Vest-native 4-tab segmented bar for HUD Settings (safe DOM via h()/textContent only).
 * @param {{ locale:string, activeTab?:string, onSelect:(id:string)=>void }} opts
 */
export function buildSettingsSubtabsBar({ locale, activeTab = DEFAULT_SETTINGS_SUBTAB, onSelect }) {
  const tr = (k, v) => t(locale, k, v);
  const btns = {};
  const el = h(
    'div',
    { class: 'vpt-settings-subtabs', role: 'tablist', 'aria-label': tr('hud.tab.settings') },
    ...SETTINGS_SUBTAB_DEFS.map(({ id, labelKey }) => {
      const btn = h(
        'button',
        {
          type: 'button',
          role: 'tab',
          class: 'vpt-settings-subtab',
          'data-subtab': id,
          'aria-selected': 'false',
          onClick: () => {
            setActive(id);
            onSelect?.(id);
          },
        },
        tr(labelKey),
      );
      btns[id] = btn;
      return btn;
    }),
  );

  function setActive(id) {
    const resolved = SETTINGS_SUBTABS.includes(id) ? id : DEFAULT_SETTINGS_SUBTAB;
    for (const [k, btn] of Object.entries(btns)) {
      const on = k === resolved;
      btn.classList.toggle('vpt-settings-subtab-on', on);
      btn.setAttribute('aria-selected', String(on));
    }
    return resolved;
  }

  setActive(activeTab);
  return { el, btns, setActive };
}

/**
 * Strictly aligned label + toggle switch row (label min-width: 0 on left, non-wrapping switch on right).
 */
export function buildToggleRow(label, checked, onChange) {
  const input = h('input', { type: 'checkbox', class: 'vpt-toggle-switch' });
  input.checked = !!checked;
  input.addEventListener('change', () => onChange(input.checked, input));
  const row = h('label', { class: 'vpt-toggle-row' }, h('span', { class: 'vpt-toggle-label' }, label), input);
  return { row, input };
}

/**
 * Dedicated 2-line slider block: top line label + tabular-nums value pill, bottom line full-width range slider.
 */
export function buildSliderField({ label, valueText, min, max, step, value, onInput }) {
  const valEl = h('span', { class: 'vpt-range-val' }, valueText);
  const range = h('input', {
    class: 'vpt-range',
    type: 'range',
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(value),
  });
  range.addEventListener('input', () => onInput(Number(range.value), valEl, range));
  const el = h(
    'label',
    { class: 'vpt-slider-field' },
    h('div', { class: 'vpt-slider-head' }, h('span', { class: 'vpt-field-label' }, label), valEl),
    range,
  );
  return { el, range, valEl };
}

const SIM_POSITION_ID = 'sim-1';

function field(label, control, cls = '') {
  return h('label', { class: `vpt-field ${cls}` }, h('span', { class: 'vpt-field-label' }, label), control);
}

function numInput(value, onChange, { step = 'any', width } = {}) {
  const el = h('input', { class: 'vpt-input', type: 'text', inputmode: 'decimal', value: String(value ?? ''), style: width ? { width } : undefined });
  el.addEventListener('change', () => onChange(el.value));
  return el;
}

function select(options, value, onChange) {
  const el = h('select', { class: 'vpt-select' }, ...options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
  el.value = value;
  el.addEventListener('change', () => onChange(el.value));
  return el;
}

function checkbox(label, checked, onChange) {
  const el = h('input', { type: 'checkbox' });
  el.checked = !!checked;
  el.addEventListener('change', () => onChange(el.checked, el));
  return h('label', { class: 'vpt-check' }, el, h('span', {}, label));
}

function dryBadge(locale, live) {
  return h('div', { class: `vpt-mode-badge ${live ? 'vpt-mode-live' : 'vpt-mode-dry'}` }, live ? t(locale, 'mode.live') : t(locale, 'hud.dryRun'));
}

function logBox() {
  const el = h('ul', { class: 'vpt-log' });
  return {
    el,
    push(text, tone = 'info') {
      el.prepend(h('li', { class: `vpt-log-${tone}` }, `${new Date().toLocaleTimeString()}  ${text}`));
      while (el.children.length > 8) el.lastChild.remove();
    },
  };
}

/**
 * @param {{ getSettings:()=>object, saveSettings:(patch:object)=>Promise<void>, getSymbol:()=>string|null,
 *           getSymbolSpec:(s:string)=>object|null }} deps
 */
export function buildAutoBeTab({ getSettings, saveSettings, getSymbol, getSymbolSpec }) {
  const loc = getSettings().locale;
  const tr = (k, v) => t(loc, k, v);
  const cfg = () => getSettings().autoBe;
  const patch = (p) => saveSettings({ autoBe: { ...cfg(), ...p } });

  const sandbox = new AutoBeEngine({ config: { ...cfg(), liveExecution: false }, getSymbolSpec });
  const log = logBox();
  const sim = { side: 'long', entry: '', qty: '1', stop: '', mark: '' };

  const badgeHolder = h('div', {}, dryBadge(loc, isAutoBeLive(getSettings())));
  const refreshBadge = () => {
    badgeHolder.textContent = '';
    badgeHolder.append(dryBadge(loc, isAutoBeLive(getSettings())));
  };

  const liveBox = checkbox(tr('abe.live'), isAutoBeLive(getSettings()), (on, el) => {
    if (on && !globalThis.confirm(tr('abe.liveConfirm'))) {
      el.checked = false;
      return;
    }
    const cur = getSettings();
    const nextCopierLive = isCopierLive(cur);
    const anyLive = on || nextCopierLive;
    saveSettings({
      liveExecution: anyLive,
      executionMode: anyLive ? 'live' : 'dry_run',
      autoBe: { ...cfg(), liveExecution: on },
      ...(on ? buildFeatureTogglePatch(cur, 'autoBeEnabled', true) : {}),
    }).then(() => setTimeout(refreshBadge, 150));
  });

  const runTick = async () => {
    const entry = parseNumber(sim.entry);
    const qty = parseNumber(sim.qty);
    const stop = parseNumber(sim.stop);
    const mark = parseNumber(sim.mark);
    sandbox.setConfig({ ...cfg(), liveExecution: false }); // sandbox is always dry-run
    const res = await sandbox.onPriceTick({ id: SIM_POSITION_ID, symbol: getSymbol() || 'SIM', side: sim.side, entryPrice: entry, qty, initialStopPrice: stop, stopPrice: stop }, mark);
    const stopTxt = fmtNum(res.newStop ?? res.newStopPrice, 6);
    let text;
    let tone = 'info';
    switch (res.status) {
      case 'triggered_dry_run':
        text = tr('abe.result.triggered', { stop: stopTxt });
        tone = 'ok';
        break;
      case 'triggered_live':
        text = tr('abe.result.live', { stop: stopTxt });
        break;
      case 'not_reached':
        text = tr('abe.result.not_reached', { progress: `${Math.max(0, Math.round((res.progress || 0) * 100))}%` });
        break;
      case 'already_triggered':
        text = tr('abe.result.already_triggered');
        tone = 'warn';
        break;
      case 'invalid':
        text = tr('abe.result.invalid', { reason: res.reason });
        tone = 'warn';
        break;
      default:
        text = tr('abe.result.other', { status: res.status });
    }
    log.push(text, tone);
  };

  const el = h(
    'div',
    { class: 'vpt-tab-body' },
    badgeHolder,
    h('p', { class: 'vpt-note' }, tr('abe.requiresTab')),
    h(
      'div',
      { class: 'vpt-grid' },
      field(tr('abe.mode'), select([['points', tr('abe.mode.points')], ['r_multiple', tr('abe.mode.r_multiple')], ['usd', tr('abe.mode.usd')]], cfg().trigger, (v) => patch({ trigger: v }))),
      field(tr('abe.trigger'), numInput(cfg().triggerValue, (v) => parseNumber(v) > 0 && patch({ triggerValue: parseNumber(v) }))),
      field(tr('abe.offset'), numInput(cfg().offsetPoints, (v) => Number.isFinite(parseNumber(v)) && patch({ offsetPoints: parseNumber(v) }))),
    ),
    checkbox(tr('abe.coverFees'), cfg().coverFees, (on) => patch({ coverFees: on })),
    liveBox,
    h('h4', { class: 'vpt-sub' }, tr('abe.sim')),
    h(
      'div',
      { class: 'vpt-grid' },
      field(tr('risk.side'), select([['long', tr('risk.side.long')], ['short', tr('risk.side.short')]], sim.side, (v) => (sim.side = v))),
      field(tr('risk.entry'), numInput(sim.entry, (v) => (sim.entry = v))),
      field(tr('risk.qty'), numInput(sim.qty, (v) => (sim.qty = v))),
      field(tr('abe.sim.initialStop'), numInput(sim.stop, (v) => (sim.stop = v))),
      field(tr('abe.sim.mark'), numInput(sim.mark, (v) => (sim.mark = v))),
    ),
    h(
      'div',
      { class: 'vpt-row' },
      h('button', { type: 'button', class: 'vpt-btn vpt-btn-primary', onClick: runTick }, tr('abe.sim.run')),
      h('button', { type: 'button', class: 'vpt-btn vpt-btn-ghost', onClick: () => sandbox.reset(SIM_POSITION_ID) }, tr('abe.sim.reset')),
    ),
    log.el,
  );
  return { el, destroy() {} };
}

export function buildCopierTab({ getSettings, saveSettings, getSymbol, getSymbolSpec, liveAdapter = null }) {
  const loc = getSettings().locale;
  const tr = (k, v) => t(loc, k, v);
  const cfg = () => getSettings().copier;
  const patch = (p) => saveSettings({ copier: p });

  const sandbox = new TradeCopierEngine({ config: { ...cfg(), liveExecution: false }, getSymbolSpec });
  const log = logBox();
  const sim = { id: 'm-1', side: 'long', qty: '1', price: '', current: '' };
  let localFollowers = cfg().followers.map(sanitizeFollower);
  let localKill = cfg().killSwitch;
  let localMasterLabel = cfg().masterAccountId || 'master';

  const badgeHolder = h('div', {}, dryBadge(loc, isCopierLive(getSettings())));
  const killBanner = h('div', { class: 'vpt-kill-banner' }, tr('cp.killOn'));
  const killBtn = h('button', { type: 'button', class: 'vpt-btn vpt-btn-danger', onClick: toggleKill });
  const masterEquityInput = numInput(cfg().masterEquity, (v) => parseNumber(v) >= 0 && patch({ masterEquity: parseNumber(v) }));
  const masterInfoEl = h('div', { class: 'vpt-note vpt-cp-master-line' }, `${tr('cp.masterAccount')}: ${localMasterLabel}`);
  const followersEl = h('div', { class: 'vpt-followers' });

  function paintKill() {
    killBanner.style.display = localKill ? 'block' : 'none';
    killBtn.textContent = localKill ? tr('cp.release') : tr('cp.kill');
  }
  function toggleKill() {
    localKill = !localKill;
    paintKill();
    patch({ killSwitch: localKill });
  }
  function saveFollowers() {
    patch({ followers: localFollowers });
  }
  function renderFollowers() {
    followersEl.textContent = '';
    localFollowers.forEach((f, i) => {
      const valueKey = f.sizingMode === 'fixed' ? 'fixedQty' : f.sizingMode === 'multiplier' ? 'multiplier' : 'equity';
      const id = h('input', {
        class: 'vpt-input',
        type: 'text',
        value: f.accountId,
        maxlength: '64',
        title: f.label ? `${f.label} (${f.accountId})` : f.accountId,
      });
      id.addEventListener('change', () => {
        f.accountId = id.value.trim() || `follower-${i + 1}`;
        saveFollowers();
      });
      const rowEl = h(
        'div',
        { class: 'vpt-follower' },
        checkbox('', f.enabled, (on) => {
          f.enabled = on;
          saveFollowers();
        }),
        id,
        select([['fixed', tr('cp.mode.fixed')], ['multiplier', tr('cp.mode.multiplier')], ['equity_ratio', tr('cp.mode.equity_ratio')]], f.sizingMode, (v) => {
          f.sizingMode = v;
          saveFollowers();
          renderFollowers();
        }),
        numInput(f[valueKey], (v) => {
          if (parseNumber(v) >= 0) {
            f[valueKey] = parseNumber(v);
            saveFollowers();
          }
        }, { width: '64px' }),
        h('button', { type: 'button', class: 'vpt-btn vpt-btn-ghost', title: tr('cp.remove'), onClick: () => { localFollowers.splice(i, 1); saveFollowers(); renderFollowers(); } }, '×'),
      );
      if (f.label) {
        followersEl.append(
          h('div', { class: 'vpt-follower-item' }, h('div', { class: 'vpt-follower-label', title: f.accountId }, f.label), rowEl),
        );
      } else {
        followersEl.append(rowEl);
      }
    });
  }

  const loadAccountsBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-primary vpt-btn-xs',
      onClick: async () => {
        if (!liveAdapter?.fetchActiveAccounts) {
          showToast({ message: tr('cp.loadAccountsNoSession'), timeoutMs: 3500 });
          return;
        }
        loadAccountsBtn.disabled = true;
        loadAccountsBtn.textContent = tr('cp.loadingAccounts');
        try {
          const res = await liveAdapter.fetchActiveAccounts();
          if (!res?.ok || res.status === 401 || res.error === 'NO_VEST_SESSION') {
            showToast({
              message:
                res?.status === 401 || res?.error === 'NO_VEST_SESSION'
                  ? tr('cp.loadAccountsNoSession')
                  : tr('cp.loadAccountsFailed', { error: res?.error || `HTTP ${res?.status || 0}` }),
              timeoutMs: 4000,
            });
            return;
          }
          const activeAccountId = readVestActiveAccountFromStorage()?.accountId || '';
          const synced = buildSyncedCopierAccountsPatch(res.data, { activeAccountId, currentCopier: cfg() });
          if (!synced) {
            showToast({ message: tr('cp.loadAccountsEmpty'), timeoutMs: 3500 });
            return;
          }
          localFollowers = synced.followers.map(sanitizeFollower);
          localMasterLabel = synced.masterLabel;
          masterInfoEl.textContent = `${tr('cp.masterAccount')}: ${localMasterLabel}`;
          masterEquityInput.value = String(synced.masterEquity);
          renderFollowers();
          await patch({
            masterAccountId: synced.masterAccountId,
            masterEquity: synced.masterEquity,
            followers: localFollowers,
            ...(!synced.masterPreserved ? { _explicitMasterChange: true } : {}),
          });
          showToast({
            message: tr('cp.loadedAccountsToast', { master: synced.masterLabel, n: localFollowers.length }),
            tone: 'success',
            timeoutMs: 4000,
          });
        } catch (err) {
          showToast({ message: tr('cp.loadAccountsFailed', { error: String(err?.message || err) }), timeoutMs: 4000 });
        } finally {
          loadAccountsBtn.disabled = false;
          loadAccountsBtn.textContent = tr('cp.loadVestAccounts');
        }
      },
    },
    tr('cp.loadVestAccounts'),
  );

  const liveBox = checkbox(tr('cp.live'), isCopierLive(getSettings()), (on, el) => {
    if (on && !globalThis.confirm(tr('cp.liveConfirm'))) {
      el.checked = false;
      return;
    }
    const cur = getSettings();
    const nextAutoBeLive = isAutoBeLive(cur);
    const anyLive = on || nextAutoBeLive;
    saveSettings({
      liveExecution: anyLive,
      executionMode: anyLive ? 'live' : 'dry_run',
      copier: { liveExecution: on },
    }).then(() => {
      badgeHolder.textContent = '';
      badgeHolder.append(dryBadge(loc, on));
    });
  });

  const describe = (r) => {
    const follower = r.followerId || '-';
    const qty = r.order ? r.order.qty : '';
    switch (r.status) {
      case 'copied_dry_run': return [tr('cp.result.copied', { follower, qty }), 'ok'];
      case 'copied_live': return [tr('cp.result.live', { follower, qty }), 'ok'];
      case 'duplicate': return [tr('cp.result.duplicate', { follower }), 'warn'];
      case 'slippage_exceeded': return [tr('cp.result.slippage', { follower, bps: r.bps }), 'warn'];
      case 'kill_switch': return [tr('cp.result.kill_switch', { follower }), 'warn'];
      case 'qty_zero': return [tr('cp.result.qty_zero', { follower }), 'warn'];
      default: return [tr('cp.result.other', { follower, status: r.status }), 'info'];
    }
  };

  const send = async () => {
    sandbox.setConfig({ ...cfg(), followers: localFollowers, killSwitch: localKill, liveExecution: false }); // sandbox is always dry-run
    const price = parseNumber(sim.price);
    const current = parseNumber(sim.current);
    const results = await sandbox.onMasterEvent({
      id: sim.id,
      accountId: cfg().masterAccountId || undefined,
      symbol: getSymbol() || 'SIM',
      side: sim.side,
      qty: parseNumber(sim.qty),
      price: Number.isFinite(price) ? price : undefined,
      currentPrice: Number.isFinite(current) ? current : undefined,
      orderType: 'market',
    });
    for (const r of results) {
      const [text, tone] = describe(r);
      log.push(text, tone);
    }
  };

  const el = h(
    'div',
    { class: 'vpt-tab-body' },
    badgeHolder,
    h('p', { class: 'vpt-note' }, tr('cp.requiresTab')),
    killBanner,
    h(
      'div',
      { class: 'vpt-row vpt-row-wrap' },
      killBtn,
      h(
        'button',
        {
          type: 'button',
          class: 'vpt-btn vpt-btn-ghost',
          onClick: () => saveSettings({ ...buildFeatureTogglePatch(getSettings(), 'copyMonitorEnabled', true), copyMonitorMode: 'expanded' }),
        },
        tr('cm.openMonitor'),
      ),
      loadAccountsBtn,
    ),
    masterInfoEl,
    h(
      'div',
      { class: 'vpt-grid' },
      field(tr('cp.masterEquity'), masterEquityInput),
      field(tr('cp.slippage'), numInput(cfg().maxSlippageBps, (v) => parseNumber(v) >= 0 && patch({ maxSlippageBps: parseNumber(v) }))),
    ),
    h('h4', { class: 'vpt-sub' }, tr('cp.followers')),
    followersEl,
    h('button', { type: 'button', class: 'vpt-btn vpt-btn-ghost', onClick: () => { if (localFollowers.length < MAX_FOLLOWERS) { localFollowers.push(sanitizeFollower({ accountId: `follower-${localFollowers.length + 1}` }, localFollowers.length)); saveFollowers(); renderFollowers(); } } }, `+ ${tr('cp.addFollower')}`),
    liveBox,
    h('h4', { class: 'vpt-sub' }, tr('cp.sim')),
    h(
      'div',
      { class: 'vpt-grid' },
      field(tr('cp.sim.orderId'), h('input', { class: 'vpt-input', type: 'text', value: sim.id, onChange: (e) => (sim.id = e.target.value) })),
      field(tr('risk.side'), select([['long', tr('risk.side.long')], ['short', tr('risk.side.short')]], sim.side, (v) => (sim.side = v))),
      field(tr('risk.qty'), numInput(sim.qty, (v) => (sim.qty = v))),
      field(tr('risk.entry'), numInput(sim.price, (v) => (sim.price = v))),
      field(tr('cp.sim.current'), numInput(sim.current, (v) => (sim.current = v))),
    ),
    h(
      'div',
      { class: 'vpt-row' },
      h('button', { type: 'button', class: 'vpt-btn vpt-btn-primary', onClick: send }, tr('cp.sim.run')),
      h('button', { type: 'button', class: 'vpt-btn vpt-btn-ghost', onClick: () => sandbox.clearIdempotency() }, tr('cp.sim.clear')),
    ),
    log.el,
  );
  paintKill();
  renderFollowers();
  return { el, destroy() {} };
}

/**
 * Compact, non-intrusive new-version notification banner (safe DOM via h()/textContent only).
 * Strictly read-only / notify-only: never auto-downloads or auto-opens tabs.
 * @param {{ getSettings:()=>object, getUpdateState:()=>object|null, saveSettings:(patch:object)=>Promise<void> }} deps
 */
export function buildUpdateBanner({ getSettings, getUpdateState, saveSettings }) {
  const el = h('div', { class: 'vpt-update-banner', role: 'status', style: { display: 'none' } });

  function sync() {
    const settings = getSettings();
    const updateState = getUpdateState();
    el.textContent = '';
    if (!shouldShowUpdateBanner(settings, updateState)) {
      el.style.display = 'none';
      return;
    }

    const loc = settings.locale;
    const tr = (k, v) => t(loc, k, v);
    const latestTag = updateState.latestTag;
    const releaseUrl = sanitizeReleaseUrl(updateState.releaseUrl);

    const textEl = h('div', { class: 'vpt-update-text' }, tr('update.available', { version: latestTag }));
    const openLink = h(
      'a',
      {
        class: 'vpt-btn vpt-btn-primary vpt-btn-xs vpt-update-link',
        href: releaseUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
      },
      tr('update.openReleases'),
    );
    const skipBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
        onClick: () => saveSettings({ dismissedUpdateVersion: latestTag }),
      },
      tr('update.skip'),
    );
    const disableBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
        onClick: () => saveSettings({ features: { ...(settings.features || {}), updateNotifier: false } }),
      },
      tr('update.disable'),
    );

    el.append(textEl, h('div', { class: 'vpt-update-actions' }, openLink, skipBtn, disableBtn));
    el.style.display = 'flex';
  }

  sync();
  return { el, sync, destroy() {} };
}

/**
 * Vest-Native Chart Visuals settings section (pure DOM via h()/textContent only).
 * Controls execution marker styling, font size, opacity, active position/order fading & placement.
 * @param {{ getSettings:()=>object, saveSettings:(patch:object)=>Promise<void> }} deps
 */
export function buildChartVisualsSection({ getSettings, saveSettings }) {
  const loc = () => getSettings().locale;
  const tr = (k, v) => t(loc(), k, v);
  const cfg = () => normalizeChartVisuals(getSettings()?.chartVisuals || DEFAULT_CHART_VISUALS);
  const patchCfg = (p) => saveSettings({ chartVisuals: normalizeChartVisuals({ ...cfg(), ...p }) });

  const { row: masterToggleRow, input: masterBox } = buildToggleRow(tr('cv.enable'), true, (checked) => {
    const s = getSettings();
    saveSettings({ features: { ...(s.features || {}), chartVisuals: checked } });
  });

  const styleOptions = [
    ['arrow_price', tr('cv.style.arrow_price')],
    ['arrow_only', tr('cv.style.arrow_only')],
    ['chevron_price', tr('cv.style.chevron_price')],
    ['pointer_arrow', tr('cv.style.pointer_arrow')],
    ['hollow_triangle', tr('cv.style.hollow_triangle')],
    ['diamond_price', tr('cv.style.diamond_price')],
    ['mini_dot', tr('cv.style.mini_dot')],
    ['default_bs', tr('cv.style.default_bs')],
    ['hidden', tr('cv.style.hidden')],
  ].filter(([v]) => CHART_MARKER_STYLES.includes(v));

  const styleSel = select(styleOptions, cfg().markerStyle, (v) => patchCfg({ markerStyle: v }));

  // Independent Arrow / Marker Size (6px - 24px)
  const { el: markerSizeFieldEl, range: markerSizeRange, valEl: markerSizeValEl } = buildSliderField({
    label: tr('cv.markerSize'),
    valueText: `${cfg().markerSize}px`,
    min: CHART_VISUALS_BOUNDS.markerSize.min,
    max: CHART_VISUALS_BOUNDS.markerSize.max,
    step: 1,
    value: cfg().markerSize,
    onInput: (raw) => {
      const px = Math.round(raw);
      markerSizeValEl.textContent = `${px}px`;
      patchCfg({ markerSize: px });
    },
  });

  // Buy / Sell Color pickers + 4 curated 1-click color presets
  const buyColorInput = h('input', {
    class: 'vpt-color-input',
    type: 'color',
    value: cfg().buyColor,
    'aria-label': tr('cv.buyColor'),
  });
  buyColorInput.addEventListener('input', () => {
    patchCfg({ buyColor: buyColorInput.value });
  });
  const sellColorInput = h('input', {
    class: 'vpt-color-input',
    type: 'color',
    value: cfg().sellColor,
    'aria-label': tr('cv.sellColor'),
  });
  sellColorInput.addEventListener('input', () => {
    patchCfg({ sellColor: sellColorInput.value });
  });

  const colorPresetBtns = Object.entries(CHART_COLOR_PRESETS).map(([id, preset]) => {
    const swatchBuy = h('span', { class: 'vpt-color-dot', style: { background: preset.buyColor } });
    const swatchSell = h('span', { class: 'vpt-color-dot', style: { background: preset.sellColor } });
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-chip vpt-cv-color-preset',
        'data-color-preset': id,
        onClick: () => patchCfg({ buyColor: preset.buyColor, sellColor: preset.sellColor }),
      },
      swatchBuy,
      swatchSell,
      h('span', {}, tr(`cv.colorPreset.${id}`)),
    );
    return { id, buyColor: preset.buyColor, sellColor: preset.sellColor, btn };
  });

  const colorsFieldEl = h(
    'div',
    { class: 'vpt-field vpt-cv-colors-field' },
    h('span', { class: 'vpt-field-label' }, tr('cv.colors')),
    h(
      'div',
      { class: 'vpt-cv-color-pickers' },
      h('label', { class: 'vpt-cv-color-item' }, h('span', { class: 'vpt-cv-color-lbl' }, tr('cv.buyColor')), buyColorInput),
      h('label', { class: 'vpt-cv-color-item' }, h('span', { class: 'vpt-cv-color-lbl' }, tr('cv.sellColor')), sellColorInput),
    ),
    h('div', { class: 'vpt-preset-row vpt-cv-color-presets' }, ...colorPresetBtns.map((p) => p.btn)),
  );

  // Execution price font size (9px - 22px) — dedicated 2-line slider block
  const { el: fontFieldEl, range: fontRange, valEl: fontValEl } = buildSliderField({
    label: tr('cv.execPriceFontSize'),
    valueText: `${cfg().execPriceFontSize}px`,
    min: 9,
    max: 22,
    step: 1,
    value: cfg().execPriceFontSize,
    onInput: (raw) => {
      const px = Math.round(raw);
      fontValEl.textContent = `${px}px`;
      patchCfg({ execPriceFontSize: px });
    },
  });

  // Execution price bold toggle right under the font size slider
  const { row: execBoldRow, input: execBoldBox } = buildToggleRow(tr('cv.execPriceBold'), cfg().execPriceBold, (checked) => {
    patchCfg({ execPriceBold: checked });
  });

  // Marker opacity (25% - 100%) — dedicated 2-line slider block
  const { el: markerOpFieldEl, range: markerOpRange, valEl: markerOpValEl } = buildSliderField({
    label: tr('cv.markerOpacity'),
    valueText: `${Math.round(cfg().markerOpacity * 100)}%`,
    min: 25,
    max: 100,
    step: 5,
    value: Math.round(cfg().markerOpacity * 100),
    onInput: (raw) => {
      const pct = Math.round(raw);
      markerOpValEl.textContent = `${pct}%`;
      patchCfg({ markerOpacity: pct / 100 });
    },
  });

  // Active Position / Order tag opacity (20% - 100%) + 3 evenly spaced 1-click preset pills
  const { el: posOpFieldEl, range: posOpRange, valEl: posOpValEl } = buildSliderField({
    label: tr('cv.positionOpacity'),
    valueText: `${Math.round(cfg().positionOpacity * 100)}%`,
    min: 20,
    max: 100,
    step: 5,
    value: Math.round(cfg().positionOpacity * 100),
    onInput: (raw) => {
      const pct = Math.round(raw);
      const posOp = pct / 100;
      const lineOp = Math.min(1, Math.max(0.15, Number((posOp + 0.1).toFixed(2))));
      posOpValEl.textContent = `${pct}%`;
      patchCfg({ positionOpacity: posOp, lineOpacity: lineOp });
    },
  });

  const posPresets = [
    { pos: 0.35, line: 0.45, key: 'cv.preset.translucent' },
    { pos: 0.55, line: 0.65, key: 'cv.preset.light' },
    { pos: 1.0, line: 1.0, key: 'cv.preset.native' },
  ];
  const presetBtns = posPresets.map((p) => {
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-chip',
        onClick: () => patchCfg({ positionOpacity: p.pos, lineOpacity: p.line }),
      },
      tr(p.key),
    );
    return { ...p, btn };
  });

  // Active tag placement toggle: Left (clear candles) vs Default
  const leftBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-seg-btn',
      onClick: () => patchCfg({ positionPlacement: 'left' }),
    },
    tr('cv.placement.left'),
  );
  const defaultBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-seg-btn',
      onClick: () => patchCfg({ positionPlacement: 'default' }),
    },
    tr('cv.placement.default'),
  );

  const controlsBox = h(
    'div',
    { class: 'vpt-cv-controls' },
    field(tr('cv.markerStyle'), styleSel),
    markerSizeFieldEl,
    colorsFieldEl,
    fontFieldEl,
    execBoldRow,
    markerOpFieldEl,
    h(
      'div',
      { class: 'vpt-field' },
      posOpFieldEl,
      h('div', { class: 'vpt-preset-row' }, ...presetBtns.map((p) => p.btn)),
    ),
    h(
      'div',
      { class: 'vpt-field' },
      h('span', { class: 'vpt-field-label' }, tr('cv.placement')),
      h('div', { class: 'vpt-seg vpt-seg-2', role: 'group' }, leftBtn, defaultBtn),
    ),
  );

  const el = h(
    'div',
    { class: 'vpt-section-card vpt-cv-card' },
    h('h4', { class: 'vpt-section-title' }, tr('cv.title')),
    masterToggleRow,
    controlsBox,
    h('p', { class: 'vpt-note' }, tr('cv.note')),
  );

  const PRICE_TEXT_STYLES = new Set([
    'arrow_price',
    'chevron_price',
    'pointer_arrow',
    'hollow_triangle',
    'diamond_price',
  ]);

  function sync() {
    const s = getSettings();
    const enabled = s?.features?.chartVisuals !== false;
    const c = cfg();
    const isCustomMarker = c.markerStyle !== 'default_bs' && c.markerStyle !== 'hidden';
    const isPriceStyle = PRICE_TEXT_STYLES.has(c.markerStyle);
    masterBox.checked = enabled;
    controlsBox.classList.toggle('vpt-cv-disabled', !enabled);
    styleSel.value = c.markerStyle;
    styleSel.disabled = !enabled;
    markerSizeRange.value = String(c.markerSize);
    markerSizeRange.disabled = !enabled || !isCustomMarker;
    markerSizeValEl.textContent = `${c.markerSize}px`;
    buyColorInput.value = c.buyColor;
    buyColorInput.disabled = !enabled || !isCustomMarker;
    sellColorInput.value = c.sellColor;
    sellColorInput.disabled = !enabled || !isCustomMarker;
    for (const p of colorPresetBtns) {
      p.btn.disabled = !enabled || !isCustomMarker;
      p.btn.classList.toggle(
        'vpt-chip-on',
        c.buyColor.toLowerCase() === p.buyColor.toLowerCase() &&
          c.sellColor.toLowerCase() === p.sellColor.toLowerCase(),
      );
    }
    fontRange.value = String(c.execPriceFontSize);
    fontRange.disabled = !enabled || !isPriceStyle;
    fontValEl.textContent = `${c.execPriceFontSize}px`;
    execBoldBox.checked = c.execPriceBold !== false;
    execBoldBox.disabled = !enabled || !isPriceStyle;
    const mPct = Math.round(c.markerOpacity * 100);
    markerOpRange.value = String(mPct);
    markerOpRange.disabled = !enabled || !isCustomMarker;
    markerOpValEl.textContent = `${mPct}%`;
    const pPct = Math.round(c.positionOpacity * 100);
    posOpRange.value = String(pPct);
    posOpRange.disabled = !enabled;
    posOpValEl.textContent = `${pPct}%`;
    for (const p of presetBtns) {
      p.btn.disabled = !enabled;
      p.btn.classList.toggle('vpt-chip-on', Math.abs(c.positionOpacity - p.pos) < 0.02);
    }
    leftBtn.disabled = !enabled;
    defaultBtn.disabled = !enabled;
    leftBtn.classList.toggle('vpt-seg-btn-on', c.positionPlacement === 'left');
    defaultBtn.classList.toggle('vpt-seg-btn-on', c.positionPlacement === 'default');
  }

  sync();
  return { el, sync, destroy() {} };
}

/**
 * Copy Monitor Live Sync Interval settings section (pure DOM via h()/textContent only).
 * @param {{ getSettings:()=>object, saveSettings:(patch:object)=>Promise<void> }} deps
 */
export function buildCopyMonitorSettingsSection({ getSettings, saveSettings }) {
  const loc = () => getSettings().locale;
  const tr = (k, v) => t(loc(), k, v);
  const currentSec = () => sanitizeCopyMonitorPollSec(getSettings()?.copyMonitorPollSec);

  const pollSel = select(
    COPY_MONITOR_POLL_PRESETS.map((sec) => [String(sec), `${sec}s`]),
    String(currentSec()),
    (v) => saveSettings({ copyMonitorPollSec: sanitizeCopyMonitorPollSec(Number(v)) }),
  );

  const el = h(
    'div',
    { class: 'vpt-section-card' },
    h('h4', { class: 'vpt-section-title' }, tr('cm.title')),
    field(tr('cm.pollInterval'), pollSel),
    h('p', { class: 'vpt-note' }, tr('cm.pollIntervalNote')),
  );

  function sync() {
    const sec = currentSec();
    const val = String(sec);
    if (![...pollSel.options].some((o) => o.value === val)) {
      pollSel.append(h('option', { value: val }, `${sec}s`));
    }
    pollSel.value = val;
  }

  sync();
  return { el, sync, destroy() {} };
}

/**
 * Zero-risk collapsible Partner Support Card (pure DOM via h()/textContent only).
 * Strictly user-initiated click / 1-click copy: zero cross-site DOM injection or background requests.
 * @param {{ getSettings:()=>object }} deps
 */
export function buildPartnerCodesSection({ getSettings }) {
  const loc = () => getSettings().locale;
  const tr = (k, v) => t(loc(), k, v);
  let expanded = false;
  const copyTimers = new Set();

  const chevronEl = h('span', { class: 'vpt-partner-chevron', 'aria-hidden': 'true' }, '▸');
  const countEl = h('span', { class: 'vpt-partner-count' }, tr('partners.count', { n: PARTNER_CODES.length }));
  const toggleBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-partner-toggle',
      'aria-expanded': 'false',
      onClick: () => {
        expanded = !expanded;
        syncExpanded();
      },
    },
    h('span', { class: 'vpt-partner-title' }, tr('partners.title')),
    countEl,
    chevronEl,
  );

  const listEl = h('div', { class: 'vpt-partner-list' });
  for (const partner of PARTNER_CODES) {
    const safeUrl = sanitizePartnerUrl(partner.url);
    if (!safeUrl) continue;

    const tagCls = `vpt-partner-tag vpt-partner-tag-${partner.tag.toLowerCase()}`;
    const infoEl = h(
      'div',
      { class: 'vpt-partner-info' },
      h('span', { class: 'vpt-partner-name' }, partner.name),
      h('span', { class: tagCls }, tr(`partners.tag.${partner.tag}`)),
    );

    const actions = [];
    if (partner.code) {
      const defaultLabel = tr('partners.copyCode', { code: partner.code });
      const copyBtn = h(
        'button',
        {
          type: 'button',
          class: 'vpt-btn vpt-btn-xs vpt-partner-copy',
          title: defaultLabel,
          onClick: async () => {
            try {
              if (globalThis.navigator?.clipboard?.writeText) {
                await globalThis.navigator.clipboard.writeText(partner.code);
              }
              copyBtn.textContent = `✓ ${tr('partners.copied')}`;
              copyBtn.classList.add('vpt-partner-copied');
              showToast({
                message: tr('partners.copiedToast', { firm: partner.name, code: partner.code }),
                tone: 'success',
                timeoutMs: 2500,
              });
              const timer = setTimeout(() => {
                copyTimers.delete(timer);
                copyBtn.textContent = defaultLabel;
                copyBtn.classList.remove('vpt-partner-copied');
              }, 1800);
              copyTimers.add(timer);
            } catch {
              showToast({ message: tr('report.copyFailed'), timeoutMs: 2500 });
            }
          },
        },
        defaultLabel,
      );
      actions.push(copyBtn);
    } else {
      actions.push(h('span', { class: 'vpt-partner-linkonly' }, tr('partners.linkOnly')));
    }

    const openLink = h(
      'a',
      {
        class: 'vpt-btn vpt-btn-ghost vpt-btn-xs vpt-partner-open',
        href: safeUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
        title: `${partner.name} — ${tr('partners.openSite')}`,
      },
      tr('partners.openSite'),
    );
    actions.push(openLink);

    listEl.append(h('div', { class: 'vpt-partner-row' }, infoEl, h('div', { class: 'vpt-partner-actions' }, ...actions)));
  }

  const bodyEl = h(
    'div',
    { class: 'vpt-partner-body', style: { display: 'none' } },
    listEl,
    h('p', { class: 'vpt-note vpt-partner-disclosure' }, tr('partners.disclosure')),
  );

  const el = h('div', { class: 'vpt-section-card vpt-partner-card' }, toggleBtn, bodyEl);

  function syncExpanded() {
    toggleBtn.setAttribute('aria-expanded', String(expanded));
    chevronEl.textContent = expanded ? '▾' : '▸';
    bodyEl.style.display = expanded ? 'flex' : 'none';
  }

  function sync() {
    const enabled = getSettings()?.features?.partnerCodes !== false;
    el.style.display = enabled ? '' : 'none';
    syncExpanded();
  }

  function destroy() {
    for (const timer of copyTimers) clearTimeout(timer);
    copyTimers.clear();
  }

  sync();
  return { el, sync, destroy };
}

/**
 * Real Native Mobile (390x844) & Tablet (768x1024) Window Switcher + Persistent Floating Capsule Toggle.
 * Pure DOM via h()/textContent only.
 * @param {{ getSettings:()=>object, saveSettings:(patch:object)=>Promise<void> }} deps
 */
export function buildLayoutAndDeviceSection({ getSettings, saveSettings, showCapsuleToggle = true, onResetPositions = null }) {
  const loc = () => getSettings().locale;
  const tr = (k, v) => t(loc(), k, v);

  const { row: capsuleToggleRow, input: capsuleBox } = buildToggleRow(tr('popup.feat.floatingCapsule'), true, (checked) => {
    saveSettings(buildFeatureTogglePatch(getSettings(), 'floatingCapsule', checked));
  });

  const mobileWinBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs vpt-device-win-btn',
      onClick: () => {
        void openRealDeviceWindow('mobile', { locale: loc() });
      },
    },
    tr('viewport.openMobileWindow'),
  );
  const tabletWinBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-xs vpt-device-win-btn',
      onClick: () => {
        void openRealDeviceWindow('tablet', { locale: loc() });
      },
    },
    tr('viewport.openTabletWindow'),
  );

  const desktopResetBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
      onClick: () => {
        saveSettings({ viewportMode: 'desktop' });
        onResetPositions?.();
        showToast({ message: tr('viewport.toast', { mode: tr('viewport.desktop') }), timeoutMs: 2200 });
      },
    },
    tr('settings.viewport.resetDesktop'),
  );

  const el = h(
    'div',
    { class: 'vpt-section-card vpt-layout-device-card' },
    h('div', { class: 'vpt-field-row' }, h('h4', { class: 'vpt-section-title' }, tr('viewport.realWindowLabel')), desktopResetBtn),
    h('div', { class: 'vpt-preset-row vpt-device-win-row' }, mobileWinBtn, tabletWinBtn),
    h('p', { class: 'vpt-note' }, tr('viewport.realWindowHint')),
    ...(showCapsuleToggle ? [capsuleToggleRow, h('p', { class: 'vpt-note' }, tr('popup.feat.floatingCapsuleHint'))] : []),
  );

  function sync() {
    const s = getSettings();
    capsuleBox.checked = s?.features?.floatingCapsule !== false;
  }

  sync();
  return { el, sync, destroy() {} };
}

/**
 * Anti-Tab-Sleep / Keep-Awake settings section (Settings -> General tab).
 * Pure DOM via h()/textContent only.
 */
export function buildKeepAwakeSection({ getSettings, saveSettings }) {
  const loc = () => getSettings().locale;
  const tr = (k, v) => t(loc(), k, v);

  const { row: keepAwakeRow, input: keepAwakeBox } = buildToggleRow(tr('keepAwake.toggle'), true, (checked) => {
    saveSettings(buildFeatureTogglePatch(getSettings(), 'keepAwake', checked));
  });

  const copyPerfBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
      title: CHROME_PERFORMANCE_SETTINGS_URL,
      onClick: async () => {
        try {
          if (globalThis.navigator?.clipboard?.writeText) {
            await globalThis.navigator.clipboard.writeText(CHROME_PERFORMANCE_SETTINGS_URL);
          }
          showToast({ message: tr('keepAwake.copiedChromeUrl'), tone: 'success', timeoutMs: 3200 });
        } catch {
          showToast({ message: tr('report.copyFailed'), timeoutMs: 2500 });
        }
      },
    },
    tr('keepAwake.copyChromeUrl'),
  );

  const tipRow = h(
    'div',
    { class: 'vpt-field-row vpt-keepawake-tip' },
    h('span', { class: 'vpt-note' }, `${tr('keepAwake.chromeTip')} ${CHROME_PERFORMANCE_SETTINGS_URL}`),
    copyPerfBtn,
  );

  const el = h(
    'div',
    { class: 'vpt-section-card vpt-keepawake-card' },
    h('h4', { class: 'vpt-section-title' }, tr('keepAwake.title')),
    keepAwakeRow,
    tipRow,
  );

  function sync() {
    const s = getSettings();
    keepAwakeBox.checked = s?.features?.keepAwake !== false;
  }

  sync();
  return { el, sync, destroy() {} };
}

/**
 * AI / MCP Local Bridge & Setup Guide card (Settings -> Support tab).
 * Pure DOM via h()/textContent only.
 */
export function buildMcpSection({ getSettings, saveSettings, getMcpStatus = () => 'disconnected' }) {
  const loc = () => getSettings().locale;
  const tr = (k, v) => t(loc(), k, v);
  const cfg = () => sanitizeMcpSettings(getSettings()?.mcp);

  const statusBadge = h('span', { class: 'vpt-mode-badge vpt-mcp-badge-off' }, tr('mcp.status.disconnected'));

  const patchMcp = (partial) => {
    const curSettings = getSettings();
    const nextMcp = sanitizeMcpSettings({ ...cfg(), ...partial });
    const nextFeatures = {
      ...(curSettings?.features || {}),
      mcpBridge: nextMcp.enabled,
    };
    return saveSettings({
      mcp: nextMcp,
      features: nextFeatures,
    });
  };

  const { row: enableRow, input: enableBox } = buildToggleRow(tr('mcp.enable'), false, (checked) => {
    const cur = cfg();
    const token = checked && !cur.token ? generateMcpToken() : cur.token;
    void patchMcp({ enabled: checked, token });
  });

  const { row: allowTradeRow, input: allowTradeBox } = buildToggleRow(tr('mcp.allowTrade'), false, (checked) => {
    void patchMcp({ allowTrade: checked });
  });

  const maxNotionalInput = numInput(cfg().maxOrderNotionalUsd, (raw) => {
    const v = parseNumber(raw);
    if (Number.isFinite(v) && v >= 0) {
      void patchMcp({ maxOrderNotionalUsd: v });
    }
  });

  const copyConfigBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-primary vpt-btn-xs',
      onClick: async () => {
        try {
          const cur = cfg();
          let token = cur.token;
          if (!token) {
            token = generateMcpToken();
            await patchMcp({ token });
          }
          const jsonText = buildMcpClientConfigJson({
            port: cur.port || DEFAULT_MCP_PORT,
            token,
          });
          if (globalThis.navigator?.clipboard?.writeText) {
            await globalThis.navigator.clipboard.writeText(jsonText);
          }
          showToast({ message: tr('mcp.copiedConfig'), tone: 'success', timeoutMs: 3000 });
        } catch {
          showToast({ message: tr('report.copyFailed'), timeoutMs: 2500 });
        }
      },
    },
    tr('mcp.copyConfig'),
  );

  const regenTokenBtn = h(
    'button',
    {
      type: 'button',
      class: 'vpt-btn vpt-btn-ghost vpt-btn-xs',
      onClick: async () => {
        const nextToken = generateMcpToken();
        await patchMcp({ token: nextToken });
        showToast({ message: tr('mcp.tokenRegenerated'), tone: 'info', timeoutMs: 3200 });
      },
    },
    tr('mcp.regenToken'),
  );

  const stepsList = h(
    'ol',
    { class: 'vpt-mcp-steps' },
    h('li', {}, tr('mcp.step1')),
    h('li', {}, tr('mcp.step2')),
    h('li', {}, tr('mcp.step3')),
  );

  const el = h(
    'div',
    { class: 'vpt-section-card vpt-mcp-card', 'data-vpt-mcp-card': '1' },
    h('div', { class: 'vpt-field-row' }, h('h4', { class: 'vpt-section-title' }, tr('mcp.title')), statusBadge),
    enableRow,
    allowTradeRow,
    field(tr('mcp.maxNotional'), maxNotionalInput),
    stepsList,
    h('div', { class: 'vpt-preset-row vpt-mcp-actions' }, copyConfigBtn, regenTokenBtn),
    h('p', { class: 'vpt-note' }, tr('mcp.securityNote')),
  );

  function sync() {
    const c = cfg();
    enableBox.checked = c.enabled === true;
    allowTradeBox.checked = c.allowTrade === true;
    if (globalThis.document?.activeElement !== maxNotionalInput) {
      maxNotionalInput.value = String(c.maxOrderNotionalUsd);
    }
    const st = c.enabled ? getMcpStatus() || 'disconnected' : 'disconnected';
    if (st === 'connected') {
      statusBadge.textContent = tr('mcp.status.connected');
      statusBadge.className = 'vpt-mode-badge vpt-mode-live';
    } else if (st === 'connecting') {
      statusBadge.textContent = tr('mcp.status.connecting');
      statusBadge.className = 'vpt-mode-badge vpt-mode-dry';
    } else {
      statusBadge.textContent = tr('mcp.status.disconnected');
      statusBadge.className = 'vpt-mode-badge vpt-mcp-badge-off';
    }
  }

  sync();
  return { el, sync, destroy() {} };
}
