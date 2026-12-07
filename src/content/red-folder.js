// Red Folder banner: slim top bar with live countdown + optional warning badge near the order area.
// Read-only overlay: never hard-locks the user, never touches Vest's React tree.
import { t } from '../shared/i18n.js';
import {
  normalizeEvents,
  selectRedFolderEvents,
  pickPrimaryEvent,
  getEventStatus,
  formatCountdown,
  formatLocalTime,
  localizedEventName,
} from '../shared/econ-calendar.js';
import { mergeWithOfflineFallback } from '../shared/offline-macro-schedule.js';
import { DEFAULT_THEME, ZERO_OBSTRUCTION_LAYOUT } from '../shared/constants.js';
import { h } from './dom-utils.js';
import { requestLayoutReflow } from './layout-coordinator.js';
import { findOrderInputs } from './page-readers.js';

/** Pure zero-obstruction default dock position for the compact Red Folder header pill (unit-testable in Node). */
export function getRedFolderDefaultDock(viewportWidth = 1440) {
  const isDesktop = typeof viewportWidth === 'number' && viewportWidth >= ZERO_OBSTRUCTION_LAYOUT.desktopMinWidth;
  return isDesktop ? ZERO_OBSTRUCTION_LAYOUT.redFolder.desktop : ZERO_OBSTRUCTION_LAYOUT.redFolder.narrow;
}

