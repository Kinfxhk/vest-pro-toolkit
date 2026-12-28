// Offline safety regressions. All orders and account data are fixtures.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { acceptConsent, isConsentValid, buildFeatureTogglePatch, buildWithdrawPatch, mergeSettings, saveSettings } from '../src/shared/settings.js';
import { TERMS_VERSION } from '../src/shared/constants.js';
import { AutoBeEngine } from '../src/content/auto-be.js';
import { TradeCopierEngine } from '../src/content/trade-copier.js';
import { buildPlaceOrderRequest, createVestLiveAdapter } from '../src/content/vest-live-adapter.js';
import { handleMcpToolCall, createMcpBridge } from '../src/content/mcp-bridge.js';
import { generateMcpToken } from '../src/shared/mcp-config.js';
import {
  createMcpStdioHandler, extractRequestToken, isAllowedWsOrigin, MCP_PROTOCOL_VERSION,
} from '../mcp/vest-mcp-server.mjs';

const token = 'fixtureToken';
const live = () => mergeSettings({
  termsAccepted: true, termsVersion: TERMS_VERSION, executionMode: 'live',
  copier: { liveExecution: true }, autoBe: { liveExecution: true },
  features: { mcpBridge: true }, mcp: { token, enabled: true, allowTrade: true },
});
const order = { symbol: 'BTC-PERP', side: 'long', qty: 1 };
const position = { ...order, id: 'one', entryPrice: 100, stopPrice: 90 };
function fixture() {
  const settings = live();
  const calls = [];
  const adapter = {
    async fetchTicker24hr() { return { ok: true, data: [{ symbol: order.symbol, markPrice: 100 }] }; },
    async fetchActiveAccounts() { return { ok: true, data: [{ accountId: 'A' }, { accountId: 'B' }] }; },
    async fetchOpenedPositions(accountId) {
      return { ok: true, data: [{ ...position, positionId: accountId, accountId }] };
    },
    async placeOrder(req) { calls.push(req); return { ok: true }; },
  };
  const deps = { getSettings: () => settings, liveAdapter: adapter, saveSettings: async (p) => calls.push(p) };
  const call = (name, args = {}) => handleMcpToolCall('vest_' + name, args, deps);
  return { settings, calls, adapter, deps, call };
}

it('upgrading asks again and neither acceptance nor re-enabling MCP restores trade access', () => {
  const legacy = { ...live(), termsVersion: '1.0.0' };
  assert.equal(isConsentValid(legacy), false);
  for (const liveExecution of [false, true]) {
    const record = acceptConsent({ currentSettings: legacy, liveExecution });
    assert.equal(isConsentValid(record), true);
    assert.equal(record.mcp.enabled, false);
    assert.equal(record.features.mcpBridge, false);
    assert.equal(record.mcp.allowTrade, false);
    assert.equal(record.autoBe.liveExecution, false);
    assert.equal(buildFeatureTogglePatch(legacy, 'mcpBridge', liveExecution).mcp.allowTrade, false);
  }
});

it('withdrawal disarms every live flag and preserves unrelated local preferences', async () => {
  const stored = live();
  await saveSettings(buildWithdrawPatch(), { get: async () => stored, set: async (patch) => Object.assign(stored, patch) });
  for (const flag of [stored.termsAccepted, stored.copier.liveExecution, stored.autoBe.liveExecution,
    stored.mcp.allowTrade, stored.features.mcpBridge, stored.mcp.enabled]) assert.equal(flag, false);
  assert.equal(stored.executionMode, 'dry_run');
  assert.equal(stored.features.copyMonitor, true);
});

it('MCP mutations require live mode and allowTrade, including config changes, close and flatten', async () => {
  const { settings, calls, call } = fixture();
  for (const [patch, error] of [
    [{ executionMode: 'dry_run' }, 'dry_run'],
    [{ mcp: { ...settings.mcp, allowTrade: false } }, 'trade_disabled'],
    [{ copier: { ...settings.copier, killSwitch: true } }, 'kill_switch_active'],
    [{ termsVersion: 'expired' }, 'consent_required'],
  ]) {
    Object.assign(settings, live(), patch);
    for (const name of ['open_order', 'close_position', 'flatten_all', 'set_copier_followers']) {
      assert.equal((await call(name)).error, error);
    }
  }
  assert.deepEqual(calls, []);
});

