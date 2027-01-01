import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

import { JSDOM } from 'jsdom';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src') + '/';
const dom = new JSDOM(`<!doctype html><html><head><title>BTC-PERP 65,000 | Vest</title></head><body>
<div id="app">
  <div class="row"><span id="l1">Cross Margin</span><span id="l2">Mark Price</span><span id="l3">65,000.5</span><span id="l4">BTC-PERP</span></div>
  <label>Price <input id="price" value="65000"></label>
  <label>Size <input id="size" value="0"></label>
  <label>Stop Loss <input id="sl" value="64000"></label>
  <label>Take Profit <input id="tp" value="67000"></label>
  <div class="checkout"><label>Promo code <input id="promo" value="FRIEND10"></label></div>
  <code id="code">Funding Rate</code>
</div></body></html>`, { url: 'https://next.vestmarkets.com/trade/BTC-PERP', pretendToBeVisual: true });
const w = dom.window;
async function waitFor(check, label) {
  const deadline = Date.now() + 3000;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail(label);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
for (const k of ['window', 'document', 'Node', 'NodeFilter', 'Event', 'CustomEvent', 'localStorage', 'HTMLInputElement', 'Element', 'Option', 'MutationObserver', 'HTMLElement', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'sessionStorage', 'location', 'navigator']) {
  try { Object.defineProperty(globalThis, k, { value: w[k] ?? globalThis[k], configurable: true, writable: true }); } catch (e) { console.log('skip', k, e.message); }
}
w.Element.prototype.getClientRects = function () { return [{}]; };
globalThis.confirm = () => true;
const isScroller = (el) => el.classList && el.classList.contains('vpt-consent-scroll');
Object.defineProperty(w.HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return isScroller(this) ? 500 : 0; } });
Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return isScroller(this) ? 200 : 0; } });

// fake chrome
const mem = {};
const listeners = [];
globalThis.chrome = {
  runtime: { id: 'x', getURL: (p) => p, sendMessage: async () => ({}) },
  storage: {
    local: {
      async get(keys) { const ks = Array.isArray(keys) ? keys : [keys]; return Object.fromEntries(ks.filter((k) => k in mem).map((k) => [k, structuredClone(mem[k])])); },
      async set(o) { const ch = {}; for (const [k, v] of Object.entries(o)) { ch[k] = { oldValue: mem[k], newValue: v }; mem[k] = v; } listeners.forEach((l) => l(ch, 'local')); },
    },
    onChanged: { addListener: (l) => listeners.push(l) },
  },
};

const imp = (p) => import(pathToFileURL(ROOT + p).href);
const { buildWithdrawPatch } = await imp('shared/settings.js');
await imp('content/main.js'); // auto-starts (chrome stub present)
await new Promise((r) => setTimeout(r, 200));

const now = Date.now();
const evTime = (ms) => { const s = new Date(ms + 8 * 3600_000).toISOString(); return [s.slice(0, 10), s.slice(11, 16)]; };
const [d1, t1] = evTime(now + 10 * 60_000);
mem.cache_exchangeInfo = { fetchedAt: now, symbols: [
  { symbol: 'BTC-PERP', displaySymbol: 'BTC-PERP', base: 'BTC', sizeDecimals: 4, priceDecimals: 1, initMarginRatio: 0.02, fundedInitMarginRatio: 0.05, maintMarginRatio: 0.01, takerFee: 0.0004 },
  { symbol: 'ETH-PERP', displaySymbol: 'ETH-PERP', base: 'ETH', sizeDecimals: 3, priceDecimals: 2, initMarginRatio: 0.05, takerFee: 0.0004 },
] };
mem.cache_econCalendar = { fetchedAt: now, tz: 'HKT', events: [{ date: d1, time: t1, name_zh: '非農就業人數', name_en: 'Nonfarm Payrolls', impact: 'high', duration_min: 30 }] };


