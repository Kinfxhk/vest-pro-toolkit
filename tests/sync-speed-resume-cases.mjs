// Regression coverage for fast progressive account sync and enabled/paused separation.
import './preload-dom-node.mjs';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => import(pathToFileURL(join(ROOT, 'src', p)).href);

const vestLiveAdapter = await src('content/vest-live-adapter.js');
const copyMonitorMod = await src('content/copy-monitor.js');
const copyMonitorState = await src('shared/copy-monitor-state.js');
const i18n = await src('shared/i18n.js');

function makeJwt(payloadObj) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  return 'Bearer ' + header + '.' + payload + '.sig';
}

function bootBridge(fetchImpl) {
  const nonce = 'aabbccddeeff00112233445566778899';
  const listeners = new Map();
  const responses = [];
  class FakeCustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }
  const win = {
    location: { origin: 'https://next.vestmarkets.com', pathname: '/trade/BTC-PERP' },
    history: { pushState() {}, replaceState() {} },
    fetch: fetchImpl,
    CustomEvent: FakeCustomEvent,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      if (ev.type === 'vpt:api-response') responses.push(JSON.parse(ev.detail));
      for (const fn of [...(listeners.get(ev.type) || [])]) fn(ev);
      return true;
    },
  };
  win.window = win;
  const doc = {
    documentElement: { dataset: {} },
    currentScript: { dataset: { vptNonce: nonce }, removeAttribute() {} },
    querySelectorAll: () => [],
  };
  const bridgeSrc = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
  vm.runInNewContext(bridgeSrc, {
    window: win,
    document: doc,
    URL,
    Headers,
    CustomEvent: FakeCustomEvent,
    AbortController,
    TextEncoder,
    atob,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Map,
    Set,
    WeakMap,
    Promise,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Error,
    localStorage: { getItem: () => null },
  });
  const sendReq = (reqId, op, payload = {}) => {
    win.dispatchEvent(new FakeCustomEvent('vpt:api-request', {
      detail: JSON.stringify({ reqId, op, nonce, payload }),
    }));
  };
  return { win, responses, sendReq, nonce };
}

function jsonResponse(status, body) {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    clone() { return this; },
    async text() { return text; },
    async json() { return JSON.parse(text); },
  };
}

function installMiniDom() {
  if (typeof globalThis.Node !== 'function') {
    globalThis.Node = class Node {};
  }
  function makeEl(tag) {
    const el = new globalThis.Node();
    el.tagName = String(tag || 'div').toUpperCase();
    el.className = '';
    el.id = '';
    el.dataset = {};
    el.style = { setProperty() {}, removeProperty() {} };
    el.children = [];
    el.attrs = {};
    el._listeners = [];
    el.classList = { toggle() {}, add() {}, remove() {}, contains() { return false; } };
    el.setAttribute = (k, v) => {
      el.attrs[k] = String(v);
      if (k === 'id') el.id = String(v);
    };
    el.getAttribute = (k) => el.attrs[k];
    el.addEventListener = (type, fn) => { el._listeners.push({ type, fn }); };
    el.removeEventListener = () => {};
    el.append = (...nodes) => {
      for (const node of nodes) {
        if (node && typeof node === 'object') node.parentEl = el;
        el.children.push(node);
      }
    };
    el.insertBefore = (node, before) => {
      if (!node || typeof node !== 'object') return node;
      const detach = (parent) => {
        if (!parent || !Array.isArray(parent.children)) return;
        const idx = parent.children.indexOf(node);
        if (idx >= 0) parent.children.splice(idx, 1);
      };
      if (node.parentEl && node.parentEl !== el) detach(node.parentEl);
      detach(el);
      node.parentEl = el;
      const beforeIdx = before == null ? -1 : el.children.indexOf(before);
      if (beforeIdx >= 0) el.children.splice(beforeIdx, 0, node);
      else el.children.push(node);
      return node;
    };
    el.remove = () => {
      el.isConnected = false;
      const parent = el.parentEl;
      if (parent && Array.isArray(parent.children)) {
        parent.children = parent.children.filter((child) => child !== el);
      }
    };
    el.querySelector = () => null;
    el.contains = () => false;
    el.focus = () => {};
    el.isConnected = true;
    let text = '';
    Object.defineProperty(el, 'textContent', {
      get() { return text; },
      set(v) {
        text = String(v ?? '');
        el.children = [];
      },
    });
    return el;
  }
  const doc = {
    hidden: false,
    title: '',
    activeElement: null,
    documentElement: makeEl('html'),
    createElement: makeEl,
    createTextNode(t) { return { nodeType: 3, textContent: String(t), children: [] }; },
    addEventListener() {},
    removeEventListener() {},
  };
  const prev = { document: globalThis.document, window: globalThis.window };
  globalThis.document = doc;
  globalThis.window = globalThis.window || {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    innerWidth: 1440,
    innerHeight: 900,
  };
  return {
    doc,
    restore() {
      globalThis.document = prev.document;
      if (prev.window) globalThis.window = prev.window;
    },
  };
}