it('MCP checks trusted prices, order types, current consent and lock after lookup', async () => {
  const { call, settings, calls, adapter } = fixture();
  assert.equal((await call('open_order', { ...order, qty: 2, notionalUsd: 1, price: 1 })).error, 'exceeds_max_notional');
  assert.equal((await call('open_order', { ...order, orderType: 'limit', price: 200, notionalUsd: 1 })).error, 'exceeds_max_notional');
  assert.equal((await call('open_order', { ...order, orderType: 'limit' })).error, 'invalid_limit_price');
  assert.equal((await call('open_order', { ...order, orderType: 'bogus' })).error, 'invalid_order_type');
  adapter.fetchTicker24hr = async () => null;
  assert.equal((await call('open_order', { ...order, notionalUsd: 10 })).error, 'price_unavailable');
  adapter.fetchTicker24hr = async () => {
    settings.termsAccepted = false;
    return { ok: true, data: [{ symbol: order.symbol, markPrice: 50 }] };
  };
  assert.equal((await call('open_order', order)).error, 'consent_required');
  assert.deepEqual(calls, []);
});

it('MCP never picks an arbitrary close target or ignores missing snapshots, locks or mid-batch stops', async () => {
  const { call, settings, calls, adapter, deps } = fixture();
  assert.equal((await call('close_position')).error, 'position_required');
  assert.equal((await call('close_position', { symbol: order.symbol })).error, 'ambiguous_position');
  assert.equal((await call('close_position', { positionId: 'B' })).ok, true);
  assert.equal(calls.pop().accountId, 'B');
  deps.getAccountLock = () => ({ getState: () => ({ locked: true, lockedAccountId: 'A' }) });
  assert.equal((await call('close_position', { positionId: 'B' })).error, 'account_lock_mismatch');
  assert.equal((await call('flatten_all')).error, 'account_lock_mismatch');
  assert.equal((await call('flatten_all', { accountId: ' ' })).error, 'invalid_arguments');
  delete deps.getAccountLock;
  adapter.placeOrder = async (req) => { calls.push(req); settings.copier.killSwitch = true; return { ok: true }; };
  assert.equal((await call('flatten_all')).error, 'kill_switch_active');
  assert.equal(calls.length, 1);
  settings.copier.killSwitch = false;
  adapter.fetchOpenedPositions = async () => ({ ok: false });
  assert.equal((await call('flatten_all')).error, 'incomplete_position_snapshot');
});

it('invalid orders fail closed and empty adapter responses cannot report success', async () => {
  assert.throws(() => buildPlaceOrderRequest({ ...order, reduceOnly: true }), /reduceOnly/);
  assert.throws(() => buildPlaceOrderRequest({ ...order, orderType: 'limit' }), /price/);
  assert.throws(() => buildPlaceOrderRequest({ ...order, orderType: 'unsupported' }), /order type/);
  assert.throws(() => buildPlaceOrderRequest({ ...order, action: 'cancel' }), /order action/);
  assert.throws(() => buildPlaceOrderRequest({ ...order, action: 'close', positionId: ' ' }), /positionId/);
  const adapter = createVestLiveAdapter({ transport: async () => ({ ok: true, data: { filledQty: 0, status: 'pending' } }) });
  assert.equal((await adapter.placeOrder({ ...order, orderType: 'limit', price: 50 })).ok, true);
  assert.equal((await adapter.placeOrder(order)).ok, false);
  const engine = new AutoBeEngine({ config: { liveExecution: true, triggerValue: 10 }, modifyStopLossAdapter: { modifyStopLoss: async () => null } });
  assert.equal((await engine.onPriceTick(position, 115)).status, 'failed');
  const copier = new TradeCopierEngine({ config: live().copier, adapter: { placeOrder: async () => null } });
  assert.equal((await copier.onMasterEvent({ ...order, accountId: 'master', id: 'test' }))[0].status, 'failed');
});

it('copier rechecks kill, mode and follower changes while resolving a position', async () => {
  for (const change of [{ killSwitch: true }, { liveExecution: false }, { followers: [] }, { masterLockDisarmed: true }]) {
    let count = 0;
    const config = live().copier;
    const engine = new TradeCopierEngine({
      config, adapter: { placeOrder: async () => { count++; return { ok: true }; } },
      resolveFollowerPosition: async () => { engine.setConfig({ ...config, ...change }); return 'position'; },
    });
    const [res] = await engine.onMasterEvent({ ...order, id: 'test', accountId: 'master', action: 'close' });
    assert.match(res.status, /kill_switch|settings_changed/);
    assert.equal(count, 0);
  }
});