// 1. consent modal is showing, nothing else
assert.ok(document.querySelector('.vpt-consent-overlay'), 'consent modal');
assert.ok(!document.querySelector('#vpt-hud'), 'no HUD before consent');
assert.equal(document.getElementById('l1').textContent, 'Cross Margin', 'no translation before consent');
assert.equal(document.getElementById('promo').value, 'FRIEND10', 'no coupon swap before consent');
const accept = document.querySelector('[data-consent-action="dry-run"]');
const live = document.querySelector('[data-consent-action="live"]');
assert.equal(live.disabled, true);
assert.equal(accept.disabled, true, 'accept disabled until scrolled');
console.log('✓ consent gate blocks everything');

// simulate scroll to bottom
const scroller = document.querySelector('.vpt-consent-scroll');
scroller.scrollTop = 300;
scroller.dispatchEvent(new w.Event('scroll'));
assert.equal(accept.disabled, false, 'accept enabled at bottom');
accept.click();
await new Promise((r) => setTimeout(r, 400));
assert.equal(mem.termsAccepted, true);
assert.equal(mem.termsVersion, '1.1.0');
assert.equal(mem.couponSwapEnabled, true);
assert.equal(mem.locale, 'zh-HK');
assert.ok(!document.querySelector('.vpt-consent-overlay'));
console.log('✓ accepted; record =', JSON.stringify({ termsAccepted: mem.termsAccepted, termsVersion: mem.termsVersion, couponSwapEnabled: mem.couponSwapEnabled, locale: mem.locale }));

assert.equal(mem.executionMode, 'dry_run');
assert.equal(mem.copier.liveExecution, false);
assert.equal(document.documentElement.dataset.vptBridgeInjected, '1');
assert.ok(document.querySelector('#vpt-hud .vpt-capsule'));
assert.equal(document.getElementById('l1').textContent, 'Cross Margin');
document.querySelector('#vpt-capsule').click();
await waitFor(() => mem.hudCollapsed === false, 'keyboard activation expands the left tab');
await chrome.storage.local.set({ translationEnabled: true, redFolderEnabled: true, riskPanelEnabled: true });

// 2. translator
await waitFor(() => document.querySelector('.vpt-rf-bar'), 'Red Folder enabled');
assert.equal(document.getElementById('l1').textContent, '全倉保證金');
assert.equal(document.getElementById('l2').textContent, '標記價格');
assert.equal(document.getElementById('l3').textContent, '65,000.5');
assert.equal(document.getElementById('l4').textContent, 'BTC-PERP');
assert.equal(document.getElementById('code').textContent, 'Funding Rate', 'code skipped');
console.log('✓ translator zh-HK; numbers/tickers/code untouched');

// React-ish update of a translated node
const l1 = document.getElementById('l1').firstChild;
l1.nodeValue = 'Funding Rate';
await waitFor(() => l1.data !== 'Funding Rate', 'app text re-translation');
assert.equal(l1.data, '資金費率', 'new text from app re-translated');
// dynamically added node
const span = document.createElement('span'); span.textContent = 'Order Book'; document.getElementById('app').append(span);
await waitFor(() => span.textContent !== 'Order Book', 'new node translation');
assert.equal(span.textContent, '掛單簿');

// 3. coupon swap
const promo = document.getElementById('promo');
assert.equal(promo.value, 'KINFX', 'coupon applied');
const toast = document.querySelector('.vpt-toast');
assert.ok(toast, 'toast');
assert.match(toast.textContent, /已填入合作碼 KINFX，請核對結帳金額。/);
assert.match(toast.textContent, /FRIEND10/);
const undo = [...toast.querySelectorAll('button')].find((b) => b.textContent.includes('Undo'));
undo.click();
assert.equal(promo.value, 'FRIEND10', 'undo restores');
await new Promise((r) => setTimeout(r, 1100));
assert.equal(promo.value, 'FRIEND10', 'stays paused after undo');
console.log('✓ coupon swap + undo + pause');

// 4. red folder
const bar = document.querySelector('.vpt-rf-bar');
assert.ok(bar, 'red folder bar');
console.log('  bar:', bar.textContent.replace(/\s+/g, ' '));
assert.ok(bar.classList.contains('vpt-rf-danger'), '10 min out within 15 window => danger');
assert.ok(document.querySelector('.vpt-rf-warn'), 'warn badge');
console.log('  danger class (10min before, ±15):', bar.classList.contains('vpt-rf-danger'));