export function createRedFolder() {
  let settings = null;
  let events = [];
  let timer = null;
  let bar = null;
  let badge = null;
  let refs = null;
  let dismissed = null; // { id, danger }
  let anchorEl = null;
  let anchorAt = 0;
  let lastLayoutSig = '';

  const alertOpts = () => ({ beforeMin: settings.redFolderAlertMinutes, afterMin: settings.redFolderAlertMinutes });

  function buildBar() {
    refs = {
      badge: h('span', { class: 'vpt-rf-badge-label' }),
      name: h('span', { class: 'vpt-rf-name' }),
      sub: h('span', { class: 'vpt-rf-sub' }),
      time: h('span', { class: 'vpt-rf-time' }),
      countdown: h('span', { class: 'vpt-rf-countdown' }),
      more: h('span', { class: 'vpt-rf-more' }),
      close: h('button', { type: 'button', class: 'vpt-rf-close', onClick: onDismiss }, '×'),
    };
    bar = h('div', { class: 'vpt-rf-bar', 'data-vpt-ui': '1', 'data-vpt-theme': settings?.theme || DEFAULT_THEME, role: 'status' }, refs.badge, refs.name, refs.sub, h('span', { class: 'vpt-rf-spacer' }), refs.time, refs.countdown, refs.more, refs.close);
    document.documentElement.append(bar);
  }

  let current = null;
  function onDismiss() {
    if (!current) return;
    dismissed = { id: current.event.id, danger: current.status.inDanger };
    render();
  }

  function locateAnchor() {
    const now = Date.now();
    if (anchorEl?.isConnected && now - anchorAt < 3000) return anchorEl;
    const inputs = findOrderInputs(document);
    anchorEl = inputs.qty || inputs.price || null;
    anchorAt = now;
    return anchorEl;
  }

  function placeBadge() {
    if (badge?.dataset?.vptManaged === '1') return;
    // Dock cleanly beside the bottom-left Red Folder pill so it NEVER covers the order ticket, leverage, or order book
    const wide = (globalThis.window?.innerWidth || 1440) >= ZERO_OBSTRUCTION_LAYOUT.desktopMinWidth;
    badge.style.left = wide ? '326px' : '12px';
    badge.style.bottom = wide ? '10px' : '46px';
    badge.style.top = 'auto';
    badge.style.right = 'auto';
  }

  function setTextIfChanged(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function render() {
    if (!settings) return;
    const now = Date.now();
    const opts = alertOpts();
    const list = selectRedFolderEvents(events, now, { windowHours: 24, ...opts });
    const primary = pickPrimaryEvent(list, now, opts);
    if (!primary) {
      const hadUi = Boolean(bar || badge);
      current = null;
      bar?.remove();
      bar = null;
      badge?.remove();
      badge = null;
      document.documentElement.classList.remove('vpt-has-rf');
      if (hadUi || (lastLayoutSig && lastLayoutSig !== '0|0|0|0')) {
        lastLayoutSig = '0|0|0|0';
        requestLayoutReflow('red-folder');
      }
      return;
    }
    const status = getEventStatus(primary, now, opts);
    current = { event: primary, status };
    const loc = settings.locale;

    const hidden = dismissed && dismissed.id === primary.id && dismissed.danger === status.inDanger;
    if (hidden) {
      bar?.remove();
      bar = null;
      document.documentElement.classList.remove('vpt-has-rf');
    } else {
      if (!bar || !bar.isConnected) buildBar();
      document.documentElement.classList.add('vpt-has-rf');
      const nextTheme = settings.theme || DEFAULT_THEME;
      if (bar.dataset.vptTheme !== nextTheme) bar.dataset.vptTheme = nextTheme;
      const name = localizedEventName(primary, loc);
      const localTimeText = formatLocalTime(primary.startMs, loc);
      const ms = status.msUntilStart;
      const countdownText =
        status.phase === 'active'
          ? t(loc, 'rf.live', { time: '' }).replace(/\s+$/, '')
          : status.phase === 'alert_after'
            ? (loc.startsWith('zh') ? '已公佈' : loc === 'ja' ? '発表済' : loc === 'ko' ? '발표 완료' : 'Released')
            : t(loc, 'rf.in', { time: formatCountdown(ms) });
      const isActiveDanger = status.inDanger && status.phase !== 'alert_after';
      const moreText = list.length > 1 ? t(loc, 'rf.more', { n: list.length - 1 }) : '';
      setTextIfChanged(refs.badge, t(loc, 'rf.badge'));
      setTextIfChanged(refs.name, name.primary);
      setTextIfChanged(refs.sub, name.secondary);
      setTextIfChanged(refs.time, localTimeText);
      const localLabel = t(loc, 'rf.local');
      if (refs.time.title !== localLabel) refs.time.title = localLabel;
      setTextIfChanged(refs.countdown, countdownText);
      setTextIfChanged(refs.more, moreText);
      const dismissLabel = t(loc, 'rf.dismiss');
      if (refs.close.title !== dismissLabel) refs.close.title = dismissLabel;
      const barTitle = [
        t(loc, 'rf.badge'),
        name.primary,
        name.secondary,
        `${localTimeText} (${localLabel})`,
        countdownText,
        moreText,
      ]
        .filter(Boolean)
        .join(' · ');
      if (bar.title !== barTitle) bar.title = barTitle;
      bar.classList.toggle('vpt-rf-danger', isActiveDanger);
      bar.classList.toggle('vpt-rf-critical', status.isCritical === true);
    }

    // soft warning badge near the bottom-left bar (only before/during release, never after finished)
    if (status.inDanger && status.phase !== 'alert_after' && settings.redFolderWarnBadge) {
      if (!badge || !badge.isConnected) {
        badge = h('div', { class: 'vpt-rf-warn', 'data-vpt-ui': '1', 'data-vpt-theme': settings.theme || DEFAULT_THEME });
        document.documentElement.append(badge);
      }
      const nextTheme = settings.theme || DEFAULT_THEME;
      if (badge.dataset.vptTheme !== nextTheme) badge.dataset.vptTheme = nextTheme;
      const name = localizedEventName(primary, loc).primary;
      setTextIfChanged(badge, `⚠ ${t(loc, 'rf.orderWarn')} · ${name}`);
      placeBadge();
    } else if (badge) {
      badge.remove();
      badge = null;
    }

    // Only trigger a global layout reflow when structural presence or alert mode changes,
    // never on every 1-second countdown tick.
    const nextLayoutSig = `${bar && bar.isConnected ? 1 : 0}|${badge && badge.isConnected ? 1 : 0}|${bar?.classList?.contains('vpt-rf-danger') ? 1 : 0}|${bar?.classList?.contains('vpt-rf-critical') ? 1 : 0}`;
    if (nextLayoutSig !== lastLayoutSig) {
      lastLayoutSig = nextLayoutSig;
      requestLayoutReflow('red-folder');
    }
  }

  return {
    update({ settings: s, econCalendar }) {
      settings = s;
      events = normalizeEvents(mergeWithOfflineFallback(econCalendar));
      if (!timer) timer = setInterval(render, 1000);
      render();
    },
    destroy() {
      if (timer) clearInterval(timer);
      timer = null;
      bar?.remove();
      badge?.remove();
      bar = null;
      badge = null;
      current = null;
      lastLayoutSig = '';
      document.documentElement.classList.remove('vpt-has-rf');
    },
  };
}