function collectText(el) {
  if (!el || typeof el !== 'object') return '';
  const kids = Array.isArray(el.children) ? el.children : [];
  if (kids.length === 0) return String(el.textContent || '');
  return kids.map(collectText).join('');
}

function walk(el, acc = []) {
  if (!el || typeof el !== 'object') return acc;
  acc.push(el);
  for (const child of el.children || []) walk(child, acc);
  return acc;
}

function clickNthButton(root, label, index) {
  const matches = walk(root).filter((el) => el.tagName === 'BUTTON' && collectText(el).includes(label));
  const btn = matches[index];
  assert.ok(btn, `expected button "${label}" #${index}, found ${matches.length}`);
  const handler = btn._listeners.find((l) => l.type === 'click');
  assert.ok(handler, `button "${label}" has no click handler`);
  handler.fn({ stopPropagation() {}, preventDefault() {}, target: btn });
}

function liveSettings(followers, extra = {}) {
  return {
    executionMode: 'live',
    locale: 'en',
    theme: 'dark',
    copyMonitorMode: 'expanded',
    copyMonitorSamplePreview: false,
    copier: {
      liveExecution: true,
      masterAccountId: 'm1',
      masterEquity: 500,
      followers,
    },
    ...extra,
  };
}

describe('sync speed and resume state', () => {
  it('dedupes in-flight account-token POSTs and does not wipe primary on one sub-account 401', async () => {
    const primary = makeJwt({ sub: 'user-1' });
    const tokA = makeJwt({ accountId: 'acc-A' });
    const tokC = makeJwt({ accountId: 'acc-C' });
    let tokenPosts = 0;
    let releaseToken;
    const tokenGate = new Promise((resolve) => { releaseToken = resolve; });
    let mode = 'dedup';
    const tokenPostsByAccount = [];

    const env = bootBridge(async (url, init = {}) => {
      const path = new URL(String(url)).pathname;
      const body = init.body ? JSON.parse(init.body) : null;
      if (path === '/v3/auth/account-token') {
        tokenPosts += 1;
        tokenPostsByAccount.push(body?.accountId);
        if (mode === 'dedup') {
          await tokenGate;
          const tok = body?.accountId === 'acc-A' ? tokA : tokC;
          return jsonResponse(200, { token: tok.replace(/^Bearer\s+/i, '') });
        }
        if (body?.accountId === 'acc-B') return jsonResponse(401, { error: 'SUB_FORBIDDEN' });
        const tok = body?.accountId === 'acc-C' ? tokC : tokA;
        return jsonResponse(200, { token: tok.replace(/^Bearer\s+/i, '') });
      }
      if (path === '/v3/capital/accounts/active') {
        return jsonResponse(200, { accounts: [{ id: 'acc-A' }] });
      }
      if (path === '/v3/positions/opened' || path === '/v3/positions/opened-orders') {
        return jsonResponse(200, { positions: [], orders: [] });
      }
      return jsonResponse(200, {});
    });

    await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
      method: 'GET',
      headers: { Authorization: primary },
    });

    env.sendReq('pos-A', 'get-opened-positions', { accountId: 'acc-A' });
    env.sendReq('ord-A', 'get-opened-orders', { accountId: 'acc-A' });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(tokenPosts, 1, 'parallel positions + orders must share one account-token POST');
    releaseToken();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(env.responses.find((r) => r.reqId === 'pos-A')?.ok, true);
    assert.equal(env.responses.find((r) => r.reqId === 'ord-A')?.ok, true);

    mode = 'isolate';
    const postsBefore = tokenPosts;
    env.sendReq('pos-B', 'get-opened-positions', { accountId: 'acc-B' });
    await new Promise((r) => setTimeout(r, 30));
    const denied = env.responses.find((r) => r.reqId === 'pos-B');
    assert.equal(denied?.ok, false);
    assert.equal(denied?.status, 401);

    env.sendReq('status', 'session-status');
    env.sendReq('pos-A2', 'get-opened-positions', { accountId: 'acc-A' });
    env.sendReq('pos-C', 'get-opened-positions', { accountId: 'acc-C' });
    await new Promise((r) => setTimeout(r, 40));
    const status = env.responses.find((r) => r.reqId === 'status');
    assert.equal(status?.data?.hasPrimarySession, true, 'sub-account 401 must not wipe primaryBearerToken');
    assert.equal(env.responses.find((r) => r.reqId === 'pos-A2')?.ok, true);
    assert.equal(env.responses.find((r) => r.reqId === 'pos-C')?.ok, true);
    const postsAfterIsolate = tokenPostsByAccount.slice(postsBefore);
    assert.equal(postsAfterIsolate.filter((id) => id === 'acc-A').length, 0, 'cached acc-A token must survive acc-B 401');
    assert.ok(postsAfterIsolate.includes('acc-C'));
  });

  it('waits for Vest\'s in-flight /v3/auth/refresh instead of firing a competing refresh', async () => {
    const primary = makeJwt({ sub: 'user-1' });
    let refreshPosts = 0;
    let releaseRefresh;
    const refreshGate = new Promise((resolve) => { releaseRefresh = resolve; });
    const env = bootBridge(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === '/v3/auth/refresh') {
        refreshPosts += 1;
        await refreshGate;
        return jsonResponse(200, { accessToken: primary.replace(/^Bearer\s+/i, '') });
      }
      if (path === '/v3/capital/accounts/active') {
        return jsonResponse(200, { accounts: [{ id: 'm1' }] });
      }
      return jsonResponse(200, {});
    });

    const vestRefresh = env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/auth/refresh', { method: 'POST' });
    await Promise.resolve();
    env.sendReq('cold', 'get-active-accounts');
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(refreshPosts, 1, 'cold reload must not start a second /v3/auth/refresh');
    assert.equal(env.responses.find((r) => r.reqId === 'cold'), undefined);
    releaseRefresh();
    await vestRefresh;
    await new Promise((r) => setTimeout(r, 40));
    const cold = env.responses.find((r) => r.reqId === 'cold');
    assert.equal(cold?.ok, true);
    assert.equal(refreshPosts, 1);
  });

  it('keeps enabled and paused distinct through normalize, settings rows, and a later poll', () => {
    const copier = {
      masterAccountId: 'm1',
      followers: [
        { accountId: 'f-off', enabled: false, paused: false },
        { accountId: 'f-paused', enabled: true, paused: true },
        { accountId: 'f-on', enabled: true, paused: false },
      ],
    };
    const accounts = {
      accounts: [
        { id: 'm1', attempt_index: 0, initial_capital: 500 },
        { id: 'f-off', attempt_index: 1, initial_capital: 500 },
        { id: 'f-paused', attempt_index: 2, initial_capital: 500 },
        { id: 'f-on', attempt_index: 3, initial_capital: 500 },
      ],
    };
    const rows = vestLiveAdapter.normalizeVestAccountsAndPositions(accounts, { positions: [] }, copier);
    const off = rows.find((r) => r.accountId === 'f-off');
    const paused = rows.find((r) => r.accountId === 'f-paused');
    const on = rows.find((r) => r.accountId === 'f-on');
    assert.equal(off.enabled, false);
    assert.equal(off.paused, false, 'enabled:false must not be rewritten as paused');
    assert.equal(paused.enabled, true);
    assert.equal(paused.paused, true);
    assert.equal(on.enabled, true);
    assert.equal(on.paused, false);

    const built = copyMonitorState.buildAccountsFromCopierSettings(copier);
    const builtOff = built.find((r) => r.accountId === 'f-off');
    assert.equal(builtOff.enabled, false);
    assert.equal(builtOff.paused, false);

    const enabled = copyMonitorState.applyAccountAction([off], {
      type: 'toggle_enable',
      accountId: 'f-off',
      enabled: true,
    });
    assert.equal(enabled.accounts[0].enabled, true);
    assert.equal(enabled.accounts[0].paused, false);
    const afterEnable = vestLiveAdapter.normalizeVestAccountsAndPositions(accounts, { positions: [] }, {
      ...copier,
      followers: copier.followers.map((f) => (f.accountId === 'f-off' ? { ...f, enabled: true, paused: false } : f)),
    });
    const offNow = afterEnable.find((r) => r.accountId === 'f-off');
    assert.equal(offNow.enabled, true);
    assert.equal(offNow.paused, false, 'a later normalize must not snap an enabled row back to paused');

    const resumed = copyMonitorState.applyAccountAction([paused], {
      type: 'toggle_pause',
      accountId: 'f-paused',
      paused: false,
    });
    assert.equal(resumed.accounts[0].enabled, true);
    assert.equal(resumed.accounts[0].paused, false);

    assert.equal(copyMonitorMod.resolveFollowerRowControl(off).buttonKey, 'cm.enable');
    assert.equal(copyMonitorMod.resolveFollowerRowControl(off).action.type, 'toggle_enable');
    assert.equal(copyMonitorMod.resolveFollowerRowControl(paused).buttonKey, 'cm.resume');
    assert.equal(copyMonitorMod.resolveFollowerRowControl(paused).action.type, 'toggle_pause');
    assert.equal(copyMonitorMod.resolveFollowerRowControl(on).buttonKey, 'cm.pause');
    assert.equal(i18n.t('zh-HK', 'cm.badge.disabled'), '未啟用');
    for (const loc of i18n.SUPPORTED_LOCALES) {
      assert.ok(i18n.MESSAGES[loc]['cm.badge.disabled']);
      assert.ok(i18n.MESSAGES[loc]['cm.enable']);
    }
  });

  it('does not let a progressing fan-out look stuck, and ignores a superseded poll generation', () => {
    const now = 2_000_000;
    assert.equal(copyMonitorMod.shouldWatchdogRecover({
      pollInFlight: true,
      hasTimer: false,
      now,
      pollStartedAt: now - 40_000,
      lastPollProgressAt: now - 1_500,
      lastPollFinishedAt: now - 45_000,
      pollMs: 3000,
    }), false);
    assert.equal(copyMonitorMod.shouldWatchdogRecover({
      pollInFlight: true,
      hasTimer: false,
      now,
      pollStartedAt: now - 40_000,
      lastPollProgressAt: now - 26_000,
      pollMs: 3000,
    }), true);
    assert.equal(copyMonitorMod.isStalePollGeneration(1, 2), true);
    assert.equal(copyMonitorMod.isStalePollGeneration(4, 4), false);
  });

  it('renders accounts before the positions fan-out, preserves prior positions, and cancels backoff on kickImmediatePoll', async () => {
    const dom = installMiniDom();
    let phase = 'hang-positions';
    let accountFetches = 0;
    let releasePositions;
    let positionsGate = new Promise((resolve) => { releasePositions = resolve; });
    const saves = [];
    const adapter = {
      async fetchActiveAccounts() {
        accountFetches += 1;
        if (accountFetches === 1) return { ok: false, status: 401, error: 'NO_VEST_SESSION' };
        return {
          ok: true,
          status: 200,
          data: {
            accounts: [
              { id: 'm1', attempt_index: 0, initial_capital: 500 },
              { id: 'f1', attempt_index: 1, initial_capital: 500 },
              { id: 'f2', attempt_index: 2, initial_capital: 500 },
            ],
          },
        };
      },
      async fetchOpenedPositions(id) {
        if (phase === 'with-position' && id === 'f1') {
          return {
            ok: true,
            status: 200,
            data: { positions: [{ positionId: 'p1', symbol: 'BTC-PERP', side: 'long', quantity: '1.5', openPrice: '100', markPrice: '110' }] },
          };
        }
        if (phase === 'hang-positions') await positionsGate;
        return { ok: true, status: 200, data: { positions: [] } };
      },
      async fetchOpenedOrders() {
        return { ok: true, status: 200, data: { orders: [] } };
      },
      async fetchAccountBalances() {
        return { ok: true, status: 200, data: { accounts: [] } };
      },
    };
    const cm = copyMonitorMod.createCopyMonitor({
      saveSettings: async (patch) => { saves.push(patch); },
      liveAdapter: adapter,
      getHasSession: () => false,
      setHasSession: () => {},
    });
    try {
      cm.update(liveSettings([]));
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(accountFetches, 1);
      const kicked = cm.kickImmediatePoll();
      assert.equal(kicked, true);
      await new Promise((r) => setTimeout(r, 30));
      assert.ok(accountFetches >= 2, 'session kick must cancel backoff and poll immediately');
      const mid = cm.getLiveAccounts();
      assert.equal(mid.length, 3, 'accounts must render before the positions fan-out resolves');
      assert.ok(mid.some((a) => a.accountId === 'f2'));
      releasePositions();
      await new Promise((r) => setTimeout(r, 40));

      phase = 'with-position';
      cm.refreshNow();
      await new Promise((r) => setTimeout(r, 40));
      const f1 = cm.getLiveAccounts().find((a) => a.accountId === 'f1');
      assert.ok(f1 && f1.qty > 0, 'first full poll should show the open position');

      phase = 'hang-positions';
      positionsGate = new Promise((resolve) => { releasePositions = resolve; });
      cm.refreshNow();
      await new Promise((r) => setTimeout(r, 30));
      const held = cm.getLiveAccounts().find((a) => a.accountId === 'f1');
      assert.ok(held && held.qty > 0, 'progressive wave must keep the prior position');
      releasePositions();
      await new Promise((r) => setTimeout(r, 40));
      cm.destroy();
    } finally {
      dom.restore();
    }
  });

  it('clears positions and disarms the master on an empty active account response', async () => {
    const dom = installMiniDom();
    const reasons = [];
    let empty = false;
    const cm = copyMonitorMod.createCopyMonitor({
      saveSettings: async () => {}, getHasSession: () => true,
      getMasterLockState: () => ({ masterAccountId: 'm1', armed: true }),
      onDisarmMaster: (reason) => reasons.push(reason),
      liveAdapter: {
        async fetchActiveAccounts() { return { ok: true, data: empty ? [] : [{ id: 'm1' }] }; },
        async fetchOpenedPositions() { return { ok: true, data: [{ positionId: 'p', symbol: 'BTC-PERP', quantity: 1, side: 'long' }] }; },
      },
    });
    try {
      cm.update({ ...liveSettings([]), copyMonitorSamplePreview: false });
      await new Promise((resolve) => setTimeout(resolve, 40));
      assert.equal(cm.getLiveAccounts()[0].qty, 1);
      empty = true;
      cm.refreshNow();
      await new Promise((resolve) => setTimeout(resolve, 40));
      assert.deepEqual(cm.getLiveAccounts(), []);
      assert.equal(reasons.length, 1);
    } finally {
      cm.destroy();
      dom.restore();
    }
  });

  it('does not clobber rapid multi-row pause writes or snap Resume back to paused', async () => {
    const dom = installMiniDom();
    let releaseSave;
    const saveGate = new Promise((resolve) => { releaseSave = resolve; });
    const saves = [];
    let releasePositions;
    const positionsGate = new Promise((resolve) => { releasePositions = resolve; });
    let releaseSecond = () => {};
    let resumeMonitor = null;
    let pollWave = 0;
    const adapter = {
      async fetchActiveAccounts() {
        pollWave += 1;
        return {
          ok: true,
          status: 200,
          data: {
            accounts: [
              { id: 'm1', attempt_index: 0, initial_capital: 500 },
              { id: 'f1', attempt_index: 1, initial_capital: 500 },
              { id: 'f2', attempt_index: 2, initial_capital: 500 },
            ],
          },
        };
      },
      async fetchOpenedPositions() {
        if (pollWave >= 2) await positionsGate;
        return { ok: true, status: 200, data: { positions: [] } };
      },
      async fetchOpenedOrders() {
        return { ok: true, status: 200, data: { orders: [] } };
      },
    };
    const cm = copyMonitorMod.createCopyMonitor({
      saveSettings: () => {
        saves.push(null);
        return saveGate.then(() => {});
      },
      liveAdapter: adapter,
      getHasSession: () => true,
      setHasSession: () => {},
    });
    const seen = [];
    const wrappedSave = async (patch) => {
      seen.push(JSON.parse(JSON.stringify(patch)));
      return saveGate;
    };
    cm.destroy();
    const monitor = copyMonitorMod.createCopyMonitor({
      saveSettings: wrappedSave,
      liveAdapter: adapter,
      getHasSession: () => true,
      setHasSession: () => {},
    });
    try {
      monitor.update(liveSettings([
        { accountId: 'f1', enabled: true, paused: false, label: 'F1' },
        { accountId: 'f2', enabled: true, paused: false, label: 'F2' },
      ]));
      await new Promise((r) => setTimeout(r, 40));
      const root = dom.doc.documentElement.children.find((el) => el.id === 'vpt-copy-monitor');
      assert.ok(root, 'copy monitor root mounted');
      clickNthButton(root, 'Pause', 1);
      clickNthButton(root, 'Pause', 1);
      assert.ok(seen.length >= 2);
      const last = seen[seen.length - 1].copier.followers;
      assert.equal(last.find((f) => f.accountId === 'f1').paused, true);
      assert.equal(last.find((f) => f.accountId === 'f2').paused, true, 'second click must not clobber the first row');
      releaseSave();
      releasePositions();
      await new Promise((r) => setTimeout(r, 20));
      monitor.destroy();

      let releaseSecondLocal = () => {};
      const secondGate = new Promise((resolve) => { releaseSecondLocal = resolve; releaseSecond = resolve; });
      let wave = 0;
      const resumeAdapter = {
        async fetchActiveAccounts() {
          wave += 1;
          return {
            ok: true,
            status: 200,
            data: {
              accounts: [
                { id: 'm1', attempt_index: 0, initial_capital: 500 },
                { id: 'f1', attempt_index: 1, initial_capital: 500 },
              ],
            },
          };
        },
        async fetchOpenedPositions() {
          if (wave >= 2) await secondGate;
          return { ok: true, status: 200, data: { positions: [] } };
        },
      };
      resumeMonitor = copyMonitorMod.createCopyMonitor({
        saveSettings: async () => {},
        liveAdapter: resumeAdapter,
        getHasSession: () => true,
        setHasSession: () => {},
      });
      resumeMonitor.update(liveSettings([
        { accountId: 'f1', enabled: true, paused: true, label: 'F1' },
      ]));
      await new Promise((r) => setTimeout(r, 30));
      const resumeRoot = dom.doc.documentElement.children.find((el) => el.id === 'vpt-copy-monitor');
      clickNthButton(resumeRoot, 'Resume', 0);
      assert.equal(resumeMonitor.getLiveAccounts().find((a) => a.accountId === 'f1').paused, false);
      resumeMonitor.refreshNow();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(resumeMonitor.getLiveAccounts().find((a) => a.accountId === 'f1').paused, false);
      releaseSecond();
      await new Promise((r) => setTimeout(r, 30));
      const after = resumeMonitor.getLiveAccounts().find((a) => a.accountId === 'f1');
      assert.equal(after.enabled, true);
      assert.equal(after.paused, false, 'in-flight poll must not snap Resume back to paused');
      resumeMonitor.destroy();
    } finally {
      releaseSave();
      releasePositions();
      releaseSecond?.();
      resumeMonitor?.destroy();
      dom.restore();
    }
  });

  it('shows Enable for a disabled follower and does not revert that enable on the next poll', async () => {
    const dom = installMiniDom();
    const adapter = {
      async fetchActiveAccounts() {
        return {
          ok: true,
          status: 200,
          data: {
            accounts: [
              { id: 'm1', attempt_index: 0, initial_capital: 500 },
              { id: 'f1', attempt_index: 1, initial_capital: 500 },
            ],
          },
        };
      },
      async fetchOpenedPositions() {
        return { ok: true, status: 200, data: { positions: [] } };
      },
    };
    const patches = [];
    const cm = copyMonitorMod.createCopyMonitor({
      saveSettings: async (patch) => { patches.push(JSON.parse(JSON.stringify(patch))); },
      liveAdapter: adapter,
      getHasSession: () => true,
      setHasSession: () => {},
    });
    try {
      cm.update(liveSettings([{ accountId: 'f1', enabled: false, paused: false, label: 'F1' }]));
      await new Promise((r) => setTimeout(r, 30));
      const row = cm.getLiveAccounts().find((a) => a.accountId === 'f1');
      assert.equal(row.enabled, false);
      assert.equal(row.paused, false);
      const root = dom.doc.documentElement.children.find((el) => el.id === 'vpt-copy-monitor');
      assert.ok(collectText(root).includes('DISABLED') || collectText(root).includes('Enable'));
      clickNthButton(root, 'Enable', 0);
      assert.equal(cm.getLiveAccounts().find((a) => a.accountId === 'f1').enabled, true);
      assert.equal(cm.getLiveAccounts().find((a) => a.accountId === 'f1').paused, false);
      assert.equal(patches.at(-1).copier.followers[0].enabled, true);
      assert.equal(patches.at(-1).copier.followers[0].paused, false);
      cm.refreshNow();
      await new Promise((r) => setTimeout(r, 30));
      const again = cm.getLiveAccounts().find((a) => a.accountId === 'f1');
      assert.equal(again.enabled, true);
      assert.equal(again.paused, false);
      cm.destroy();
    } finally {
      dom.restore();
    }
  });
});
