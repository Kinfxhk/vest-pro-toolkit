// First-run Terms & Consent modal. Nothing else in the toolkit runs until onAccept fires.
// Top-level code is pure; DOM is only touched inside the exported functions.
import { h } from './dom-utils.js';
import { t, getTermsSections, SUPPORTED_LOCALES, LOCALE_LABELS, normalizeLocale } from '../shared/i18n.js';
import { TERMS_VERSION, SUPPORT_CODE, DEFAULT_THEME } from '../shared/constants.js';
import { buildConsentRecord } from '../shared/settings.js';

/**
 * @param {{locale?:string, couponSwapEnabled?:boolean, onAccept:(record:object)=>void, onDecline?:()=>void}} opts
 * @returns {{close():void, el:HTMLElement}}
 */
export function showConsentModal({ locale = 'zh-HK', theme = DEFAULT_THEME, couponSwapEnabled = true, onAccept, onDecline }) {
  let loc = normalizeLocale(locale);
  let couponOn = couponSwapEnabled !== false;
  let acceptBtn;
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
    if (!scroller || !acceptBtn) return;
    const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 8;
    acceptBtn.disabled = !atBottom;
    hint.style.visibility = atBottom ? 'hidden' : 'visible';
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
    acceptBtn = h(
      'button',
      {
        type: 'button',
        class: 'vpt-btn vpt-btn-primary vpt-btn-lg',
        disabled: true,
        onClick: () => {
          if (acceptBtn.disabled) return;
          const record = buildConsentRecord({ locale: loc, couponSwapEnabled: couponOn });
          close();
          onAccept(record);
        },
      },
      t(loc, 'consent.accept'),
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
      h('div', { class: 'vpt-consent-foot' }, h('span', { class: 'vpt-consent-version' }, t(loc, 'consent.version', { version: TERMS_VERSION })), hint, h('div', { class: 'vpt-consent-buttons' }, h('button', { type: 'button', class: 'vpt-btn vpt-btn-ghost', onClick: decline }, t(loc, 'consent.decline')), acceptBtn)),
    );
    requestAnimationFrame(updateAcceptState);
  };

  render();
  document.documentElement.append(overlay);
  document.addEventListener('keydown', onKey, true);
  card.focus();
  return { close, el: overlay };
}

/** Small corner pill shown after "Not now" so the user can reopen the terms. */
export function showConsentPill({ locale, theme = DEFAULT_THEME, onClick }) {
  const pill = h('button', { type: 'button', class: 'vpt-consent-pill', 'data-vpt-ui': '1', 'data-vpt-theme': theme || DEFAULT_THEME, onClick }, t(locale, 'consent.pill'));
  document.documentElement.append(pill);
  return { remove: () => pill.remove(), el: pill };
}