// 5. HUD
const hud = document.querySelector('#vpt-hud');
assert.ok(hud, 'HUD');
hud.querySelector('.vpt-tab').click();
await new Promise((r) => setTimeout(r, 1200));
const inputs = [...hud.querySelectorAll('.vpt-tab-pane input.vpt-input')].map((i) => i.value);
console.log('  HUD inputs:', inputs.slice(0, 6));
console.log('  outputs:', [...hud.querySelectorAll('.vpt-out-row')].map((r) => r.textContent).join(' | '));
console.log('  qty box:', hud.querySelector('.vpt-qty-box').textContent);
assert.ok(hud.textContent.includes('每點價值'));

// quick $100 -> fill
const chip = [...hud.querySelectorAll('.vpt-chip')].find((c) => c.textContent === '$100');
chip.click();
const fill = [...hud.querySelectorAll('button')].find((b) => b.textContent.includes('一鍵填入'));
fill.click();
console.log('  page size input after fill:', document.getElementById('size').value, '| status:', hud.querySelector('.vpt-status').textContent);
assert.equal(document.getElementById('size').value, '0.095');
await new Promise((r) => setTimeout(r, 1200));
console.log('  outputs after fill:', [...hud.querySelectorAll('.vpt-out-row')].map((r) => r.textContent).join(' | '));

// 6. switch to English: restore
await chrome.storage.local.set({ locale: 'en' });
await new Promise((r) => setTimeout(r, 300));
assert.equal(document.getElementById('l2').textContent, 'Mark Price', 'restored to English');
assert.equal(document.querySelector('.vpt-hud-header').textContent.includes('Vest Pro Toolkit'), true);
// back to zh-TW
await chrome.storage.local.set({ locale: 'zh-TW' });
await new Promise((r) => setTimeout(r, 300));
assert.equal(span.textContent, '委託簿');
console.log('✓ language switching restores and re-translates');

// 7. enable beta tabs (Risk + Auto-BE + Copier + Settings = 4 tabs)
await chrome.storage.local.set({ autoBeEnabled: true, tradeCopierEnabled: true });
await new Promise((r) => setTimeout(r, 300));
const tabs = [...document.querySelectorAll('.vpt-tab')].map((t) => t.textContent);
console.log('  tabs:', tabs);
assert.equal(tabs.length, 4);
const abeTab = document.querySelectorAll('.vpt-tab')[1];
abeTab.click();
const pane = document.querySelectorAll('.vpt-tab-pane')[1];
assert.ok(pane.textContent.includes('Dry-Run'));
const ins = pane.querySelectorAll('input.vpt-input');
// sim: side select + entry(0) qty(1) stop(2) mark(3) ; trigger value/offset inputs first
console.log('  autobe inputs:', [...ins].map((i) => i.value));

// The engine sees kill-switch changes synchronously, before the UI debounce.
await chrome.storage.local.set({ copier: { ...mem.copier, killSwitch: true } });
assert.equal(globalThis.__vptController.engines.copier.config.killSwitch, true);

// A failed save cannot leave a Live checkbox on. No real adapter is present.
const write = chrome.storage.local.set;
chrome.storage.local.set = async () => { throw new Error('Storage unavailable'); };
const liveBox = pane.querySelectorAll('.vpt-check input[type="checkbox"]')[1];
assert.match(liveBox.closest('label').textContent, /Live|LIVE|實盤/);
liveBox.click();
await new Promise((resolve) => setImmediate(resolve));
chrome.storage.local.set = write;
assert.equal(liveBox.checked, false);
assert.equal(mem.autoBe.liveExecution, false);

const { buildMcpSection } = await imp('content/phase2-panels.js');
const cfg = { locale: 'en', mcp: { enabled: false, allowTrade: true, token: 'mockMcpToken' } };
const mcpSection = buildMcpSection({
  getSettings: () => cfg,
  saveSettings: async (patch) => Object.assign(cfg.mcp, patch.mcp),
});
document.body.append(mcpSection.el);
const [enable, allowTrade] = mcpSection.el.querySelectorAll('input[type="checkbox"]');
assert.equal(allowTrade.disabled, true);
assert.equal(allowTrade.checked, false);
enable.click();
mcpSection.sync();
assert.equal(cfg.mcp.enabled, true);
assert.equal(cfg.mcp.allowTrade, false);
assert.equal(allowTrade.disabled, false);
allowTrade.click();
assert.equal(cfg.mcp.allowTrade, true);
enable.click();
mcpSection.el.remove();
assert.equal(cfg.mcp.allowTrade, false);

