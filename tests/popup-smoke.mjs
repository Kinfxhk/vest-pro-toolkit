import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as flush } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { CACHE_KEYS, TERMS_VERSION } from '../src/shared/constants.js';
import { SUPPORTED_LOCALES, t } from '../src/shared/i18n.js';

const { window } = new JSDOM(readFileSync(new URL('../src/popup/popup.html', import.meta.url)));
const { document, Option } = window;
const $ = (id) => document.getElementById(id);
const state = {
  locale: 'en', termsAccepted: true, termsVersion: '1.0.0', executionMode: 'live', copier: { liveExecution: true },
  features: { floatingCapsule: false, updateNotifier: true },
  hudCollapsed: true, hudVisible: true, vpt_update_state: { hasUpdate: true },
  [CACHE_KEYS.econCalendar]: { events: [] },
};
let changed;
let rejectSave = false;
const local = {
  async get(keys) {
    const names = Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(names.map((name) => [name, state[name]]));
  },
  async set(patch) {
    if (rejectSave) throw new Error('Storage write failed');
    Object.assign(state, patch);
    changed(patch, 'local');
  },
};
const chrome = { storage: { local, onChanged: { addListener(fn) { changed = fn; } } } };
Object.assign(globalThis, { window, document, Option, chrome });
// Expired fallback must stay explicit, independently of the machine clock.
Date.now = () => Date.UTC(2028, 0, 1);
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (...args) => realTimeout(...args).unref();
await import('../src/popup/popup.js');
await flush();
assert.equal($('refresh').disabled, true);
assert.equal($('toggle-exec-mode').disabled, true);
assert.equal($('restore-hud').hidden, true);
assert.equal($('locale').options.length, SUPPORTED_LOCALES.length);
assert.equal(document.querySelector('[data-feature="updateNotifier"]'), null);
assert.equal($('exec-mode-badge').textContent, t('en', 'mode.dryRun'));
await local.set({ termsVersion: TERMS_VERSION, executionMode: 'dry_run', copier: { liveExecution: false } });
await flush();
assert.equal($('refresh').disabled, false);
assert.equal($('restore-hud').hidden, false);
$('restore-hud').click();
await flush();
assert.equal(state.hudCollapsed, false);
assert.equal($('restore-hud').hidden, true);
for (const locale of SUPPORTED_LOCALES) {
  $('locale').value = locale;
  $('locale').dispatchEvent(new window.Event('change'));
  await flush();
  assert.equal(document.documentElement.lang, locale);
  assert.equal($('data-next').textContent, t(locale, 'popup.expired'));
  assert.equal($('exec-mode-badge').textContent, t(locale, 'mode.dryRun'));
  for (const el of document.querySelectorAll('[data-i18n]')) {
    assert.ok(el.textContent.trim() && el.textContent !== el.dataset.i18n, el.dataset.i18n);
  }
}
rejectSave = true;
$('toggle-exec-mode').click();
await flush();
assert.equal($('message').textContent, t(state.locale, 'popup.storageError'));
assert.equal($('exec-mode-badge').textContent, t(state.locale, 'mode.dryRun'));
rejectSave = false;
$('withdraw').click();
await flush();
assert.equal(state.termsAccepted, false);
assert.equal($('refresh').disabled, true);
assert.equal(state.executionMode, 'dry_run');
window.close();
console.log('✓ Popup smoke passed for all six locales, expired fallback, storage failure and withdrawal');