it('MCP handshake keeps tokens out of URLs and handles storage errors safely', async () => {
  assert.throws(() => generateMcpToken({}), /Secure random/);
  assert.equal(isAllowedWsOrigin('https://next.vestmarkets.com'), true);
  assert.equal(isAllowedWsOrigin('https://next.vestmarkets.com.example.org'), false);
  let socket, delay;
  const sent = [];
  const bridge = createMcpBridge({
    setTimeoutFn: (_, ms) => { delay = ms; return 1; }, clearTimeoutFn: () => {},
    getSettings: live, saveSettings: async () => { throw Error('private storage details'); },
    WebSocketImpl: class {
      constructor(url, protocols) {
        assert.equal(url, 'ws://127.0.0.1:39123/');
        assert.equal(extractRequestToken({ url, headers: { 'sec-websocket-protocol': protocols.join(', ') } }), token);
        socket = this;
      }
      send(msg) { sent.push(JSON.parse(msg)); }
    },
  });
  bridge.sync();
  socket.onopen();
  await socket.onmessage({ data: JSON.stringify({ type: 'tool_call', id: 1, name: 'vest_set_copier_followers', arguments: { killSwitch: true } }) });
  assert.equal(sent[0].error, 'tool_call_failed');
  socket.onclose({ code: 1013 });
  assert.equal(delay, 30000);
  bridge.stop();
});

it('stdio rejects malformed filters and requests, ignores notifications and negotiates a supported protocol', async () => {
  let called = 0;
  const rpc = createMcpStdioHandler({ callExtensionTool: async () => { called++; throw Error(token); } });
  const msg = { jsonrpc: '2.0', method: 'tools/call', params: { name: 'vest_flatten_all' } };
  assert.equal(await rpc(msg), null);
  assert.equal((await rpc({ ...msg, method: 7 })).error.code, -32600);
  assert.equal((await rpc({ ...msg, id: null })).error.code, -32600);
  for (const args of [null, [], { account: 'bad key' }, { accountId: '' }, { symbol: 7 }]) {
    assert.equal((await rpc({ ...msg, id: 1, params: { ...msg.params, arguments: args } })).error.code, -32602);
  }
  assert.equal(called, 0);
  assert.equal((await rpc({ ...msg, id: 1, method: 'initialize', params: { protocolVersion: 'bogus' } })).result.protocolVersion, MCP_PROTOCOL_VERSION);
  const result = await rpc({ ...msg, id: 1 });
  assert.equal(result.error.code, -32603);
  assert.ok(!JSON.stringify(result).includes(token));
});

it('blocked site storage cannot crash workspace, account lock or docking startup', async () => {
  const { readActiveWorkspaceId } = await import('../src/content/workspace-panel.js');
  const { readTabLock } = await import('../src/content/account-lock.js');
  const { readMagneticDockState } = await import('../src/shared/magnetic-dock.js');
  const original = globalThis.window;
  globalThis.window = {
    get localStorage() { throw new Error('blocked'); },
    get sessionStorage() { throw new Error('blocked'); },
  };
  try {
    assert.equal(readActiveWorkspaceId(), null);
    assert.equal(readTabLock(), null);
    assert.equal(readMagneticDockState().linked, false);
  } finally {
    globalThis.window = original;
  }
});

it('a bound Master cannot be used before tab identity is established', async () => {
  const { evaluateMasterCopyPermission, confirmMasterLock } = await import('../src/shared/master-lock.js');
  const { state } = confirmMasterLock(null, { masterAccountId: 'acct-1', tabId: 10 });
  const config = { configuredMasterId: 'acct-1', eventAccountId: 'acct-1' };
  assert.equal(evaluateMasterCopyPermission(state, config).allowed, false);
  assert.equal(evaluateMasterCopyPermission(state, { ...config, tabId: 10 }).allowed, true);
});