// Do not overwrite fresh page text with a late result or restore stale text on teardown.
const { createNewsTranslator } = await imp('content/news-translator.js');
const notice = document.createElement('p');
notice.textContent = 'Temporary leverage limits are active ahead of FOMC volatility. Please monitor your margin ratio.';
document.body.append(notice);
let finish;
globalThis.Translator = { create: async () => ({ translate: () => new Promise((resolve) => { finish = resolve; }) }) };
const news = createNewsTranslator({ getSettings: () => ({ locale: 'ja', newsTranslateEngine: 'chrome_builtin' }) });
news.start();
await waitFor(() => finish, 'local news request');
notice.firstChild.data = 'New';
finish('stale');
await new Promise((resolve) => setImmediate(resolve));
assert.equal(notice.textContent, 'New');
news.stop();

// 8. withdraw consent => everything torn down
const staleToast = document.querySelector('#vpt-toast-root .vpt-toast');
assert.ok(staleToast);
let teardown = 0;
w.addEventListener('vpt:bridge-teardown', () => teardown++);
await chrome.storage.local.set(buildWithdrawPatch());
assert.equal(teardown, 1);
assert.equal(document.documentElement.dataset.vptBridgeInjected, undefined);
assert.equal(globalThis.__vptController.engines.copier.dryRun, true);
assert.equal(document.querySelector('#vpt-toast-root'), null);
assert.equal(staleToast.parentNode, null);
await new Promise((r) => setTimeout(r, 300));
assert.ok(!document.querySelector('#vpt-hud'));
assert.ok(!document.querySelector('.vpt-rf-bar'));
assert.equal(document.getElementById('l2').textContent, 'Mark Price', 'translation reverted on withdraw');
assert.ok(document.querySelector('.vpt-consent-overlay'));
console.log('✓ withdraw tears everything down and re-prompts');
globalThis.__vptController.teardown();

// Returning Live tab. Only the fixture below receives bridge requests.
const { createController } = await imp('content/main.js');
const { CACHE_KEYS, MSG, TERMS_VERSION } = await imp('shared/constants.js');
const armed = { masterAccountId: 'A', masterTabId: 10, armed: true };
const paused = { ...armed, armed: false, disarmedReason: 'master_disconnected' };
Object.assign(mem, {
  termsAccepted: true, termsVersion: TERMS_VERSION, executionMode: 'live',
  copier: { masterAccountId: 'A', liveExecution: true, followers: [{ accountId: 'B' }] },
  copyMonitorEnabled: false, hudVisible: false, features: { floatingCapsule: false, keepAwake: false },
  [CACHE_KEYS.masterLockState]: armed,
});
sessionStorage.setItem('vest-active-account:fixture', 'A');
let finishRegistration, finishLookup;
const registered = [];
chrome.runtime.sendMessage = (msg) => {
  if (msg.type !== MSG.masterLockRegister) return Promise.resolve({});
  registered.push(msg.accountId);
  return new Promise((resolve) => { finishRegistration = resolve; });
};
const emit = (type, detail) => w.dispatchEvent(new w.CustomEvent(type, { detail: JSON.stringify(detail) }));
const settle = () => new Promise((resolve) => setImmediate(resolve));
const order = (id, action = 'open') => emit('vpt:master-order', {
  action, accountId: 'A', requestBody: { symbol: 'BTC-PERP', side: 'long', quantity: 1 }, responseBody: { id },
});
const writes = [];
w.addEventListener('vpt:api-request', ({ detail }) => {
  const { reqId, op, payload } = JSON.parse(detail);
  const reply = (data) => emit('vpt:api-response', { reqId, ok: true, data });
  if (op === 'session-status') {
    emit('vpt:session-state', { hasSession: true });
    order('early');
    reply({ hasSession: true });
  } else if (op === 'get-opened-positions') {
    finishLookup = () => reply([{ positionId: 'pos', symbol: 'BTC-PERP', side: 'long', qty: 1 }]);
  } else {
    writes.push(payload.body.clientOrderId);
    reply({});
  }
});
const controller = createController();
await controller.start();
// A redundant reload reads the old armed value while registration is still in flight.
const pendingRegistration = finishRegistration;
await controller.reload();
pendingRegistration({ ok: true, tabId: 10, state: paused });
await settle();
order('after-stale-snapshot');
await settle();
assert.equal(controller.engines.copier.config.masterLockReason, 'master_disconnected');
assert.deepEqual(writes, [], 'a snapshot cannot suppress the newer disarm reply');
await chrome.storage.local.set({ [CACHE_KEYS.masterLockState]: paused });
finishRegistration({ ok: true, tabId: 10, state: armed });
await settle();
order('stale');
await chrome.storage.local.set({ [CACHE_KEYS.masterLockState]: armed });
order('allowed');
order('rebound', 'close');
await chrome.storage.local.set({ [CACHE_KEYS.masterLockState]: { ...armed, masterTabId: 20 } });
finishLookup();
await settle();
assert.deepEqual(writes, ['allowed-B-open'], 'only the verified Master may issue a follower request');

