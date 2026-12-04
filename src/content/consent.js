// First-run Terms & Consent modal (3-option: Accept & Enable Live / Preview First Dry-Run / Decline & Exit).
// Nothing else in the toolkit runs until onAccept fires.
// Top-level code is pure; DOM is only touched inside the exported functions.
import { h } from './dom-utils.js';
import { t, getTermsSections, SUPPORTED_LOCALES, LOCALE_LABELS, normalizeLocale } from '../shared/i18n.js';
import { TERMS_VERSION, SUPPORT_CODE, DEFAULT_THEME } from '../shared/constants.js';
import { acceptConsent } from '../shared/settings.js';

/**
 * Pure helper to construct the 3 consent actions for a modal session.
 * @param {{ locale?:string, couponSwapEnabled?:boolean, currentSettings?:object|null, now?:Date }} opts
 */
export function buildConsentChoice(choice, { locale = 'zh-HK', couponSwapEnabled = true, currentSettings = null, now = new Date() } = {}) {
  if (choice === 'live') {
    return {
      accepted: true,
      mode: 'live',
      record: acceptConsent({ liveExecution: true, locale, couponSwapEnabled, currentSettings, now }),
    };
  }
  if (choice === 'dry-run') {
    return {
      accepted: true,
      mode: 'dry_run',
      record: acceptConsent({ liveExecution: false, locale, couponSwapEnabled, currentSettings, now }),
    };
  }
  return { accepted: false, mode: null, record: null };
}

/**
 * @param {{locale?:string, theme?:string, couponSwapEnabled?:boolean, currentSettings?:object|null, onAccept:(record:object)=>void, onDecline?:()=>void}} opts
 * @returns {{close():void, el:HTMLElement}}
 */
export function showConsentModal({ locale = 'zh-HK', theme = DEFAULT_THEME, couponSwapEnabled = true, currentSettings = null, onAccept, onDecline }) {
  let loc = normalizeLocale(locale);
  let couponOn = couponSwapEnabled !== false;
  let acceptLiveBtn;
  let acceptDryRunBtn;
  let scroller;
  let hint;

  const overlay = h('div', { class: 'vpt-consent-overlay', 'data-vpt-ui': '1', 'data-vpt-theme': theme || DEFAULT_THEME, role: 'dialog', 'aria-modal': 'true' });
  const card = h('div', { class: 'vpt-consent-card', tabindex: '-1' });
  overlay.append(card);

  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
  };
  const decline = () => {
    close();
    onDecline?.();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') decline();
  };

  const updateAcceptState = () => {
    if (!scroller || !acceptLiveBtn || !acceptDryRunBtn) return;
    const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 8;
    acceptLiveBtn.disabled = !atBottom;
    acceptDryRunBtn.disabled = !atBottom;
    hint.style.visibility = atBottom ? 'hidden' : 'visible';
  };

  const commitAccept = (choice) => {
    const res = buildConsentChoice(choice, { locale: loc, couponSwapEnabled: couponOn, currentSettings });
    if (!res.accepted || !res.record) return;
    close();
    onAccept(res.record);
  };

  const render = () => {
    card.textContent = '';
    const vars = { code: SUPPORT_CODE, version: TERMS_VERSION };
    const langSelect = h(
      'select',
      {
        class: 'vpt-select',
        'aria-label': t(loc, 'consent.language'),
        onChange: (e) => {
          loc = normalizeLocale(e.target.value);
          render();
        },
      },
      ...SUPPORTED_LOCALES.map((l) => h('option', { value: l, selected: l === loc }, LOCALE_LABELS[l])),
    );

    scroller = h(
      'div',
      { class: 'vpt-consent-scroll', onScroll: updateAcceptState },
      ...getTermsSections(loc, vars).map((s) => h('section', { class: 'vpt-consent-section' }, h('h3', {}, s.title), ...s.paragraphs.map((p) => h('p', {}, p)))),
      h(
        'section',
        { class: 'vpt-consent-section' },
        h('h3', {}, t(loc, 'legal.title')),
        h('p', {}, t(loc, 'legal.mtDisclaimer')),
      ),
    );

    const couponBox = h('input', {
      type: 'checkbox',
      id: 'vpt-consent-coupon',
      checked: couponOn,
      onChange: (e) => {
        couponOn = e.target.checked;
      },
    });
    couponBox.checked = couponOn;

    hint = h('div', { class: 'vpt-consent-hint' }, t(loc, 'consent.scrollHint'));

    // 1. Primary CTA: Accept & Enable Live
    acceptLiveBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-primary vpt-btn-lg',
        'data-consent-action': 'live',
        disabled: true,
        onClick: () => {
          if (acceptLiveBtn.disabled) return;
          commitAccept('live');
        },
      },
      t(loc, 'consent.acceptLive'),
    );

    // 2. Secondary: Preview First (Dry-Run Mode)
    acceptDryRunBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-secondary vpt-btn-lg',
        'data-consent-action': 'dry-run',
        disabled: true,
        onClick: () => {
          if (acceptDryRunBtn.disabled) return;
          commitAccept('dry-run');
        },
      },
      t(loc, 'consent.acceptDryRun'),
    );

    // 3. Ghost / Tertiary: Decline & Exit
    const declineBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-ghost',
        'data-consent-action': 'decline',
        onClick: decline,
      },
      t(loc, 'consent.decline'),
    );

    card.append(
      h(
        'div',
        { class: 'vpt-consent-head' },
        h('div', {}, h('div', { class: 'vpt-consent-brand' }, t(loc, 'app.name')), h('div', { class: 'vpt-consent-byline' }, t(loc, 'app.byline'))),
        langSelect,
      ),
      h('h2', { class: 'vpt-consent-title' }, t(loc, 'consent.title')),
      h('p', { class: 'vpt-consent-intro' }, t(loc, 'consent.intro')),
      scroller,
      h('label', { class: 'vpt-consent-coupon', for: 'vpt-consent-coupon' }, couponBox, h('span', {}, t(loc, 'consent.couponToggle', { code: SUPPORT_CODE }))),
      h(
        'div',
        { class: 'vpt-consent-foot' },
        h('div', { class: 'vpt-consent-meta' }, h('span', { class: 'vpt-consent-version' }, t(loc, 'consent.version', { version: TERMS_VERSION })), hint),
        h('div', { class: 'vpt-consent-buttons' }, declineBtn, acceptDryRunBtn, acceptLiveBtn),
      ),
    );
    requestAnimationFrame(updateAcceptState);
  };

  render();
  document.documentElement.append(overlay);
  document.addEventListener('keydown', onKey, true);
  card.focus();
  return { close, el: overlay };
}

/** Small corner pill shown after "Decline & Exit" so the user can reopen the terms. */
export function showConsentPill({ locale, theme = DEFAULT_THEME, onClick }) {
  const pill = h('button', { type: 'button', class: 'vpt-consent-pill', 'data-vpt-ui': '1', 'data-vpt-theme': theme || DEFAULT_THEME, onClick }, t(locale, 'consent.pill'));
  document.documentElement.append(pill);
  return { remove: () => pill.remove(), el: pill };
}
