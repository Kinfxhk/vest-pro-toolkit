// Offline safety regressions. All orders and account data are fixtures.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { buildWithdrawPatch, mergeSettings, saveSettings } from '../src/shared/settings.js';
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
  let socket;
  const sent = [];
  const bridge = createMcpBridge({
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