await chrome.storage.local.set({ [CACHE_KEYS.masterLockState]: armed });
sessionStorage.setItem('vest-active-account:fixture', 'C');
await controller.reload();
finishRegistration({ ok: false, error: 'read failed' });
await settle();
order('unverified');
await controller.reload();
assert.deepEqual(registered, ['A', 'A', 'C', 'C'], 'a failed account change must be retried');
assert.deepEqual(writes, ['allowed-B-open'], 'failed registration must not reuse the previous identity');
const superseded = finishRegistration;
sessionStorage.setItem('vest-active-account:fixture', 'D');
await controller.reload();
superseded({ ok: true, tabId: 10, state: paused });
await settle();
assert.equal(controller.engines.copier.config.masterLockReason, 'non_master_tab', 'ignore the previous account reply');
finishRegistration({ ok: true, tabId: 10, state: paused });
await settle();

// Even an actual storage notification can precede a newer serialized service write.
sessionStorage.setItem('vest-active-account:fixture', 'A');
await controller.reload();
await chrome.storage.local.set({ [CACHE_KEYS.masterLockState]: { ...armed, revision: 1 } });
finishRegistration({ ok: true, tabId: 10, state: { ...armed, masterTabId: 20, revision: 2 } });
await settle();
order('after-stale-notification');
await controller.reload();
order('after-stale-reread');
await settle();
assert.equal(controller.engines.copier.config.masterLockReason, 'non_master_tab');
assert.deepEqual(writes, ['allowed-B-open'], 'an older notification or snapshot must not undo a tab change');

Object.assign(mem, {
  [CACHE_KEYS.masterLockState]: { ...paused, revision: 3 }, executionMode: 'dry_run',
  copyMonitorEnabled: true, copyMonitorMode: 'expanded',
});
await controller.reload();
sessionStorage.setItem('vest-active-account:fixture', 'A');
chrome.runtime.sendMessage = async () => ({ ok: false, error: 'write failed' });
const reconfirm = document.querySelector('.vpt-cm-masterlock-btn');
reconfirm.click();
await settle();
assert.ok(document.querySelector('.vpt-toast:last-child.vpt-toast-error'), 'failed confirmation must not report success');
chrome.runtime.sendMessage = async () => ({ ok: true, tabId: 10, state: { ...armed, revision: 4 } });
reconfirm.click();
await settle();
assert.ok(document.querySelector('.vpt-toast:last-child.vpt-toast-success'), 'successful confirmation is acknowledged');
assert.equal(document.querySelector('.vpt-cm-masterlock-btn'), null);
controller.teardown();
console.log('✓ Master verification during startup, delayed registration, tab changes and storage failure');
console.log('✓ DOM smoke test passed');
w.close();