it('background retires old alerts, enforces current consent and refuses stale translation engines', async () => {
  const savedFetch = globalThis.fetch;
  const original = globalThis.chrome;
  const state = { ...live(), newsTranslateEnabled: true, newsTranslateEngine: 'google_free',
    termsVersion: 'expired', features: { updateNotifier: true }, vpt_update_state: { hasUpdate: true } };
  const events = {};
  const listen = (name) => ({ addListener(fn) { events[name] = fn; } });
  const calls = [], clears = [], alarms = [], badges = [];
  globalThis.chrome = {
    runtime: { id: 'fixture', onMessage: listen('message'), onStartup: listen('startup') },
    storage: { local: { get: async () => state, set: async () => {} }, onChanged: listen('change') },
    alarms: {
      get: async () => null, create: async (name) => alarms.push(name),
      clear: async (name) => clears.push(name), onAlarm: listen('alarm'),
    },
    action: { setBadgeText: async ({ text }) => badges.push(text) },
  };
  globalThis.fetch = async (url) => {
    calls.push(url);
    return { ok: true, json: async () => ({ events: [], symbols: [{ symbol: 'BTC-PERP' }] }) };
  };
  try {
    await import('../src/background.js?mock');
    await events.startup();
    events.change({ termsAccepted: { newValue: true } }, 'local');
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(calls, []);
    assert.deepEqual(clears, ['vpt-check-update']);
    assert.deepEqual(badges, ['']);
    assert.ok(!alarms.includes('vpt-check-update'));
    state.termsVersion = TERMS_VERSION;
    await events.alarm({ name: 'vpt-check-update' });
    assert.deepEqual(calls, []);
    const send = (engine) => new Promise((resolve) => events.message(
      { type: 'vpt:translate-news', text: 'fixture', engine }, { id: 'fixture' }, resolve));
    assert.equal((await send('deepl_free')).error, 'engine_changed');
    assert.equal((await send('google_free')).error, 'permission_required');
    chrome.permissions = { contains: async () => { state.termsAccepted = false; return true; } };
    assert.equal((await send('google_free')).error, 'consent_required');
    assert.deepEqual(calls, []);
    state.termsAccepted = true;
    events.change({ termsVersion: { newValue: TERMS_VERSION } }, 'local');
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(calls.map((url) => new URL(url).host).sort(), ['propfirmsdrama.com', 'server-prod.hz.vestmarkets.com']);
  } finally {
    globalThis.chrome = original;
    globalThis.fetch = savedFetch;
  }
});

it('localized UI keys and placeholders match in all six languages', async () => {
  const { MESSAGES, SUPPORTED_LOCALES } = await import('../src/shared/i18n.js');
  const { readFileSync, readdirSync } = await import('node:fs');
  const placeholders = (text) => text.match(/\{\w+\}/g)?.sort() || [];
  assert.equal(SUPPORTED_LOCALES.length, 6);
  for (const [key, en] of Object.entries(MESSAGES.en)) {
    for (const locale of SUPPORTED_LOCALES) {
      const value = MESSAGES[locale][key];
      assert.ok(value?.trim(), locale + '.' + key);
      assert.deepEqual(placeholders(value), placeholders(en), locale + '.' + key);
    }
  }
  for (const dir of ['src/content', 'src/popup']) {
    for (const file of readdirSync(dir).filter((f) => /\.(js|html)$/.test(f))) {
      const source = readFileSync(dir + '/' + file, 'utf8');
      const pattern = /(?:\btr\(\s*|\bt\([^,\n]+,\s*|data-i18n=)['"]([a-zA-Z0-9.]+)['"]/g;
      for (const [, key] of source.matchAll(pattern)) assert.ok(Object.hasOwn(MESSAGES.en, key), file + ': ' + key);
    }
  }
});

it('the standalone MCP CLI handles bad lines, replies to requests and exits on EOF', async () => {
  const { spawnSync } = await import('node:child_process');
  const { EXT_VERSION } = await import('../src/shared/constants.js');
  const request = (method, id) => JSON.stringify({ jsonrpc: '2.0', method, id });
  const result = spawnSync(process.execPath, ['mcp/vest-mcp-server.mjs'], {
    env: { ...process.env, VPT_MCP_PORT: '39424', VPT_MCP_TOKEN: token },
    input: ['{', request('initialize', 1), request('notifications/initialized'), request('tools/list', 2), ''].join('\n'),
    encoding: 'utf8',
    timeout: 5000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /127\.0\.0\.1:39424/);
  assert.ok(!(result.stdout + result.stderr).includes(token));
  const responses = result.stdout.trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(responses.length, 3);
  assert.equal(responses.find((r) => r.id === null).error.code, -32700);
  assert.equal(responses.find((r) => r.id === 1).result.serverInfo.version, EXT_VERSION);
  assert.equal(responses.find((r) => r.id === 2).result.tools.length, 7);
});

it('release notes, maintenance status, package names and local documentation links stay valid', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const { resolve, dirname } = await import('node:path');
  const { RELEASE_TAG } = await import('../src/shared/constants.js');
  const readme = readFileSync('README.md', 'utf8');
  assert.ok(readme.startsWith('**Maintenance Discontinued — Final Community Wrap-Up Release（已暫停後續維護・最終收尾版）**'));
  for (const suffix of ['chrome.zip', 'firefox.xpi']) {
    assert.ok(readme.includes('vest-pro-toolkit-' + RELEASE_TAG + '-' + suffix));
  }
  assert.doesNotMatch(readme, /releases\/download\/v1\.3\.3|<img[^>]+hero-banner/);
  for (const path of ['README.md', 'PRIVACY.md', 'docs/CLEANROOM_FEATURE_ROADMAP.md',
    'docs/MAC-SCREENSHOTS.md', 'docs/cws-assets/CWS-SUBMISSION-GUIDE.md', 'docs/FINAL-AUDIT.md']) {
    const markdown = readFileSync(path, 'utf8');
    for (const [, url] of markdown.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^https?:|^#/.test(url)) continue;
      const target = resolve(dirname(path), url.split('#')[0]);
      assert.ok(target.startsWith(process.cwd() + '/') && existsSync(target), path + ' links to ' + url);
    }
  }
});

it('an account lock added during a ticker lookup prevents an unscoped open', async () => {
  const { call, calls, adapter, deps } = fixture();
  const ticker = adapter.fetchTicker24hr;
  let lock = null;
  deps.getAccountLock = () => lock;
  adapter.fetchTicker24hr = async () => {
    lock = { getState: () => ({ locked: true, lockedAccountId: 'A' }) };
    return ticker();
  };
  assert.equal((await call('open_order', order)).error, 'account_lock_mismatch');
  assert.deepEqual(calls, []);
  assert.equal((await call('open_order', order)).ok, true);
  assert.equal(calls[0].accountId, 'A');
});

it('MCP never reports the first account as Master before this tab has an identity', async () => {
  const { call } = fixture();
  const result = await call('list_accounts');
  assert.equal(result.data.accounts.length, 2);
  assert.ok(result.data.accounts.every((account) => account.role !== 'master'));
});

it('aborted copy after position lookup releases its idempotency key for clean replay', async () => {
  const calls = [];
  const config = live().copier;
  let abortOnce = true;
  const copier = new TradeCopierEngine({
    config,
    adapter: {
      async placeOrder(req) { calls.push(req); return { ok: true }; },
    },
    resolveFollowerPosition: async () => {
      if (abortOnce) {
        abortOnce = false;
        copier.setConfig({ ...config, killSwitch: true });
      }
      return { positionId: 'pos-1', side: 'long', qty: 1 };
    },
  });
  const ev = { ...order, id: 'ev-abort-1', accountId: 'master', action: 'close' };
  const [first] = await copier.onMasterEvent(ev);
  assert.equal(first.status, 'kill_switch');
  assert.equal(calls.length, 0);
  copier.setConfig({ ...config, killSwitch: false });
  const [replay] = await copier.onMasterEvent(ev);
  assert.equal(replay.status, 'copied_live');
  assert.equal(calls.length, 1);
});

it('MCP vest_set_copier_followers accepts labeled followers round-tripped from vest_get_copier_config', async () => {
  const { settings, call } = fixture();
  settings.copier.followers = [{
    accountId: 'F1',
    label: 'Sub Account 1',
    enabled: true,
    paused: false,
    sizingMode: 'multiplier',
    fixedQty: 0,
    multiplier: 1,
    equity: 1000,
    maxDailyLossUsd: 0,
    dailyProfitLockUsd: 0,
  }];
  const got = await call('get_copier_config');
  assert.equal(got.ok, true);
  assert.equal(got.data.copier.followers[0].label, 'Sub Account 1');
  const stdio = createMcpStdioHandler({
    callExtensionTool: async (toolName, toolArgs) =>
      handleMcpToolCall(toolName, toolArgs, {
        getSettings: () => settings,
        saveSettings: async () => {},
      }),
  });
  const reply = await stdio({
    jsonrpc: '2.0',
    id: 42,
    method: 'tools/call',
    params: {
      name: 'vest_set_copier_followers',
      arguments: { replace: true, followers: got.data.copier.followers },
    },
  });
  assert.equal(reply.error, undefined);
  assert.equal(reply.result.isError, false);
  const parsed = JSON.parse(reply.result.content[0].text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.copier.followers[0].label, 'Sub Account 1');
});
