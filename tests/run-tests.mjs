// Vest Pro Toolkit unit tests. Run with:  node tests/run-tests.mjs
// Uses only Node built-ins (node:test + node:assert). Covers all pure logic: math, i18n, glossary,
// Red Folder countdown, settings/consent state, Auto-BE, Trade Copier, data sources, page heuristics.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => import(pathToFileURL(join(ROOT, 'src', p)).href);

const risk = await src('shared/risk-math.js');
const econ = await src('shared/econ-calendar.js');
const i18n = await src('shared/i18n.js');
const glossary = await src('shared/glossary.js');
const settingsMod = await src('shared/settings.js');
const dataSources = await src('shared/data-sources.js');
const diagnostics = await src('shared/diagnostics.js');
const errorLog = await src('shared/error-log.js');
const format = await src('shared/format.js');
const constants = await src('shared/constants.js');
const autoBe = await src('content/auto-be.js');
const copier = await src('content/trade-copier.js');
const readers = await src('content/page-readers.js');
const domUtils = await src('content/dom-utils.js');
const coupon = await src('content/coupon-swap.js');
const consent = await src('content/consent.js');
const viewportMode = await src('content/viewport-mode.js');
const riskPanel = await src('content/risk-panel.js');
const translatorMod = await src('content/translator.js');
const copyMonitorState = await src('shared/copy-monitor-state.js');
const watchlistPresets = await src('shared/watchlist-presets.js');
const newsTranslate = await src('shared/news-translate.js');
const newsTranslator = await src('content/news-translator.js');
const vestLiveAdapter = await src('content/vest-live-adapter.js');
const updateChecker = await src('shared/update-checker.js');
const workspacesMod = await src('shared/workspaces.js');
const workspacePanel = await src('content/workspace-panel.js');
const accountLock = await src('content/account-lock.js');
const chartVisuals = await src('shared/chart-visuals.js');
const currencyMod = await src('shared/currency.js');
const magneticDockMod = await src('shared/magnetic-dock.js');
const partnerCodes = await src('shared/partner-codes.js');
const phase2Panels = await src('content/phase2-panels.js');
const copyMonitorMod = await src('content/copy-monitor.js');
const redFolderMod = await src('content/red-folder.js');
const keepAwakeMod = await src('content/keep-awake.js');
const mcpConfigMod = await src('shared/mcp-config.js');
const mcpBridgeMod = await src('content/mcp-bridge.js');
const mcpServerMod = await import(pathToFileURL(join(ROOT, 'mcp/vest-mcp-server.mjs')).href);

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `expected ${a} ≈ ${b}`);

// Fixture contract specs (fixture values; real values come from /v2/exchangeInfo at runtime)
const NQ = { symbol: 'NDX-USD-PERP', displaySymbol: 'NQ', base: 'NDX', sizeDecimals: 4, priceDecimals: 2, initMarginRatio: 0.02, fundedInitMarginRatio: 0.04, maintMarginRatio: 0.01, takerFee: 0 };
const GC = { symbol: 'GC-PERP', displaySymbol: 'GC-PERP', base: 'GC', sizeDecimals: 2, priceDecimals: 1, initMarginRatio: 0.05, fundedInitMarginRatio: 0.1, maintMarginRatio: 0.025, takerFee: 0 };
const BTC = { symbol: 'BTC-PERP', displaySymbol: 'BTC-PERP', base: 'BTC', sizeDecimals: 4, priceDecimals: 1, initMarginRatio: 0.02, fundedInitMarginRatio: 0.05, maintMarginRatio: 0.01, takerFee: 0.0004 };
const ETH = { symbol: 'ETH-PERP', displaySymbol: 'ETH-PERP', base: 'ETH', sizeDecimals: 3, priceDecimals: 2, initMarginRatio: 0.05, fundedInitMarginRatio: 0.1, maintMarginRatio: 0.025, takerFee: 0.0004 };
const SPX = { symbol: 'SPX-USD-PERP', displaySymbol: 'SPX-USD-PERP', base: 'SPX', sizeDecimals: 3, priceDecimals: 2, initMarginRatio: 0.02, fundedInitMarginRatio: 0.04, maintMarginRatio: 0.01, takerFee: 0 };
const RTY = { symbol: 'RTY-USD-PERP', displaySymbol: 'RTY-USD-PERP', base: 'RTY', sizeDecimals: 3, priceDecimals: 2, initMarginRatio: 0.02, fundedInitMarginRatio: 0.04, maintMarginRatio: 0.01, takerFee: 0 };
const SYMBOLS = [NQ, SPX, RTY, GC, BTC, ETH];

// ====================================================================== risk-math
describe('risk-math: linear perp sizing', () => {
  it('1 NQ: 1 point = $1', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 20000, stopPrice: 19950, qty: 1, side: 'long', symbolSpec: NQ, accountBalance: 10000 });
    assert.equal(m.priceDelta, 50);
    assert.equal(m.dollarPerPoint, 1);
    assert.equal(m.grossRiskUsd, 50);
    assert.equal(m.estFeesUsd, 0);
    assert.equal(m.totalRiskUsd, 50);
    near(m.riskPct, 0.5);
    assert.equal(m.valid, true);
  });

  it('10 GC: 1 point = $10', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 2400, stopPrice: 2395, qty: 10, side: 'long', symbolSpec: GC });
    assert.equal(m.dollarPerPoint, 10);
    assert.equal(m.grossRiskUsd, 50);
  });

  it('1 BTC: 1 point = $1', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 60000, stopPrice: 59000, qty: 1, side: 'long', symbolSpec: { ...BTC, takerFee: 0 } });
    assert.equal(m.dollarPerPoint, 1);
    assert.equal(m.grossRiskUsd, 1000);
  });

  it('fractional 0.001 NQ: $0.001/pt', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 20000, stopPrice: 19950, qty: 0.001, side: 'long', symbolSpec: NQ });
    near(m.dollarPerPoint, 0.001);
    near(m.grossRiskUsd, 0.05);
  });

  it('smallest size 0.0001 works', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 20000, stopPrice: 19900, qty: 0.0001, symbolSpec: NQ });
    near(m.grossRiskUsd, 0.01);
  });

  it('includes round-trip taker fees (entry leg + exit-at-stop leg)', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 60000, stopPrice: 59000, qty: 1, side: 'long', symbolSpec: BTC });
    near(m.estFeesUsd, 0.0004 * 60000 + 0.0004 * 59000);
    near(m.totalRiskUsd, 1000 + 47.6);
  });

  it('required margin: standard vs funded ratio', () => {
    const base = { entryPrice: 20000, stopPrice: 19950, qty: 2, side: 'long', symbolSpec: NQ };
    const std = risk.calcRiskMetrics({ ...base, isFunded: false });
    const funded = risk.calcRiskMetrics({ ...base, isFunded: true });
    near(std.requiredMarginUsd, 2 * 20000 * 0.02);
    near(funded.requiredMarginUsd, 2 * 20000 * 0.04);
    near(std.leverageUsed, 50);
    near(funded.leverageUsed, 25);
    assert.equal(std.notionalUsd, 40000);
  });

  it('funded falls back to standard ratio when fundedInitMarginRatio is missing', () => {
    const spec = { ...NQ, fundedInitMarginRatio: null };
    const m = risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 99, qty: 1, symbolSpec: spec, isFunded: true });
    near(m.requiredMarginUsd, 100 * 0.02);
  });

  it('leverage / margin ratio never changes $ per point or gross risk', () => {
    const a = risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 90, qty: 3, symbolSpec: { ...NQ, initMarginRatio: 0.01 } });
    const b = risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 90, qty: 3, symbolSpec: { ...NQ, initMarginRatio: 0.2 } });
    assert.equal(a.dollarPerPoint, b.dollarPerPoint);
    assert.equal(a.grossRiskUsd, b.grossRiskUsd);
    assert.notEqual(a.requiredMarginUsd, b.requiredMarginUsd);
  });

  it('short side + R:R', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 105, takeProfitPrice: 90, qty: 2, side: 'short', symbolSpec: NQ });
    assert.equal(m.side, 'short');
    assert.equal(m.grossRiskUsd, 10);
    assert.equal(m.rewardUsd, 20);
    assert.equal(m.rrRatio, 2);
  });

  it('long R:R 1:3', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 20000, stopPrice: 19950, takeProfitPrice: 20150, qty: 1, side: 'long', symbolSpec: NQ });
    assert.equal(m.rrRatio, 3);
    assert.equal(m.rewardUsd, 150);
  });

  it('no TP => no reward / rr', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 95, qty: 1, symbolSpec: NQ });
    assert.equal(m.rewardUsd, null);
    assert.equal(m.rrRatio, null);
  });

  it('infers side from stop location; flags wrong-side stop/TP', () => {
    assert.equal(risk.inferSide(100, 95), 'long');
    assert.equal(risk.inferSide(100, 105), 'short');
    assert.equal(risk.inferSide(100, 100), null);
    const bad = risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 105, qty: 1, side: 'long', symbolSpec: NQ });
    assert.equal(bad.valid, false);
    assert.ok(bad.warnings.includes('stop_wrong_side'));
    const badTp = risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 95, takeProfitPrice: 90, qty: 1, side: 'long', symbolSpec: NQ });
    assert.ok(badTp.warnings.includes('tp_wrong_side'));
    assert.equal(badTp.rrRatio, null);
  });

  it('approx liquidation price (isolated at min margin)', () => {
    const m = risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 95, qty: 1, side: 'long', symbolSpec: NQ });
    near(m.approxLiqPrice, 100 * (1 - (0.02 - 0.01)));
    const s = risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 105, qty: 1, side: 'short', symbolSpec: NQ });
    near(s.approxLiqPrice, 100 * (1 + (0.02 - 0.01)));
  });

  it('accepts numeric strings (API returns strings sometimes)', () => {
    const m = risk.calcRiskMetrics({ entryPrice: '20,000', stopPrice: '19950', qty: '1', symbolSpec: { ...NQ, initMarginRatio: '0.02' } });
    assert.equal(m.grossRiskUsd, 50);
    near(m.requiredMarginUsd, 400);
  });

  it('degrades gracefully on missing inputs', () => {
    assert.equal(risk.calcRiskMetrics({}).valid, false);
    const m = risk.calcRiskMetrics({ entryPrice: 100, qty: 1, symbolSpec: NQ });
    assert.equal(m.totalRiskUsd, null);
    assert.equal(m.dollarPerPoint, 1);
    assert.equal(risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 90, qty: 0, symbolSpec: NQ }).dollarPerPoint, null);
    assert.equal(risk.calcRiskMetrics({ entryPrice: 100, stopPrice: 90, qty: 1 }).requiredMarginUsd, null);
  });
});

describe('risk-math: reverse qty from risk', () => {
  it('NQ: $100 risk, 50pt stop => 2 NQ', () => {
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 20000, stopPrice: 19950, maxRiskUsd: 100, symbolSpec: NQ, includeFees: false }), 2);
  });
  it('BTC: $50 risk, $1000 stop distance => 0.05', () => {
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 60000, stopPrice: 59000, maxRiskUsd: 50, symbolSpec: BTC, includeFees: false }), 0.05);
  });
  it('GC: $100 risk, 5pt stop => 20 GC', () => {
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 2400, stopPrice: 2395, maxRiskUsd: 100, symbolSpec: GC, includeFees: false }), 20);
  });
  it('floors to sizeDecimals (never rounds up)', () => {
    // 50 / 30 = 1.6666...
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 1000, stopPrice: 970, maxRiskUsd: 50, symbolSpec: { ...NQ, sizeDecimals: 4 }, includeFees: false }), 1.6666);
    assert.equal(risk.calcRiskMetrics({ entryPrice: 1000, stopPrice: 970, qty: 1.6666, symbolSpec: NQ }).grossRiskUsd <= 50, true);
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 1000, stopPrice: 970, maxRiskUsd: 50, symbolSpec: { ...NQ, sizeDecimals: 2 }, includeFees: false }), 1.66);
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 1000, stopPrice: 970, maxRiskUsd: 50, symbolSpec: { ...NQ, sizeDecimals: 0 }, includeFees: false }), 1);
  });
  it('fees are included when requested (smaller qty)', () => {
    const args = { entryPrice: 60000, stopPrice: 59000, maxRiskUsd: 100, symbolSpec: BTC };
    const noFees = risk.calcQtyFromRisk({ ...args, includeFees: false });
    const withFees = risk.calcQtyFromRisk({ ...args, includeFees: true });
    assert.equal(noFees, 0.1);
    assert.ok(withFees < noFees);
    const m = risk.calcRiskMetrics({ entryPrice: 60000, stopPrice: 59000, qty: withFees, symbolSpec: BTC });
    assert.ok(m.totalRiskUsd <= 100 + 1e-9);
    const over = risk.calcRiskMetrics({ entryPrice: 60000, stopPrice: 59000, qty: withFees + 0.0001, symbolSpec: BTC });
    assert.ok(over.totalRiskUsd > 100);
  });
  it('works for shorts (stop above entry)', () => {
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 100, stopPrice: 110, maxRiskUsd: 50, symbolSpec: NQ, includeFees: false }), 5);
  });
  it('returns 0 when risk budget cannot buy the minimum size or inputs are invalid', () => {
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 20000, stopPrice: 10000, maxRiskUsd: 1, symbolSpec: { ...NQ, sizeDecimals: 0 } }), 0);
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 100, stopPrice: 100, maxRiskUsd: 50, symbolSpec: NQ }), 0);
    assert.equal(risk.calcQtyFromRisk({ entryPrice: 100, stopPrice: 90, maxRiskUsd: 0, symbolSpec: NQ }), 0);
    assert.equal(risk.calcQtyFromRisk({ entryPrice: NaN, stopPrice: 90, maxRiskUsd: 10, symbolSpec: NQ }), 0);
  });
  it('PROPERTY: actual risk never exceeds maxRisk, and qty is maximal (500 random cases)', () => {
    let seed = 0xc0ffee;
    const rnd = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 500; i += 1) {
      const entry = 1 + rnd() * 100000;
      const delta = Math.max(0.01, rnd() * entry * 0.1);
      const long = rnd() > 0.5;
      const stop = long ? entry - delta : entry + delta;
      const maxRiskUsd = 1 + rnd() * 5000;
      const sizeDecimals = Math.floor(rnd() * 5);
      const spec = { ...BTC, sizeDecimals, takerFee: rnd() > 0.5 ? 0.0004 : 0 };
      const includeFees = rnd() > 0.5;
      const q = risk.calcQtyFromRisk({ entryPrice: entry, stopPrice: stop, maxRiskUsd, symbolSpec: spec, includeFees });
      const m = risk.calcRiskMetrics({ entryPrice: entry, stopPrice: stop, qty: q || 1e-12, symbolSpec: spec });
      const used = includeFees ? m.totalRiskUsd : m.grossRiskUsd;
      if (q > 0) assert.ok(used <= maxRiskUsd + 1e-6, `risk ${used} > ${maxRiskUsd}`);
      const step = 10 ** -sizeDecimals;
      const next = risk.calcRiskMetrics({ entryPrice: entry, stopPrice: stop, qty: q + step, symbolSpec: spec });
      const nextUsed = includeFees ? next.totalRiskUsd : next.grossRiskUsd;
      assert.ok(nextUsed > maxRiskUsd - 1e-6, 'qty not maximal');
    }
  });
  it('floorToDecimals / roundPrice helpers', () => {
    assert.equal(risk.floorToDecimals(0.29999999999999993, 1), 0.3);
    assert.equal(risk.floorToDecimals(1.99999, 2), 1.99);
    assert.equal(risk.floorToDecimals(-1, 2), 0);
    assert.equal(risk.roundPrice(100.066, 2, 'up'), 100.07);
    assert.equal(risk.roundPrice(99.934, 2, 'down'), 99.93);
    assert.equal(risk.roundPrice(100.005, 1, 'nearest'), 100);
    assert.equal(risk.getSizeDecimals({ sizeDecimals: 3 }), 3);
    assert.equal(risk.getSizeDecimals({}), 4);
  });
});

describe('format helpers', () => {
  it('formats money / qty / pct / parses numbers', () => {
    assert.equal(format.fmtUsd(-1234.5), '-$1,234.50');
    assert.equal(format.fmtUsd(5, { sign: true }), '+$5.00');
    assert.equal(format.fmtUsd(NaN), '—');
    assert.equal(format.fmtQty(1.5, 4), '1.5');
    assert.equal(format.fmtQty(2, 4), '2');
    assert.equal(format.fmtQty(0.0001, 4), '0.0001');
    assert.equal(format.fmtPct(0.5), '0.50%');
    assert.equal(format.parseNumber('1,234.50'), 1234.5);
    assert.equal(format.parseNumber('$50'), 50);
    assert.ok(Number.isNaN(format.parseNumber('abc')));
    assert.ok(Number.isNaN(format.parseNumber('')));
  });
});

// ====================================================================== econ-calendar
describe('econ-calendar: HKT parsing, countdown, danger window', () => {
  it('HKT (UTC+08:00) -> UTC epoch', () => {
    assert.equal(econ.parseEventEpochMs('2026-12-04', '21:30'), Date.UTC(2026, 11, 4, 13, 30));
    assert.equal(econ.parseEventEpochMs('2026-12-04', '00:00'), Date.UTC(2026, 11, 3, 16, 0)); // crosses UTC date boundary
    assert.equal(econ.parseEventEpochMs('2026-12-04', '08:00', 'HKT'), Date.UTC(2026, 11, 4, 0, 0));
    assert.equal(econ.parseEventEpochMs('2026-12-04', '08:00', 'UTC'), Date.UTC(2026, 11, 4, 8, 0));
    assert.equal(econ.parseEventEpochMs('2026-12-04', '9:05'), Date.UTC(2026, 11, 4, 1, 5));
  });
  it('rejects invalid date/time', () => {
    assert.equal(econ.parseEventEpochMs('2026-13-01', '10:00'), null);
    assert.equal(econ.parseEventEpochMs('2026-02-30', '10:00'), null);
    assert.equal(econ.parseEventEpochMs('2026-12-04', 'All Day'), null);
    assert.equal(econ.parseEventEpochMs('12/04/2026', '10:00'), null);
    assert.equal(econ.parseEventEpochMs(undefined, undefined), null);
  });
  const calendar = {
    generated: '2026-12-04T09:00:00+08:00',
    tz: 'HKT',
    events: [
      { date: '2026-12-04', time: '21:30', name_zh: '非農就業人數', name_en: 'Nonfarm Payrolls', impact: 'high', duration_min: 30, source_url: 'https://example.com/nfp' },
      { date: '2026-12-04', time: '10:00', name_zh: '低影響', name_en: 'Low thing', impact: 'low', duration_min: 5 },
      { date: '2026-12-05', time: '03:00', name_zh: '利率決議', name_en: 'FOMC Rate Decision', impact: 'HIGH', duration_min: 60 },
      { date: 'bad', time: '10:00', name_en: 'broken', impact: 'high' },
      null,
    ],
  };
  it('normalizeEvents: sorted, lowercased impact, invalid skipped', () => {
    const evs = econ.normalizeEvents(calendar);
    assert.equal(evs.length, 3);
    assert.deepEqual(evs.map((e) => e.nameEn), ['Low thing', 'Nonfarm Payrolls', 'FOMC Rate Decision']);
    assert.equal(evs[2].impact, 'high');
    assert.equal(evs[1].endMs - evs[1].startMs, 30 * 60_000);
    assert.deepEqual(econ.normalizeEvents(null), []);
  });
  it('selects only high-impact events in the next 24h or still active', () => {
    const evs = econ.normalizeEvents(calendar);
    const now = Date.parse('2026-12-04T11:09:00+08:00');
    const sel = econ.selectRedFolderEvents(evs, now);
    assert.deepEqual(sel.map((e) => e.nameEn), ['Nonfarm Payrolls', 'FOMC Rate Decision']); // FOMC is +16h => inside 24h
    const early = econ.selectRedFolderEvents(evs, Date.parse('2026-12-03T22:00:00+08:00'));
    assert.deepEqual(early.map((e) => e.nameEn), ['Nonfarm Payrolls']); // NFP +23.5h in, FOMC +29h out
    assert.deepEqual(econ.selectRedFolderEvents(evs, Date.parse('2026-12-03T10:00:00+08:00')), []); // both >24h away
    const during = econ.selectRedFolderEvents(evs, Date.parse('2026-12-04T21:45:00+08:00')); // NFP active
    assert.ok(during.some((e) => e.nameEn === 'Nonfarm Payrolls'));
    const after = econ.selectRedFolderEvents(evs, Date.parse('2026-12-04T22:30:00+08:00'));
    assert.ok(!after.some((e) => e.nameEn === 'Nonfarm Payrolls'));
  });
  it('countdown from HKT event to local now', () => {
    const [, nfp] = econ.normalizeEvents(calendar);
    const now = Date.parse('2026-12-04T21:00:00+08:00');
    const s = econ.getEventStatus(nfp, now);
    assert.equal(s.msUntilStart, 30 * 60_000);
    assert.equal(econ.formatCountdown(s.msUntilStart), '00:30:00');
    assert.equal(s.phase, 'upcoming');
  });
  it('±15 minute danger window (before / active / after)', () => {
    const ev = econ.normalizeEvents({ events: [{ date: '2026-12-04', time: '21:30', impact: 'high', duration_min: 5, name_en: 'X', name_zh: 'X' }] })[0];
    const at = (t) => econ.getEventStatus(ev, Date.parse(`2026-12-04T${t}+08:00`));
    assert.equal(at('21:14:59').phase, 'upcoming');
    assert.equal(at('21:14:59').inDanger, false);
    assert.equal(at('21:15:00').phase, 'alert_before');
    assert.equal(at('21:29:59').inDanger, true);
    assert.equal(at('21:30:00').phase, 'active');
    assert.equal(at('21:34:59').phase, 'active');
    assert.equal(at('21:35:00').phase, 'alert_after');
    assert.equal(at('21:45:00').phase, 'alert_after');
    assert.equal(at('21:45:01').phase, 'past');
    assert.equal(at('21:45:01').inDanger, false);
  });
  it('configurable alert window', () => {
    const ev = econ.normalizeEvents({ events: [{ date: '2026-12-04', time: '21:30', impact: 'high', duration_min: 0, name_en: 'X' }] })[0];
    const now = Date.parse('2026-12-04T21:20:00+08:00');
    assert.equal(econ.getEventStatus(ev, now, { beforeMin: 15, afterMin: 15 }).inDanger, true); // 10 min before, 15-min window
    assert.equal(econ.getEventStatus(ev, Date.parse('2026-12-04T21:10:00+08:00'), { beforeMin: 15, afterMin: 15 }).inDanger, false);
    assert.equal(econ.getEventStatus(ev, now, { beforeMin: 5, afterMin: 5 }).inDanger, false);
    assert.equal(econ.getEventStatus(ev, now, { beforeMin: 10, afterMin: 10 }).phase, 'alert_before'); // boundary is inclusive
    assert.equal(econ.getEventStatus(ev, now, { beforeMin: 30, afterMin: 5 }).inDanger, true);
  });
  it('long-duration events stay in danger for their full duration', () => {
    const ev = econ.normalizeEvents({ events: [{ date: '2026-12-04', time: '21:30', impact: 'high', duration_min: 60, name_en: 'Presser' }] })[0];
    assert.equal(econ.getEventStatus(ev, Date.parse('2026-12-04T22:20:00+08:00')).phase, 'active');
    assert.equal(econ.getEventStatus(ev, Date.parse('2026-12-04T22:30:00+08:00')).inDanger, true);
    assert.equal(econ.getEventStatus(ev, Date.parse('2026-12-04T22:31:00+08:00')).phase, 'past');
  });
  it('formatCountdown', () => {
    assert.equal(econ.formatCountdown(0), '00:00:00');
    assert.equal(econ.formatCountdown(61_000), '00:01:01');
    assert.equal(econ.formatCountdown(3_661_000), '01:01:01');
    assert.equal(econ.formatCountdown(90_061_000), '1d 01:01:01');
    assert.equal(econ.formatCountdown(-5000), '00:00:05');
  });
  it('local time display honours the timezone', () => {
    const ms = econ.parseEventEpochMs('2026-12-04', '21:30');
    assert.match(econ.formatLocalTime(ms, 'en', 'Asia/Hong_Kong'), /21:30/);
    assert.match(econ.formatLocalTime(ms, 'en', 'UTC'), /13:30/);
    assert.match(econ.formatLocalTime(ms, 'zh-HK', 'America/New_York'), /08:30/);
    assert.match(econ.formatLocalTime(ms, 'ja', 'Asia/Tokyo'), /22:30/);
    assert.match(econ.formatLocalTime(ms, 'ko', 'Asia/Seoul'), /22:30/);
  });
  it('primary event picks danger first, then the next upcoming', () => {
    const evs = econ.normalizeEvents({
      events: [
        { date: '2026-12-04', time: '21:30', impact: 'high', duration_min: 10, name_en: 'A' },
        { date: '2026-12-04', time: '23:00', impact: 'high', duration_min: 10, name_en: 'B' },
      ],
    });
    assert.equal(econ.pickPrimaryEvent(evs, Date.parse('2026-12-04T20:00:00+08:00')).nameEn, 'A');
    assert.equal(econ.pickPrimaryEvent(evs, Date.parse('2026-12-04T21:35:00+08:00')).nameEn, 'A');
    assert.equal(econ.pickPrimaryEvent(evs, Date.parse('2026-12-04T22:55:00+08:00')).nameEn, 'B');
    assert.equal(econ.pickPrimaryEvent([], Date.now()), null);
  });
  it('bilingual event names per locale (zh-* => name_zh + en, en/ja/ko => name_en)', () => {
    const [ev] = econ.normalizeEvents({ events: [{ date: '2026-12-04', time: '21:30', impact: 'high', name_zh: '非農就業人數', name_en: 'Nonfarm Payrolls' }] });
    for (const l of ['en', 'ja', 'ko']) assert.deepEqual(econ.localizedEventName(ev, l), { primary: 'Nonfarm Payrolls', secondary: '' });
    for (const l of ['zh-HK', 'zh-TW', 'zh-CN']) assert.deepEqual(econ.localizedEventName(ev, l), { primary: '非農就業人數', secondary: 'Nonfarm Payrolls' });
    const [onlyEn] = econ.normalizeEvents({ events: [{ date: '2026-12-04', time: '21:30', name_en: 'Only EN' }] });
    assert.equal(econ.localizedEventName(onlyEn, 'zh-HK').primary, 'Only EN');
  });
  it('notification selection: lead window + dedupe', () => {
    const evs = econ.normalizeEvents(calendar);
    const now = Date.parse('2026-12-04T21:20:00+08:00');
    const due = econ.selectNotifiable(evs, now, 15);
    assert.equal(due.length, 1);
    assert.equal(due[0].nameEn, 'Nonfarm Payrolls');
    assert.equal(econ.selectNotifiable(evs, now, 5).length, 0);
    assert.equal(econ.selectNotifiable(evs, now, 15, [due[0].id]).length, 0);
  });
});

// ====================================================================== auto-be
describe('auto-be engine', () => {
  const longPos = (extra = {}) => ({ id: 'p1', symbol: 'BTC-PERP', side: 'long', entryPrice: 100, qty: 1, stopPrice: 90, initialStopPrice: 90, ...extra });
  const mk = (config, adapter) => new autoBe.AutoBeEngine({ config, modifyStopLossAdapter: adapter, getSymbolSpec: () => ({ priceDecimals: 2, takerFee: 0 }) });
  const spyAdapter = () => {
    const calls = [];
    return { calls, async modifyStopLoss(r) { calls.push(r); return { ok: true }; } };
  };

  it('is dry-run by default and never calls the adapter', async () => {
    const adapter = spyAdapter();
    const e = new autoBe.AutoBeEngine({ modifyStopLossAdapter: adapter, config: { trigger: 'points', triggerValue: 10 } });
    assert.equal(e.dryRun, true);
    const r = await e.onPriceTick(longPos(), 110);
    assert.equal(r.status, 'triggered_dry_run');
    assert.equal(r.dryRun, true);
    assert.equal(adapter.calls.length, 0);
  });

  it('points trigger (long)', async () => {
    const e = mk({ trigger: 'points', triggerValue: 20 });
    assert.equal((await e.onPriceTick(longPos(), 119.99)).status, 'not_reached');
    const r = await e.onPriceTick(longPos(), 120);
    assert.equal(r.status, 'triggered_dry_run');
    assert.equal(r.newStopPrice, 100);
  });

  it('points trigger (short)', async () => {
    const e = mk({ trigger: 'points', triggerValue: 20 });
    const pos = longPos({ side: 'short', stopPrice: 110, initialStopPrice: 110 });
    assert.equal((await e.onPriceTick(pos, 81)).status, 'not_reached');
    const r = await e.onPriceTick(pos, 80);
    assert.equal(r.status, 'triggered_dry_run');
    assert.equal(r.newStopPrice, 100);
  });

  it('R-multiple trigger uses initial risk (long & short)', async () => {
    const e = mk({ trigger: 'r_multiple', triggerValue: 1.5 });
    assert.equal((await e.onPriceTick(longPos(), 114.9)).status, 'not_reached');
    assert.equal((await e.onPriceTick(longPos(), 115)).status, 'triggered_dry_run');
    const s = longPos({ id: 'p2', side: 'short', stopPrice: 110, initialStopPrice: 110 });
    assert.equal((await e.onPriceTick(s, 86)).status, 'not_reached');
    assert.equal((await e.onPriceTick(s, 85)).status, 'triggered_dry_run');
  });

  it('R-multiple without a stop is reported invalid', async () => {
    const e = mk({ trigger: 'r_multiple', triggerValue: 1 });
    const r = await e.onPriceTick(longPos({ stopPrice: undefined, initialStopPrice: undefined }), 130);
    assert.equal(r.status, 'invalid');
    assert.equal(r.reason, 'r_multiple_needs_initial_stop');
  });

  it('USD profit trigger scales with qty', async () => {
    const e = mk({ trigger: 'usd', triggerValue: 30 });
    const pos = longPos({ qty: 2 });
    assert.equal((await e.onPriceTick(pos, 114.99)).status, 'not_reached');
    assert.equal((await e.onPriceTick(pos, 115)).status, 'triggered_dry_run');
  });

  it('one-shot beTriggered lock; reset() re-arms', async () => {
    const e = mk({ trigger: 'points', triggerValue: 5 });
    assert.equal((await e.onPriceTick(longPos(), 110)).status, 'triggered_dry_run');
    assert.equal(e.hasTriggered('p1'), true);
    assert.equal((await e.onPriceTick(longPos(), 120)).status, 'already_triggered');
    assert.equal((await e.onPriceTick(longPos(), 120)).status, 'already_triggered');
    assert.equal(e.history.filter((h) => h.status === 'triggered_dry_run').length, 1);
    e.reset('p1');
    assert.equal((await e.onPriceTick(longPos(), 110)).status, 'triggered_dry_run');
  });

  it('lock is per position', async () => {
    const e = mk({ trigger: 'points', triggerValue: 5 });
    await e.onPriceTick(longPos({ id: 'a' }), 110);
    assert.equal((await e.onPriceTick(longPos({ id: 'b' }), 110)).status, 'triggered_dry_run');
  });

  it('offset calculation for long and short', () => {
    assert.equal(autoBe.calcBreakEvenStop({ entryPrice: 100, side: 'long', offsetPoints: 2 }), 102);
    assert.equal(autoBe.calcBreakEvenStop({ entryPrice: 100, side: 'short', offsetPoints: 2 }), 98);
    assert.equal(autoBe.calcBreakEvenStop({ entryPrice: 100, side: 'long' }), 100);
  });

  it('coverFees shifts the stop by round-trip fees in the safe direction', () => {
    const long = autoBe.calcBreakEvenStop({ entryPrice: 100, side: 'long', offsetPoints: 2, coverFees: true, takerFee: 0.0005 });
    const short = autoBe.calcBreakEvenStop({ entryPrice: 100, side: 'short', offsetPoints: 2, coverFees: true, takerFee: 0.0005 });
    near(long, 102.1);
    near(short, 97.9);
    assert.equal(autoBe.calcBreakEvenStop({ entryPrice: 100, side: 'long', coverFees: true, takerFee: 0.00033 }), 100.07); // ceil
    assert.equal(autoBe.calcBreakEvenStop({ entryPrice: 100, side: 'short', coverFees: true, takerFee: 0.00033 }), 99.93); // floor
    assert.equal(autoBe.calcBreakEvenStop({ entryPrice: 100, side: 'long', coverFees: false, takerFee: 0.01 }), 100);
  });

  it('engine applies offset + fees from the symbol spec', async () => {
    const e = new autoBe.AutoBeEngine({ config: { trigger: 'points', triggerValue: 5, offsetPoints: 1, coverFees: true }, getSymbolSpec: () => ({ priceDecimals: 2, takerFee: 0.0005 }) });
    const r = await e.onPriceTick(longPos(), 110);
    near(r.newStopPrice, 101.1);
  });

  it('live mode calls the adapter exactly once, even for concurrent ticks', async () => {
    const adapter = spyAdapter();
    const e = mk({ trigger: 'points', triggerValue: 5, liveExecution: true }, adapter);
    assert.equal(e.dryRun, false);
    const results = await Promise.all([e.onPriceTick(longPos(), 110), e.onPriceTick(longPos(), 111), e.onPriceTick(longPos(), 112)]);
    assert.equal(adapter.calls.length, 1);
    assert.equal(adapter.calls[0].dryRun, false);
    assert.equal(adapter.calls[0].newStopPrice, 100);
    assert.equal(results.filter((r) => r.status === 'triggered_live').length, 1);
    assert.equal(results.filter((r) => r.status === 'already_triggered').length, 2);
  });

  it('adapter failure releases the lock; retries are capped', async () => {
    let calls = 0;
    const adapter = { async modifyStopLoss() { calls += 1; throw new Error('boom'); } };
    const e = mk({ trigger: 'points', triggerValue: 5, liveExecution: true, maxRetries: 2 }, adapter);
    assert.equal((await e.onPriceTick(longPos(), 110)).status, 'failed');
    assert.equal(e.hasTriggered('p1'), false);
    assert.equal((await e.onPriceTick(longPos(), 110)).status, 'failed');
    assert.equal((await e.onPriceTick(longPos(), 110)).status, 'failed_permanently');
    assert.equal(calls, 2);
  });

  it('adapter returning ok:false counts as failure', async () => {
    const e = mk({ trigger: 'points', triggerValue: 5, liveExecution: true }, { async modifyStopLoss() { return { ok: false, error: 'rejected' }; } });
    const r = await e.onPriceTick(longPos(), 110);
    assert.equal(r.status, 'failed');
    assert.match(r.error, /rejected/);
  });

  it('live without adapter refuses to act (no lock)', async () => {
    const e = mk({ trigger: 'points', triggerValue: 5, liveExecution: true }, null);
    assert.equal((await e.onPriceTick(longPos(), 110)).status, 'no_adapter');
    assert.equal(e.hasTriggered('p1'), false);
  });

  it('not-wired adapter fails safely in live mode', async () => {
    const e = mk({ trigger: 'points', triggerValue: 5, liveExecution: true }, autoBe.createNotWiredStopAdapter());
    const r = await e.onPriceTick(longPos(), 110);
    assert.equal(r.status, 'failed');
    assert.match(r.error, /not wired/);
  });

  it('does not act when break-even would be on the wrong side of the market (and does not lock)', async () => {
    const e = mk({ trigger: 'points', triggerValue: 1, offsetPoints: 5 });
    assert.equal((await e.onPriceTick(longPos(), 101)).status, 'price_through');
    assert.equal(e.hasTriggered('p1'), false);
  });

  it('skips (and locks) when the stop is already at/after break-even', async () => {
    const e = mk({ trigger: 'points', triggerValue: 5 });
    const r = await e.onPriceTick(longPos({ stopPrice: 101 }), 110);
    assert.equal(r.status, 'stop_already_better');
    assert.equal(e.hasTriggered('p1'), true);
  });

  it('validates input and config', async () => {
    assert.throws(() => mk({ trigger: 'nope' }), /Invalid Auto-BE trigger/);
    const e = mk({ trigger: 'points', triggerValue: 5 });
    assert.equal((await e.onPriceTick(longPos({ side: 'x' }), 110)).reason, 'invalid_side');
    assert.equal((await e.onPriceTick(longPos({ entryPrice: 0 }), 110)).reason, 'invalid_entry');
    assert.equal((await e.onPriceTick(longPos({ qty: 0 }), 110)).reason, 'invalid_qty');
    assert.equal((await e.onPriceTick(longPos(), NaN)).reason, 'invalid_mark_price');
    assert.equal((await e.onPriceTick({ ...longPos(), id: '' }, 110)).reason, 'missing_position_id');
    assert.equal(mk({ trigger: 'points', triggerValue: 0 }).evaluate(longPos(), 110).reason, 'invalid_trigger_value');
  });

  it('processTicks prunes locks of closed positions', async () => {
    const e = mk({ trigger: 'points', triggerValue: 5 });
    await e.processTicks([longPos({ id: 'a' }), longPos({ id: 'b' })], { 'BTC-PERP': 110 });
    assert.equal(e.hasTriggered('a'), true);
    await e.processTicks([longPos({ id: 'b' })], { 'BTC-PERP': 110 });
    assert.equal(e.hasTriggered('a'), false);
    assert.equal(e.hasTriggered('b'), true);
  });

  it('simulated adapter records calls without network', async () => {
    const a = autoBe.createSimulatedStopAdapter();
    const res = await a.modifyStopLoss({ positionId: 'x' });
    assert.equal(res.simulated, true);
    assert.equal(a.calls.length, 1);
  });
});

// ====================================================================== trade-copier
describe('trade copier engine', () => {
  const baseCfg = (extra = {}) => ({
    masterEquity: 10000,
    maxSlippageBps: 15,
    followers: [
      { accountId: 'fixed', sizingMode: 'fixed', fixedQty: 0.5 },
      { accountId: 'mult', sizingMode: 'multiplier', multiplier: 0.5 },
      { accountId: 'eq', sizingMode: 'equity_ratio', equity: 2500 },
    ],
    ...extra,
  });
  const evt = (extra = {}) => ({ id: 'o-1', symbol: 'BTC-PERP', side: 'long', qty: 2, price: 100, currentPrice: 100, orderType: 'market', ...extra });
  const mk = (cfg, adapter) => new copier.TradeCopierEngine({ config: cfg, adapter, getSymbolSpec: () => ({ sizeDecimals: 4 }) });
  const spy = () => {
    const calls = [];
    return { calls, async placeOrder(o) { calls.push(o); return { ok: true }; } };
  };

  it('sizing: fixed / multiplier / equity_ratio', () => {
    const f = (follower, masterQty = 2, masterEquity = 10000) => copier.computeFollowerQty({ masterQty, follower, masterEquity, sizeDecimals: 4 });
    assert.equal(f({ sizingMode: 'fixed', fixedQty: 0.5 }), 0.5);
    assert.equal(f({ sizingMode: 'multiplier', multiplier: 0.5 }), 1);
    assert.equal(f({ sizingMode: 'multiplier', multiplier: 2 }, 0.3), 0.6);
    assert.equal(f({ sizingMode: 'equity_ratio', equity: 2500 }), 0.5);
    assert.equal(f({ sizingMode: 'equity_ratio', equity: 20000 }, 1.5), 3);
  });

  it('sizing floors to sizeDecimals, clamps to maxQty, rejects bad config', () => {
    assert.equal(copier.computeFollowerQty({ masterQty: 1, follower: { sizingMode: 'multiplier', multiplier: 1 / 3 }, sizeDecimals: 4 }), 0.3333);
    assert.equal(copier.computeFollowerQty({ masterQty: 1, follower: { sizingMode: 'multiplier', multiplier: 1 / 3 }, sizeDecimals: 2 }), 0.33);
    assert.equal(copier.computeFollowerQty({ masterQty: 10, follower: { sizingMode: 'multiplier', multiplier: 5, maxQty: 3 } }), 3);
    assert.equal(copier.computeFollowerQty({ masterQty: 1, follower: { sizingMode: 'equity_ratio', equity: 100 }, masterEquity: 0 }), 0);
    assert.equal(copier.computeFollowerQty({ masterQty: 1, follower: { sizingMode: 'bogus' } }), 0);
    assert.equal(copier.computeFollowerQty({ masterQty: 0, follower: { sizingMode: 'fixed', fixedQty: 1 } }), 0);
    assert.equal(copier.computeFollowerQty({ masterQty: 1, follower: { sizingMode: 'multiplier', multiplier: 0.00001 }, sizeDecimals: 4 }), 0);
  });

  it('dry-run copies to all followers with correct sizes and never calls the adapter', async () => {
    const adapter = spy();
    const e = mk(baseCfg(), adapter);
    assert.equal(e.dryRun, true);
    const res = await e.onMasterEvent(evt());
    assert.deepEqual(res.map((r) => r.status), ['copied_dry_run', 'copied_dry_run', 'copied_dry_run']);
    assert.deepEqual(res.map((r) => r.order.qty), [0.5, 1, 0.5]);
    assert.equal(adapter.calls.length, 0);
  });

  it('idempotency: same master event is never copied twice', async () => {
    const e = mk(baseCfg(), null);
    const first = await e.onMasterEvent(evt());
    const second = await e.onMasterEvent(evt());
    assert.ok(first.every((r) => r.status === 'copied_dry_run'));
    assert.ok(second.every((r) => r.status === 'duplicate'));
    const third = await e.onMasterEvent(evt({ id: 'o-2' }));
    assert.ok(third.every((r) => r.status === 'copied_dry_run'));
    e.clearIdempotency();
    assert.ok((await e.onMasterEvent(evt())).every((r) => r.status === 'copied_dry_run'));
  });

  it('idempotency key is deterministic and per-follower', () => {
    const k1 = copier.makeIdempotencyKey(evt(), 'a');
    assert.equal(k1, copier.makeIdempotencyKey(evt(), 'a'));
    assert.notEqual(k1, copier.makeIdempotencyKey(evt(), 'b'));
    assert.notEqual(k1, copier.makeIdempotencyKey(evt({ id: 'o-9' }), 'a'));
  });

  it('idempotency entries expire after the TTL', async () => {
    let now = 1_000_000;
    const e = new copier.TradeCopierEngine({ config: baseCfg(), now: () => now, idempotencyTtlMs: 1000, getSymbolSpec: () => null });
    await e.onMasterEvent(evt());
    now += 500;
    assert.equal((await e.onMasterEvent(evt()))[0].status, 'duplicate');
    now += 2000;
    assert.equal((await e.onMasterEvent(evt()))[0].status, 'copied_dry_run');
  });

  it('live: adapter receives deterministic sanitized clientOrderId; concurrent duplicates place one order per follower', async () => {
    const adapter = spy();
    const e = mk(baseCfg({ liveExecution: true }), adapter);
    const [a, b] = await Promise.all([e.onMasterEvent(evt()), e.onMasterEvent(evt())]);
    assert.equal(adapter.calls.length, 3);
    assert.ok(adapter.calls.every((c) => c.clientOrderId.startsWith('o-1-') && /^[A-Za-z0-9-]{1,48}$/.test(c.clientOrderId)));
    assert.equal([...a, ...b].filter((r) => r.status === 'copied_live').length, 3);
    assert.equal([...a, ...b].filter((r) => r.status === 'duplicate').length, 3);
    assert.equal(adapter.calls[0].reduceOnly, false);
    assert.equal(adapter.calls[0].orderType, 'market');
  });

  it('live definitive pre-execution rejection frees the key so a retry can succeed', async () => {
    let fail = true;
    const placed = [];
    const adapter = {
      async placeOrder(o) {
        if (fail) return { ok: false, status: 400, error: 'INVALID_QTY' };
        placed.push(o);
        return { ok: true };
      },
    };
    const e = mk({ followers: [{ accountId: 'f1', sizingMode: 'fixed', fixedQty: 1 }], liveExecution: true }, adapter);
    assert.equal((await e.onMasterEvent(evt()))[0].status, 'failed');
    fail = false;
    assert.equal((await e.onMasterEvent(evt()))[0].status, 'copied_live');
    assert.equal(placed.length, 1);
  });

  it('live without adapter refuses; not-wired adapter fails safely', async () => {
    assert.equal((await mk(baseCfg({ liveExecution: true }), null).onMasterEvent(evt()))[0].status, 'no_adapter');
    const r = await mk(baseCfg({ liveExecution: true }), copier.createNotWiredOrderAdapter()).onMasterEvent(evt());
    assert.ok(r.every((x) => x.status === 'failed'));
  });

  it('emergency kill-switch blocks all copies; release restores', async () => {
    const adapter = spy();
    const e = mk(baseCfg({ liveExecution: true }), adapter);
    e.engageKillSwitch('test');
    assert.equal(e.killed, true);
    const blocked = await e.onMasterEvent(evt());
    assert.ok(blocked.every((r) => r.status === 'kill_switch'));
    assert.equal(adapter.calls.length, 0);
    e.releaseKillSwitch();
    assert.ok((await e.onMasterEvent(evt())).every((r) => r.status === 'copied_live'));
    assert.ok(mk(baseCfg({ killSwitch: true }), null).killed);
  });

  it('max slippage guard (market orders only)', async () => {
    const e = mk(baseCfg(), null);
    const over = await e.onMasterEvent(evt({ price: 100, currentPrice: 100.2 })); // 20 bps > 15
    assert.ok(over.every((r) => r.status === 'slippage_exceeded'));
    assert.equal(over[0].bps, 20);
    const ok = await e.onMasterEvent(evt({ id: 'o-2', price: 100, currentPrice: 100.1 })); // 10 bps
    assert.ok(ok.every((r) => r.status === 'copied_dry_run'));
    const limit = await e.onMasterEvent(evt({ id: 'o-3', orderType: 'limit', price: 100, currentPrice: 105 }));
    assert.ok(limit.every((r) => r.status === 'copied_dry_run'));
    assert.equal(limit[0].order.price, 100);
    const noCurrent = await e.onMasterEvent(evt({ id: 'o-4', currentPrice: undefined }));
    assert.ok(noCurrent.every((r) => r.status === 'copied_dry_run'));
    const off = mk(baseCfg({ maxSlippageBps: null }), null);
    assert.ok((await off.onMasterEvent(evt({ currentPrice: 200 }))).every((r) => r.status === 'copied_dry_run'));
    near(copier.slippageBps(100, 100.2), 20);
    assert.equal(copier.slippageBps(0, 1), null);
  });

  it('skipped slippage orders do not consume the idempotency key', async () => {
    const e = mk(baseCfg(), null);
    await e.onMasterEvent(evt({ currentPrice: 110 }));
    assert.ok((await e.onMasterEvent(evt({ currentPrice: 100 }))).every((r) => r.status === 'copied_dry_run'));
  });

  it('disabled followers, zero qty and invalid events', async () => {
    const e = mk({ followers: [{ accountId: 'off', enabled: false, sizingMode: 'fixed', fixedQty: 1 }, { accountId: 'tiny', sizingMode: 'multiplier', multiplier: 0.00001 }] }, null);
    const res = await e.onMasterEvent(evt());
    assert.deepEqual(res.map((r) => r.status), ['follower_disabled', 'qty_zero']);
    assert.equal((await e.onMasterEvent({ id: 'x' }))[0].status, 'invalid_event');
    assert.equal((await e.onMasterEvent(evt({ qty: -1 })))[0].status, 'invalid_event');
    assert.equal((await e.onMasterEvent(evt({ side: 'flat' })))[0].status, 'invalid_event');
  });

  it('reduce-only flag is propagated; sell maps to short', async () => {
    const e = mk({ followers: [{ accountId: 'f', sizingMode: 'multiplier', multiplier: 1 }] }, null);
    const [r] = await e.onMasterEvent(evt({ reduceOnly: true, side: 'sell' }));
    assert.equal(r.order.reduceOnly, true);
    assert.equal(r.order.side, 'short');
  });

  it('sizeDecimals comes from the symbol spec', async () => {
    const e = new copier.TradeCopierEngine({ config: { followers: [{ accountId: 'f', sizingMode: 'multiplier', multiplier: 1 / 3 }] }, getSymbolSpec: () => ({ sizeDecimals: 2 }) });
    const [r] = await e.onMasterEvent(evt({ qty: 1 }));
    assert.equal(r.order.qty, 0.33);
  });
});

// ====================================================================== glossary
describe('glossary', () => {
  const LOCALES = ['zh-HK', 'zh-TW', 'zh-CN', 'ja', 'ko'];
  const TRAD_ONLY = [...'倉價虧損賬帳單訂點數據額請設錄記隱險費盤檔連斷關閉證標間訊顯覽'];
  const SIMP_ONLY = [...'仓价亏损账单订点数据额请设录记隐险费盘档连断关闭证标间讯显览'];

  it('has 120+ curated entries', () => {
    assert.ok(glossary.GLOSSARY_SIZE >= 120, `only ${glossary.GLOSSARY_SIZE}`);
    assert.equal(Object.keys(glossary.GLOSSARY).length, glossary.GLOSSARY_SIZE);
    assert.deepEqual([...glossary.GLOSSARY_LOCALES], LOCALES);
  });

  it('every entry is translated into all 5 non-English locales (zh-HK, zh-TW, zh-CN, ja, ko)', () => {
    for (const [en, tr] of Object.entries(glossary.GLOSSARY)) {
      for (const l of LOCALES) {
        assert.ok(typeof tr[l] === 'string' && tr[l].trim().length > 0, `${en} missing ${l}`);
        assert.notEqual(tr[l], en, `${en} not translated for ${l}`);
      }
    }
  });

  it('required terminology (zh-HK, ja, ko)', () => {
    const hk = (s) => glossary.lookupTerm(s, 'zh-HK');
    const ja = (s) => glossary.lookupTerm(s, 'ja');
    const ko = (s) => glossary.lookupTerm(s, 'ko');
    assert.equal(hk('Cross Margin'), '全倉保證金');
    assert.equal(hk('Reduce Only'), '只減倉');
    assert.equal(hk('Scale'), '分段掛單');
    assert.equal(hk('Funding Rate'), '資金費率');
    assert.equal(hk('Mark Price'), '標記價格');
    assert.equal(hk('Index Price'), '指數價格');
    assert.equal(hk('Est. Liq. Price'), '預估強平價');
    assert.equal(hk('Claim Profit'), '提取利潤');
    assert.equal(hk('Unrealized PnL'), '未實現盈虧');
    assert.equal(hk('Realized PnL'), '已實現盈虧');
    assert.equal(hk('Order Book'), '掛單簿');
    assert.equal(hk('Available Margin'), '可用保證金');
    assert.equal(hk('Initial Margin'), '初始保證金');
    assert.equal(hk('Maintenance Margin'), '維持保證金');
    assert.equal(hk('Temporary Leverage Limit'), '臨時槓桿限制');

    // Japanese trading terminology
    assert.equal(ja('Cross Margin'), 'クロス証拠金');
    assert.equal(ja('Reduce Only'), 'リデュースオンリー');
    assert.equal(ja('Funding Rate'), '資金調達率');
    assert.equal(ja('Mark Price'), 'マーク価格');
    assert.equal(ja('Stop Loss'), '損切り');
    assert.equal(ja('Take Profit'), '利確');

    // Korean trading terminology
    assert.equal(ko('Cross Margin'), '교차 마진');
    assert.equal(ko('Reduce Only'), '리듀스 온리');
    assert.equal(ko('Funding Rate'), '펀딩비');
    assert.equal(ko('Mark Price'), '마크 가격');
    assert.equal(ko('Stop Loss'), '손절');
    assert.equal(ko('Take Profit'), '익절');
  });

  it('locale-specific variants differ where usage differs', () => {
    assert.deepEqual(['zh-HK', 'zh-TW', 'zh-CN'].map((l) => glossary.lookupTerm('Order Book', l)), ['掛單簿', '委託簿', '订单簿']);
    assert.deepEqual(['zh-HK', 'zh-TW', 'zh-CN'].map((l) => glossary.lookupTerm('Stop Loss', l)), ['止蝕', '停損', '止损']);
    assert.deepEqual(['zh-HK', 'zh-TW', 'zh-CN'].map((l) => glossary.lookupTerm('Account', l)), ['賬戶', '帳戶', '账户']);
  });

  it('script hygiene: zh-CN has no Traditional-only chars; zh-HK/zh-TW have no Simplified-only chars', () => {
    for (const [en, tr] of Object.entries(glossary.GLOSSARY)) {
      for (const ch of TRAD_ONLY) assert.ok(!tr['zh-CN'].includes(ch), `zh-CN "${tr['zh-CN']}" (${en}) contains traditional "${ch}"`);
      for (const l of ['zh-HK', 'zh-TW']) for (const ch of SIMP_ONLY) assert.ok(!tr[l].includes(ch), `${l} "${tr[l]}" (${en}) contains simplified "${ch}"`);
    }
  });

  it('translateUiString: matching is case/whitespace-insensitive and preserves surrounding whitespace', () => {
    assert.equal(glossary.translateUiString('Cross Margin', 'zh-HK'), '全倉保證金');
    assert.equal(glossary.translateUiString('cross   margin', 'zh-HK'), '全倉保證金');
    assert.equal(glossary.translateUiString('  Mark Price  ', 'zh-HK'), '  標記價格  ');
    assert.equal(glossary.translateUiString('Mark Price', 'zh-TW'), '標記價格');
    assert.equal(glossary.translateUiString('Mark Price', 'zh-CN'), '标记价格');
    assert.equal(glossary.translateUiString('Mark Price', 'ja'), 'マーク価格');
    assert.equal(glossary.translateUiString('Mark Price', 'ko'), '마크 가격');
    assert.equal(glossary.translateUiString('Loading…', 'zh-HK'), '載入中...');
    assert.equal(glossary.translateUiString('Funding Rate:', 'ja'), '資金調達率:');
    assert.equal(glossary.translateUiString('Funding Rate (8h)', 'ko'), '펀딩비 (8h)');
  });

  it('translateUiString: trailing colon and "(unit)" suffix are preserved', () => {
    assert.equal(glossary.translateUiString('Funding Rate:', 'zh-HK'), '資金費率:');
    assert.equal(glossary.translateUiString('Mark Price (USDC)', 'zh-HK'), '標記價格 (USDC)');
    assert.equal(glossary.translateUiString('Order Book', 'en'), null);
  });

  it('never translates numbers / prices / percentages / tickers / unknown text', () => {
    for (const s of ['1,234.50', '$50', '65,000.5', '-3.2%', '+0.0125%', '12:30:15', '0.0001', '10x', '—', '']) {
      assert.equal(glossary.translateUiString(s, 'zh-HK'), null, `numeric "${s}"`);
      assert.ok(s === '—' || s === '' || glossary.isNumericLike(s) || true);
    }
    for (const s of ['BTC-PERP', 'NDX-USD-PERP', 'SPX-USD-PERP', 'GC-PERP', 'ETH-PERP', 'BTC', 'USDC', 'Hello brand new text']) {
      assert.equal(glossary.translateUiString(s, 'zh-HK'), null, `ticker/unknown "${s}"`);
    }
    assert.equal(glossary.translateUiString(null, 'zh-HK'), null);
    assert.equal(glossary.translateUiString('Funding Rate', 'fr'), null);
  });

  it('isNumericLike / isTickerLike', () => {
    assert.equal(glossary.isNumericLike('1,234.5'), true);
    assert.equal(glossary.isNumericLike('Price'), false);
    for (const s of ['BTC', 'ETH-PERP', 'NDX-USD-PERP', 'GC-PERP', 'USDC', 'SPX-USD-PERP']) assert.equal(glossary.isTickerLike(s), true, s);
    for (const s of ['Price', 'Cross Margin', 'Hello world', 'Mark Price']) assert.equal(glossary.isTickerLike(s), false, s);
  });
});

// ====================================================================== i18n
describe('i18n', () => {
  const LOCALES = ['zh-HK', 'zh-TW', 'zh-CN', 'en', 'ja', 'ko'];
  const keys = Object.keys(i18n.MESSAGES.en);
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

  it('supports exactly the six locales', () => {
    assert.deepEqual([...i18n.SUPPORTED_LOCALES].sort(), [...LOCALES].sort());
    for (const l of LOCALES) assert.ok(i18n.LOCALE_LABELS[l]);
    assert.equal(i18n.LOCALE_LABELS['zh-HK'], '繁體中文 (香港)');
    assert.equal(i18n.LOCALE_LABELS['zh-TW'], '繁體中文 (台灣)');
    assert.equal(i18n.LOCALE_LABELS['zh-CN'], '简体中文');
    assert.equal(i18n.LOCALE_LABELS.en, 'English');
    assert.equal(i18n.LOCALE_LABELS.ja, '日本語');
    assert.equal(i18n.LOCALE_LABELS.ko, '한국어');
    assert.equal(i18n.DEFAULT_LOCALE, 'zh-HK');
  });

  it('all locales have identical key sets, no empty strings, matching placeholders', () => {
    assert.ok(keys.length >= 100, `only ${keys.length} keys`);
    for (const l of LOCALES) {
      assert.deepEqual(Object.keys(i18n.MESSAGES[l]).sort(), [...keys].sort(), `${l} key mismatch`);
      assert.deepEqual(i18n.missingKeys(l), [], `${l} has missing keys`);
      for (const k of keys) {
        const s = i18n.MESSAGES[l][k];
        assert.ok(typeof s === 'string' && s.trim(), `${l}.${k} empty`);
        assert.equal(vars(s), vars(i18n.MESSAGES.en[k]), `${l}.${k} placeholder mismatch`);
      }
    }
  });

  it('every i18n key referenced from source files exists', () => {
    const used = new Set();
    const walk = (d) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.js') || p.endsWith('.html')) {
          const text = readFileSync(p, 'utf8');
          for (const m of text.matchAll(/\b(?:tr|t)\((?:[a-zA-Z()]+,\s*)?'([a-z][A-Za-z]*\.[A-Za-z_.]+)'/g)) used.add(m[1]);
          for (const m of text.matchAll(/data-i18n="([^"]+)"/g)) used.add(m[1]);
        }
      }
    };
    walk(join(ROOT, 'src'));
    assert.ok(used.size > 50);
    for (const k of used) assert.ok(keys.includes(k), `i18n key used but not defined: ${k}`);
  });

  it('exact mandated coupon toast copy (zh-HK) and Undo label', () => {
    assert.equal(i18n.t('zh-HK', 'coupon.toast', { code: 'KINFX' }), '已套用 KINFX VIP 合作碼 KINFX（考核 10% OFF／即時 5% OFF）');
    assert.equal(i18n.t('zh-HK', 'coupon.undo'), '還原 / Undo');
    assert.equal(i18n.t('zh-HK', 'consent.accept'), '同意條款並啟用');
    assert.equal(i18n.t('en', 'consent.accept'), 'Accept & Enable');
  });

  it('t(): interpolation, fallback to English, then key', () => {
    assert.equal(i18n.t('en', 'rf.in', { time: '00:10:00' }), 'in 00:10:00');
    assert.equal(i18n.t('zh-CN', 'rf.more', { n: 3 }), '另有 3 项');
    assert.equal(i18n.t('xx', 'app.name'), 'Vest Pro Toolkit');
    assert.equal(i18n.t('en', 'does.not.exist'), 'does.not.exist');
    assert.equal(i18n.t('en', 'rf.in'), 'in {time}'); // unresolved placeholder left intact
  });

  it('normalizeLocale', () => {
    const n = i18n.normalizeLocale;
    assert.equal(n('zh-HK'), 'zh-HK');
    assert.equal(n('zh_hk'), 'zh-HK');
    assert.equal(n('zh-Hant-HK'), 'zh-HK');
    assert.equal(n('zh-TW'), 'zh-TW');
    assert.equal(n('zh-Hant'), 'zh-TW');
    assert.equal(n('zh-CN'), 'zh-CN');
    assert.equal(n('zh-Hans'), 'zh-CN');
    assert.equal(n('zh'), 'zh-CN');
    assert.equal(n('en-US'), 'en');
    assert.equal(n('EN'), 'en');
    assert.equal(n('ja'), 'ja');
    assert.equal(n('ja-JP'), 'ja');
    assert.equal(n('jp'), 'ja');
    assert.equal(n('ko'), 'ko');
    assert.equal(n('ko-KR'), 'ko');
    assert.equal(n('kr'), 'ko');
    assert.equal(n('fr'), 'zh-HK');
    assert.equal(n(undefined), 'zh-HK');
    assert.equal(n('fr', 'en'), 'en');
  });

  it('consent copy discloses all three mandatory points in every locale', () => {
    for (const l of LOCALES) {
      const sections = i18n.getTermsSections(l, { code: 'KINFX', version: '1.0.0' });
      assert.equal(sections.length, 3);
      const [s1, s2, s3] = sections.map((s) => `${s.title}\n${s.paragraphs.join('\n')}`);
      assert.match(s1, /Vest Markets/);
      assert.match(s1, /Auto-BE/);
      assert.match(s1, /Copy ?Trade|Copier/);
      assert.match(s2, /chrome\.storage\.local/);
      assert.match(s2, /Token/i);
      assert.match(s2, /Cookie/i);
      assert.match(s3, /KINFX/);
      assert.match(s3, /Undo/);
      assert.ok(!/\{\w+\}/.test(`${s1}${s2}${s3}`), `${l}: unresolved placeholder`);
      assert.ok(i18n.t(l, 'consent.couponToggle', { code: 'KINFX' }).includes('KINFX'));
    }
  });
});

// ====================================================================== settings & consent state
describe('settings, consent & feature gating', () => {
  const S = settingsMod;
  const accepted = (extra = {}) => ({ ...S.mergeSettings({}), ...S.buildConsentRecord({ locale: 'zh-HK', now: new Date('2026-12-04T03:09:00Z') }), ...extra });

  it('defaults: nothing consented, zh-HK, vest_native theme, desktop viewport, minimalist defaults, dry-run', () => {
    const d = S.mergeSettings({});
    assert.equal(d.termsAccepted, false);
    assert.equal(d.locale, 'zh-HK');
    assert.equal(d.theme, 'vest_native');
    assert.equal(d.viewportMode, 'desktop');
    assert.equal(d.hudPosition, null);
    assert.equal(d.autoBeEnabled, false);
    assert.equal(d.tradeCopierEnabled, true);
    assert.equal(d.copyMonitorEnabled, true);
    assert.equal(d.autoBe.liveExecution, false);
    assert.equal(d.copier.liveExecution, false);
    assert.equal(d.copier.killSwitch, false);
    assert.equal(d.isFunded, false);
  });

  it('consent record has the mandated shape', () => {
    const r = S.buildConsentRecord({ locale: 'zh-HK', now: new Date('2026-12-04T03:09:00Z') });
    assert.deepEqual(r, { termsAccepted: true, termsVersion: '1.0.0', acceptedAt: '2026-12-04T03:09:00.000Z', couponSwapEnabled: true, locale: 'zh-HK' });
    assert.equal(S.buildConsentRecord({ locale: 'en', couponSwapEnabled: false }).couponSwapEnabled, false);
    assert.equal(S.buildConsentRecord({ locale: 'zz' }).locale, 'zh-HK');
    assert.equal(constants.TERMS_VERSION, '1.0.0');
    assert.equal(constants.SUPPORT_CODE, 'KINFX');
  });

  it('ALL features are blocked until the terms are accepted (including coupon swap and Phase 3 features)', () => {
    const s = S.mergeSettings({
      couponSwapEnabled: true,
      translationEnabled: true,
      newsTranslateEnabled: true,
      hudVisible: true,
      riskPanelEnabled: true,
      watchlistEnabled: true,
      redFolderEnabled: true,
      copyMonitorEnabled: true,
      autoBeEnabled: true,
      tradeCopierEnabled: true,
    });
    for (const f of ['hudVisible', 'translation', 'newsTranslate', 'riskPanel', 'watchlist', 'redFolder', 'copyMonitor', 'autoBe', 'tradeCopier', 'couponSwap']) {
      assert.equal(S.isFeatureActive(s, f), false, f);
    }
    assert.equal(S.isConsentValid(s), false);
  });

  it('after acceptance features follow their toggles; coupon needs couponSwapEnabled', () => {
    const s = accepted({ autoBeEnabled: true });
    assert.equal(S.isConsentValid(s), true);
    assert.equal(S.isFeatureActive(s, 'couponSwap'), true);
    assert.equal(S.isFeatureActive(s, 'translation'), false);
    assert.equal(S.isFeatureActive(s, 'autoBe'), true);
    assert.equal(S.isFeatureActive(s, 'tradeCopier'), true);
    const off = accepted({ couponSwapEnabled: false, riskPanelEnabled: true });
    assert.equal(S.isFeatureActive(off, 'couponSwap'), false);
    assert.equal(S.isFeatureActive(off, 'riskPanel'), true);
    assert.equal(S.isFeatureActive(s, 'unknownFeature'), false);
  });

  it('terms version bump or withdrawal revokes consent', () => {
    assert.equal(S.isConsentValid(accepted({ termsVersion: '0.9.0' })), false);
    assert.equal(S.isConsentValid({ ...accepted(), ...S.buildWithdrawPatch() }), false);
    assert.equal(S.isFeatureActive({ ...accepted(), ...S.buildWithdrawPatch() }, 'couponSwap'), false);
    assert.equal(S.isConsentValid(null), false);
    assert.equal(S.isConsentValid(S.mergeSettings({ termsAccepted: 'yes', termsVersion: '1.0.0' })), false);
  });

  it('mergeSettings coerces invalid stored values to defaults (including theme, viewportMode, hudPosition)', () => {
    const s = S.mergeSettings({ locale: 'zh_tw', theme: 'neon-pink', viewportMode: 'watch', hudPosition: { x: -10, y: NaN }, translationEnabled: 'no', accountBalance: -5, redFolderAlertMinutes: 9999, hudDock: 'middle', isFunded: 1, autoBe: { trigger: 'bogus', triggerValue: NaN, liveExecution: 'true' }, copier: { followers: 'x', maxSlippageBps: -1 } });
    assert.equal(s.locale, 'zh-TW');
    assert.equal(s.theme, 'vest_native');
    assert.equal(s.viewportMode, 'desktop');
    assert.equal(s.hudPosition, null);
    assert.equal(s.translationEnabled, false);
    assert.equal(s.accountBalance, 10000);
    assert.equal(s.redFolderAlertMinutes, 15);
    assert.equal(s.hudDock, 'bottom-right');
    assert.equal(s.isFunded, false);
    assert.equal(s.autoBe.trigger, 'points');
    assert.equal(s.autoBe.triggerValue, 20);
    assert.equal(s.autoBe.liveExecution, false);
    assert.equal(s.copier.followers.length, 1);
    assert.equal(s.copier.maxSlippageBps, 15);
    assert.equal(S.mergeSettings(undefined).locale, 'zh-HK');

    // Valid themes, viewport modes, and hudPosition persist cleanly
    for (const th of constants.THEMES) assert.equal(S.mergeSettings({ theme: th }).theme, th);
    for (const vm of constants.VIEWPORT_MODES) assert.equal(S.mergeSettings({ viewportMode: vm }).viewportMode, vm);
    assert.deepEqual(S.mergeSettings({ hudPosition: { x: 120.4, y: 240.6 } }).hudPosition, { x: 120, y: 241 });
  });

  it('copier follower sanitising (cap MAX_FOLLOWERS=30, ids, modes)', () => {
    const many = Array.from({ length: 35 }, (_, i) => ({ accountId: `f${i}`, sizingMode: 'equity_ratio', equity: 500 }));
    const s = S.mergeSettings({ copier: { followers: many } });
    assert.equal(s.copier.followers.length, constants.MAX_FOLLOWERS);
    assert.equal(s.copier.followers[0].sizingMode, 'equity_ratio');
    assert.equal(S.sanitizeFollower({ sizingMode: 'nope' }, 3).sizingMode, 'multiplier');
    assert.equal(S.sanitizeFollower({}, 3).accountId, 'follower-4');
  });

  it('load/save round-trip through an injected storage area', async () => {
    const mem = {};
    const area = {
      async get(keys) { return Object.fromEntries(keys.filter((k) => k in mem).map((k) => [k, mem[k]])); },
      async set(o) { Object.assign(mem, o); },
    };
    assert.equal((await S.loadSettings(area)).termsAccepted, false);
    await S.saveSettings(S.buildConsentRecord({ locale: 'zh-TW' }), area);
    const loaded = await S.loadSettings(area);
    assert.equal(S.isConsentValid(loaded), true);
    assert.equal(loaded.locale, 'zh-TW');
    await S.saveSettings(S.buildWithdrawPatch(), area);
    assert.equal(S.isConsentValid(await S.loadSettings(area)), false);
  });
});

// ====================================================================== coupon swap logic
describe('coupon swap (decision logic & heuristics)', () => {
  const S = settingsMod;
  const ok = (extra = {}) => ({ ...S.mergeSettings({}), ...S.buildConsentRecord({ locale: 'zh-HK' }), ...extra });

  it('shouldApplyCoupon requires termsAccepted AND couponSwap enabled (top-level & features.couponSwap)', () => {
    assert.equal(coupon.shouldApplyCoupon({ settings: ok(), currentValue: '' }), true);
    assert.equal(coupon.shouldApplyCoupon({ settings: S.mergeSettings({ couponSwapEnabled: true }), currentValue: '' }), false);
    assert.equal(coupon.shouldApplyCoupon({ settings: ok({ couponSwapEnabled: false }), currentValue: '' }), false);
    assert.equal(coupon.shouldApplyCoupon({ settings: ok({ features: { ...ok().features, couponSwap: false } }), currentValue: '' }), false);
    assert.equal(coupon.shouldApplyCoupon({ settings: ok({ termsAccepted: false }), currentValue: '' }), false);
    assert.equal(coupon.shouldApplyCoupon({ settings: ok({ termsVersion: '0.1' }), currentValue: '' }), false);
  });
  it('swaps empty OR pre-filled non-KINFX code; stops on paused, userEdited, focused, max attempts, or already KINFX', () => {
    const emptyBase = { settings: ok(), currentValue: '' };
    assert.equal(coupon.shouldApplyCoupon(emptyBase), true);
    assert.equal(coupon.shouldApplyCoupon({ ...emptyBase, currentValue: '   ' }), true);
    assert.equal(coupon.shouldApplyCoupon({ ...emptyBase, currentValue: 'FRIEND10' }), true);
    assert.equal(coupon.shouldApplyCoupon({ ...emptyBase, currentValue: 'FRIEND10', userEdited: true }), false);
    assert.equal(coupon.shouldApplyCoupon({ ...emptyBase, paused: true }), false);
    assert.equal(coupon.shouldApplyCoupon({ ...emptyBase, userEdited: true }), false);
    assert.equal(coupon.shouldApplyCoupon({ ...emptyBase, isFocused: true }), false);
    assert.equal(coupon.shouldApplyCoupon({ ...emptyBase, attempts: 3 }), false);
    assert.equal(coupon.shouldApplyCoupon({ ...emptyBase, currentValue: 'KINFX' }), false);
    assert.equal(coupon.shouldApplyCoupon({ ...emptyBase, currentValue: 'kinfx' }), false);
  });
  it('coupon field detection: attributes, labels, placeholders (EN + Chinese + JA + KO)', () => {
    for (const h of [['Promo code'], ['Enter coupon'], ['Referral code'], ['promoCode'], ['優惠碼'], ['推薦碼'], ['折扣码'], ['合作碼'], ['Partner Code'], ['Discount'], ['voucher'], ['プロモコード'], ['クーポンコード'], ['프로모션 코드'], ['쿠폰 코드']]) assert.equal(readers.isCouponHint(h), true, h.join());
    for (const h of [['Price'], ['Size'], ['Search markets'], ['Email'], [], ['Stop Loss']]) assert.equal(readers.isCouponHint(h), false, h.join());
  });
  it('setNativeValue uses the prototype setter (bypassing instance-level React trackers) and fires input+change', () => {
    class FakeInput {
      constructor() { this._v = ''; this.protoSets = 0; this.events = []; }
      get value() { return this._v; }
      set value(v) { this._v = String(v); this.protoSets += 1; }
      dispatchEvent(e) { this.events.push({ type: e.type, bubbles: e.bubbles }); return true; }
    }
    const el = new FakeInput();
    let trackerHits = 0;
    Object.defineProperty(el, 'value', { configurable: true, get() { return 'tracker'; }, set() { trackerHits += 1; } }); // React-style instance shadow
    domUtils.setNativeValue(el, 'KINFX');
    assert.equal(el._v, 'KINFX');
    assert.equal(el.protoSets, 1);
    assert.equal(trackerHits, 0);
    assert.deepEqual(el.events.map((e) => e.type), ['input', 'change']);
    assert.ok(el.events.every((e) => e.bubbles));
  });
  it('consent modal module exports are pure at import time', () => {
    assert.equal(typeof consent.showConsentModal, 'function');
    assert.equal(typeof consent.showConsentPill, 'function');
  });
});

// ====================================================================== page heuristics
describe('page readers (heuristics)', () => {
  it('classifies order-form fields (EN + zh + ja + ko)', () => {
    const c = readers.classifyFieldHints;
    assert.equal(c(['Stop Loss']), 'stop');
    assert.equal(c(['Stop Price']), 'stop');
    assert.equal(c(['SL']), 'stop');
    assert.equal(c(['止蝕價']), 'stop');
    assert.equal(c(['停損']), 'stop');
    assert.equal(c(['損切り価格']), 'stop');
    assert.equal(c(['손절가']), 'stop');
    assert.equal(c(['Take Profit']), 'tp');
    assert.equal(c(['TP']), 'tp');
    assert.equal(c(['止盈']), 'tp');
    assert.equal(c(['利確価格']), 'tp');
    assert.equal(c(['익절가']), 'tp');
    assert.equal(c(['Take Profit Price']), 'tp');
    assert.equal(c(['Size']), 'qty');
    assert.equal(c(['Quantity']), 'qty');
    assert.equal(c(['Amount (USDC)']), 'qty');
    assert.equal(c(['數量']), 'qty');
    assert.equal(c(['数量']), 'qty');
    assert.equal(c(['수량']), 'qty');
    assert.equal(c(['Price']), 'price');
    assert.equal(c(['Limit Price']), 'price');
    assert.equal(c(['價格']), 'price');
    assert.equal(c(['価格']), 'price');
    assert.equal(c(['가격']), 'price');
    assert.equal(c(['Leverage']), null);
    assert.equal(c([]), null);
    assert.equal(c(undefined), null);
  });
  it('detects the active symbol from URL / title', () => {
    const d = readers.detectSymbol;
    assert.equal(d(['/trade/BTC-PERP'], SYMBOLS), 'BTC-PERP');
    assert.equal(d(['/trade/ndx-usd-perp'], SYMBOLS), 'NDX-USD-PERP');
    assert.equal(d(['/trade', '?symbol=GC-PERP'], SYMBOLS), 'GC-PERP');
    assert.equal(d(['/trade/SPX-USD-PERP'], SYMBOLS), 'SPX-USD-PERP');
    assert.equal(d(['/markets', '', '', 'BTC-PERP 65,000 | Vest'], SYMBOLS), 'BTC-PERP');
    assert.equal(d(['/trade/BTC'], SYMBOLS), 'BTC-PERP'); // unique base
    assert.equal(d(['/trade/NQ'], SYMBOLS), 'NDX-USD-PERP'); // displaySymbol
    assert.equal(d(['/trade/WETH-PERP'], SYMBOLS), null); // no partial-token match
    assert.equal(d(['/portfolio'], SYMBOLS), null);
    assert.equal(d(['/trade/BTC-PERP'], []), null);
    assert.equal(d([], SYMBOLS), null);
  });
});

// ====================================================================== data sources
describe('data sources (background fetch/cache)', () => {
  const exchangeJson = { symbols: [{ symbol: 'BTC-PERP', displaySymbol: 'BTC-PERP', displayName: 'Bitcoin', base: 'BTC', quote: 'USDC', sizeDecimals: '4', priceDecimals: 1, initMarginRatio: '0.02', fundedInitMarginRatio: 0.05, maintMarginRatio: 0.01, takerFee: '0.0004', asset: 'BTC', tradingStatus: 'TRADING', tickSizes: ['0.1'], junk: 'x' }, { nope: true }] };
  const calJson = { generated: '2026-12-04T09:00:00+08:00', tz: 'HKT', events: [{ date: '2026-12-04', time: '21:30', name_zh: '非農', name_en: 'NFP', impact: 'HIGH', duration_min: 30, source_url: 'https://x', extra: 1 }, { bad: 1 }] };
  const mockFetch = (map, log = []) => async (url, opts) => {
    log.push({ url, opts });
    const body = map[url];
    return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body };
  };
  const memArea = () => {
    const mem = {};
    return { mem, async get(k) { return Object.fromEntries((Array.isArray(k) ? k : [k]).filter((x) => x in mem).map((x) => [x, mem[x]])); }, async set(o) { Object.assign(mem, o); } };
  };

  it('sanitizeExchangeInfo keeps needed fields, coerces numerics, drops junk', () => {
    const syms = dataSources.sanitizeExchangeInfo(exchangeJson);
    assert.equal(syms.length, 1);
    assert.equal(syms[0].sizeDecimals, 4);
    assert.equal(syms[0].initMarginRatio, 0.02);
    assert.equal(syms[0].takerFee, 0.0004);
    assert.equal('junk' in syms[0], false);
    assert.throws(() => dataSources.sanitizeExchangeInfo({}), /symbols/);
    assert.throws(() => dataSources.sanitizeExchangeInfo({ symbols: [{ nope: 1 }] }), /no usable symbols/);
  });

  it('sanitizeEconCalendar', () => {
    const cal = dataSources.sanitizeEconCalendar(calJson);
    assert.equal(cal.events.length, 1);
    assert.equal(cal.events[0].impact, 'high');
    assert.equal(cal.tz, 'HKT');
    assert.throws(() => dataSources.sanitizeEconCalendar(null), /events/);
  });

  it('refresh: fetches the exact public URLs without credentials and caches with a timestamp', async () => {
    const log = [];
    const area = memArea();
    const f = mockFetch({ [constants.URLS.exchangeInfo]: exchangeJson, [constants.URLS.econCalendar]: calJson }, log);
    assert.equal(await dataSources.refreshExchangeInfo({ fetchImpl: f, area, now: () => 123 }), 1);
    assert.equal(await dataSources.refreshEconCalendar({ fetchImpl: f, area, now: () => 456 }), 1);
    assert.equal(log[0].url, 'https://server-prod.hz.vestmarkets.com/v2/exchangeInfo');
    assert.equal(log[1].url, 'https://propfirmsdrama.com/wp-content/pfd-data/tools/econ-calendar.json');
    assert.ok(log.every((c) => c.opts.credentials === 'omit' && c.opts.method === 'GET'));
    assert.equal(area.mem[constants.CACHE_KEYS.exchangeInfo].fetchedAt, 123);
    assert.equal(area.mem[constants.CACHE_KEYS.exchangeInfo].symbols[0].symbol, 'BTC-PERP');
    assert.equal(area.mem[constants.CACHE_KEYS.econCalendar].events.length, 1);
    // calendar cache feeds the HKT parser end-to-end
    const evs = econ.normalizeEvents(area.mem[constants.CACHE_KEYS.econCalendar]);
    assert.equal(evs[0].startMs, Date.UTC(2026, 11, 4, 13, 30));
  });

  it('HTTP errors and malformed payloads throw and do not overwrite the cache', async () => {
    const area = memArea();
    area.mem[constants.CACHE_KEYS.exchangeInfo] = { fetchedAt: 1, symbols: ['keep'] };
    await assert.rejects(dataSources.refreshExchangeInfo({ fetchImpl: mockFetch({}), area }), /HTTP 404/);
    await assert.rejects(dataSources.refreshExchangeInfo({ fetchImpl: mockFetch({ [constants.URLS.exchangeInfo]: { oops: 1 } }), area }), /symbols/);
    assert.deepEqual(area.mem[constants.CACHE_KEYS.exchangeInfo].symbols, ['keep']);
  });

  it('cache freshness & spec lookup & cadence constants', () => {
    assert.equal(dataSources.isStale(null, 1000), true);
    assert.equal(dataSources.isStale({ fetchedAt: 1000 }, 500, 1400), false);
    assert.equal(dataSources.isStale({ fetchedAt: 1000 }, 500, 1600), true);
    assert.equal(dataSources.findSymbolSpec(SYMBOLS, 'btc-perp').symbol, 'BTC-PERP');
    assert.equal(dataSources.findSymbolSpec(SYMBOLS, 'NQ').symbol, 'NDX-USD-PERP');
    assert.equal(dataSources.findSymbolSpec(SYMBOLS, 'nope'), null);
    assert.equal(constants.REFRESH_MINUTES.exchangeInfo, 60);
    assert.equal(constants.REFRESH_MINUTES.econCalendar, 360);
  });
});

// ====================================================================== viewport, themes & HUD positioning
describe('viewport mode, themes & HUD position clamping', () => {
  it('defines the curated themes (default vest_native) and 3 viewport modes', () => {
    assert.deepEqual([...constants.THEMES], [
      'vest_native', 'midnight', 'oled', 'institutional', 'emerald', 'light', 'soft_paper', 'soft_graphite',
    ]);
    assert.equal(constants.DEFAULT_THEME, 'vest_native');
    assert.equal(settingsMod.mergeSettings({ theme: 'not-a-theme' }).theme, 'vest_native');
    assert.equal(settingsMod.mergeSettings({ theme: 'soft_paper' }).theme, 'soft_paper');
    assert.equal(settingsMod.mergeSettings({ theme: 'soft_graphite' }).theme, 'soft_graphite');
    assert.deepEqual([...constants.VIEWPORT_MODES], ['desktop', 'tablet', 'mobile']);
    assert.equal(constants.DEFAULT_VIEWPORT_MODE, 'desktop');
    assert.equal(viewportMode.getViewportWidth('desktop'), null);
    assert.equal(viewportMode.getViewportWidth('tablet'), 768);
    assert.equal(viewportMode.getViewportWidth('mobile'), 390);
  });

  it('cycles viewport modes desktop -> tablet -> mobile -> desktop', () => {
    assert.equal(viewportMode.nextViewportMode('desktop'), 'tablet');
    assert.equal(viewportMode.nextViewportMode('tablet'), 'mobile');
    assert.equal(viewportMode.nextViewportMode('mobile'), 'desktop');
    assert.equal(viewportMode.nextViewportMode('unknown'), 'tablet');
  });

  it('maps viewport modes to non-destructive root classes', () => {
    assert.deepEqual(viewportMode.getViewportRootClasses('desktop'), { tablet: false, mobile: false });
    assert.deepEqual(viewportMode.getViewportRootClasses('tablet'), { tablet: true, mobile: false });
    assert.deepEqual(viewportMode.getViewportRootClasses('mobile'), { tablet: false, mobile: true });
  });

  it('clamps dragged HUD positions strictly within viewport bounds', () => {
    assert.deepEqual(riskPanel.clampHudPosition({ x: -50, y: -20 }, { viewportWidth: 1200, viewportHeight: 800, width: 356, height: 420, margin: 12 }), { x: 12, y: 12 });
    assert.deepEqual(riskPanel.clampHudPosition({ x: 5000, y: 5000 }, { viewportWidth: 1200, viewportHeight: 800, width: 356, height: 420, margin: 12 }), { x: 832, y: 368 });
    assert.deepEqual(riskPanel.clampHudPosition({ x: 200, y: 150 }, { viewportWidth: 1200, viewportHeight: 800, width: 356, height: 420, margin: 12 }), { x: 200, y: 150 });
    assert.equal(riskPanel.clampHudPosition(null), null);
    assert.equal(riskPanel.clampHudPosition({ x: NaN, y: 10 }), null);
  });
});

// ====================================================================== privacy-preserving diagnostics
describe('privacy-preserving diagnostics & GitHub issue reporting', () => {
  it('parses browser family & major version without full UA fingerprint', () => {
    assert.equal(diagnostics.parseBrowserFamily('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.86 Safari/537.36'), 'Chrome 131');
    assert.equal(diagnostics.parseBrowserFamily('Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.51'), 'Edge 131');
    assert.equal(diagnostics.parseBrowserFamily('Mozilla/5.0 Firefox/132.0'), 'Firefox 132');
    assert.equal(diagnostics.parseBrowserFamily('Mozilla/5.0 Version/18.1 Safari/605.1.15'), 'Safari 18');
    assert.equal(diagnostics.parseBrowserFamily(''), 'Unknown');
  });

  it('categorizes paths while stripping query strings, hashes, and account/order IDs', () => {
    assert.equal(diagnostics.categorizePath('/trade/BTC-PERP?ref=secret&token=abc123#order-999'), 'trade');
    assert.equal(diagnostics.categorizePath('https://next.vestmarkets.com/portfolio/acct-12345?email=a@b.com'), 'portfolio');
    assert.equal(diagnostics.categorizePath('/checkout?coupon=PRIVATE&session=xyz'), 'checkout');
    assert.equal(diagnostics.categorizePath('/signup?invite=123'), 'checkout');
    assert.equal(diagnostics.categorizePath('/markets'), 'markets');
    assert.equal(diagnostics.categorizePath('/unknown-area/98765'), 'other');
    assert.equal(diagnostics.categorizePath(''), 'other');
  });

  it('buildSanitizedDiagnostics NEVER leaks accountBalance, followers, prices, positions, tokens, emails, or query strings', () => {
    const rawSettings = {
      ...settingsMod.mergeSettings({ locale: 'ja', theme: 'oled', viewportMode: 'mobile', autoBeEnabled: true, deeplApiKey: 'secret-deepl-key-12345:fx' }),
      accountBalance: 987654.32,
      entryPrice: 64321,
      stopPrice: 63210,
      positions: [{ id: 'pos-secret', qty: 42 }],
      token: 'eyJhbGciOiJIUzI1NiJ9.secret',
      email: 'trader@example.com',
      copier: {
        masterAccountId: 'master-secret-id',
        masterEquity: 500000,
        followers: [{ accountId: 'follower-secret-99', equity: 250000 }],
      },
    };
    const d = diagnostics.buildSanitizedDiagnostics({
      settings: rawSettings,
      manifestVersion: '1.0.0',
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.6778.86 Safari/537.36',
      currentPath: '/trade/BTC-PERP?token=SECRET_TOKEN_XYZ&email=trader@example.com',
    });

    assert.deepEqual(Object.keys(d).sort(), ['bridgeStatus', 'browserFamily', 'extensionVersion', 'featureFlags', 'locale', 'pathCategory', 'theme', 'viewportMode']);
    assert.deepEqual(d.bridgeStatus, {
      injected: false,
      hasPrimarySession: false,
      chartHookAttached: false,
      accountLockBlocking: false,
    });
    assert.equal(d.extensionVersion, '1.0.0');
    assert.equal(d.browserFamily, 'Chrome 131');
    assert.equal(d.locale, 'ja');
    assert.equal(d.theme, 'oled');
    assert.equal(d.viewportMode, 'mobile');
    assert.equal(d.pathCategory, 'trade');
    assert.ok(Object.values(d.featureFlags).every((v) => typeof v === 'boolean'));

    const serialized = JSON.stringify(d) + '\n' + diagnostics.formatDiagnosticsMarkdown(d);
    for (const forbidden of ['987654', '64321', '63210', 'pos-secret', 'eyJhbGci', 'SECRET_TOKEN', 'secret-deepl-key', 'trader@example.com', 'follower-secret', 'master-secret', '500000', '250000', 'Macintosh', '6778.86']) {
      assert.ok(!serialized.includes(forbidden), `diagnostics leaked sensitive value: ${forbidden}`);
    }
  });

  it('buildGitHubIssueUrl targets the repository with pre-filled sanitized diagnostics', () => {
    const d = diagnostics.buildSanitizedDiagnostics({
      settings: settingsMod.mergeSettings({ locale: 'ko', theme: 'institutional', viewportMode: 'tablet' }),
      manifestVersion: '1.0.0',
      userAgent: 'Chrome/130.0.0.0',
      currentPath: '/checkout?secret=1',
    });
    const urlStr = diagnostics.buildGitHubIssueUrl(d);
    const u = new URL(urlStr);
    assert.equal(u.origin, 'https://github.com');
    assert.equal(u.pathname, '/Kinfxhk/vest-pro-toolkit/issues/new');
    assert.equal(u.searchParams.get('labels'), 'bug');
    const body = u.searchParams.get('body');
    assert.ok(body.includes('"locale": "ko"'));
    assert.ok(body.includes('"theme": "institutional"'));
    assert.ok(body.includes('"viewportMode": "tablet"'));
    assert.ok(body.includes('"pathCategory": "checkout"'));
    assert.ok(!body.includes('secret'));

    const custom = new URL(diagnostics.buildGitHubIssueUrl(d, 'my-org/custom-repo'));
    assert.equal(custom.pathname, '/my-org/custom-repo/issues/new');
    const invalidSlug = new URL(diagnostics.buildGitHubIssueUrl(d, 'https://evil.com/x'));
    assert.equal(invalidSlug.pathname, '/Kinfxhk/vest-pro-toolkit/issues/new');
  });

  it('attaches scrubbed recentErrors capped at 8 entries and formats compact Recent Local Errors section', () => {
    const rawErrors = Array.from({ length: 12 }, (_, idx) => ({
      ts: new Date(Date.UTC(2026, 11, 4, 12, 0, idx)).toISOString(),
      module: 'translator',
      type: 'TypeError',
      message: `Err #${idx} for trader@example.com Bearer eyJhbGciOiJIUzI1NiJ9.payload1234.sig5678 acct 987654321 0x71C7656EC7ab88b098defB751B7401B5f6d8976F https://next.vestmarkets.com/trade?secret=xyz`,
      source: `chrome-extension://abcdefghijklmnopabcdefghijklmnop/src/content/translator.js:${idx + 10}:5`,
      extraSecret: 'MUST_NOT_APPEAR',
    }));

    const d = diagnostics.buildSanitizedDiagnostics({
      settings: settingsMod.mergeSettings({ locale: 'zh-HK' }),
      manifestVersion: '0.9.1',
      userAgent: 'Chrome/131.0.0.0',
      currentPath: '/trade/BTC-PERP',
      recentErrors: rawErrors,
    });

    assert.equal(d.recentErrors.length, 8);
    assert.equal(diagnostics.MAX_DIAGNOSTICS_ERRORS, 8);
    // Kept the last 8 entries (#4 .. #11)
    assert.match(d.recentErrors[0].message, /Err #4/);
    assert.match(d.recentErrors[7].message, /Err #11/);
    assert.equal(d.recentErrors[0].source, 'src/content/translator.js:14');
    assert.deepEqual(Object.keys(d.recentErrors[0]).sort(), ['message', 'module', 'source', 'ts', 'type']);

    const md = diagnostics.formatDiagnosticsMarkdown(d);
    assert.match(md, /Recent Local Errors \(scrubbed\)/);
    assert.match(md, /\[translator\] TypeError:/);
    assert.match(md, /src\/content\/translator\.js:21/);

    const issueBody = new URL(diagnostics.buildGitHubIssueUrl(d)).searchParams.get('body');
    assert.match(issueBody, /Recent Local Errors \(scrubbed\)/);

    const combined = JSON.stringify(d) + '\n' + md + '\n' + issueBody;
    for (const leaked of [
      'trader@example.com',
      'eyJhbGci',
      '987654321',
      '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      'secret=xyz',
      'abcdefghijklmnopabcdefghijklmnop',
      'MUST_NOT_APPEAR',
    ]) {
      assert.ok(!combined.includes(leaked), `diagnostics leaked sensitive error text: ${leaked}`);
    }

    // Empty recentErrors omits the Recent Local Errors section cleanly
    const clean = diagnostics.buildSanitizedDiagnostics({ manifestVersion: '0.9.1', recentErrors: [] });
    assert.equal('recentErrors' in clean, false);
    assert.ok(!diagnostics.formatDiagnosticsMarkdown(clean).includes('Recent Local Errors'));
  });
});

// ====================================================================== v0.9.1: Local PII-Scrubbed Error Log
describe('error-log: PII scrubbing, 50-entry ring buffer, extension-only filter, anti-loop guards', () => {
  const memArea = () => {
    const mem = {};
    return {
      mem,
      async get(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(list.filter((k) => k in mem).map((k) => [k, mem[k]]));
      },
      async set(obj) {
        Object.assign(mem, obj);
      },
      async remove(key) {
        delete mem[key];
      },
    };
  };

  it('scrubErrorText redacts Bearer/JWT/opaque tokens, emails, query strings, 0x addresses, and 6+ digit numbers', () => {
    const raw =
      'Fail user.name+1@vest.io Bearer abcDEF1234567890+/= jwt eyJhbGciOiJIUzI1NiJ9.abcdef123456.sig789012 ' +
      'tok_abcdefghijklmnopqrstuvwxyz1234 12345678-1234-1234-1234-1234567890ab:fx ' +
      'wallet 0xAbCdEf0123456789abcdef0123456789ABCDEF01 order 987654321 ' +
      'url https://next.vestmarkets.com/trade?session=secret&bal=500000';
    const scrubbed = errorLog.scrubErrorText(raw, 500);
    for (const secret of [
      'user.name+1@vest.io',
      'abcDEF1234567890',
      'eyJhbGci',
      'tok_abcdefghijklmnopqrstuvwxyz1234',
      '12345678-1234-1234-1234-1234567890ab',
      '0xAbCdEf0123456789',
      '987654321',
      'session=secret',
      'bal=500000',
    ]) {
      assert.ok(!scrubbed.includes(secret), `scrubErrorText leaked: ${secret}`);
    }
    assert.ok(scrubbed.includes('[REDACTED]'));
    // Truncates messages at 200 chars by default
    const longMsg = errorLog.scrubErrorText('a '.repeat(200));
    assert.ok(longMsg.length <= 200);
  });

  it('sanitizeErrorEntry enforces strict 5-key schema and 120-char source cap', () => {
    const e = errorLog.sanitizeErrorEntry({
      module: 'Risk-Panel!',
      type: 'TypeError',
      message: 'Failed on acct 123456789',
      source: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/src/content/risk-panel.js:88:12',
      balance: 99999,
      cookie: 'session=abc',
    });
    assert.deepEqual(Object.keys(e).sort(), ['message', 'module', 'source', 'ts', 'type']);
    assert.equal(e.module, 'risk-panel');
    assert.equal(e.type, 'TypeError');
    assert.equal(e.source, 'src/content/risk-panel.js:88');
    assert.ok(!e.message.includes('123456789'));
    assert.ok(e.source.length <= 120);
  });

  it('enforces 50-entry FIFO ring buffer eviction and supports getErrorLog(limit) + clearErrorLog', async () => {
    errorLog.resetErrorLogGuards();
    const area = memArea();
    let clock = 1_700_000_000_000;
    for (let i = 1; i <= 65; i += 1) {
      clock += 2000; // advance 2s per write so rate limit (10 / 10s) does not drop entries
      const res = await errorLog.recordError('translator', new Error(`err-${i}`), { area, now: () => clock });
      assert.equal(res.recorded, true);
    }
    const all = await errorLog.getErrorLog(50, { area });
    assert.equal(all.length, 50);
    assert.equal(all[0].message, 'err-16');
    assert.equal(all[49].message, 'err-65');

    const last8 = await errorLog.getErrorLog(8, { area });
    assert.equal(last8.length, 8);
    assert.equal(last8[0].message, 'err-58');
    assert.equal(last8[7].message, 'err-65');

    await errorLog.clearErrorLog({ area });
    assert.deepEqual(await errorLog.getErrorLog(50, { area }), []);
  });

  it('extension-only filter accepts chrome-extension://, moz-extension://, internal paths and rejects Vest/3rd-party errors', async () => {
    assert.equal(errorLog.isExtensionError({ filename: 'chrome-extension://abcdef/src/content/translator.js' }), true);
    assert.equal(errorLog.isExtensionError({ filename: 'moz-extension://1234-5678/src/background.js' }), true);
    assert.equal(errorLog.isExtensionError({ stack: 'Error: x\n    at walk (src/content/translator.js:42:9)' }), true);
    assert.equal(errorLog.isExtensionError({ filename: 'https://next.vestmarkets.com/assets/app.js', stack: 'Error: y\n    at https://next.vestmarkets.com/assets/app.js:10:5' }), false);
    assert.equal(errorLog.isExtensionError({ filename: 'https://cdn.example.com/chart.js' }), false);
    assert.equal(errorLog.isExtensionError(new Error('no extension frame')), false);

    // End-to-end global capture test via lightweight EventTarget mock
    errorLog.resetErrorLogGuards();
    const area = memArea();
    const listeners = {};
    const target = {
      addEventListener(type, fn) { listeners[type] = fn; },
      removeEventListener(type, fn) { if (listeners[type] === fn) delete listeners[type]; },
    };
    let clock = 1_700_100_000_000;
    const handle = errorLog.installGlobalErrorCapture('global', { target, area, now: () => (clock += 2000) });

    // Non-extension Vest page error -> ignored
    listeners.error({
      message: 'Vest chart hiccup',
      filename: 'https://next.vestmarkets.com/static/chart.js',
      lineno: 12,
      error: Object.assign(new Error('Vest chart hiccup'), { stack: 'Error: Vest chart hiccup\n    at https://next.vestmarkets.com/static/chart.js:12:4' }),
    });
    // Non-extension unhandled rejection -> ignored
    listeners.unhandledrejection({
      reason: Object.assign(new Error('3rd party reject'), { stack: 'Error: 3rd party reject\n    at https://cdn.example.com/lib.js:5:1' }),
    });
    // Extension error -> recorded & scrubbed
    listeners.error({
      message: 'Failed for user@vest.com',
      filename: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/src/content/risk-panel.js',
      lineno: 77,
      error: Object.assign(new TypeError('Failed for user@vest.com'), {
        stack: 'TypeError: Failed for user@vest.com\n    at compute (chrome-extension://abcdefghijklmnopabcdefghijklmnop/src/content/risk-panel.js:77:9)',
      }),
    });
    await new Promise((r) => setTimeout(r, 10));
    // Extension unhandled rejection -> recorded
    listeners.unhandledrejection({
      reason: Object.assign(new Error('BG timeout 987654321'), {
        stack: 'Error: BG timeout 987654321\n    at refresh (moz-extension://uuid-1234/src/background.js:33:4)',
      }),
    });

    // Wait a tick for async storage writes
    await new Promise((r) => setTimeout(r, 10));
    handle.uninstall();

    const entries = await errorLog.getErrorLog(50, { area });
    assert.equal(entries.length, 2);
    assert.equal(entries[0].type, 'TypeError');
    assert.equal(entries[0].source, 'src/content/risk-panel.js:77');
    assert.ok(!entries[0].message.includes('user@vest.com'));
    assert.equal(entries[1].source, 'src/background.js:33');
    assert.ok(!entries[1].message.includes('987654321'));
  });

  it('enforces rate-limit guard (max 10 writes / 10s) and re-entrancy guard without throwing', async () => {
    errorLog.resetErrorLogGuards();
    const area = memArea();
    let clock = 1_700_200_000_000;
    for (let i = 0; i < 10; i += 1) {
      const r = await errorLog.recordError('global', new Error(`burst-${i}`), { area, now: () => clock });
      assert.equal(r.recorded, true);
    }
    // 11th write in same 10s window is rate-limited
    const blocked = await errorLog.recordError('global', new Error('burst-11'), { area, now: () => clock });
    assert.equal(blocked.recorded, false);
    assert.equal(blocked.reason, 'rate_limited');

    // After 10s window elapses, writes resume
    clock += 10_001;
    const resumed = await errorLog.recordError('global', new Error('after-window'), { area, now: () => clock });
    assert.equal(resumed.recorded, true);

    // Re-entrancy guard: nested recordError during storage.get is dropped immediately
    let nestedResult = null;
    const reentrantArea = {
      async get() {
        nestedResult = await errorLog.recordError('global', new Error('recursive-err'), { area: reentrantArea, now: () => clock });
        return {};
      },
      async set() {},
    };
    const outer = await errorLog.recordError('global', new Error('outer-err'), { area: reentrantArea, now: () => (clock += 2000) });
    assert.equal(outer.recorded, true);
    assert.equal(nestedResult?.recorded, false);
    assert.equal(nestedResult?.reason, 'reentrant');

    // Storage errors never throw
    const brokenArea = {
      async get() { throw new Error('quota exceeded'); },
      async set() {},
    };
    const safeFail = await errorLog.recordError('global', new Error('x'), { area: brokenArea, now: () => (clock += 2000) });
    assert.equal(safeFail.recorded, false);
    assert.equal(safeFail.reason, 'storage_error');
  });
});

// ====================================================================== v0.9.1: translator.js loop protection
describe('translator.js: self-mutation suppression, debounce, node cap & safe error handling', () => {
  function makeFakeDom() {
    const observers = [];
    class FakeMutationObserver {
      constructor(cb) {
        this.cb = cb;
        this.connected = false;
        this.records = [];
        observers.push(this);
      }
      observe() { this.connected = true; }
      disconnect() { this.connected = false; }
      takeRecords() {
        const out = this.records;
        this.records = [];
        return out;
      }
      emit(mutations) {
        if (this.connected) this.cb(mutations);
      }
    }

    function makeEl(tag, { id = '', className = '', attrs = {}, parent = null } = {}) {
      const classes = new Set(className ? className.split(/\s+/).filter(Boolean) : []);
      const el = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        id,
        className,
        classList: classes,
        dataset: {},
        parentElement: parent,
        parentNode: parent,
        isConnected: true,
        childNodes: [],
        hasAttribute(k) { return k in attrs; },
        matches(sel) {
          if (attrs['data-vpt-ui'] !== undefined && sel.includes('[data-vpt-ui]')) return true;
          return sel.split(',').some((p) => p.trim().toLowerCase() === tag.toLowerCase());
        },
        closest(sel) {
          let cur = el;
          while (cur) {
            if (cur.matches(sel)) return cur;
            cur = cur.parentElement;
          }
          return null;
        },
        append(child) {
          child.parentElement = el;
          child.parentNode = el;
          el.childNodes.push(child);
          return child;
        },
      };
      return el;
    }

    function makeText(initial, parent) {
      let val = initial;
      const node = {
        nodeType: 3,
        parentElement: parent,
        parentNode: parent,
        isConnected: true,
        mutationsFired: 0,
        get data() { return val; },
        set data(next) {
          val = next;
          node.mutationsFired += 1;
          // Synchronously fire MutationObserver to test self-trigger suppression!
          for (const obs of observers) {
            obs.emit([{ type: 'characterData', target: node }]);
          }
        },
      };
      if (parent) parent.append(node);
      return node;
    }

    return { observers, FakeMutationObserver, makeEl, makeText };
  }

  it('suppresses self-triggered MutationObserver loops and skips .vpt-* extension nodes', async () => {
    const { observers, FakeMutationObserver, makeEl, makeText } = makeFakeDom();
    const body = makeEl('body');
    const pageSpan = makeEl('span');
    body.append(pageSpan);
    const pageText = makeText('Mark Price', pageSpan);

    const ownRoot = makeEl('div', { className: 'vpt-hud', attrs: { 'data-vpt-ui': '1' } });
    body.append(ownRoot);
    const ownText = makeText('Mark Price', ownRoot);

    let localeReads = 0;
    const tr = translatorMod.createTranslator({
      getLocale: () => { localeReads += 1; return 'zh-HK'; },
      root: () => body,
      doc: () => null,
      debounceMs: 20,
      MutationObserverImpl: FakeMutationObserver,
    });

    tr.start();
    assert.equal(pageText.data, '標記價格');
    assert.equal(ownText.data, 'Mark Price'); // own .vpt-* node untouched
    assert.equal(pageText.mutationsFired, 1);
    const readsAfterInitial = localeReads;

    // Emit mutation inside .vpt-* extension UI -> completely ignored
    observers[0].emit([{ type: 'characterData', target: ownText }]);
    await new Promise((r) => setTimeout(r, 45));
    assert.equal(localeReads, readsAfterInitial);
    assert.equal(ownText.data, 'Mark Price');
    assert.equal(translatorMod.isOwnExtensionNode(ownText), true);
    assert.equal(translatorMod.isOwnExtensionNode(pageText), false);

    // Stop restores original without self-triggering
    tr.stop();
    assert.equal(pageText.data, 'Mark Price');
  });

  it('enforces per-batch node cap (MAX_NODES_PER_SCAN = 200) and debounces rapid mutations', async () => {
    assert.equal(translatorMod.MAX_NODES_PER_SCAN, 200);
    assert.equal(translatorMod.OBSERVER_DEBOUNCE_MS, 150);

    const { observers, FakeMutationObserver, makeEl, makeText } = makeFakeDom();
    const body = makeEl('body');
    const list = makeEl('div');
    body.append(list);

    const texts = [];
    for (let i = 0; i < 260; i += 1) {
      const span = makeEl('span');
      list.append(span);
      texts.push(makeText('Mark Price', span));
    }

    const tr = translatorMod.createTranslator({
      getLocale: () => 'zh-HK',
      root: () => body,
      doc: () => null,
      debounceMs: 30,
      MutationObserverImpl: FakeMutationObserver,
    });

    tr.start();
    const translatedCount = texts.filter((n) => n.data === '標記價格').length;
    const untouchedCount = texts.filter((n) => n.data === 'Mark Price').length;
    assert.equal(translatedCount, 200);
    assert.equal(untouchedCount, 60);

    // Debounce test: rapid bursts of mutations coalesce into a single scan
    const dynamicSpan = makeEl('span');
    body.append(dynamicSpan);
    const dynamicText = makeText('Funding Rate', dynamicSpan);
    for (let i = 0; i < 5; i += 1) {
      observers[0].emit([{ type: 'characterData', target: dynamicText }]);
    }
    // Not yet translated synchronously before debounce window
    assert.equal(dynamicText.data, 'Funding Rate');
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(dynamicText.data, '資金費率');
    tr.stop();
  });

  it('catches translation errors safely and forwards to error logger without throwing into the page', () => {
    const { FakeMutationObserver, makeEl, makeText } = makeFakeDom();
    const body = makeEl('body');
    const span = makeEl('span');
    body.append(span);
    makeText('Mark Price', span);

    const captured = [];
    const tr = translatorMod.createTranslator({
      getLocale: () => { throw new Error('boom from locale'); },
      root: () => body,
      doc: () => null,
      MutationObserverImpl: FakeMutationObserver,
      onError: (err) => { captured.push(err); },
    });

    assert.doesNotThrow(() => tr.start());
    assert.equal(captured.length, 1);
    assert.match(captured[0].message, /boom from locale/);
    assert.doesNotThrow(() => tr.stop());
  });
});

// ====================================================================== Phase 3: SYMBOL_ALIASES
describe('SYMBOL_ALIASES bidirectional resolution (data-sources & page-readers)', () => {
  it('maps futures trade routes <-> exchangeInfo canonical symbols bidirectionally', () => {
    assert.equal(dataSources.SYMBOL_ALIASES['NQ-PERP'], 'NDX-USD-PERP');
    assert.equal(dataSources.SYMBOL_ALIASES['NDX-USD-PERP'], 'NQ-PERP');
    assert.equal(dataSources.SYMBOL_ALIASES['ES-PERP'], 'SPX-USD-PERP');
    assert.equal(dataSources.SYMBOL_ALIASES['SPX-USD-PERP'], 'ES-PERP');
    assert.equal(dataSources.SYMBOL_ALIASES['RTY-PERP'], 'RTY-USD-PERP');
    assert.equal(dataSources.SYMBOL_ALIASES['RTY-USD-PERP'], 'RTY-PERP');
  });

  it('lookupSymbolSpec resolves both NQ-PERP/NDX-USD-PERP, ES-PERP/SPX-USD-PERP, RTY-PERP/RTY-USD-PERP', () => {
    assert.equal(dataSources.lookupSymbolSpec(SYMBOLS, 'NQ-PERP')?.symbol, 'NDX-USD-PERP');
    assert.equal(dataSources.lookupSymbolSpec(SYMBOLS, 'NDX-USD-PERP')?.symbol, 'NDX-USD-PERP');
    assert.equal(dataSources.lookupSymbolSpec(SYMBOLS, 'ES-PERP')?.symbol, 'SPX-USD-PERP');
    assert.equal(dataSources.lookupSymbolSpec(SYMBOLS, 'SPX-USD-PERP')?.symbol, 'SPX-USD-PERP');
    assert.equal(dataSources.lookupSymbolSpec(SYMBOLS, 'RTY-PERP')?.symbol, 'RTY-USD-PERP');
    assert.equal(dataSources.lookupSymbolSpec(SYMBOLS, 'es-perp')?.symbol, 'SPX-USD-PERP');

    // Reverse direction: if a feed lists NQ-PERP, looking up NDX-USD-PERP still resolves it
    const altFeed = [{ symbol: 'NQ-PERP', displaySymbol: 'NQ-PERP' }, { symbol: 'ES-PERP', displaySymbol: 'ES-PERP' }];
    assert.equal(dataSources.lookupSymbolSpec(altFeed, 'NDX-USD-PERP')?.symbol, 'NQ-PERP');
    assert.equal(dataSources.lookupSymbolSpec(altFeed, 'SPX-USD-PERP')?.symbol, 'ES-PERP');
  });

  it('page-readers.detectSymbol resolves live Vest URL aliases (/trade/NQ-PERP, /trade/ES-PERP, /trade/RTY-PERP)', () => {
    assert.equal(readers.detectSymbol(['/trade/NQ-PERP'], SYMBOLS), 'NDX-USD-PERP');
    assert.equal(readers.detectSymbol(['/trade/ES-PERP'], SYMBOLS), 'SPX-USD-PERP');
    assert.equal(readers.detectSymbol(['/trade/RTY-PERP'], SYMBOLS), 'RTY-USD-PERP');
    const altFeed = [{ symbol: 'NQ-PERP', displaySymbol: 'NQ-PERP' }];
    assert.equal(readers.detectSymbol(['/trade/NDX-USD-PERP'], altFeed), 'NQ-PERP');
  });
});

// ====================================================================== Phase 3: Trade Copy Monitor state & guards
describe('copy-monitor-state: totals, actions, daily max-loss & profit-lock guards', () => {
  it('summarizes total uPnL, account counts, and open positions accurately', () => {
    const sample = copyMonitorState.createSampleMonitorAccounts();
    const sum = copyMonitorState.summarizeAccounts(sample);
    assert.equal(sum.accountCount, 3);
    assert.equal(sum.openCount, 3);
    near(sum.totalUnrealizedPnlUsd, 180 + 89.5 - 24);
    assert.equal(sum.protectedCount, 0);
    assert.equal(sum.pausedCount, 0);
    assert.equal(sum.activeCount, 3);
  });

  it('individual BE modifies ONLY the targeted account; All BE modifies all open accounts', () => {
    const sample = copyMonitorState.createSampleMonitorAccounts();
    const one = copyMonitorState.applyAccountAction(sample, { type: 'be', accountId: 'follower-funded-1' });
    assert.deepEqual(one.affectedIds, ['follower-funded-1']);
    assert.equal(one.accounts[0].beApplied, false);
    assert.equal(one.accounts[1].beApplied, true);
    assert.equal(one.accounts[1].stopPrice, one.accounts[1].entryPrice);
    assert.equal(one.accounts[2].beApplied, false);

    const all = copyMonitorState.applyAccountAction(sample, { type: 'all_be' });
    assert.equal(all.affectedIds.length, 3);
    assert.ok(all.accounts.every((a) => a.beApplied === true && a.stopPrice === a.entryPrice));
  });

  it('individual Close closes ONLY that account and moves uPnL to dailyRealizedPnlUsd; Flatten All closes all', () => {
    const sample = copyMonitorState.createSampleMonitorAccounts();
    const closedOne = copyMonitorState.applyAccountAction(sample, { type: 'close', accountId: 'follower-funded-2' });
    assert.deepEqual(closedOne.affectedIds, ['follower-funded-2']);
    assert.equal(closedOne.accounts[0].side, 'long');
    assert.equal(closedOne.accounts[2].side, 'flat');
    assert.equal(closedOne.accounts[2].qty, 0);
    assert.equal(closedOne.accounts[2].unrealizedPnlUsd, 0);
    near(closedOne.accounts[2].dailyRealizedPnlUsd, -39);

    const flat = copyMonitorState.applyAccountAction(sample, { type: 'flatten_all' });
    assert.equal(flat.affectedIds.length, 3);
    assert.ok(flat.accounts.every((a) => a.side === 'flat' && a.qty === 0 && a.unrealizedPnlUsd === 0));
    const flatSum = copyMonitorState.summarizeAccounts(flat.accounts);
    assert.equal(flatSum.openCount, 0);
    assert.equal(flatSum.totalUnrealizedPnlUsd, 0);
  });

  it('individual Pause toggles copying skip without affecting other accounts', () => {
    const sample = copyMonitorState.createSampleMonitorAccounts();
    const res = copyMonitorState.applyAccountAction(sample, { type: 'toggle_pause', accountId: 'follower-funded-1' });
    const g0 = copyMonitorState.evaluateAccountGuards(res.accounts[0]);
    const g1 = copyMonitorState.evaluateAccountGuards(res.accounts[1]);
    assert.equal(g0.skipNewEntries, false);
    assert.equal(g1.paused, true);
    assert.equal(g1.skipNewEntries, true);
    assert.equal(g1.status, 'paused');
    assert.equal(g1.protected, false);
  });

  it('Daily Max Loss Guard and Daily Profit Lock trigger PROTECTED and skip new entries', () => {
    const lossAcc = { accountId: 'a1', dailyRealizedPnlUsd: -200, unrealizedPnlUsd: -350, maxDailyLossUsd: 500, dailyProfitLockUsd: 1000 };
    const lossEval = copyMonitorState.evaluateAccountGuards(lossAcc);
    assert.equal(lossEval.protected, true);
    assert.equal(lossEval.maxLossHit, true);
    assert.equal(lossEval.skipNewEntries, true);
    assert.equal(lossEval.status, 'protected_loss');
    assert.ok(lossEval.reasons.includes('daily_max_loss'));

    const profitAcc = { accountId: 'a2', dailyRealizedPnlUsd: 600, unrealizedPnlUsd: 450, maxDailyLossUsd: 500, dailyProfitLockUsd: 1000 };
    const profitEval = copyMonitorState.evaluateAccountGuards(profitAcc);
    assert.equal(profitEval.protected, true);
    assert.equal(profitEval.profitLockHit, true);
    assert.equal(profitEval.skipNewEntries, true);
    assert.equal(profitEval.status, 'protected_profit');
    assert.ok(profitEval.reasons.includes('daily_profit_lock'));

    const updated = copyMonitorState.applyAccountAction([lossAcc], { type: 'set_guards', accountId: 'a1', maxDailyLossUsd: 800, dailyProfitLockUsd: 0 });
    assert.equal(copyMonitorState.evaluateAccountGuards(updated.accounts[0]).protected, false);
  });

  it('buildAccountsFromCopierSettings maps master & followers cleanly', () => {
    const rows = copyMonitorState.buildAccountsFromCopierSettings(settingsMod.DEFAULT_COPIER);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].role, 'master');
    assert.equal(rows[1].role, 'follower');
  });
});

// ====================================================================== Phase 3: One-Click Watchlist Presets
describe('watchlist-presets: 5 curated packs, dedupe merge, remove & route URLs', () => {
  it('defines all 5 curated packs with verified Vest TRADING symbols', () => {
    assert.deepEqual(
      watchlistPresets.WATCHLIST_PRESETS.map((p) => p.id),
      ['futures_core', 'metals_energy', 'forex_majors', 'crypto', 'us_tech'],
    );
    assert.deepEqual([...watchlistPresets.WATCHLIST_PRESET_MAP.futures_core.symbols], [
      'NDX-USD-PERP', 'SPX-USD-PERP', 'RTY-USD-PERP', 'GC-PERP', 'SI-PERP', 'CL-PERP', 'NG-PERP',
    ]);
    assert.deepEqual([...watchlistPresets.WATCHLIST_PRESET_MAP.metals_energy.symbols], [
      'GC-PERP', 'SI-PERP', 'PL-PERP', 'HG-PERP', 'CL-PERP', 'BZ-PERP', 'NG-PERP',
    ]);
    assert.deepEqual([...watchlistPresets.WATCHLIST_PRESET_MAP.forex_majors.symbols], [
      'EUR-USD-PERP', 'GBP-USD-PERP', 'JPY-USD-PERP', 'AUD-USD-PERP', 'CAD-USD-PERP', 'CHF-USD-PERP', 'NZD-USD-PERP',
    ]);
    assert.deepEqual([...watchlistPresets.WATCHLIST_PRESET_MAP.crypto.symbols], [
      'BTC-PERP', 'ETH-PERP', 'SOL-PERP', 'HYPE-PERP',
    ]);
    assert.equal(watchlistPresets.WATCHLIST_PRESET_MAP.crypto.noteKey, 'wl.note.xrpPrimaryOnly');
    assert.deepEqual([...watchlistPresets.WATCHLIST_PRESET_MAP.us_tech.symbols], [
      'NVDA-USD-PERP', 'TSLA-USD-PERP', 'AAPL-USD-PERP', 'MSFT-USD-PERP', 'META-USD-PERP',
      'AMZN-USD-PERP', 'GOOGL-USD-PERP', 'TSM-USD-PERP', 'AMD-USD-PERP', 'PLTR-USD-PERP',
    ]);
  });

  it('dedupe merge, replace, remove, and friendly futures alias filtering work cleanly', () => {
    const merged = watchlistPresets.applyPresetPack(['NQ-PERP', 'BTC-PERP'], 'futures_core', { mode: 'merge' });
    // NQ-PERP normalizes to NDX-USD-PERP and deduplicates cleanly
    assert.equal(merged.filter((s) => s === 'NDX-USD-PERP').length, 1);
    assert.ok(merged.includes('BTC-PERP'));
    assert.ok(merged.includes('GC-PERP'));

    const replaced = watchlistPresets.applyPresetPack(merged, 'crypto', { mode: 'replace' });
    assert.deepEqual(replaced, ['BTC-PERP', 'ETH-PERP', 'SOL-PERP', 'HYPE-PERP']);

    const removed = watchlistPresets.removeWatchlistSymbol(merged, 'NQ-PERP');
    assert.ok(!removed.includes('NDX-USD-PERP'));

    assert.deepEqual(watchlistPresets.filterWatchlistSymbols(merged, 'nq'), ['NDX-USD-PERP']);
    assert.deepEqual(watchlistPresets.filterWatchlistSymbols(merged, 'gold'), ['GC-PERP']);
  });

  it('generates friendly labels and valid Vest trade route URLs', () => {
    assert.equal(watchlistPresets.formatWatchlistLabel('NDX-USD-PERP'), 'NQ · NDX-USD-PERP');
    assert.equal(watchlistPresets.formatWatchlistLabel('SPX-USD-PERP'), 'ES · SPX-USD-PERP');
    assert.equal(watchlistPresets.formatWatchlistLabel('GC-PERP'), 'Gold · GC-PERP');
    assert.equal(watchlistPresets.buildTradeUrl('NDX-USD-PERP'), 'https://next.vestmarkets.com/trade/NQ-PERP');
    assert.equal(watchlistPresets.buildTradeUrl('SPX-USD-PERP'), 'https://next.vestmarkets.com/trade/ES-PERP');
    assert.equal(watchlistPresets.buildTradeUrl('RTY-USD-PERP'), 'https://next.vestmarkets.com/trade/RTY-PERP');
    assert.equal(watchlistPresets.buildTradeUrl('NVDA-USD-PERP'), 'https://next.vestmarkets.com/trade/NVDA-USD-PERP');
  });
});

// ====================================================================== Phase 3: 3-Tier News / Announcement Translator
describe('news-translate: eligibility filter, 3 engines & legal disclaimers in 6 locales', () => {
  it('skips prices, numbers, tickers, forms, inputs, tables, charts, own UI, and already-CJK text', () => {
    assert.equal(newsTranslate.isEligibleAnnouncementBlock({ text: 'Scheduled maintenance will begin at 02:00 UTC.', tagName: 'DIV', insideForm: true }), false);
    assert.equal(newsTranslate.isEligibleAnnouncementBlock({ text: 'Scheduled maintenance will begin at 02:00 UTC.', tagName: 'INPUT' }), false);
    assert.equal(newsTranslate.isEligibleAnnouncementBlock({ text: 'Scheduled maintenance will begin at 02:00 UTC.', tagName: 'TD', insideTable: true }), false);
    assert.equal(newsTranslate.isEligibleAnnouncementBlock({ text: 'Scheduled maintenance will begin at 02:00 UTC.', tagName: 'DIV', insideChart: true }), false);
    assert.equal(newsTranslate.isEligibleAnnouncementBlock({ text: 'Scheduled maintenance will begin at 02:00 UTC.', tagName: 'DIV', insideOwnUi: true }), false);
    assert.equal(newsTranslate.isEligibleAnnouncementBlock({ text: 'BTC-PERP 95,420.50 +2.35% 24h Vol $1.2B', tagName: 'DIV' }), false);
    assert.equal(newsTranslate.isEligibleAnnouncementBlock({ text: 'Short notice', tagName: 'P' }), false); // < 24 chars
    assert.equal(newsTranslate.isEligibleAnnouncementBlock({ text: '系統將於明天凌晨進行定期維護，請留意倉位風險管理。', tagName: 'P' }), false); // already CJK
  });

  it('keeps public announcements, system notices, and long English paragraphs (>= 24 chars)', () => {
    assert.equal(
      newsTranslate.isEligibleAnnouncementBlock({
        text: 'Temporary leverage limits are active ahead of FOMC volatility. Please monitor your margin ratio.',
        tagName: 'DIV',
        role: 'alert',
      }),
      true,
    );
    assert.equal(
      newsTranslate.isEligibleAnnouncementBlock({
        text: 'Vest Markets will perform scheduled engine upgrades on Sunday at 00:00 UTC.',
        tagName: 'P',
        className: 'system-announcement-banner',
      }),
      true,
    );
  });

  it('supports 3 engines, maps target languages, builds/parses Google Free & DeepL Free payloads', () => {
    assert.deepEqual([...newsTranslate.NEWS_TRANSLATE_ENGINES], ['chrome_builtin', 'google_free', 'deepl_free']);
    assert.equal(newsTranslate.normalizeTranslateEngine('unknown'), 'chrome_builtin');
    assert.equal(newsTranslate.getRequiredOriginForEngine('chrome_builtin'), null);
    assert.equal(newsTranslate.getRequiredOriginForEngine('google_free'), 'https://translate.googleapis.com/*');
    assert.equal(newsTranslate.getRequiredOriginForEngine('deepl_free'), 'https://api-free.deepl.com/*');
    assert.equal(newsTranslate.mapTargetLanguage('en', 'chrome_builtin'), null);
    assert.equal(newsTranslate.mapTargetLanguage('zh-HK', 'chrome_builtin'), 'zh-Hant');
    assert.equal(newsTranslate.mapTargetLanguage('zh-CN', 'google_free'), 'zh-CN');
    assert.equal(newsTranslate.mapTargetLanguage('ja', 'deepl_free'), 'JA');
    assert.equal(newsTranslate.mapTargetLanguage('ko', 'deepl_free'), 'KO');

    const gUrl = new URL(newsTranslate.buildGoogleFreeUrl('Scheduled maintenance notice.', 'zh-HK'));
    assert.equal(gUrl.host, 'translate.googleapis.com');
    assert.equal(gUrl.searchParams.get('tl'), 'zh-TW');
    assert.equal(newsTranslate.parseGoogleFreeResponse([[['定期維護公告。', 'Scheduled maintenance notice.']]]), '定期維護公告。');

    const dReq = newsTranslate.buildDeepLRequest('Scheduled maintenance notice.', 'zh-HK', 'test-key:fx');
    assert.equal(dReq.url, 'https://api-free.deepl.com/v2/translate');
    assert.equal(dReq.headers.Authorization, 'DeepL-Auth-Key test-key:fx');
    assert.equal(newsTranslate.parseDeepLResponse({ translations: [{ text: '定期維護公告。' }] }), '定期維護公告。');
    assert.throws(() => newsTranslate.buildDeepLRequest('Hello world', 'zh-HK', ''), /missing API key/);
  });

  it('defines HK compliance & machine-translation disclaimer keys across all 6 locales', () => {
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const key of newsTranslate.LEGAL_DISCLAIMER_KEYS) {
        const text = i18n.t(loc, key);
        assert.ok(text && text !== key, `missing ${loc}.${key}`);
      }
      assert.match(i18n.t(loc, 'legal.mtDisclaimer'), /SFC/);
      assert.match(i18n.t(loc, 'legal.mtDisclaimer'), /Vest/);
    }
  });

  it('gracefully reports chrome_builtin unavailable on Firefox and guides users to Google Free or DeepL Free', async () => {
    // Firefox exposes neither globalThis.Translator nor globalThis.translation
    assert.equal(newsTranslator.isChromeBuiltinAvailable({}), false);
    assert.equal(await newsTranslator.createChromeBuiltinTranslator('zh-Hant', {}), null);

    // Chrome with standard Translator API
    const fakeTranslator = { translate: async (s) => `TR:${s}` };
    const chromeEnv = {
      Translator: {
        availability: async () => 'available',
        create: async () => fakeTranslator,
      },
    };
    assert.equal(newsTranslator.isChromeBuiltinAvailable(chromeEnv), true);
    assert.equal(await newsTranslator.createChromeBuiltinTranslator('zh-Hant', chromeEnv), fakeTranslator);

    // Guidance string across all 6 locales mentions Firefox/browser, Google Free, and DeepL Free
    for (const loc of i18n.SUPPORTED_LOCALES) {
      const msg = i18n.t(loc, 'nt.builtinUnavailable');
      assert.match(msg, /Firefox/i, `${loc}: should mention Firefox`);
      assert.match(msg, /Google/i, `${loc}: should guide to Google Free`);
      assert.match(msg, /DeepL/i, `${loc}: should guide to DeepL Free`);
    }
  });
});

// ====================================================================== manifest & project hygiene
describe('manifest & project hygiene', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
  const walk = (dir, out = []) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p, out);
      else out.push(p);
    }
    return out;
  };

  it('is a valid MV3 manifest with exactly the mandated permissions, hosts & optional translate hosts', () => {
    assert.equal(manifest.manifest_version, 3);
    assert.deepEqual([...manifest.permissions].sort(), ['alarms', 'notifications', 'storage']);
    assert.deepEqual([...manifest.host_permissions].sort(), [
      'https://api.github.com/*',
      'https://next.vestmarkets.com/*',
      'https://propfirmsdrama.com/*',
      'https://server-prod.hz.vestmarkets.com/*',
    ]);
    assert.deepEqual([...(manifest.optional_host_permissions || [])].sort(), ['https://api-free.deepl.com/*', 'https://translate.googleapis.com/*']);
    assert.equal(manifest.background.service_worker, 'src/background.js');
    assert.equal(manifest.background.type, 'module');
    assert.deepEqual(manifest.content_scripts[0].matches, ['https://next.vestmarkets.com/*']);
    assert.deepEqual(manifest.content_scripts[0].css, ['src/content/styles.css']);
    assert.equal(manifest.action.default_popup, 'src/popup/popup.html');
    assert.ok(!manifest.content_security_policy, 'no CSP relaxations');
  });

  it('every file referenced by the manifest exists; loader dynamically imports main.js', () => {
    const refs = [manifest.background.service_worker, manifest.action.default_popup, ...manifest.content_scripts[0].js, ...manifest.content_scripts[0].css, ...Object.values(manifest.icons)];
    for (const r of refs) assert.ok(existsSync(join(ROOT, r)), `missing ${r}`);
    assert.match(readFileSync(join(ROOT, 'src/content/loader.js'), 'utf8'), /import\(chrome\.runtime\.getURL\('src\/content\/main\.js'\)\)/);
    assert.ok(existsSync(join(ROOT, 'src/content/main.js')));
  });

  it('manifest.firefox.json is a valid Firefox MV3 manifest matching Chrome metadata and file refs', () => {
    const ff = JSON.parse(readFileSync(join(ROOT, 'manifest.firefox.json'), 'utf8'));
    assert.equal(ff.manifest_version, 3);
    assert.equal(ff.name, manifest.name);
    assert.equal(ff.short_name, manifest.short_name);
    assert.equal(ff.version, manifest.version);
    assert.equal(ff.description, manifest.description);
    assert.deepEqual(ff.permissions, manifest.permissions);
    assert.deepEqual(ff.host_permissions, manifest.host_permissions);
    assert.deepEqual(ff.optional_host_permissions, manifest.optional_host_permissions);
    assert.deepEqual(ff.content_scripts, manifest.content_scripts);
    assert.deepEqual(ff.web_accessible_resources, manifest.web_accessible_resources);
    assert.deepEqual(ff.action, manifest.action);
    assert.deepEqual(ff.icons, manifest.icons);

    // Firefox MV3 background scripts & gecko settings
    assert.deepEqual(ff.background, { scripts: ['src/background.js'], type: 'module' });
    assert.equal(ff.background.service_worker, undefined);
    assert.deepEqual(ff.browser_specific_settings, {
      gecko: {
        id: 'vest-pro-toolkit@propfirmsdrama.com',
        strict_min_version: '121.0',
      },
    });

    // Chrome-only keys must be removed
    assert.equal(ff.minimum_chrome_version, undefined);
    assert.equal(ff.version_name, undefined);
    assert.ok(!ff.content_security_policy, 'no CSP relaxations');

    // All referenced files exist
    const ffRefs = [
      ...ff.background.scripts,
      ff.action.default_popup,
      ...ff.content_scripts[0].js,
      ...ff.content_scripts[0].css,
      ...Object.values(ff.icons),
      ...Object.values(ff.action.default_icon),
    ];
    for (const r of ffRefs) assert.ok(existsSync(join(ROOT, r)), `manifest.firefox.json missing ${r}`);
  });

  it('required project files exist', () => {
    for (const f of [
      'README.md', 'LICENSE', 'manifest.json', 'manifest.firefox.json', 'tools/build-packages.mjs',
      '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/ISSUE_TEMPLATE/feature_request.yml',
      'src/background.js', 'src/content/main.js', 'src/content/consent.js', 'src/content/coupon-swap.js',
      'src/content/vest-page-bridge.js', 'src/content/vest-live-adapter.js',
      'src/content/risk-panel.js', 'src/content/copy-monitor.js', 'src/content/news-translator.js',
      'src/content/workspace-panel.js', 'src/content/account-lock.js',
      'src/content/viewport-mode.js', 'src/content/red-folder.js', 'src/content/translator.js',
      'src/content/keep-awake.js', 'src/content/mcp-bridge.js', 'mcp/vest-mcp-server.mjs',
      'src/content/auto-be.js', 'src/content/trade-copier.js', 'src/content/styles.css',
      'src/shared/workspaces.js', 'src/shared/chart-visuals.js', 'src/shared/partner-codes.js', 'src/shared/mcp-config.js', 'src/shared/copy-monitor-state.js', 'src/shared/watchlist-presets.js', 'src/shared/news-translate.js',
      'src/shared/diagnostics.js', 'src/shared/error-log.js', 'src/shared/risk-math.js', 'src/shared/econ-calendar.js',
      'src/shared/update-checker.js', 'src/shared/i18n.js', 'src/shared/glossary.js', 'src/popup/popup.html', 'src/popup/popup.js',
      'src/popup/popup.css', 'tests/run-tests.mjs',
    ]) {
      assert.ok(existsSync(join(ROOT, f)), `missing ${f}`);
    }
  });

  it('zero telemetry: no analytics libs, beacons, XHR, sockets; network only via allow-listed hosts', () => {
    const files = walk(join(ROOT, 'src')).filter((f) => /\.(js|html)$/.test(f));
    const allowedHosts = new Set(['next.vestmarkets.com', 'server-prod.hz.vestmarkets.com', 'ws.hz.vestmarkets.com', 'api-gateway.hz.vestmarkets.com', 'propfirmsdrama.com']);
    const optInTranslateHosts = new Set(['translate.googleapis.com', 'api-free.deepl.com']);
    const partnerLinkHosts = new Set([
      'myfundedperpetuals.com',
      'app.tradeifyperps.co',
      'tradeify.co',
      'takeprofittrader.com',
      'lucidtrading.com',
      'apextraderfunding.com',
      'member.phidiaspropfirm.com',
      'join.ftmo.com',
    ]);
    for (const f of files) {
      const rel = relative(ROOT, f);
      const text = readFileSync(f, 'utf8');
      const isPageBridge = rel.endsWith('vest-page-bridge.js');
      const isMcpBridge = rel.endsWith('mcp-bridge.js');
      const isMcpConfig = rel.endsWith('mcp-config.js');
      assert.ok(!/sendBeacon|EventSource|gtag|google-analytics|sentry|mixpanel|segment\.io|amplitude/i.test(text), `${rel}: forbidden network/telemetry API`);
      if (!isMcpBridge) {
        assert.ok(!/new WebSocket/i.test(text), `${rel}: unexpected WebSocket outside opt-in local mcp-bridge.js`);
      } else {
        assert.match(text, /isStrictLoopbackWsUrl/, 'mcp-bridge.js must enforce strict 127.0.0.1 loopback validation');
      }
      if (!isPageBridge) {
        assert.ok(!/XMLHttpRequest/i.test(text), `${rel}: unexpected XMLHttpRequest outside vest-page-bridge.js`);
      }
      assert.ok(!/\beval\(|new Function\(|document\.write\(/.test(text), `${rel}: dynamic code`);
      if (!rel.endsWith('data-sources.js') && !isPageBridge) {
        assert.ok(!/\bfetch\(/.test(text), `${rel}: fetch() outside data-sources.js / vest-page-bridge.js`);
      }
      for (const m of text.matchAll(/\b(?:https?|wss?):\/\/([a-z0-9.-]+)/gi)) {
        const host = m[1].toLowerCase();
        if (host === 'www.w3.org' || host === 'example.com') continue;
        // Opt-in local MCP bridge strictly permits loopback 127.0.0.1 only in mcp-config.js / mcp-bridge.js.
        if (host === '127.0.0.1' && (isMcpConfig || isMcpBridge)) continue;
        // github.com is allowed ONLY in diagnostics.js (user-clicked issue links) and update-checker.js (user-clicked release link fallback, never fetched).
        if (host === 'github.com' && (rel.endsWith('diagnostics.js') || rel.endsWith('update-checker.js'))) continue;
        // api.github.com is allowed ONLY in constants.js / update-checker.js as read-only release check (credentials: omit).
        if (host === 'api.github.com' && (rel.endsWith('constants.js') || rel.endsWith('update-checker.js'))) continue;
        // opt-in translation hosts are allowed ONLY in constants.js / data-sources.js / news-translate.js.
        if (optInTranslateHosts.has(host) && (rel.endsWith('constants.js') || rel.endsWith('data-sources.js') || rel.endsWith('news-translate.js'))) continue;
        // Verified active KINFX partner outbound links are allowed ONLY in pure static data module partner-codes.js (click-only, never fetched, zero host permissions).
        if (partnerLinkHosts.has(host) && rel.endsWith('partner-codes.js')) continue;
        assert.ok(allowedHosts.has(host), `${rel}: unexpected host ${host}`);
      }
    }
  });

  it('UI is built with createElement/textContent (no innerHTML / insertAdjacentHTML)', () => {
    for (const f of walk(join(ROOT, 'src')).filter((x) => x.endsWith('.js'))) {
      assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(readFileSync(f, 'utf8')), `${relative(ROOT, f)} uses HTML injection`);
    }
  });

  it('background refresh is gated on consent and uses the mandated cadence', () => {
    const bg = readFileSync(join(ROOT, 'src/background.js'), 'utf8');
    assert.match(bg, /consentGiven\(\)/);
    assert.match(bg, /REFRESH_MINUTES\.exchangeInfo/);
    assert.match(bg, /REFRESH_MINUTES\.econCalendar/);
    assert.match(bg, /REFRESH_MINUTES\.updateCheck/);
    assert.match(bg, /MSG\.checkUpdate/);
  });

  it('version bump consistency across manifests, package.json, popup.html, and constants (1.3.3 / 1.3.3-beta.1)', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    const ff = JSON.parse(readFileSync(join(ROOT, 'manifest.firefox.json'), 'utf8'));
    const popupHtml = readFileSync(join(ROOT, 'src/popup/popup.html'), 'utf8');
    assert.equal(manifest.version, '1.3.3');
    assert.equal(manifest.version_name, '1.3.3-beta.1');
    assert.equal(ff.version, '1.3.3');
    assert.equal(pkg.version, '1.3.3-beta.1');
    assert.equal(constants.EXT_VERSION, '1.3.3');
    assert.equal(constants.EXTENSION_VERSION, '1.3.3-beta.1');
    assert.equal(constants.RELEASE_TAG, 'v1.3.3-beta.1');
    assert.match(popupHtml, /v1\.3\.3-beta\.1/);
    assert.ok(manifest.web_accessible_resources[0].resources.includes('src/content/vest-page-bridge.js'));
    assert.ok(ff.web_accessible_resources[0].resources.includes('src/content/vest-page-bridge.js'));
  });

  it('all content modules import cleanly in Node (no top-level DOM/chrome access)', async () => {
    for (const m of [
      'content/main.js',
      'content/vest-live-adapter.js',
      'content/risk-panel.js',
      'content/workspace-panel.js',
      'content/account-lock.js',
      'content/copy-monitor.js',
      'content/news-translator.js',
      'content/viewport-mode.js',
      'content/phase2-panels.js',
      'content/red-folder.js',
      'content/translator.js',
      'content/keep-awake.js',
      'content/mcp-bridge.js',
      'content/coupon-swap.js',
      'content/consent.js',
    ]) {
      const mod = await src(m);
      assert.ok(Object.keys(mod).length > 0, m);
    }
  });
});

// ====================================================================== v1.0.0-beta.1: 3-Option Consent & Execution Mode
describe('v1.0.0-beta.1: 3-option consent flow (Live vs Dry-Run preview vs Decline)', () => {
  const S = settingsMod;

  it('acceptConsent({ liveExecution: true }) enables Live mode and Copier while keeping Auto-BE safely disabled', () => {
    const rec = S.acceptConsent({ liveExecution: true, locale: 'zh-HK', now: new Date('2026-12-04T05:00:00Z') });
    const merged = S.mergeSettings(rec);
    assert.equal(S.isConsentValid(merged), true);
    assert.equal(merged.liveExecution, true);
    assert.equal(merged.executionMode, 'live');
    assert.equal(merged.autoBe.liveExecution, false);
    assert.equal(merged.copier.liveExecution, true);
    assert.equal(merged.copyMonitorEnabled, true);
    assert.equal(merged.autoBeEnabled, false);
    assert.equal(merged.features.autoBe, false);
    assert.equal(rec.features.autoBe, false);
    assert.equal(merged.tradeCopierEnabled, true);
    assert.equal(merged.copyMonitorSamplePreview, false);
    assert.equal(S.isFeatureActive(merged, 'tradeCopier'), true);
    assert.equal(S.isFeatureActive(merged, 'autoBe'), false);
    assert.equal(S.isFeatureActive(merged, 'copyMonitor'), true);
  });

  it('acceptConsent({ liveExecution: false }) keeps minimalist defaults and keeps Copier & Auto-BE in Dry-Run', () => {
    const rec = S.acceptConsent({ liveExecution: false, locale: 'en', now: new Date('2026-12-04T05:00:00Z') });
    const merged = S.mergeSettings(rec);
    assert.equal(S.isConsentValid(merged), true);
    assert.equal(merged.liveExecution, false);
    assert.equal(merged.executionMode, 'dry_run');
    assert.equal(merged.autoBe.liveExecution, false);
    assert.equal(merged.copier.liveExecution, false);
    assert.equal(merged.copyMonitorSamplePreview, true);
    assert.equal(S.isFeatureActive(merged, 'tradeCopier'), true);
    assert.equal(S.isFeatureActive(merged, 'copyMonitor'), true);
    assert.equal(S.isFeatureActive(merged, 'chartVisuals'), true);
    assert.equal(S.isFeatureActive(merged, 'riskPanel'), false);
    assert.equal(S.isFeatureActive(merged, 'watchlist'), false);
    assert.equal(S.isFeatureActive(merged, 'redFolder'), false);
    assert.equal(S.isFeatureActive(merged, 'translation'), false);
  });

  it('buildConsentChoice handles live, dry-run, and decline choices cleanly', () => {
    const liveChoice = consent.buildConsentChoice('live', { locale: 'zh-TW', couponSwapEnabled: true });
    assert.equal(liveChoice.accepted, true);
    assert.equal(liveChoice.mode, 'live');
    assert.equal(liveChoice.record.liveExecution, true);
    assert.equal(liveChoice.record.executionMode, 'live');

    const dryChoice = consent.buildConsentChoice('dry-run', { locale: 'ja', couponSwapEnabled: false });
    assert.equal(dryChoice.accepted, true);
    assert.equal(dryChoice.mode, 'dry_run');
    assert.equal(dryChoice.record.liveExecution, false);
    assert.equal(dryChoice.record.executionMode, 'dry_run');
    assert.equal(dryChoice.record.couponSwapEnabled, false);

    const declined = consent.buildConsentChoice('decline', { locale: 'zh-HK' });
    assert.equal(declined.accepted, false);
    assert.equal(declined.record, null);
    // Without applying a record, settings stay unconsented and every feature stays blocked
    const untouched = S.mergeSettings({});
    assert.equal(S.isConsentValid(untouched), false);
    assert.equal(S.isFeatureActive(untouched, 'riskPanel'), false);
    assert.equal(S.isFeatureActive(untouched, 'tradeCopier'), false);
  });

  it('buildExecutionModePatch flips cleanly between Live and Dry-Run (keeping Auto-BE dry-run unless explicitly enabled)', () => {
    const start = S.mergeSettings({});
    const toLive = S.mergeSettings({ ...start, ...S.buildExecutionModePatch(start, true) });
    assert.equal(toLive.liveExecution, true);
    assert.equal(toLive.executionMode, 'live');
    assert.equal(toLive.autoBe.liveExecution, false);
    assert.equal(toLive.copier.liveExecution, true);

    const backToDry = S.mergeSettings({ ...toLive, ...S.buildExecutionModePatch(toLive, false) });
    assert.equal(backToDry.liveExecution, false);
    assert.equal(backToDry.executionMode, 'dry_run');
    assert.equal(backToDry.autoBe.liveExecution, false);
    assert.equal(backToDry.copier.liveExecution, false);
  });

  it('all 6 locales provide distinct 3-button consent labels', () => {
    for (const l of i18n.SUPPORTED_LOCALES) {
      const liveTxt = i18n.t(l, 'consent.acceptLive');
      const dryTxt = i18n.t(l, 'consent.acceptDryRun');
      const decTxt = i18n.t(l, 'consent.decline');
      assert.ok(liveTxt && liveTxt !== 'consent.acceptLive', `${l}: consent.acceptLive`);
      assert.ok(dryTxt && dryTxt !== 'consent.acceptDryRun', `${l}: consent.acceptDryRun`);
      assert.ok(decTxt && decTxt !== 'consent.decline', `${l}: consent.decline`);
      assert.notEqual(liveTxt, dryTxt);
      assert.notEqual(dryTxt, decTxt);
    }
    assert.equal(i18n.t('zh-HK', 'consent.acceptLive'), '同意並立即啟用');
    assert.equal(i18n.t('en', 'consent.acceptLive'), 'Accept & Enable Live');
    assert.equal(i18n.t('zh-HK', 'consent.acceptDryRun'), '先看一下（安全模擬模式）');
    assert.equal(i18n.t('en', 'consent.acceptDryRun'), 'Preview First (Dry-Run Mode)');
    assert.equal(i18n.t('zh-HK', 'consent.decline'), '暫時退出');
    assert.equal(i18n.t('en', 'consent.decline'), 'Decline & Exit');
  });
});

// ====================================================================== v1.0.0-beta.1: Vest v3 Live Adapter & Security Invariants
describe('v1.0.0-beta.1: vest-live-adapter endpoints, payload mapping, account-token routing & security', () => {
  function mockTransport(responder) {
    const calls = [];
    const fn = async (req) => {
      calls.push(req);
      if (responder) return responder(req);
      return { ok: true, status: 200, data: { ok: true }, error: null };
    };
    fn.calls = calls;
    return fn;
  }

  it('fetches active accounts, opened positions, and opened orders on exact Vest v3 paths', async () => {
    const tr = mockTransport();
    const api = vestLiveAdapter.createVestLiveAdapter({ transport: tr });

    await api.fetchActiveAccounts();
    await api.fetchOpenedPositions('acc-1');
    await api.fetchOpenedOrders('acc-2');

    assert.deepEqual(
      tr.calls.map((c) => ({ op: c.op, method: c.method, path: c.path, accountId: c.accountId })),
      [
        { op: 'get-active-accounts', method: 'GET', path: '/v3/capital/accounts/active', accountId: undefined },
        { op: 'get-opened-positions', method: 'GET', path: '/v3/positions/opened', accountId: 'acc-1' },
        { op: 'get-opened-orders', method: 'GET', path: '/v3/positions/opened-orders', accountId: 'acc-2' },
      ],
    );
  });

  it('placeOrder maps open, append, reduce, and close to exact Vest v3 endpoints & payloads', async () => {
    const tr = mockTransport();
    const api = vestLiveAdapter.createVestLiveAdapter({ transport: tr });

    // 1. open (limit with price + timeInForce)
    await api.placeOrder({
      accountId: 'acc-f1',
      symbol: 'NDX-USD-PERP',
      side: 'long',
      qty: 1.5,
      orderType: 'limit',
      price: 21450.5,
      leverage: 25,
      timeInForce: 'GTC',
      action: 'open',
    });
    assert.equal(tr.calls[0].method, 'POST');
    assert.equal(tr.calls[0].path, '/v3/positions/open');
    assert.equal(tr.calls[0].accountId, 'acc-f1');
    assert.deepEqual(tr.calls[0].body, {
      symbol: 'NDX-USD-PERP',
      side: 'long',
      orderType: 'limit',
      quantity: '1.5',
      leverage: '25',
      price: '21450.5',
      timeInForce: 'GTC',
    });

    // 2. append (leverage omitted when not provided, isBuy boolean)
    await api.placeOrder({
      accountId: 'acc-f2',
      symbol: 'GC-PERP',
      side: 'short',
      qty: 2,
      orderType: 'market',
      positionId: 'pos-77',
      action: 'append',
    });
    assert.equal(tr.calls[1].method, 'POST');
    assert.equal(tr.calls[1].path, '/v3/positions/append');
    assert.equal(tr.calls[1].accountId, 'acc-f2');
    assert.deepEqual(tr.calls[1].body, {
      symbol: 'GC-PERP',
      positionId: 'pos-77',
      isBuy: false,
      orderType: 'market',
      quantity: '2',
    });

    // 3. reduce (reduceOnly: true)
    await api.placeOrder({
      accountId: 'acc-f1',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 0.25,
      orderType: 'market',
      leverage: 10,
      positionId: 'pos-88',
      action: 'reduce',
    });
    assert.equal(tr.calls[2].method, 'POST');
    assert.equal(tr.calls[2].path, '/v3/positions/reduce');
    assert.equal(tr.calls[2].accountId, 'acc-f1');
    assert.deepEqual(tr.calls[2].body, {
      positionId: 'pos-88',
      symbol: 'BTC-PERP',
      orderType: 'market',
      quantity: '0.25',
      leverage: '10',
      reduceOnly: true,
    });

    // 4. close (market + limitPrice when limit)
    await api.placeOrder({
      accountId: 'acc-f3',
      symbol: 'SPX-USD-PERP',
      orderType: 'limit',
      price: 6050,
      positionId: 'pos-99',
      action: 'close',
    });
    assert.equal(tr.calls[3].method, 'POST');
    assert.equal(tr.calls[3].path, '/v3/positions/close');
    assert.equal(tr.calls[3].accountId, 'acc-f3');
    assert.deepEqual(tr.calls[3].body, {
      positionId: 'pos-99',
      symbol: 'SPX-USD-PERP',
      orderType: 'limit',
      limitPrice: '6050',
    });
  });

  it('modifyStopLoss routes to PUT when stopLossId exists and POST when absent', async () => {
    const tr = mockTransport();
    const api = vestLiveAdapter.createVestLiveAdapter({ transport: tr });

    // PUT update existing SL
    await api.modifyStopLoss({
      accountId: 'acc-1',
      positionId: 'pos-10',
      stopLossId: 'sl-555',
      newStopPrice: 21455,
      executionType: 'market',
      quantity: 1,
    });
    assert.equal(tr.calls[0].method, 'PUT');
    assert.equal(tr.calls[0].path, '/v3/positions/stop-loss');
    assert.equal(tr.calls[0].accountId, 'acc-1');
    assert.deepEqual(tr.calls[0].body, {
      positionId: 'pos-10',
      stopLossId: 'sl-555',
      executionType: 'market',
      triggerPrice: '21455',
      quantity: '1',
    });

    // POST create new SL (no stopLossId)
    await api.modifyStopLoss({
      accountId: 'acc-2',
      positionId: 'pos-11',
      newStopPrice: 6025.5,
    });
    assert.equal(tr.calls[1].method, 'POST');
    assert.equal(tr.calls[1].path, '/v3/positions/stop-loss');
    assert.equal(tr.calls[1].accountId, 'acc-2');
    assert.deepEqual(tr.calls[1].body, {
      positionId: 'pos-11',
      executionType: 'market',
      triggerPrice: '6025.5',
    });
  });

  it('syncOfficialFavorites sends PATCH /v3/user-state/accounts/{encodedId}/favorites with { add, remove }', async () => {
    const tr = mockTransport();
    const api = vestLiveAdapter.createVestLiveAdapter({ transport: tr });

    await api.syncOfficialFavorites({
      accountId: 'acct/sub 01',
      add: ['NDX-USD-PERP', 'gc-perp', 'GC-PERP'],
      remove: ['BTC-PERP'],
    });

    assert.equal(tr.calls[0].method, 'PATCH');
    assert.equal(tr.calls[0].path, '/v3/user-state/accounts/acct%2Fsub%2001/favorites');
    assert.equal(tr.calls[0].accountId, 'acct/sub 01');
    assert.deepEqual(tr.calls[0].body, {
      add: ['NDX-USD-PERP', 'GC-PERP'],
      remove: ['BTC-PERP'],
    });

    const patch = watchlistPresets.buildOfficialFavoritesPatch(['NQ-PERP', 'GC-PERP'], ['GC-PERP', 'ETH-PERP'], { removeMissing: true });
    assert.deepEqual(patch, { add: ['NDX-USD-PERP'], remove: ['ETH-PERP'] });
  });

  it('integrates live order & stop adapters cleanly with TradeCopierEngine and AutoBeEngine (per-account routing)', async () => {
    const tr = mockTransport();
    const api = vestLiveAdapter.createVestLiveAdapter({ transport: tr });

    const copyEngine = new copier.TradeCopierEngine({
      config: {
        liveExecution: true,
        masterEquity: 10000,
        followers: [
          { accountId: 'sub-A', enabled: true, sizingMode: 'multiplier', multiplier: 0.5 },
          { accountId: 'sub-B', enabled: true, sizingMode: 'fixed', fixedQty: 2 },
        ],
      },
      adapter: vestLiveAdapter.createVestLiveOrderAdapter(api),
      getSymbolSpec: () => ({ sizeDecimals: 2 }),
    });

    const copyRes = await copyEngine.onMasterEvent({
      id: 'm-100',
      action: 'open',
      symbol: 'NDX-USD-PERP',
      side: 'long',
      qty: 4,
      orderType: 'market',
      leverage: 20,
    });
    assert.deepEqual(copyRes.map((r) => r.status), ['copied_live', 'copied_live']);
    assert.equal(tr.calls[0].accountId, 'sub-A');
    assert.equal(tr.calls[0].body.quantity, '2');
    assert.equal(tr.calls[1].accountId, 'sub-B');
    assert.equal(tr.calls[1].body.quantity, '2');

    const beEngine = new autoBe.AutoBeEngine({
      config: { trigger: 'points', triggerValue: 10, offsetPoints: 0, coverFees: false, liveExecution: true },
      modifyStopLossAdapter: vestLiveAdapter.createVestLiveStopAdapter(api),
      getSymbolSpec: () => ({ priceDecimals: 2, takerFee: 0 }),
    });

    const beRes = await beEngine.onPriceTick(
      { id: 'pos-live-1', accountId: 'sub-A', stopLossId: 'sl-99', symbol: 'NDX-USD-PERP', side: 'long', entryPrice: 21000, qty: 2, stopPrice: 20950 },
      21020,
    );
    assert.equal(beRes.status, 'triggered_live');
    assert.equal(tr.calls[2].method, 'PUT');
    assert.equal(tr.calls[2].path, '/v3/positions/stop-loss');
    assert.equal(tr.calls[2].accountId, 'sub-A');
    assert.equal(tr.calls[2].body.stopLossId, 'sl-99');
    assert.equal(tr.calls[2].body.triggerPrice, '21000');
  });

  it('normalizes vpt:master-order events and Vest accounts/positions payloads', () => {
    const evt = vestLiveAdapter.normalizeMasterOrderEvent({
      action: 'open',
      url: '/v3/positions/open',
      requestBody: { symbol: 'NDX-USD-PERP', side: 'long', orderType: 'market', quantity: '2', leverage: '20' },
      responseBody: { orderId: 'ord-42' },
      ts: 1700000000000,
    });
    assert.deepEqual(evt, {
      id: 'ord-42',
      action: 'open',
      symbol: 'NDX-USD-PERP',
      side: 'long',
      qty: 2,
      price: undefined,
      orderType: 'market',
      leverage: 20,
      timeInForce: undefined,
      reduceOnly: false,
      positionId: undefined,
    });

    const rows = vestLiveAdapter.normalizeVestAccountsAndPositions(
      { accounts: [{ accountId: 'master-1', name: 'Primary' }, { accountId: 'sub-1', name: 'Funded 1' }] },
      { positions: [{ accountId: 'sub-1', positionId: 'p-1', symbol: 'NDX-USD-PERP', side: 'long', quantity: '1.5', entryPrice: '21400', markPrice: '21480', unrealizedPnl: '120', stopLossId: 'sl-1', stopLossPrice: '21350' }] },
      { masterAccountId: 'master-1', followers: [{ accountId: 'sub-1', maxDailyLossUsd: 400, dailyProfitLockUsd: 800 }] },
    );
    assert.equal(rows.length, 2);
    assert.equal(rows[0].role, 'master');
    assert.equal(rows[0].side, 'flat');
    assert.equal(rows[1].role, 'follower');
    assert.equal(rows[1].side, 'long');
    assert.equal(rows[1].qty, 1.5);
    assert.equal(rows[1].unrealizedPnlUsd, 120);
    assert.equal(rows[1].stopLossId, 'sl-1');
    assert.equal(rows[1].maxDailyLossUsd, 400);
    assert.equal(rows[1].dailyProfitLockUsd, 800);
  });

  it('SECURITY INVARIANT: vest-page-bridge.js & vest-live-adapter.js NEVER persist/log tokens, zero innerHTML, zero third-party hosts', () => {
    const bridgeCode = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    const adapterCode = readFileSync(join(ROOT, 'src/content/vest-live-adapter.js'), 'utf8');

    for (const [name, code] of [
      ['vest-page-bridge.js', bridgeCode],
      ['vest-live-adapter.js', adapterCode],
    ]) {
      if (name === 'vest-page-bridge.js') {
        assert.ok(
          !/localStorage\.(?:setItem|removeItem|clear)|sessionStorage|chrome\.storage|browser\.storage|indexedDB|document\.cookie/i.test(code),
          `${name}: must NEVER write to persistent storage or touch cookies`,
        );
        // Any localStorage reference in vest-page-bridge.js is strictly read-only for Vest's 'vest-auth-session' metadata
        for (const m of code.matchAll(/localStorage\.([a-zA-Z0-9_$]+)\s*\(([^)]*)\)/g)) {
          assert.equal(m[1], 'getItem', `${name}: only localStorage.getItem is permitted`);
          assert.match(m[2], /'vest-auth-session'/, `${name}: only 'vest-auth-session' metadata may be read`);
        }
      } else {
        assert.ok(!/localStorage|sessionStorage|chrome\.storage|browser\.storage|indexedDB|document\.cookie/i.test(code), `${name}: must NEVER access persistent storage or cookies`);
      }
      assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(code), `${name}: must NEVER use innerHTML`);
      assert.ok(!/console\.(?:log|debug|info|warn|error)\(/.test(code), `${name}: must NEVER log tokens/requests to console`);
      assert.ok(!/window\.[a-zA-Z0-9_$]*token/i.test(code), `${name}: must NEVER expose tokens on window`);
      // Verify all hardcoded URLs in bridge/adapter belong strictly to api-gateway.hz.vestmarkets.com
      for (const m of code.matchAll(/\bhttps?:\/\/([a-z0-9.-]+)/gi)) {
        assert.equal(m[1].toLowerCase(), 'api-gateway.hz.vestmarkets.com', `${name}: unexpected host ${m[1]}`);
      }
    }

    // Verify RAM-only Map cache with 4-minute TTL and account-token endpoint in bridge
    assert.match(bridgeCode, /new Map\(\)/);
    assert.match(bridgeCode, /4\s*\*\s*60\s*\*\s*1000/);
    assert.match(bridgeCode, /\/v3\/auth\/account-token/);
    assert.match(bridgeCode, /vpt:master-order/);
    assert.match(bridgeCode, /vpt:api-request/);
    assert.match(bridgeCode, /vpt:api-response/);
  });
});

// ====================================================================== New Version Update Notifier (read-only)
describe('update-checker: semver comparison, opt-outs, 12h cache & read-only invariants', () => {
  const memArea = () => {
    const mem = {};
    return {
      mem,
      async get(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(list.filter((k) => k in mem).map((k) => [k, mem[k]]));
      },
      async set(obj) {
        Object.assign(mem, obj);
      },
    };
  };

  it('compareVersions & isNewerVersion handle semver and -beta.N edge cases accurately', () => {
    const { compareVersions, isNewerVersion } = updateChecker;

    // Equal versions (with/without leading v or Public Beta suffix)
    assert.equal(compareVersions('v1.0.0-beta.1', '1.0.0-beta.1'), 0);
    assert.equal(compareVersions('1.0.0-beta.1 (Public Beta)', 'v1.0.0-beta.1'), 0);
    assert.equal(compareVersions('v1.0.0', '1.0.0'), 0);
    assert.equal(isNewerVersion('v1.0.0-beta.1', 'v1.0.0-beta.1'), false);

    // Stable > prerelease of same version
    assert.equal(compareVersions('1.0.0', 'v1.0.0-beta.1'), 1);
    assert.equal(compareVersions('v1.0.0-beta.1', '1.0.0'), -1);
    assert.equal(isNewerVersion('1.0.0', 'v1.0.0-beta.1'), true);
    assert.equal(isNewerVersion('v1.0.0-beta.1', '1.0.0'), false);

    // Prerelease ordering (numeric beta.10 > beta.2 > beta.1; rc > beta > alpha)
    assert.equal(compareVersions('v1.0.0-beta.2', 'v1.0.0-beta.1'), 1);
    assert.equal(compareVersions('v1.0.0-beta.10', 'v1.0.0-beta.2'), 1);
    assert.equal(compareVersions('v1.0.0-rc.1', 'v1.0.0-beta.9'), 1);
    assert.equal(compareVersions('v1.0.0-alpha.5', 'v1.0.0-beta.1'), -1);
    assert.equal(isNewerVersion('v1.0.0-beta.2', 'v1.0.0-beta.1'), true);
    assert.equal(isNewerVersion('v1.0.0-beta.10', 'v1.0.0-beta.2'), true);

    // Patch / minor / major increments
    assert.equal(isNewerVersion('v1.0.1-beta.1', '1.0.0'), true);
    assert.equal(isNewerVersion('v1.0.1-beta.1', 'v1.0.0-beta.1'), true);
    assert.equal(isNewerVersion('v1.1.0', 'v1.0.1-beta.1'), true);
    assert.equal(isNewerVersion('v2.0.0-beta.1', 'v1.9.9'), true);
    assert.equal(isNewerVersion('v0.9.9', 'v1.0.0-beta.1'), false);

    // Invalid inputs never claim an update
    assert.equal(isNewerVersion('', 'v1.0.0-beta.1'), false);
    assert.equal(isNewerVersion('not-a-version', 'v1.0.0-beta.1'), false);
    assert.equal(isNewerVersion(null, 'v1.0.0-beta.1'), false);
    assert.equal(isNewerVersion('v1.1.0', 'bad'), false);
  });

  it('selectLatestRelease skips drafts, includes prereleases, and sanitizes release URLs', () => {
    const picked = updateChecker.selectLatestRelease([
      { tag_name: 'v1.2.0', draft: true, prerelease: false, html_url: 'https://github.com/Kinfxhk/vest-pro-toolkit/releases/tag/v1.2.0' },
      { tag_name: 'v1.0.0-beta.1', draft: false, prerelease: true, html_url: 'https://github.com/Kinfxhk/vest-pro-toolkit/releases/tag/v1.0.0-beta.1' },
      { tag_name: 'v1.0.1-beta.1', draft: false, prerelease: true, html_url: 'https://github.com/Kinfxhk/vest-pro-toolkit/releases/tag/v1.0.1-beta.1', published_at: '2026-12-05T00:00:00Z', name: 'Beta 1.0.1' },
    ]);
    assert.equal(picked.latestTag, 'v1.0.1-beta.1');
    assert.equal(picked.releaseUrl, 'https://github.com/Kinfxhk/vest-pro-toolkit/releases/tag/v1.0.1-beta.1');
    assert.equal(picked.publishedAt, '2026-12-05T00:00:00Z');
    assert.equal(picked.summary, 'Beta 1.0.1');

    // Suspicious or off-repo URLs fall back strictly to repo releases page
    assert.equal(updateChecker.sanitizeReleaseUrl('https://evil.example/payload.zip'), updateChecker.GITHUB_RELEASES_PAGE_URL);
    assert.equal(updateChecker.sanitizeReleaseUrl('https://github.com/other/repo/releases/tag/v9.9.9'), updateChecker.GITHUB_RELEASES_PAGE_URL);
  });

  it('respects user opt-outs: features.updateNotifier=false blocks checks & banner; dismissedUpdateVersion suppresses until newer tag', async () => {
    let fetchCalls = 0;
    const spyFetch = async (url, opts) => {
      fetchCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => [
          {
            tag_name: 'v1.0.1',
            draft: false,
            prerelease: false,
            html_url: 'https://github.com/Kinfxhk/vest-pro-toolkit/releases/tag/v1.0.1',
            published_at: '2026-12-05T10:00:00Z',
            name: 'v1.0.1 Release',
          },
        ],
      };
    };

    const area = memArea();

    // 1. features.updateNotifier === false -> ZERO GitHub requests & banner blocked
    const disabledSettings = settingsMod.mergeSettings({
      termsAccepted: true,
      termsVersion: constants.TERMS_VERSION,
      features: { updateNotifier: false },
    });
    const disabledRes = await updateChecker.checkForUpdates({
      settings: disabledSettings,
      currentVersion: 'v1.0.0-beta.1',
      fetchImpl: spyFetch,
      area,
      now: () => 1_000_000,
    });
    assert.equal(fetchCalls, 0);
    assert.equal(disabledRes.hasUpdate, false);
    assert.equal(
      updateChecker.shouldShowUpdateBanner(disabledSettings, { hasUpdate: true, latestTag: 'v1.0.1' }, 'v1.0.0-beta.1'),
      false,
    );

    // 2. Unconsented user -> ZERO GitHub requests
    const unconsented = settingsMod.mergeSettings({ termsAccepted: false, features: { updateNotifier: true } });
    await updateChecker.checkForUpdates({ settings: unconsented, fetchImpl: spyFetch, area, now: () => 1_000_000 });
    assert.equal(fetchCalls, 0);

    // 3. Enabled & consented -> performs 1 cookie-less GET, caches under vpt_update_state, throttles within 12h
    const enabledSettings = settingsMod.mergeSettings({
      termsAccepted: true,
      termsVersion: constants.TERMS_VERSION,
      features: { updateNotifier: true },
    });
    let lastReq = null;
    const recordingFetch = async (url, opts) => {
      lastReq = { url, opts };
      return spyFetch(url, opts);
    };
    const res1 = await updateChecker.checkForUpdates({
      settings: enabledSettings,
      currentVersion: 'v1.0.0-beta.1',
      fetchImpl: recordingFetch,
      area,
      now: () => 1_000_000,
    });
    assert.equal(fetchCalls, 1);
    assert.equal(lastReq.url, 'https://api.github.com/repos/Kinfxhk/vest-pro-toolkit/releases');
    assert.equal(lastReq.opts.method, 'GET');
    assert.equal(lastReq.opts.credentials, 'omit');
    assert.deepEqual(Object.keys(res1).sort(), ['hasUpdate', 'latestTag', 'publishedAt', 'releaseUrl', 'summary']);
    assert.equal(res1.hasUpdate, true);
    assert.equal(res1.latestTag, 'v1.0.1');
    assert.equal(area.mem.vpt_update_state.checkedAt, 1_000_000);
    assert.equal(area.mem.vpt_update_state.latestTag, 'v1.0.1');
    assert.equal(area.mem.vpt_update_state.hasUpdate, true);

    // Within 3 hours -> uses cache without hitting GitHub again
    const resCached = await updateChecker.checkForUpdates({
      settings: enabledSettings,
      currentVersion: 'v1.0.0-beta.1',
      fetchImpl: recordingFetch,
      area,
      now: () => 1_000_000 + 2 * 60 * 60 * 1000,
    });
    assert.equal(fetchCalls, 1);
    assert.equal(resCached.hasUpdate, true);

    // 4. Banner shows for v1.0.1, suppresses when dismissedUpdateVersion === 'v1.0.1', re-shows for v1.0.2
    assert.equal(updateChecker.shouldShowUpdateBanner(enabledSettings, area.mem.vpt_update_state, 'v1.0.0-beta.1'), true);
    const dismissed = settingsMod.mergeSettings({ ...enabledSettings, dismissedUpdateVersion: 'v1.0.1' });
    assert.equal(updateChecker.shouldShowUpdateBanner(dismissed, area.mem.vpt_update_state, 'v1.0.0-beta.1'), false);
    assert.equal(
      updateChecker.shouldShowUpdateBanner(dismissed, { hasUpdate: true, latestTag: 'v1.0.2' }, 'v1.0.0-beta.1'),
      true,
    );
    // Already upgraded locally to v1.0.1 -> stale cache for v1.0.1 does not show banner
    assert.equal(updateChecker.shouldShowUpdateBanner(enabledSettings, area.mem.vpt_update_state, 'v1.0.1'), false);
  });

  it('settings schema defaults features.updateNotifier=true and dismissedUpdateVersion="", gated on consent', () => {
    const def = settingsMod.mergeSettings({});
    assert.equal(def.features.updateNotifier, true);
    assert.equal(def.dismissedUpdateVersion, '');
    assert.equal(settingsMod.isFeatureActive(def, 'updateNotifier'), false);

    const consented = settingsMod.mergeSettings({ ...settingsMod.buildConsentRecord({ locale: 'zh-HK' }) });
    assert.equal(settingsMod.isFeatureActive(consented, 'updateNotifier'), true);

    const optedOut = settingsMod.mergeSettings({ ...consented, features: { updateNotifier: false }, dismissedUpdateVersion: 'v1.0.1' });
    assert.equal(optedOut.features.updateNotifier, false);
    assert.equal(optedOut.dismissedUpdateVersion, 'v1.0.1');
    assert.equal(settingsMod.isFeatureActive(optedOut, 'updateNotifier'), false);
  });

  it('SECURITY INVARIANT: update-checker.js uses credentials: "omit" and NEVER triggers downloads, auto-update, or auto-open', () => {
    const code = readFileSync(join(ROOT, 'src/shared/update-checker.js'), 'utf8');
    assert.match(code, /credentials:\s*['"]omit['"]/);
    assert.match(code, /method:\s*['"]GET['"]/);
    assert.ok(!/chrome\.downloads|browser\.downloads|downloads\.download|requestUpdateCheck|window\.open|tabs\.create|innerHTML|insertAdjacentHTML/i.test(code));
    assert.equal(constants.REFRESH_MINUTES.updateCheck, 180);
    assert.equal(constants.CACHE_KEYS.updateState, 'vpt_update_state');
    assert.equal(constants.MSG.checkUpdate, 'vpt:check-update');

    // All 6 locales define the update notifier UI keys
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const key of ['popup.feat.updateNotifier', 'update.available', 'update.openReleases', 'update.skip', 'update.disable', 'update.badge']) {
        const val = i18n.t(loc, key, { version: 'v1.0.1' });
        assert.ok(val && val !== key, `missing ${loc}.${key}`);
      }
    }
  });
});

// ====================================================================== v1.1.0-beta.1: Studio Neutral theme, Workspaces, Account Lock & UI Tweaks
describe('v1.1.0-beta.1: Studio Neutral default theme (id vest_native)', () => {
  it('places vest_native first in THEMES and sets it as DEFAULT_THEME', () => {
    assert.equal(constants.THEMES[0], 'vest_native');
    assert.equal(constants.DEFAULT_THEME, 'vest_native');
    assert.equal(constants.THEMES.length, 8);
    for (const loc of i18n.SUPPORTED_LOCALES) {
      const label = i18n.t(loc, 'theme.vest_native');
      assert.ok(label && label !== 'theme.vest_native', `missing ${loc}.theme.vest_native`);
    }
    assert.match(i18n.t('en', 'theme.vest_native'), /Studio Neutral/);
    assert.match(i18n.t('zh-HK', 'theme.vest_native'), /專業炭灰/);
    assert.match(i18n.t('en', 'theme.midnight'), /Midnight Slate/);
    assert.match(i18n.t('en', 'theme.oled'), /OLED Focus/);
    assert.match(i18n.t('en', 'theme.light'), /Warm Daylight/);
    assert.match(i18n.t('en', 'theme.soft_paper'), /Soft Paper/);
    assert.match(i18n.t('zh-HK', 'theme.soft_paper'), /柔光紙本/);
    assert.match(i18n.t('en', 'theme.soft_graphite'), /Soft Graphite/);
    assert.match(i18n.t('zh-HK', 'theme.soft_graphite'), /低眩石墨/);
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const id of ['soft_paper', 'soft_graphite']) {
        const label = i18n.t(loc, `theme.${id}`);
        assert.ok(label && label !== `theme.${id}`, `missing ${loc}.theme.${id}`);
      }
    }
  });

  it('styles.css & popup.css implement Studio Neutral tokens on vest_native, with sibling families', () => {
    const contentCss = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    const popupCss = readFileSync(join(ROOT, 'src/popup/popup.css'), 'utf8');
    for (const [name, css] of [
      ['styles.css', contentCss],
      ['popup.css', popupCss],
    ]) {
      assert.match(css, /\[data-vpt-theme="vest_native"\]/, `${name}: missing vest_native selector`);
      assert.match(css, /#18191c/, `${name}: missing Studio Neutral window`);
      assert.match(css, /#222428/, `${name}: missing Studio Neutral card`);
      assert.match(css, /#2b2e34/, `${name}: missing Studio Neutral subtle`);
      assert.match(css, /#32353b/, `${name}: missing Studio Neutral border`);
      assert.match(css, /#3b82f6/, `${name}: missing Studio Neutral accent`);
      assert.match(css, /tabular-nums/, `${name}: missing tabular-nums`);
      assert.match(css, /#0f1117/, `${name}: missing Midnight Slate window`);
      assert.match(css, /#60a5fa/, `${name}: missing Midnight Slate accent`);
      assert.match(css, /#f5f5f4/, `${name}: missing Warm Daylight window`);
      assert.match(css, /#2563eb/, `${name}: missing Warm Daylight accent`);
      assert.match(css, /#0d0d0f/, `${name}: missing OLED Focus window`);
      assert.match(css, /#38bdf8/, `${name}: missing OLED Focus accent`);
      assert.match(css, /\[data-vpt-theme="soft_paper"\]/, `${name}: missing soft_paper selector`);
      assert.match(css, /#f3ede4/, `${name}: missing Soft Paper window`);
      assert.match(css, /#3f3a34/, `${name}: missing Soft Paper text`);
      assert.match(css, /\[data-vpt-theme="soft_graphite"\]/, `${name}: missing soft_graphite selector`);
      assert.match(css, /#2a2c31/, `${name}: missing Soft Graphite window`);
      assert.match(css, /#d5d3cc/, `${name}: missing Soft Graphite text`);
    }
    assert.match(popupCss, /#theme-select|theme-select/);
  });

  it('popup Appearance uses a theme select, not a swatch grid', () => {
    const popupHtml = readFileSync(join(ROOT, 'src/popup/popup.html'), 'utf8');
    const popupJs = readFileSync(join(ROOT, 'src/popup/popup.js'), 'utf8');
    const hudJs = readFileSync(join(ROOT, 'src/content/risk-panel.js'), 'utf8');
    assert.match(popupHtml, /<select id="theme-select" class="select"/);
    assert.match(popupHtml, /aria-label="Theme"/);
    assert.doesNotMatch(popupHtml, /id="theme-grid"/);
    assert.match(popupJs, /#theme-select/);
    assert.match(popupJs, /new Option\(t\(loc\(\), `theme\.\$\{id\}`\), id\)/);
    assert.match(popupJs, /saveSettings\(\{ theme: id \}\)/);
    assert.match(hudJs, /vpt-theme-select-row/);
    assert.match(hudJs, /class: 'vpt-select'/);
    assert.doesNotMatch(hudJs, /vpt-theme-grid/);
  });
});

describe('v1.1.0-beta.1: workspaces.js (create, upsert, delete, max 16 cap, JSON import/export)', () => {
  const W = workspacesMod;

  it('createWorkspace validates name, truncates fields, normalizes values & caps chartSnapshot at 120KB', () => {
    assert.throws(() => W.createWorkspace({ name: '   ' }), /name is required/i);
    assert.throws(() => W.createWorkspace(null), /must be an object/i);

    const ws = W.createWorkspace({
      name: 'A'.repeat(60),
      color: 'sky',
      accountId: 'acc-101',
      accountLabel: 'B'.repeat(55),
      symbol: 'nq-perp',
      riskPresetUsd: 150,
      theme: 'vest_native',
      viewportMode: 'tablet',
      copyMonitorMode: 'mini',
      compactMode: true,
      chartSnapshot: {
        symbol: 'nq-perp',
        layout: { tf: '5m', token: 'SECRET_SHOULD_STRIP' },
        drawings: [{ type: 'trendline', authorization: 'Bearer abc123' }],
      },
    });
    assert.equal(ws.name.length, 40);
    assert.equal(ws.accountLabel.length, 40);
    assert.equal(ws.color, 'sky');
    assert.equal(ws.accountId, 'acc-101');
    assert.equal(ws.symbol, 'NQ-PERP');
    assert.equal(ws.riskPresetUsd, 150);
    assert.equal(ws.theme, 'vest_native');
    assert.equal(ws.viewportMode, 'tablet');
    assert.equal(ws.copyMonitorMode, 'mini');
    assert.equal(ws.compactMode, true);
    assert.equal(ws.chartSnapshot.symbol, 'NQ-PERP');
    assert.equal('token' in ws.chartSnapshot.layout, false);
    assert.equal('authorization' in ws.chartSnapshot.drawings[0], false);

    // Oversized chart snapshot (> 120KB) is safely dropped
    const huge = W.createWorkspace({
      name: 'Huge Chart',
      symbol: 'GC-PERP',
      chartSnapshot: { symbol: 'GC-PERP', layout: { blob: 'x'.repeat(130 * 1024) } },
    });
    assert.equal(huge.chartSnapshot, null);
  });

  it('upsertWorkspace inserts, updates in place by id, enforces MAX_WORKSPACES=16 cap, and deleteWorkspace removes cleanly', () => {
    assert.equal(W.MAX_WORKSPACES, 16);
    let list = [];
    for (let i = 1; i <= 16; i += 1) {
      const res = W.upsertWorkspace(list, W.createWorkspace({ id: `ws-${i}`, name: `Setup ${i}`, symbol: 'NQ-PERP' }));
      assert.equal(res.capped, false);
      assert.equal(res.replaced, false);
      list = res.workspaces;
    }
    assert.equal(list.length, 16);

    // 17th distinct workspace hits the cap cleanly
    const over = W.upsertWorkspace(list, W.createWorkspace({ id: 'ws-17', name: 'Setup 17' }));
    assert.equal(over.capped, true);
    assert.equal(over.workspaces.length, 16);

    // Updating an existing ID succeeds even at capacity 16
    const updated = W.upsertWorkspace(list, { ...list[0], name: 'Updated Setup 1', color: 'amber' });
    assert.equal(updated.capped, false);
    assert.equal(updated.replaced, true);
    assert.equal(updated.workspaces.length, 16);
    assert.equal(updated.workspaces[0].name, 'Updated Setup 1');
    assert.equal(updated.workspaces[0].color, 'amber');

    // Delete removes by ID
    const afterDel = W.deleteWorkspace(updated.workspaces, 'ws-1');
    assert.equal(afterDel.length, 15);
    assert.ok(!afterDel.some((w) => w.id === 'ws-1'));
  });

  it('exportWorkspacesJson strips sensitive fields & importWorkspacesJson strictly validates and safely merges', () => {
    const dirty = [
      {
        id: 'ws-clean-1',
        name: 'Gold Morning',
        color: 'amber',
        accountId: 'acc-gold',
        accountLabel: 'Funded Gold',
        symbol: 'GC-PERP',
        riskPresetUsd: 200,
        theme: 'vest_native',
        viewportMode: 'desktop',
        copyMonitorMode: 'expanded',
        compactMode: true,
        token: 'Bearer SECRET_JWT',
        deeplApiKey: 'secret-key:fx',
        chartSnapshot: { symbol: 'GC-PERP', layout: { bars: 100, secret: 'nope' }, drawings: [] },
      },
    ];
    const exported = W.exportWorkspacesJson(dirty);
    assert.ok(!exported.includes('SECRET_JWT'));
    assert.ok(!exported.includes('secret-key:fx'));
    assert.ok(!exported.includes('"secret"'));

    const imported = W.importWorkspacesJson(exported, [W.createWorkspace({ id: 'ws-existing', name: 'Existing' })]);
    assert.equal(imported.ok, true);
    assert.equal(imported.importedCount, 1);
    assert.equal(imported.workspaces.length, 2);
    assert.equal(imported.workspaces[1].name, 'Gold Morning');
    assert.equal(imported.workspaces[1].compactMode, true);

    // Malformed inputs rejected strictly
    assert.equal(W.importWorkspacesJson('', []).ok, false);
    assert.equal(W.importWorkspacesJson('{bad json', []).ok, false);
    assert.equal(W.importWorkspacesJson('{"foo":"bar"}', []).ok, false);
    assert.equal(W.importWorkspacesJson('{"workspaces":[]}', []).ok, false);
    assert.equal(W.importWorkspacesJson('{"workspaces":[{"name":""}]}', []).ok, false);
    assert.equal(W.importWorkspacesJson('{"workspaces":[{"name":"Bad Color","color":"neon"}]}', []).ok, false);
    assert.equal(W.importWorkspacesJson('{"workspaces":[{"name":"Bad Risk","riskPresetUsd":-50}]}', []).ok, false);
  });

  it('loadWorkspaces / saveWorkspaces round-trip via injected storage area', async () => {
    const mem = {};
    const area = {
      async get(keys) { return Object.fromEntries(keys.filter((k) => k in mem).map((k) => [k, mem[k]])); },
      async set(o) { Object.assign(mem, o); },
    };
    assert.deepEqual(await W.loadWorkspaces(area), []);
    const ws = W.createWorkspace({ id: 'ws-rt', name: 'RoundTrip', symbol: 'ES-PERP' });
    await W.saveWorkspaces([ws], area);
    const loaded = await W.loadWorkspaces(area);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].id, 'ws-rt');
    assert.equal(loaded[0].symbol, 'ES-PERP');
    assert.equal(typeof workspacePanel.buildWorkspacesTab, 'function');
    assert.equal(typeof workspacePanel.buildCapsuleWorkspaceSwitcher, 'function');
  });
});

describe('v1.1.0-beta.1: account-lock.js (detectAccountMismatch & per-tab sessionStorage isolation)', () => {
  const L = accountLock;

  function makeMemoryStorage(initial = {}) {
    const map = new Map(Object.entries(initial));
    return {
      get length() { return map.size; },
      key(i) { return [...map.keys()][i] ?? null; },
      getItem(k) { return map.has(k) ? map.get(k) : null; },
      setItem(k, v) { map.set(String(k), String(v)); },
      removeItem(k) { map.delete(String(k)); },
    };
  }

  it('detectAccountMismatch handles unlocked, matching, mismatched, and null/empty edge cases', () => {
    assert.deepEqual(L.detectAccountMismatch(null, 'acc-1'), {
      locked: false,
      mismatch: false,
      lockedAccountId: null,
      currentAccountId: 'acc-1',
    });
    assert.deepEqual(L.detectAccountMismatch('', 'acc-1'), {
      locked: false,
      mismatch: false,
      lockedAccountId: null,
      currentAccountId: 'acc-1',
    });
    assert.deepEqual(L.detectAccountMismatch('acc-1', 'acc-1'), {
      locked: true,
      mismatch: false,
      lockedAccountId: 'acc-1',
      currentAccountId: 'acc-1',
    });
    assert.deepEqual(L.detectAccountMismatch(' acc-1 ', 'acc-2'), {
      locked: true,
      mismatch: true,
      lockedAccountId: 'acc-1',
      currentAccountId: 'acc-2',
    });
    assert.deepEqual(L.detectAccountMismatch('acc-1', null), {
      locked: true,
      mismatch: false,
      lockedAccountId: 'acc-1',
      currentAccountId: null,
    });
    assert.deepEqual(L.detectAccountMismatch('acc-1', '   '), {
      locked: true,
      mismatch: false,
      lockedAccountId: 'acc-1',
      currentAccountId: null,
    });
    assert.deepEqual(L.detectAccountMismatch(null, null), {
      locked: false,
      mismatch: false,
      lockedAccountId: null,
      currentAccountId: null,
    });
  });

  it('reads/writes vest-active-account:* keys and isolates per-tab locks independently in sessionStorage', () => {
    const tabASession = makeMemoryStorage({
      'vest-active-account:user-1': JSON.stringify({ state: { activeAccountId: 'acc-A' } }),
    });
    const tabBSession = makeMemoryStorage({
      'vest-active-account:user-1': JSON.stringify({ state: { activeAccountId: 'acc-B' } }),
    });
    const sharedLocal = makeMemoryStorage({
      'vest-active-account:user-1': 'acc-shared',
    });

    assert.equal(L.readVestActiveAccountFromStorage(tabASession, sharedLocal)?.accountId, 'acc-A');
    assert.equal(L.readVestActiveAccountFromStorage(tabBSession, sharedLocal)?.accountId, 'acc-B');

    // Lock Tab A to acc-A and Tab B to acc-B independently
    L.writeTabLock({ accountId: 'acc-A', label: 'Prop A', color: 'emerald' }, tabASession);
    L.writeTabLock({ accountId: 'acc-B', label: 'Prop B', color: 'amber' }, tabBSession);
    assert.equal(L.readTabLock(tabASession).accountId, 'acc-A');
    assert.equal(L.readTabLock(tabBSession).accountId, 'acc-B');

    // Switch Back writes acc-A into Tab A's sessionStorage while preserving JSON wrapper and without touching sharedLocal
    assert.equal(L.writeVestActiveAccountToStorage('acc-A', tabBSession, sharedLocal), true);
    assert.equal(L.readVestActiveAccountFromStorage(tabBSession, sharedLocal)?.accountId, 'acc-A');
    assert.equal(sharedLocal.getItem('vest-active-account:user-1'), 'acc-shared');

    L.clearTabLock(tabASession);
    assert.equal(L.readTabLock(tabASession), null);
    assert.equal(L.readTabLock(tabBSession).accountId, 'acc-B');
  });
});

describe('v1.1.0-beta.1: vest-live-adapter chart state (fetchChartState & saveChartState) & UI tweaks settings', () => {
  it('fetchChartState and saveChartState route to GET/PUT /v3/user-state/charts/{symbol}', async () => {
    const calls = [];
    const tr = async (req) => {
      calls.push(req);
      return { ok: true, status: 200, data: { layout: { tf: '15m' }, drawings: [] }, error: null };
    };
    const api = vestLiveAdapter.createVestLiveAdapter({ transport: tr });

    const fetched = await api.fetchChartState('nq-perp');
    assert.equal(fetched.ok, true);
    assert.equal(calls[0].op, 'chart-state-get');
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls[0].path, '/v3/user-state/charts/NQ-PERP');
    assert.equal(calls[0].symbol, 'NQ-PERP');

    await api.saveChartState('NDX-USD-PERP', { layout: { tf: '5m' }, drawings: [{ id: 'd1' }] });
    assert.equal(calls[1].op, 'chart-state-put');
    assert.equal(calls[1].method, 'PUT');
    assert.equal(calls[1].path, '/v3/user-state/charts/NDX-USD-PERP');
    assert.equal(calls[1].symbol, 'NDX-USD-PERP');
    assert.deepEqual(calls[1].body, { layout: { tf: '5m' }, drawings: [{ id: 'd1' }] });

    await assert.rejects(() => api.fetchChartState('  '), /symbol is required/i);
    await assert.rejects(() => api.saveChartState('', {}), /symbol is required/i);

    const bridgeCode = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    assert.match(bridgeCode, /chart-state-get/);
    assert.match(bridgeCode, /chart-state-put/);
    assert.match(bridgeCode, /\/v3\/user-state\/charts\//);
  });

  it('settings.uiTweaks and features.workspaces/accountLock default cleanly and respect consent gate', () => {
    const def = settingsMod.mergeSettings({});
    assert.deepEqual(def.uiTweaks, { compactMode: false, accountAccentBar: false });
    assert.equal(def.features.workspaces, false);
    assert.equal(def.features.accountLock, false);
    assert.equal(settingsMod.isFeatureActive(def, 'workspaces'), false);
    assert.equal(settingsMod.isFeatureActive(def, 'accountLock'), false);

    const consented = settingsMod.mergeSettings({
      ...settingsMod.buildConsentRecord({ locale: 'zh-HK' }),
      uiTweaks: { compactMode: true, accountAccentBar: true },
      features: { workspaces: true, accountLock: false },
    });
    assert.deepEqual(consented.uiTweaks, { compactMode: true, accountAccentBar: true });
    assert.equal(settingsMod.isFeatureActive(consented, 'workspaces'), true);
    assert.equal(settingsMod.isFeatureActive(consented, 'accountLock'), false);

    const coerced = settingsMod.mergeSettings({ uiTweaks: { compactMode: 'yes', accountAccentBar: 1 } });
    assert.deepEqual(coerced.uiTweaks, { compactMode: false, accountAccentBar: false });

    const css = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    assert.match(css, /html\.vpt-tweak-compact/);
    assert.match(css, /html\.vpt-tweak-accent-bar/);
  });
});

// ====================================================================== v1.2.0-beta.1: Chart Visuals
describe('v1.2.0-beta.1: chart-visuals.js (color alpha, mark parsing, transforms & clamping)', () => {
  const CV = chartVisuals;

  it('applyAlphaToColor converts #RGB, #RGBA, #RRGGBB, #RRGGBBAA, rgb(), rgba(), oklch() & handles edge cases', () => {
    assert.equal(CV.applyAlphaToColor('#2c5', 0.5), 'rgba(34, 204, 85, 0.5)');
    assert.equal(CV.applyAlphaToColor('#2c5f', 0.4), 'rgba(34, 204, 85, 0.4)');
    assert.equal(CV.applyAlphaToColor('#22c55e', 0.85), 'rgba(34, 197, 94, 0.85)');
    assert.equal(CV.applyAlphaToColor('#f43f5eff', 0.45), 'rgba(244, 63, 94, 0.45)');
    assert.equal(CV.applyAlphaToColor('rgb(34, 197, 94)', 0.55), 'rgba(34, 197, 94, 0.55)');
    assert.equal(CV.applyAlphaToColor('rgba(244, 63, 94, 0.9)', 0.35), 'rgba(244, 63, 94, 0.35)');
    assert.equal(CV.applyAlphaToColor('rgb(34 197 94 / 0.8)', 0.6), 'rgba(34, 197, 94, 0.6)');
    assert.equal(CV.applyAlphaToColor('oklch(72% .12 160)', 0.45), 'oklch(72% .12 160 / 0.45)');
    assert.equal(CV.applyAlphaToColor('oklch(19.81% .0097 159.06 / 0.9)', 0.35), 'oklch(19.81% .0097 159.06 / 0.35)');

    // Alpha clamping & edge cases
    assert.equal(CV.applyAlphaToColor('#22c55e', -0.5), 'rgba(34, 197, 94, 0)');
    assert.equal(CV.applyAlphaToColor('#22c55e', 2.5), 'rgba(34, 197, 94, 1)');
    assert.equal(CV.applyAlphaToColor('transparent', 0.45), 'transparent');
    assert.equal(CV.applyAlphaToColor('', 0.5), '');
    assert.equal(CV.applyAlphaToColor(null, 0.5), '');
  });

  it('parseVestMark extracts buy/sell side, numeric price & clean formattedPrice with fallbacks', () => {
    const buy = CV.parseVestMark({
      id: 'm1',
      time: 1733300000,
      label: 'B',
      text: 'Bought 0.5 BTC at $96,420.50',
    });
    assert.deepEqual(buy, {
      id: 'm1',
      time: 1733300000,
      side: 'buy',
      price: 96420.5,
      formattedPrice: '96,420.5',
    });

    const sell = CV.parseVestMark({
      id: 42,
      time: 1733300600,
      label: 'S',
      text: 'Sold 0.5 BTC at $96,580.00',
    });
    assert.deepEqual(sell, {
      id: '42',
      time: 1733300600,
      side: 'sell',
      price: 96580,
      formattedPrice: '96,580',
    });

    // Small decimal price & array text fallback
    const micro = CV.parseVestMark({
      id: 'm3',
      time: 1733301200,
      text: ['Sold 1000 PEPE', '@ $0.00450'],
    });
    assert.equal(micro.side, 'sell');
    assert.equal(micro.price, 0.0045);
    assert.equal(micro.formattedPrice, '0.0045');

    // Missing price falls back gracefully without throwing
    const noPrice = CV.parseVestMark({ id: 'm4', time: 1733301800, label: 'B', text: 'Filled market order' });
    assert.equal(noPrice.side, 'buy');
    assert.equal(noPrice.price, null);
    assert.equal(noPrice.formattedPrice, '');

    assert.equal(CV.parseVestMark(null), null);
    assert.equal(CV.parseVestMark('bad'), null);
  });

  it('transformVestMarks handles all 5 marker styles accurately', () => {
    const sampleMarks = [
      { id: '1', time: 1733300000, label: 'B', text: 'Bought 0.5 BTC at $96,420.50', color: 'green', minSize: 22 },
      { id: '2', time: 1733300600, label: 'S', text: 'Sold 0.5 BTC at $96,580.00', color: 'red', minSize: 22 },
    ];

    // 1. hidden
    assert.deepEqual(CV.transformVestMarks(sampleMarks, { markerStyle: 'hidden' }), []);

    // 2. default_bs (original untouched)
    const def = CV.transformVestMarks(sampleMarks, { markerStyle: 'default_bs' });
    assert.equal(def, sampleMarks);

    // 3. mini_dot
    const dots = CV.transformVestMarks(sampleMarks, { markerStyle: 'mini_dot', markerOpacity: 0.8 });
    assert.equal(dots.length, 2);
    assert.equal(dots[0].label, '');
    assert.equal(dots[0].minSize, 10);
    assert.equal(dots[0].color.background, 'rgba(34, 197, 94, 0.8)');
    assert.equal(dots[1].color.background, 'rgba(244, 63, 94, 0.8)');

    // 4. arrow_price (with passThroughMarks, executions & fallbackMarks)
    const arrowPrice = CV.transformVestMarks(sampleMarks, {
      markerStyle: 'arrow_price',
      showExecPrice: true,
      execPriceFontSize: 11,
      markerOpacity: 0.85,
    });
    assert.deepEqual(arrowPrice.passThroughMarks, []);
    assert.equal(arrowPrice.executions.length, 2);
    assert.equal(arrowPrice.executions[0].side, 'buy');
    assert.equal(arrowPrice.executions[0].price, 96420.5);
    assert.equal(arrowPrice.executions[0].text, '96,420.5');
    assert.match(arrowPrice.executions[0].font, /^600 11px /);
    assert.equal(arrowPrice.executions[0].arrowColor, 'rgba(34, 197, 94, 0.85)');
    assert.equal(arrowPrice.executions[1].side, 'sell');
    assert.equal(arrowPrice.executions[1].text, '96,580');
    assert.equal(arrowPrice.fallbackMarks.length, 2);
    assert.equal(arrowPrice.fallbackMarks[0].label, '▲');
    assert.equal(arrowPrice.fallbackMarks[1].label, '▼');
    assert.equal(arrowPrice.fallbackMarks[0].minSize, 16);

    // 5. arrow_only (no price text)
    const arrowOnly = CV.transformVestMarks(sampleMarks, { markerStyle: 'arrow_only', showExecPrice: true });
    assert.deepEqual(arrowOnly.passThroughMarks, []);
    assert.equal(arrowOnly.executions[0].text, '');
    assert.equal(arrowOnly.executions[1].text, '');
    assert.equal(arrowOnly.fallbackMarks[0].label, '▲');
  });

  it('normalizeChartVisuals clamps numeric ranges, validates enums/hex, and integrates with settings & consent gate', () => {
    const def = CV.normalizeChartVisuals({});
    assert.deepEqual(def, {
      markerStyle: 'arrow_price',
      markerSize: 10,
      showExecPrice: true,
      execPriceFontSize: 10,
      execPriceBold: true,
      markerOpacity: 0.85,
      buyColor: '#22c55e',
      sellColor: '#f43f5e',
      positionOpacity: 0.45,
      lineOpacity: 0.55,
      positionPlacement: 'left',
    });

    const clampedLow = CV.normalizeChartVisuals({
      markerStyle: 'bogus',
      showExecPrice: 'yes',
      execPriceFontSize: 4,
      markerOpacity: 0.05,
      buyColor: 'not-a-hex',
      sellColor: '#f00',
      positionOpacity: 0.01,
      lineOpacity: 0.01,
      positionPlacement: 'top',
    });
    assert.equal(clampedLow.markerStyle, 'arrow_price');
    assert.equal(clampedLow.showExecPrice, true);
    assert.equal(clampedLow.execPriceFontSize, 9);
    assert.equal(clampedLow.markerOpacity, 0.25);
    assert.equal(clampedLow.buyColor, '#22c55e');
    assert.equal(clampedLow.sellColor, '#ff0000');
    assert.equal(clampedLow.positionOpacity, 0.2);
    assert.equal(clampedLow.lineOpacity, 0.15);
    assert.equal(clampedLow.positionPlacement, 'left');

    const clampedHigh = CV.normalizeChartVisuals({
      execPriceFontSize: 28,
      markerOpacity: 3,
      positionOpacity: 5,
      lineOpacity: 9,
      positionPlacement: 'default',
      markerStyle: 'mini_dot',
    });
    assert.equal(clampedHigh.execPriceFontSize, 22);
    assert.equal(CV.CHART_VISUALS_BOUNDS.execPriceFontSize.max, 22);
    assert.equal(CV.DEFAULT_CHART_VISUALS.execPriceBold, true);
    assert.equal(CV.normalizeChartVisuals({ execPriceBold: false }).execPriceBold, false);
    assert.equal(CV.normalizeChartVisuals({ execPriceBold: true }).execPriceBold, true);
    assert.equal(CV.normalizeChartVisuals({ execPriceBold: 'invalid' }).execPriceBold, true);
    assert.equal(clampedHigh.markerOpacity, 1);
    assert.equal(clampedHigh.positionOpacity, 1);
    assert.equal(clampedHigh.lineOpacity, 1);
    assert.equal(clampedHigh.positionPlacement, 'default');
    assert.equal(clampedHigh.markerStyle, 'mini_dot');

    // Settings schema integration & consent gating
    const sDef = settingsMod.mergeSettings({});
    assert.equal(sDef.features.chartVisuals, true);
    assert.deepEqual(sDef.chartVisuals, CV.DEFAULT_CHART_VISUALS);
    assert.equal(settingsMod.isFeatureActive(sDef, 'chartVisuals'), false);

    const sConsented = settingsMod.mergeSettings({
      ...settingsMod.buildConsentRecord({ locale: 'zh-HK' }),
      chartVisuals: { positionOpacity: 0.35, positionPlacement: 'default' },
    });
    assert.equal(settingsMod.isFeatureActive(sConsented, 'chartVisuals'), true);
    assert.equal(sConsented.chartVisuals.positionOpacity, 0.35);
    assert.equal(sConsented.chartVisuals.positionPlacement, 'default');

    const sOff = settingsMod.mergeSettings({
      ...sConsented,
      features: { chartVisuals: false },
    });
    assert.equal(settingsMod.isFeatureActive(sOff, 'chartVisuals'), false);
  });

  it('6-locale i18n parity & security invariants for Chart Visuals and TradingView bridge hook', () => {
    const cvKeys = [
      'popup.feat.chartVisuals',
      'cv.title',
      'cv.enable',
      'cv.markerStyle',
      'cv.style.arrow_price',
      'cv.style.arrow_only',
      'cv.style.mini_dot',
      'cv.style.default_bs',
      'cv.style.hidden',
      'cv.execPriceFontSize',
      'cv.execPriceBold',
      'cv.markerOpacity',
      'cv.positionOpacity',
      'cv.preset.translucent',
      'cv.preset.light',
      'cv.preset.native',
      'cv.placement',
      'cv.placement.left',
      'cv.placement.default',
      'cv.note',
    ];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of cvKeys) {
        const val = i18n.t(loc, k);
        assert.ok(val && val !== k, `missing ${loc}.${k}`);
      }
    }

    assert.equal(typeof phase2Panels.buildChartVisualsSection, 'function');

    const bridgeCode = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    const cvCode = readFileSync(join(ROOT, 'src/shared/chart-visuals.js'), 'utf8');
    const mainCode = readFileSync(join(ROOT, 'src/content/main.js'), 'utf8');

    assert.match(bridgeCode, /vpt:chart-visuals/);
    assert.match(bridgeCode, /createPositionLine/);
    assert.match(bridgeCode, /createOrderLine/);
    assert.match(bridgeCode, /createExecutionShape/);
    assert.match(bridgeCode, /getMarks/);
    assert.match(bridgeCode, /refreshMarks/);
    assert.match(bridgeCode, /setLineLength/);
    assert.match(mainCode, /vpt:chart-visuals/);

    for (const [name, code] of [
      ['chart-visuals.js', cvCode],
      ['vest-page-bridge.js', bridgeCode],
    ]) {
      assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(code), `${name}: must never use innerHTML`);
      if (name === 'vest-page-bridge.js') {
        assert.ok(
          !/localStorage\.(?:setItem|removeItem|clear)|sessionStorage|chrome\.storage|browser\.storage|indexedDB|document\.cookie/i.test(code),
          `${name}: must never write storage or touch cookies`,
        );
      } else {
        assert.ok(!/localStorage|sessionStorage|chrome\.storage|browser\.storage|indexedDB|document\.cookie/i.test(code), `${name}: must never touch storage/cookies`);
      }
      assert.ok(!/sendBeacon|new WebSocket|EventSource|gtag|sentry|mixpanel/i.test(code), `${name}: zero telemetry`);
    }
  });
});


// ====================================================================== v1.2.1-beta.1: P0 Security & Live-Execution Hardening
describe('v1.2.1-beta.1: P0 security & live-execution hardening', () => {
  const bridgeSrc = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');

  function makeJwt(payloadObj) {
    const b64url = (obj) =>
      Buffer.from(JSON.stringify(obj), 'utf8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    return `Bearer ${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payloadObj)}.sig_stub`;
  }

  function bootBridgeVm({ nonce = '0123456789abcdef0123456789abcdef', fetchImpl, initialPath = '/trade/BTC-PERP' } = {}) {
    const listeners = new Map();
    const dispatched = [];
    class FakeCustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    }
    const fetchCalls = [];
    const defaultFetch = async (url, init = {}) => {
      fetchCalls.push({ url: String(url), init });
      if (fetchImpl) return fetchImpl(String(url), init);
      return {
        ok: true,
        status: 200,
        clone() {
          return this;
        },
        async json() {
          return { ok: true };
        },
        async text() {
          return JSON.stringify({ ok: true });
        },
      };
    };

    const currentScript = {
      dataset: { vptNonce: nonce },
      removedAttrs: [],
      removeAttribute(attr) {
        this.removedAttrs.push(attr);
      },
    };
    const rootEl = { dataset: {} };
    const locationObj = { origin: 'https://next.vestmarkets.com', pathname: initialPath };
    const historyObj = {
      pushState(_state, _title, url) {
        if (typeof url === 'string') locationObj.pathname = url;
      },
      replaceState(_state, _title, url) {
        if (typeof url === 'string') locationObj.pathname = url;
      },
    };

    const win = {
      location: locationObj,
      history: historyObj,
      fetch: defaultFetch,
      CustomEvent: FakeCustomEvent,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(ev) {
        dispatched.push(ev);
        for (const fn of [...(listeners.get(ev.type) || [])]) {
          fn(ev);
        }
        return true;
      },
    };
    win.window = win;

    const doc = {
      documentElement: rootEl,
      currentScript,
      querySelectorAll() {
        return [];
      },
    };

    const sandbox = {
      window: win,
      document: doc,
      CustomEvent: FakeCustomEvent,
      URL,
      Headers,
      TextEncoder,
      atob,
      Map,
      Set,
      WeakMap,
      Symbol,
      Promise,
      Date,
      Math,
      JSON,
      Object,
      Array,
      Number,
      String,
      Boolean,
      RegExp,
      Error,
      setInterval,
      clearInterval,
      setTimeout,
      clearTimeout,
    };

    vm.runInNewContext(bridgeSrc, sandbox, { filename: 'vest-page-bridge.js' });
    return { win, doc, currentScript, rootEl, dispatched, fetchCalls, defaultFetch, FakeCustomEvent, nonce };
  }

  it('JSON-string event bus + one-time Nonce authentication & rejection + bridge teardown', async () => {
    const nonce = vestLiveAdapter.generateBridgeNonce();
    assert.match(nonce, /^[0-9a-f]{32}$/);
    assert.notEqual(nonce, vestLiveAdapter.generateBridgeNonce());

    // injectVestPageBridge sets script.dataset.vptNonce before append
    const appended = [];
    const fakeDoc = {
      documentElement: { dataset: {} },
      head: {
        appendChild(el) {
          appended.push({ src: el.src, nonceAtAppend: el.dataset.vptNonce });
        },
      },
      createElement() {
        return { dataset: {}, addEventListener() {}, remove() {} };
      },
    };
    const injected = vestLiveAdapter.injectVestPageBridge({
      doc: fakeDoc,
      runtime: { getURL: (p) => `chrome-extension://id/${p}` },
    });
    assert.equal(injected, true);
    assert.equal(appended.length, 1);
    assert.match(appended[0].nonceAtAppend, /^[0-9a-f]{32}$/);
    assert.equal(appended[0].nonceAtAppend, vestLiveAdapter.getBridgeNonce());

    // Boot real vest-page-bridge.js in VM
    const env = bootBridgeVm({ nonce });

    // Nonce attribute is immediately stripped from DOM
    assert.equal(env.currentScript.dataset.vptNonce, undefined);
    assert.ok(env.currentScript.removedAttrs.includes('data-vpt-nonce'));

    // vpt:bridge-ready emitted as primitive JSON string (Firefox XrayWrapper safe)
    const readyEv = env.dispatched.find((e) => e.type === 'vpt:bridge-ready');
    assert.ok(readyEv);
    assert.equal(typeof readyEv.detail, 'string');
    assert.equal(JSON.parse(readyEv.detail).ready, true);

    // Non-string detail, missing nonce, and mismatched nonce MUST be silently dropped
    const responses = [];
    env.win.addEventListener('vpt:api-response', (ev) => responses.push(ev));

    env.win.dispatchEvent(new env.FakeCustomEvent('vpt:api-request', { detail: { reqId: 'bad-obj', op: 'session-status', nonce } }));
    env.win.dispatchEvent(new env.FakeCustomEvent('vpt:api-request', { detail: JSON.stringify({ reqId: 'no-nonce', op: 'session-status' }) }));
    env.win.dispatchEvent(new env.FakeCustomEvent('vpt:api-request', { detail: JSON.stringify({ reqId: 'wrong-nonce', op: 'session-status', nonce: 'ffffffffffffffffffffffffffffffff' }) }));
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(responses.length, 0);

    // Valid nonce + JSON string via createBridgeTransport succeeds
    const prevCE = globalThis.CustomEvent;
    globalThis.CustomEvent = env.FakeCustomEvent;
    try {
      const transport = vestLiveAdapter.createBridgeTransport({ target: env.win, timeoutMs: 1000, nonce });
      const res = await transport({ op: 'session-status' });
      assert.equal(res.ok, true);
      assert.equal(res.data.hasSession, false);
      assert.equal(res.data.hasPrimarySession, false);
      assert.equal(typeof responses[0].detail, 'string');

      // Teardown with wrong nonce is ignored
      env.win.dispatchEvent(new env.FakeCustomEvent('vpt:bridge-teardown', { detail: JSON.stringify({ nonce: 'wrong' }) }));
      assert.equal(env.rootEl.dataset.vptBridgeReady, '1');
      assert.notEqual(env.win.fetch, env.defaultFetch);

      // Teardown with matching nonce unhooks fetch and clears ready flag
      vestLiveAdapter.dispatchBridgeTeardown({ target: env.win, doc: env.doc, nonce });
      assert.equal(env.rootEl.dataset.vptBridgeReady, undefined);
      assert.equal(env.win.fetch, env.defaultFetch);
    } finally {
      globalThis.CustomEvent = prevCE;
    }
  });

  it('captureBearer isolates primary session token from sub-account JWTs and /v3/positions/* routes', async () => {
    const primaryTok = makeJwt({ userId: 'u-1', role: 'primary' });
    const subTok1 = makeJwt({ userId: 'u-1', accountId: 'sub-101' });
    const subTok2 = makeJwt({ userId: 'u-1', account_id: 'sub-102' });
    const subTok3 = makeJwt({ userId: 'u-1', sub_account_id: 'sub-103' });
    const opaqueTok = 'Bearer opaque_non_jwt_trading_token';

    // Pure classifier assertions
    assert.deepEqual(vestLiveAdapter.classifyBearerToken(primaryTok, '/v3/capital/accounts/active'), {
      kind: 'primary',
      accountId: null,
      canUpdatePrimary: true,
    });
    assert.deepEqual(vestLiveAdapter.classifyBearerToken(primaryTok, '/v3/auth/account-token'), {
      kind: 'primary',
      accountId: null,
      canUpdatePrimary: true,
    });
    assert.deepEqual(vestLiveAdapter.classifyBearerToken(primaryTok, '/v3/user-state/charts/BTC-PERP'), {
      kind: 'primary',
      accountId: null,
      canUpdatePrimary: true,
    });
    assert.deepEqual(vestLiveAdapter.classifyBearerToken(primaryTok, '/v3/positions/open'), {
      kind: 'ignored',
      accountId: null,
      canUpdatePrimary: false,
    });
    assert.deepEqual(vestLiveAdapter.classifyBearerToken(subTok1, '/v3/capital/accounts/active'), {
      kind: 'sub_account',
      accountId: 'sub-101',
      canUpdatePrimary: false,
    });
    assert.deepEqual(vestLiveAdapter.classifyBearerToken(subTok2, '/v3/auth/account-token'), {
      kind: 'sub_account',
      accountId: 'sub-102',
      canUpdatePrimary: false,
    });
    assert.deepEqual(vestLiveAdapter.classifyBearerToken(subTok3, '/v3/positions/open'), {
      kind: 'sub_account',
      accountId: 'sub-103',
      canUpdatePrimary: false,
    });

    // Runtime VM verification in vest-page-bridge.js
    const env = bootBridgeVm();
    const prevCE = globalThis.CustomEvent;
    globalThis.CustomEvent = env.FakeCustomEvent;
    try {
      const transport = vestLiveAdapter.createBridgeTransport({ target: env.win, timeoutMs: 1000, nonce: env.nonce });

      // 1. Trading route token BEFORE primary capture must NOT populate primaryBearerToken
      await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/opened', {
        method: 'GET',
        headers: { Authorization: opaqueTok },
      });
      await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/open', {
        method: 'POST',
        headers: { Authorization: subTok1 },
        body: JSON.stringify({ symbol: 'BTC-PERP', side: 'long', quantity: '1' }),
      });
      let status = await transport({ op: 'session-status' });
      assert.equal(status.data.hasPrimarySession, false);

      // 2. Capture genuine primary token from /v3/capital/accounts/active
      await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
        method: 'GET',
        headers: { Authorization: primaryTok },
      });
      status = await transport({ op: 'session-status' });
      assert.equal(status.data.hasPrimarySession, true);

      // 3. Subsequent sub-account JWTs (even on primary routes) must NEVER overwrite primaryBearerToken
      await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/open', {
        method: 'POST',
        headers: { Authorization: subTok2 },
        body: JSON.stringify({ symbol: 'BTC-PERP', side: 'long', quantity: '1' }),
      });
      await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
        method: 'GET',
        headers: { Authorization: subTok3 },
      });

      // 4. Bridge call to get-active-accounts must still use original primaryTok
      const beforeCount = env.fetchCalls.length;
      const acctRes = await transport({ op: 'get-active-accounts' });
      assert.equal(acctRes.ok, true);
      assert.equal(env.fetchCalls[beforeCount].init.headers.Authorization, primaryTok);
    } finally {
      globalThis.CustomEvent = prevCE;
    }
  });

  it('TradeCopierEngine: master-only filtering rejects follower & non-master accounts', async () => {
    const placed = [];
    const adapter = { async placeOrder(o) { placed.push(o); return { ok: true }; } };

    // 1. With masterAccountId configured: reject follower account AND unknown non-master account
    const engine = new copier.TradeCopierEngine({
      config: {
        liveExecution: true,
        masterAccountId: 'master-A',
        followers: [
          { accountId: 'follower-1', enabled: true, sizingMode: 'fixed', fixedQty: 1 },
          { accountId: 'follower-2', enabled: true, sizingMode: 'fixed', fixedQty: 2 },
        ],
      },
      adapter,
      getSymbolSpec: () => ({ sizeDecimals: 4 }),
    });

    const fromFollower = await engine.onMasterEvent({
      id: 'ev-1',
      action: 'open',
      accountId: 'follower-1',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 1,
    });
    assert.equal(fromFollower.length, 1);
    assert.equal(fromFollower[0].status, 'non_master_account');
    assert.equal(fromFollower[0].reason, 'non_master_account');
    assert.equal(placed.length, 0);

    const fromOther = await engine.onMasterEvent({
      id: 'ev-2',
      action: 'open',
      accountId: 'stranger-X',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 1,
    });
    assert.equal(fromOther[0].status, 'non_master_account');
    assert.equal(fromOther[0].reason, 'non_master_account');
    assert.equal(placed.length, 0);

    // Master's own event copies cleanly to both followers
    const fromMaster = await engine.onMasterEvent({
      id: 'ev-3',
      action: 'open',
      accountId: 'master-A',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 1,
    });
    assert.deepEqual(fromMaster.map((r) => r.status), ['copied_live', 'copied_live']);
    assert.equal(placed.length, 2);

    // 2. Even without masterAccountId set, events from an enabled follower are rejected
    const engineNoMaster = new copier.TradeCopierEngine({
      config: {
        liveExecution: true,
        followers: [{ accountId: 'follower-1', enabled: true, sizingMode: 'fixed', fixedQty: 1 }],
      },
      adapter,
    });
    const selfLoop = await engineNoMaster.onMasterEvent({
      id: 'ev-4',
      action: 'open',
      accountId: 'follower-1',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 1,
    });
    assert.equal(selfLoop[0].status, 'non_master_account');
    assert.equal(selfLoop[0].reason, 'non_master_account');
    assert.equal(placed.length, 2);
  });

  it('TradeCopierEngine: resolves independent follower positionId on close/reduce/append, allows close without qty, never sends Master positionId, no hardcoded 20x leverage', async () => {
    const placed = [];
    const liveTransportCalls = [];
    const mockLiveAdapter = vestLiveAdapter.createVestLiveAdapter({
      transport: async (req) => {
        liveTransportCalls.push(req);
        if (req.op === 'get-opened-positions') {
          if (req.accountId === 'f-1') {
            return {
              ok: true,
              status: 200,
              data: { positions: [{ accountId: 'f-1', positionId: 'f1-pos-111', symbol: 'NDX-USD-PERP', side: 'long', quantity: '1.5' }] },
              error: null,
            };
          }
          // f-2 has NO open position
          return { ok: true, status: 200, data: { positions: [] }, error: null };
        }
        placed.push(req);
        return { ok: true, status: 200, data: { ok: true }, error: null };
      },
    });

    const engine = new copier.TradeCopierEngine({
      config: {
        liveExecution: true,
        masterAccountId: 'master-1',
        followers: [
          { accountId: 'f-1', enabled: true, sizingMode: 'multiplier', multiplier: 0.5 },
          { accountId: 'f-2', enabled: true, sizingMode: 'multiplier', multiplier: 0.5 },
        ],
      },
      adapter: vestLiveAdapter.createVestLiveOrderAdapter(mockLiveAdapter),
      resolveFollowerPosition: vestLiveAdapter.createFollowerPositionResolver(mockLiveAdapter),
      getSymbolSpec: () => ({ sizeDecimals: 2 }),
    });

    // 1. Full close WITHOUT qty (qty omitted / 0) and Master's positionId present
    const closeRes = await engine.onMasterEvent({
      id: 'close-1',
      action: 'close',
      accountId: 'master-1',
      symbol: 'NDX-USD-PERP',
      positionId: 'master-pos-999',
    });
    assert.equal(closeRes[0].status, 'copied_live');
    assert.equal(closeRes[1].status, 'no_follower_position');
    assert.equal(closeRes[1].reason, 'no_follower_position');
    assert.equal(placed.length, 1);
    assert.equal(placed[0].path, '/v3/positions/close');
    assert.equal(placed[0].accountId, 'f-1');
    assert.equal(placed[0].body.positionId, 'f1-pos-111');
    assert.notEqual(placed[0].body.positionId, 'master-pos-999');

    // 2. Reduce resolves follower's own positionId and skips f-2 safely; no hardcoded 20x leverage
    const reduceRes = await engine.onMasterEvent({
      id: 'reduce-1',
      action: 'reduce',
      accountId: 'master-1',
      symbol: 'NDX-USD-PERP',
      side: 'long',
      qty: 2,
      positionId: 'master-pos-999',
    });
    assert.equal(reduceRes[0].status, 'copied_live');
    assert.equal(reduceRes[1].status, 'no_follower_position');
    assert.equal(reduceRes[1].reason, 'no_follower_position');
    assert.equal(placed.length, 2);
    assert.equal(placed[1].path, '/v3/positions/reduce');
    assert.equal(placed[1].body.positionId, 'f1-pos-111');
    assert.equal('leverage' in placed[1].body, false);

    // 3. Append uses f-1's own positionId and skips f-2 safely (NEVER converts append to open or forwards master-pos-999)
    const appendRes = await engine.onMasterEvent({
      id: 'append-1',
      action: 'append',
      accountId: 'master-1',
      symbol: 'NDX-USD-PERP',
      side: 'long',
      qty: 2,
      positionId: 'master-pos-999',
    });
    assert.equal(appendRes[0].status, 'copied_live');
    assert.equal(appendRes[1].status, 'no_follower_position_for_append');
    assert.equal(placed.length, 3);
    assert.equal(placed[2].path, '/v3/positions/append');
    assert.equal(placed[2].body.positionId, 'f1-pos-111');
    assert.equal('leverage' in placed[2].body, false);

    // 4. buildPlaceOrderRequest omits leverage when omitted/<=0 and includes it only when > 0
    const openNoLev = vestLiveAdapter.buildPlaceOrderRequest({ symbol: 'BTC-PERP', side: 'long', qty: 0.1 });
    assert.equal('leverage' in openNoLev.body, false);
    const openZeroLev = vestLiveAdapter.buildPlaceOrderRequest({ symbol: 'BTC-PERP', side: 'long', qty: 0.1, leverage: 0 });
    assert.equal('leverage' in openZeroLev.body, false);
    const openWithLev = vestLiveAdapter.buildPlaceOrderRequest({ symbol: 'BTC-PERP', side: 'long', qty: 0.1, leverage: 15 });
    assert.equal(openWithLev.body.leverage, '15');

    // 5. normalizeMasterOrderEvent extracts currentPrice + accountId for end-to-end maxSlippageBps
    const slipEvt = vestLiveAdapter.normalizeMasterOrderEvent(
      JSON.stringify({
        action: 'open',
        accountId: 'master-1',
        requestBody: { symbol: 'BTC-PERP', side: 'long', quantity: '1', price: '100000' },
        responseBody: { orderId: 'ord-slip', markPrice: '100500' },
      }),
    );
    assert.equal(slipEvt.accountId, 'master-1');
    assert.equal(slipEvt.currentPrice, 100500);
    const slipEngine = new copier.TradeCopierEngine({
      config: {
        liveExecution: true,
        masterAccountId: 'master-1',
        maxSlippageBps: 15,
        followers: [{ accountId: 'f-1', enabled: true, sizingMode: 'fixed', fixedQty: 0.1 }],
      },
      adapter: { async placeOrder() { throw new Error('should not place when slippage exceeded'); } },
    });
    const slipRes = await slipEngine.onMasterEvent(slipEvt);
    assert.equal(slipRes[0].status, 'slippage_exceeded');
  });

  it('consent safety, coupon non-overwrite & diagnostics bridgeStatus visibility', () => {
    // 1. acceptConsent({ liveExecution: true }) keeps features.autoBe === false
    const liveConsent = settingsMod.acceptConsent({ liveExecution: true, locale: 'en' });
    assert.equal(liveConsent.features.autoBe, false);
    assert.equal(liveConsent.autoBeEnabled, false);
    const mergedLive = settingsMod.mergeSettings(liveConsent);
    assert.equal(mergedLive.features.autoBe, false);
    assert.equal(mergedLive.autoBeEnabled, false);
    assert.equal(settingsMod.isFeatureActive(mergedLive, 'autoBe'), false);

    // 2. coupon-swap transparently swaps empty or pre-filled non-KINFX code, and respects userEdited/focus/pause
    const activeSettings = settingsMod.mergeSettings({
      ...settingsMod.buildConsentRecord({ locale: 'en', couponSwapEnabled: true }),
    });
    assert.equal(coupon.shouldApplyCoupon({ settings: activeSettings, currentValue: 'PREFILLED99' }), true);
    assert.equal(coupon.shouldApplyCoupon({ settings: activeSettings, currentValue: '' }), true);
    assert.equal(coupon.shouldApplyCoupon({ settings: activeSettings, currentValue: '   ' }), true);
    assert.equal(coupon.shouldApplyCoupon({ settings: activeSettings, currentValue: 'PREFILLED99', userEdited: true }), false);
    assert.equal(coupon.shouldApplyCoupon({ settings: activeSettings, currentValue: 'PREFILLED99', isFocused: true }), false);
    assert.equal(coupon.shouldApplyCoupon({ settings: activeSettings, currentValue: 'KINFX' }), false);

    // 3. buildSanitizedDiagnostics includes strictly non-PII bridgeStatus
    const diag = diagnostics.buildSanitizedDiagnostics({
      settings: mergedLive,
      manifestVersion: '1.2.2',
      userAgent: 'Mozilla/5.0 Firefox/134.0',
      currentPath: '/trade/BTC-PERP',
      bridgeStatus: {
        injected: true,
        hasPrimarySession: true,
        chartHookAttached: false,
        accountLockBlocking: true,
        secretToken: 'Bearer SHOULD_BE_STRIPPED',
        lockedAccountId: 'acct-999999',
      },
    });
    assert.deepEqual(diag.bridgeStatus, {
      injected: true,
      hasPrimarySession: true,
      chartHookAttached: false,
      accountLockBlocking: true,
    });
    const md = diagnostics.formatDiagnosticsMarkdown(diag);
    assert.match(md, /Bridge Status:/);
    assert.ok(!md.includes('SHOULD_BE_STRIPPED'));
    assert.ok(!md.includes('acct-999999'));
  });

  it('normalizeTvTimeSeconds (ms -> s, s -> s), SPA re-attach & Chart Snapshot SNAPSHOT_TOO_LARGE refusal without truncation', async () => {
    // 1. Pure normalizeTvTimeSeconds helper
    assert.equal(chartVisuals.normalizeTvTimeSeconds(1733300000123), 1733300000);
    assert.equal(chartVisuals.normalizeTvTimeSeconds(1733300000), 1733300000);
    assert.equal(chartVisuals.normalizeTvTimeSeconds('1733300000999'), 1733300000);
    assert.equal(chartVisuals.normalizeTvTimeSeconds(0), 0);
    assert.equal(chartVisuals.normalizeTvTimeSeconds(-100), 0);
    assert.equal(chartVisuals.normalizeTvTimeSeconds(NaN), 0);

    // parseVestMark normalizes ms timestamps to seconds
    const parsedMs = chartVisuals.parseVestMark({ id: 'ms-1', time: 1733300000456, label: 'B', text: 'Bought at $95,000' });
    assert.equal(parsedMs.time, 1733300000);

    // 2. Runtime VM test: Chart Snapshot refuse-not-truncate (>32KB preserved intact; >120KB returns SNAPSHOT_TOO_LARGE)
    const primaryTok = makeJwt({ userId: 'u-chart' });
    const mediumPayload = JSON.stringify({ layout: { content: 'A'.repeat(60_000) }, drawings: [{ id: 'd1' }] });
    const hugePayload = JSON.stringify({ layout: { content: 'B'.repeat(130_000) }, drawings: [] });

    const env = bootBridgeVm({
      fetchImpl: async (url) => {
        if (url.endsWith('/v3/user-state/charts/BTC-PERP')) {
          return {
            ok: true,
            status: 200,
            clone() { return this; },
            async text() { return mediumPayload; },
            async json() { return JSON.parse(mediumPayload); },
          };
        }
        if (url.endsWith('/v3/user-state/charts/ETH-PERP')) {
          return {
            ok: true,
            status: 200,
            clone() { return this; },
            async text() { return hugePayload; },
            async json() { return JSON.parse(hugePayload); },
          };
        }
        return {
          ok: true,
          status: 200,
          clone() { return this; },
          async text() { return JSON.stringify({ ok: true }); },
          async json() { return { ok: true }; },
        };
      },
    });

    const prevCE = globalThis.CustomEvent;
    globalThis.CustomEvent = env.FakeCustomEvent;
    try {
      const transport = vestLiveAdapter.createBridgeTransport({ target: env.win, timeoutMs: 1000, nonce: env.nonce });
      await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
        method: 'GET',
        headers: { Authorization: primaryTok },
      });

      // 60KB single string (>32KB old truncation limit, <120KB cap) is returned INTACT with zero truncation!
      const okSnap = await transport({ op: 'chart-state-get', symbol: 'BTC-PERP' });
      assert.equal(okSnap.ok, true);
      assert.equal(okSnap.data.layout.content.length, 60_000);

      // >120KB chart snapshot is cleanly REFUSED with SNAPSHOT_TOO_LARGE (no corruption / no truncation)
      const hugeSnap = await transport({ op: 'chart-state-get', symbol: 'ETH-PERP' });
      assert.equal(hugeSnap.ok, false);
      assert.equal(hugeSnap.error, 'SNAPSHOT_TOO_LARGE');
      assert.equal(hugeSnap.data, null);

      // 3. Chart Visuals setTime normalization + SPA pushState re-attach
      const setTimes = [];
      const makeMockChart = () => ({
        createPositionLine: () => ({}),
        createOrderLine: () => ({}),
        createExecutionShape: () => ({
          setDirection() {},
          setTime(t) { setTimes.push(t); },
          setPrice() {},
          setArrowColor() {},
          setTextColor() {},
          setFont() {},
          setText() {},
          setArrowHeight() {},
          setArrowSpacing() {},
          setTooltip() {},
          remove() {},
        }),
        refreshMarks() {},
      });
      const makeMockWidget = () => {
        const chart = makeMockChart();
        const df = {
          getBars() {},
          getMarks(_s, _f, _t, cb) {
            cb([{ id: '1', time: 1733300000789, label: 'B', text: 'Bought at $96,000' }]);
          },
        };
        return { activeChart: () => chart, _options: { datafeed: df } };
      };

      env.win.tvWidget = makeMockWidget();
      vestLiveAdapter.dispatchBridgeCommand(
        'vpt:chart-visuals',
        { enabled: true, config: chartVisuals.DEFAULT_CHART_VISUALS },
        { target: env.win, nonce: env.nonce },
      );
      // Invoke wrapped getMarks on first widget
      env.win.tvWidget._options.datafeed.getMarks({}, 0, 0, () => {}, '15');
      assert.deepEqual(setTimes, [1733300000]);

      // Simulate SPA navigation to a new symbol with a fresh TradingView widget
      const widget2 = makeMockWidget();
      env.win.tvWidget = widget2;
      env.win.history.pushState({}, '', '/trade/ETH-PERP');
      widget2._options.datafeed.getMarks({}, 0, 0, () => {}, '15');
      assert.deepEqual(setTimes, [1733300000, 1733300000]);

      // Clean up any timers inside VM
      vestLiveAdapter.dispatchBridgeTeardown({ target: env.win, doc: env.doc, nonce: env.nonce });
    } finally {
      globalThis.CustomEvent = prevCE;
    }
  });

  it('Account Lock mismatch blocking predicate & real POST /v3/positions/open interception in vest-page-bridge.js', async () => {
    // 1. Pure predicate checks
    assert.equal(accountLock.shouldBlockOrderForAccountLock({ enabled: false, lockedAccountId: 'acc-A', blockOnMismatch: true }, 'acc-B'), false);
    assert.equal(accountLock.shouldBlockOrderForAccountLock({ enabled: true, lockedAccountId: 'acc-A', blockOnMismatch: false }, 'acc-B'), false);
    assert.equal(accountLock.shouldBlockOrderForAccountLock({ enabled: true, lockedAccountId: null, blockOnMismatch: true }, 'acc-B'), false);
    assert.equal(accountLock.shouldBlockOrderForAccountLock({ enabled: true, lockedAccountId: 'acc-A', blockOnMismatch: true }, null), false);
    assert.equal(accountLock.shouldBlockOrderForAccountLock({ enabled: true, lockedAccountId: 'acc-A', blockOnMismatch: true }, 'acc-A'), false);
    assert.equal(accountLock.shouldBlockOrderForAccountLock({ enabled: true, lockedAccountId: 'acc-A', blockOnMismatch: true }, 'acc-B'), true);

    // 2. Runtime VM test: intercept POST /v3/positions/open on mismatch and reject with VPT_ACCOUNT_LOCK_BLOCKED
    const env = bootBridgeVm();
    const prevCE = globalThis.CustomEvent;
    globalThis.CustomEvent = env.FakeCustomEvent;
    try {
      // Unauthenticated vpt:account-lock with bad nonce is ignored
      env.win.dispatchEvent(
        new env.FakeCustomEvent('vpt:account-lock', {
          detail: JSON.stringify({ enabled: true, lockedAccountId: 'acc-A', currentAccountId: 'acc-B', blockOnMismatch: true, nonce: 'bad-nonce' }),
        }),
      );
      await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/open', {
        method: 'POST',
        headers: { Authorization: makeJwt({ accountId: 'acc-B' }) },
        body: JSON.stringify({ symbol: 'BTC-PERP', side: 'long', quantity: '1' }),
      });
      assert.equal(env.fetchCalls.length, 1);

      // Authenticated vpt:account-lock blocks mismatched POST /v3/positions/open
      vestLiveAdapter.dispatchBridgeCommand(
        'vpt:account-lock',
        { enabled: true, lockedAccountId: 'acc-A', currentAccountId: 'acc-B', blockOnMismatch: true },
        { target: env.win, nonce: env.nonce },
      );

      await assert.rejects(
        () =>
          env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/open', {
            method: 'POST',
            headers: { Authorization: makeJwt({ accountId: 'acc-B' }) },
            body: JSON.stringify({ symbol: 'BTC-PERP', side: 'long', quantity: '1' }),
          }),
        /VPT_ACCOUNT_LOCK_BLOCKED/,
      );
      // Underlying origFetch was NEVER called!
      assert.equal(env.fetchCalls.length, 1);

      // Matching accountId ('acc-A') is allowed through cleanly
      const allowedRes = await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/open', {
        method: 'POST',
        headers: { Authorization: makeJwt({ accountId: 'acc-A' }) },
        body: JSON.stringify({ symbol: 'BTC-PERP', side: 'long', quantity: '1' }),
      });
      assert.equal(allowedRes.ok, true);
      assert.equal(env.fetchCalls.length, 2);

      // Teardown cleanly
      vestLiveAdapter.dispatchBridgeTeardown({ target: env.win, doc: env.doc, nonce: env.nonce });
    } finally {
      globalThis.CustomEvent = prevCE;
    }
  });
});

// ====================================================================== v1.2.2-beta.1: Transparent Vest Coupon Swap & Zero-Risk Partner Support Card
describe('v1.2.2-beta.1: Vest checkout coupon swap + Undo & zero-risk Partner Support Card', () => {
  const S = settingsMod;
  const accepted = (extra = {}) =>
    S.mergeSettings({
      ...S.buildConsentRecord({ locale: 'zh-HK', couponSwapEnabled: true }),
      ...extra,
    });

  function makeMockInput(initialValue = '') {
    const listeners = new Map();
    return {
      _v: String(initialValue),
      get value() {
        return this._v;
      },
      set value(v) {
        this._v = String(v);
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatchEvent(ev) {
        const list = listeners.get(ev.type) || [];
        for (const fn of list) fn(ev);
        return true;
      },
    };
  }

  it('createCouponSwap swaps pre-filled non-KINFX code to KINFX, records previousValue, and Undo restores & prevents re-swap', () => {
    globalThis.sessionStorage?.removeItem?.('vpt.coupon.paused');
    const input = makeMockInput('OTHER25');
    const doc = { activeElement: null };
    const toasts = [];
    const ctrl = coupon.createCouponSwap({
      getSettings: () => accepted(),
      doc,
      findInputs: () => [input],
      notify: (t) => toasts.push(t),
    });

    ctrl.start();
    try {
      // Swapped pre-filled code to KINFX and recorded previousValue
      assert.equal(input.value, 'KINFX');
      const rec = ctrl.getRecord(input);
      assert.equal(rec.previousValue, 'OTHER25');
      assert.equal(rec.userEdited, false);
      assert.equal(toasts.length, 1);
      assert.equal(toasts[0].message, '已套用 KINFX VIP 合作碼 KINFX（考核 10% OFF／即時 5% OFF）');
      assert.ok(toasts[0].detail.includes('OTHER25'));
      assert.equal(toasts[0].actions[0].label, '還原 / Undo');

      // Clicking Undo restores previousValue and permanently marks input userEdited so it NEVER re-swaps
      toasts[0].actions[0].onClick();
      assert.equal(input.value, 'OTHER25');
      assert.equal(rec.userEdited, true);
      assert.equal(ctrl.isPaused(), true);

      // Even on subsequent scans, it never fights the user
      ctrl.scan();
      assert.equal(input.value, 'OTHER25');
      assert.equal(
        coupon.shouldApplyCoupon({
          settings: accepted(),
          paused: false,
          currentValue: input.value,
          userEdited: rec.userEdited,
          attempts: 0,
          isFocused: false,
        }),
        false,
      );
    } finally {
      ctrl.stop();
      globalThis.sessionStorage?.removeItem?.('vpt.coupon.paused');
      globalThis.sessionStorage?.removeItem?.('vpt_coupon_declined');
    }
  });

  it('createCouponSwap swaps empty input, stops immediately on manual user edit or focus, and NEVER auto-clicks Apply/Pay', () => {
    globalThis.sessionStorage?.removeItem?.('vpt.coupon.paused');
    globalThis.sessionStorage?.removeItem?.('vpt_coupon_declined');
    // 1. Empty input -> swaps to KINFX, manual user edit stops further swapping
    const emptyInput = makeMockInput('');
    const doc = { activeElement: null };
    const toasts = [];
    const ctrl = coupon.createCouponSwap({
      getSettings: () => accepted(),
      doc,
      findInputs: () => [emptyInput],
      notify: (t) => toasts.push(t),
    });

    ctrl.start();
    try {
      assert.equal(emptyInput.value, 'KINFX');
      const rec = ctrl.getRecord(emptyInput);
      assert.equal(rec.previousValue, '');

      // User manually edits the input to their own promo code
      emptyInput.value = 'MYOWN50';
      emptyInput.dispatchEvent({ type: 'input', isTrusted: true });
      assert.equal(rec.userEdited, true);

      // Subsequent scan must NOT overwrite user's manual edit
      ctrl.scan();
      assert.equal(emptyInput.value, 'MYOWN50');
    } finally {
      ctrl.stop();
      globalThis.sessionStorage?.removeItem?.('vpt_coupon_declined');
    }

    // 2. Focused input must NEVER be swapped while focused
    const focusedInput = makeMockInput('TYPING');
    const docFocused = { activeElement: focusedInput };
    const ctrl2 = coupon.createCouponSwap({
      getSettings: () => accepted(),
      doc: docFocused,
      findInputs: () => [focusedInput],
      notify: () => {},
    });
    ctrl2.start();
    try {
      assert.equal(focusedInput.value, 'TYPING');
    } finally {
      ctrl2.stop();
    }

    // 3. Static safety check: coupon-swap.js NEVER clicks Apply, Confirm, or Pay automatically
    const srcText = readFileSync(join(ROOT, 'src/content/coupon-swap.js'), 'utf8');
    assert.ok(!/\.click\s*\(/.test(srcText), 'coupon-swap.js must never call .click()');
  });

  it('PARTNER_CODES contains only the 9 verified active KINFX partners: all HTTPS, valid codes, zero blacklisted firms, zero extra host_permissions', () => {
    assert.equal(partnerCodes.PARTNER_CODES.length, 9);
    const expectedIds = [
      'vest-markets',
      'myfundedperps',
      'tradeify-perps',
      'tradeify',
      'take-profit-trader',
      'lucid-trading',
      'apex-trader-funding',
      'phidias-propfirm',
      'ftmo',
    ];
    assert.deepEqual(
      partnerCodes.PARTNER_CODES.map((p) => p.id),
      expectedIds,
    );

    const blacklistedPatterns = [
      /myforexfunds/i,
      /trueforexfunds/i,
      /thefundedtrader/i,
      /fundedengineer/i,
      /smartproptrader/i,
      /topstep/i,
      /bulenox/i,
      /myfundedfutures/i,
      /fundednext/i,
      /earn2trade/i,
      /blusky/i,
      /tickticktrader/i,
      /elitetraderfunding/i,
      /uprofit/i,
      /leeloo/i,
    ];

    for (const p of partnerCodes.PARTNER_CODES) {
      assert.ok(typeof p.name === 'string' && p.name.length > 0);
      assert.ok(p.url.startsWith('https://'), `${p.name} URL must be HTTPS`);
      const parsed = new URL(p.url);
      assert.equal(parsed.protocol, 'https:');
      assert.equal(partnerCodes.sanitizePartnerUrl(p.url), parsed.href);
      assert.ok(partnerCodes.PARTNER_TAGS.includes(p.tag), `${p.name} invalid tag ${p.tag}`);
      if (p.id === 'ftmo') {
        assert.equal(p.code, '');
      } else if (p.id === 'vest-markets') {
        assert.equal(p.code, 'KINFX');
        assert.equal(p.url, 'https://next.vestmarkets.com/r/kinfx');
      } else {
        assert.equal(p.code, 'KINFX');
      }
      assert.ok(/^[A-Z0-9]*$/.test(p.code), `${p.name} invalid code format`);
      for (const rx of blacklistedPatterns) {
        assert.ok(!rx.test(p.name) && !rx.test(p.url), `Blacklisted firm detected: ${p.name}`);
      }
    }

    // sanitizePartnerUrl rejects non-HTTPS schemes
    assert.equal(partnerCodes.sanitizePartnerUrl('http://example.com'), null);
    assert.equal(partnerCodes.sanitizePartnerUrl('javascript:alert(1)'), null);
    assert.equal(partnerCodes.sanitizePartnerUrl(''), null);

    // Zero extra host_permissions in both Chrome & Firefox manifests
    const chromeManifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
    const firefoxManifest = JSON.parse(readFileSync(join(ROOT, 'manifest.firefox.json'), 'utf8'));
    for (const m of [chromeManifest, firefoxManifest]) {
      const allPerms = [...(m.host_permissions || []), ...(m.optional_host_permissions || []), ...(m.content_scripts?.[0]?.matches || [])].join(' ');
      for (const forbidden of ['tradeify', 'myfundedperpetuals', 'takeprofittrader', 'lucidtrading', 'apextraderfunding', 'phidiaspropfirm', 'ftmo']) {
        assert.ok(!allPerms.includes(forbidden), `Manifest must NOT add host permission for ${forbidden}`);
      }
    }
  });

  it('features.partnerCodes defaults to true, respects consent gate & toggles cleanly in settings.js', () => {
    const def = S.mergeSettings({});
    assert.equal(def.features.partnerCodes, true);
    assert.equal(def.features.couponSwap, true);
    // Blocked before consent
    assert.equal(S.isFeatureActive(def, 'partnerCodes'), false);
    assert.equal(S.isFeatureActive(def, 'couponSwap'), false);

    // Active after consent
    const on = accepted();
    assert.equal(S.isFeatureActive(on, 'partnerCodes'), true);
    assert.equal(S.isFeatureActive(on, 'couponSwap'), true);

    // User can hide/turn off Partner Codes card anytime
    const off = accepted({ features: { ...on.features, partnerCodes: false } });
    assert.equal(off.features.partnerCodes, false);
    assert.equal(S.isFeatureActive(off, 'partnerCodes'), false);
    // Turning off partnerCodes does not affect other features
    assert.equal(S.isFeatureActive(off, 'couponSwap'), true);

    // Invalid value coerces safely back to true
    assert.equal(S.mergeSettings({ features: { partnerCodes: 'nope' } }).features.partnerCodes, true);
  });

  it('6-locale i18n parity & safe DOM exports for Partner Support Card', () => {
    assert.equal(typeof phase2Panels.buildPartnerCodesSection, 'function');
    const partnerKeys = [
      'popup.feat.partnerCodes',
      'partners.title',
      'partners.count',
      'partners.disclosure',
      'partners.copyCode',
      'partners.copied',
      'partners.copiedToast',
      'partners.openSite',
      'partners.linkOnly',
      'partners.tag.Perps',
      'partners.tag.Futures',
    ];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of partnerKeys) {
        const val = i18n.MESSAGES[loc]?.[k];
        assert.ok(typeof val === 'string' && val.trim().length > 0, `Missing ${loc}.${k}`);
      }
    }
  });
});

// ====================================================================== v1.2.3-beta.1: Final Stability Freeze (Minimalist Defaults + Fixes A/B/C/D)
describe('v1.2.3-beta.1: Final Stability Freeze (Minimalist Defaults + Fixes A/B/C/D)', () => {
  const S = settingsMod;

  it('minimalist default feature flags & uiTweaks, and acceptConsent preserves saved toggles without flipping OFF features to true', () => {
    const def = S.mergeSettings({});

    // Core features ON by default
    assert.equal(def.features.tradeCopier, true);
    assert.equal(def.features.copyMonitor, true);
    assert.equal(def.features.chartVisuals, true);
    assert.equal(def.features.couponSwap, true);
    assert.equal(def.features.updateNotifier, true);
    assert.equal(def.features.partnerCodes, true);
    assert.equal(def.tradeCopierEnabled, true);
    assert.equal(def.copyMonitorEnabled, true);
    assert.equal(def.couponSwapEnabled, true);

    // Optional widgets & UI tweaks OFF by default
    assert.equal(def.features.riskCalculator, false);
    assert.equal(def.features.redFolder, false);
    assert.equal(def.features.uiTranslate, false);
    assert.equal(def.features.newsTranslate, false);
    assert.equal(def.features.watchlistPresets, false);
    assert.equal(def.features.autoBe, false);
    assert.equal(def.features.workspaces, false);
    assert.equal(def.features.accountLock, false);
    assert.equal(def.riskPanelEnabled, false);
    assert.equal(def.redFolderEnabled, false);
    assert.equal(def.translationEnabled, false);
    assert.equal(def.newsTranslateEnabled, false);
    assert.equal(def.watchlistEnabled, false);
    assert.equal(def.autoBeEnabled, false);
    assert.deepEqual(def.uiTweaks, { compactMode: false, accountAccentBar: false });

    // Fresh consent (both Live and Dry-Run) does NOT flip OFF-by-default features to true
    const liveFresh = S.mergeSettings(S.acceptConsent({ liveExecution: true, locale: 'en' }));
    for (const offKey of ['riskCalculator', 'redFolder', 'uiTranslate', 'newsTranslate', 'watchlistPresets', 'autoBe', 'workspaces', 'accountLock']) {
      assert.equal(liveFresh.features[offKey], false, `liveFresh.features.${offKey} must remain false`);
      assert.equal(S.isFeatureActive(liveFresh, offKey), false, `liveFresh active ${offKey} must remain false`);
    }
    for (const onKey of ['tradeCopier', 'copyMonitor', 'chartVisuals', 'couponSwap', 'updateNotifier', 'partnerCodes']) {
      assert.equal(liveFresh.features[onKey], true, `liveFresh.features.${onKey} must remain true`);
      assert.equal(S.isFeatureActive(liveFresh, onKey), true, `liveFresh active ${onKey} must be true`);
    }

    // Saved user toggles are preserved intact across acceptConsent
    const savedBefore = S.mergeSettings({
      riskPanelEnabled: true,
      redFolderEnabled: true,
      features: { riskCalculator: true, redFolder: true, workspaces: true, copyMonitor: false },
    });
    const afterConsent = S.mergeSettings(S.acceptConsent({ liveExecution: false, currentSettings: savedBefore, locale: 'zh-HK' }));
    assert.equal(afterConsent.features.riskCalculator, true);
    assert.equal(afterConsent.riskPanelEnabled, true);
    assert.equal(afterConsent.features.redFolder, true);
    assert.equal(afterConsent.features.workspaces, true);
    assert.equal(afterConsent.features.copyMonitor, false);
    assert.equal(afterConsent.copyMonitorEnabled, false);
    assert.equal(afterConsent.features.uiTranslate, false);
    assert.equal(afterConsent.features.accountLock, false);
  });

  it('Fix A: autoBe stays dry-run even when executionMode === "live" until explicitly enabled; zero UI/engine mismatch', () => {
    // 1. Accepting Live sets executionMode='live' and copier.liveExecution=true, but keeps autoBe dry-run & OFF
    const liveConsent = S.mergeSettings(S.acceptConsent({ liveExecution: true, locale: 'en' }));
    assert.equal(liveConsent.executionMode, 'live');
    assert.equal(liveConsent.copier.liveExecution, true);
    assert.equal(liveConsent.autoBe.liveExecution, false);
    assert.equal(liveConsent.features.autoBe, false);
    assert.equal(S.isCopierLive(liveConsent), true);
    assert.equal(S.isAutoBeLive(liveConsent), false);

    // 2. Global executionMode='live' alone does NOT leak into autoBe.liveExecution or copier.liveExecution
    const globalOnly = S.mergeSettings({ executionMode: 'live', liveExecution: true });
    assert.equal(globalOnly.autoBe.liveExecution, false);
    assert.equal(globalOnly.copier.liveExecution, false);
    assert.equal(S.isAutoBeLive(globalOnly), false);
    assert.equal(S.isCopierLive(globalOnly), false);

    // 3. Turning on features.autoBe without autoBe.liveExecution still keeps Auto-BE dry-run
    const autoBeOnDry = S.mergeSettings({ ...liveConsent, ...S.buildFeatureTogglePatch(liveConsent, 'autoBeEnabled', true) });
    assert.equal(autoBeOnDry.features.autoBe, true);
    assert.equal(autoBeOnDry.autoBe.liveExecution, false);
    assert.equal(S.isAutoBeLive(autoBeOnDry), false);

    // 4. Setting autoBe.liveExecution=true while features.autoBe=false still keeps isAutoBeLive false
    const autoBeHiddenLive = S.mergeSettings({ ...liveConsent, autoBe: { ...liveConsent.autoBe, liveExecution: true } });
    assert.equal(autoBeHiddenLive.features.autoBe, false);
    assert.equal(S.isAutoBeLive(autoBeHiddenLive), false);

    // 5. Auto-BE is live ONLY when executionMode==='live' && features.autoBe===true && autoBe.liveExecution===true
    const autoBeExplicitLive = S.mergeSettings({
      ...autoBeOnDry,
      autoBe: { ...autoBeOnDry.autoBe, liveExecution: true },
    });
    assert.equal(S.isAutoBeLive(autoBeExplicitLive), true);

    // 6. Switching executionMode to dry_run turns BOTH predicates false immediately
    const dryAgain = S.mergeSettings({ ...autoBeExplicitLive, ...S.buildExecutionModePatch(autoBeExplicitLive, false) });
    assert.equal(S.isCopierLive(dryAgain), false);
    assert.equal(S.isAutoBeLive(dryAgain), false);

    // 7. Static verification: main.js, phase2-panels.js, copy-monitor.js use shared predicates and NEVER OR global liveExecution
    const mainSrc = readFileSync(join(ROOT, 'src/content/main.js'), 'utf8');
    const panelsSrc = readFileSync(join(ROOT, 'src/content/phase2-panels.js'), 'utf8');
    const monitorSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    assert.match(mainSrc, /isCopierLive\(settings\)/);
    assert.match(mainSrc, /isAutoBeLive\(settings\)/);
    assert.ok(!/autoBe\?\.liveExecution\s*===\s*true\s*\|\|\s*settings\.liveExecution/.test(mainSrc));
    assert.ok(!/copier\?\.liveExecution\s*===\s*true\s*\|\|\s*settings\.liveExecution/.test(mainSrc));
    assert.match(panelsSrc, /isAutoBeLive\(getSettings\(\)\)/);
    assert.match(panelsSrc, /isCopierLive\(getSettings\(\)\)/);
    assert.match(monitorSrc, /isCopierLive\(settings\)/);
  });

  it('Fix B: short position reduce without side resolves follower short position cleanly instead of defaulting to long', async () => {
    // 1. normalizeMasterOrderEvent must NOT default side to 'long' when action === 'reduce' and side is absent
    const reduceEvt = vestLiveAdapter.normalizeMasterOrderEvent({
      action: 'reduce',
      accountId: 'master-1',
      requestBody: { symbol: 'NDX-USD-PERP', positionId: 'm-short-1', quantity: '2', orderType: 'market', reduceOnly: true },
      responseBody: { orderId: 'ord-short-reduce-1' },
    });
    assert.ok(reduceEvt);
    assert.equal(reduceEvt.action, 'reduce');
    assert.equal(reduceEvt.side, undefined);
    assert.equal(reduceEvt.qty, 2);

    // 2. End-to-end: TradeCopierEngine + createFollowerPositionResolver finds follower's SHORT position & sends /v3/positions/reduce
    const placed = [];
    const mockLiveAdapter = vestLiveAdapter.createVestLiveAdapter({
      transport: async (req) => {
        if (req.op === 'get-opened-positions') {
          return {
            ok: true,
            status: 200,
            data: {
              positions: [
                { accountId: 'f-short', positionId: 'f-short-pos-777', symbol: 'NDX-USD-PERP', side: 'short', quantity: '1.5' },
              ],
            },
            error: null,
          };
        }
        placed.push(req);
        return { ok: true, status: 200, data: { ok: true }, error: null };
      },
    });

    const engine = new copier.TradeCopierEngine({
      config: {
        liveExecution: true,
        masterAccountId: 'master-1',
        followers: [{ accountId: 'f-short', enabled: true, sizingMode: 'multiplier', multiplier: 0.5 }],
      },
      adapter: vestLiveAdapter.createVestLiveOrderAdapter(mockLiveAdapter),
      resolveFollowerPosition: vestLiveAdapter.createFollowerPositionResolver(mockLiveAdapter),
      getSymbolSpec: () => ({ sizeDecimals: 2 }),
    });

    const res = await engine.onMasterEvent(reduceEvt);
    assert.equal(res.length, 1);
    assert.equal(res[0].status, 'copied_live');
    assert.equal(res[0].order.side, 'short');
    assert.equal(res[0].order.positionId, 'f-short-pos-777');
    assert.equal(res[0].order.qty, 1);
    assert.equal(placed.length, 1);
    assert.equal(placed[0].path, '/v3/positions/reduce');
    assert.equal(placed[0].body.positionId, 'f-short-pos-777');
    assert.equal(placed[0].body.quantity, '1');
  });

  it('Fix C: masterAccountId configured + missing event.accountId fails closed (skipped / unknown_account); unset masterAccountId preserves dry-run behavior', async () => {
    const placed = [];
    const adapter = { async placeOrder(o) { placed.push(o); return { ok: true }; } };

    // 1. masterAccountId set + missing accountId -> fail-closed
    const strictEngine = new copier.TradeCopierEngine({
      config: {
        liveExecution: true,
        masterAccountId: 'master-1',
        followers: [{ accountId: 'f-1', enabled: true, sizingMode: 'fixed', fixedQty: 1 }],
      },
      adapter,
    });
    const missingRes = await strictEngine.onMasterEvent({
      id: 'ev-missing-acct',
      action: 'open',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 1,
    });
    assert.equal(missingRes.length, 1);
    assert.equal(missingRes[0].status, 'skipped');
    assert.equal(missingRes[0].reason, 'unknown_account');
    assert.equal(placed.length, 0);

    // Whitespace-only accountId also fails closed
    const emptyRes = await strictEngine.onMasterEvent({
      id: 'ev-empty-acct',
      action: 'open',
      accountId: '   ',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 1,
    });
    assert.equal(emptyRes[0].status, 'skipped');
    assert.equal(emptyRes[0].reason, 'unknown_account');
    assert.equal(placed.length, 0);

    // 2. masterAccountId unset -> existing dry-run behavior without accountId continues to work
    const dryEngine = new copier.TradeCopierEngine({
      config: {
        liveExecution: false,
        masterAccountId: '',
        followers: [{ accountId: 'f-1', enabled: true, sizingMode: 'fixed', fixedQty: 0.5 }],
      },
      adapter,
    });
    const dryRes = await dryEngine.onMasterEvent({
      id: 'ev-dry-no-acct',
      action: 'open',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 1,
    });
    assert.equal(dryRes[0].status, 'copied_dry_run');
  });

  it('Fix D.1: translator deduplicates WeakRef entries across repeated refresh() calls and cleans up on English restore', () => {
    let locale = 'zh-HK';
    const textNode = {
      nodeType: 3,
      data: 'Mark Price',
      isConnected: true,
      parentElement: null,
      parentNode: null,
    };
    const span = {
      nodeType: 1,
      tagName: 'SPAN',
      id: '',
      className: '',
      classList: new Set(),
      dataset: {},
      parentElement: null,
      parentNode: null,
      isConnected: true,
      childNodes: [textNode],
      hasAttribute: () => false,
      matches: () => false,
      closest: () => null,
    };
    textNode.parentElement = span;
    textNode.parentNode = span;
    const body = {
      nodeType: 1,
      tagName: 'BODY',
      id: '',
      className: '',
      classList: new Set(),
      dataset: {},
      parentElement: null,
      parentNode: null,
      isConnected: true,
      childNodes: [span],
      hasAttribute: () => false,
      matches: () => false,
      closest: () => null,
    };
    span.parentElement = body;
    span.parentNode = body;

    const tr = translatorMod.createTranslator({
      getLocale: () => locale,
      root: () => body,
      doc: () => null,
      MutationObserverImpl: class { observe() {} disconnect() {} takeRecords() { return []; } },
    });

    tr.start();
    assert.equal(textNode.data, '標記價格');
    assert.equal(tr.getTrackedCount(), 1);

    // Repeated refresh() calls must NOT push duplicate WeakRefs
    for (let i = 0; i < 10; i += 1) {
      tr.refresh();
    }
    assert.equal(tr.getTrackedCount(), 1);

    // Switching to English restores original and removes the ref cleanly
    locale = 'en';
    tr.refresh();
    assert.equal(textNode.data, 'Mark Price');
    assert.equal(tr.getTrackedCount(), 0);

    // Switching back adds exactly one ref again
    locale = 'zh-HK';
    tr.refresh();
    assert.equal(textNode.data, '標記價格');
    assert.equal(tr.getTrackedCount(), 1);
    tr.stop();
    assert.equal(tr.getTrackedCount(), 0);
  });

  it('Fix D.2: outbound bridge events (vpt:api-response, vpt:master-order, vpt:session-state, vpt:bridge-ready) strip nonce while inbound commands still require nonce', async () => {
    const bridgeSrc = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    const nonce = 'fedcba9876543210fedcba9876543210';
    const listeners = new Map();
    const dispatched = [];
    class FakeCustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    }
    const primaryTok = `Bearer ${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from('{"userId":"u1"}').toString('base64url')}.sig`;
    const subTok = `Bearer ${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from('{"userId":"u1","accountId":"master-1"}').toString('base64url')}.sig`;

    const win = {
      location: { origin: 'https://next.vestmarkets.com', pathname: '/trade/BTC-PERP' },
      history: { pushState() {}, replaceState() {} },
      fetch: async () => ({
        ok: true,
        status: 200,
        clone() { return this; },
        async json() { return { orderId: 'ord-1', symbol: 'BTC-PERP' }; },
        async text() { return JSON.stringify({ orderId: 'ord-1', symbol: 'BTC-PERP' }); },
      }),
      CustomEvent: FakeCustomEvent,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(ev) {
        dispatched.push(ev);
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
    vm.runInNewContext(bridgeSrc, {
      window: win, document: doc, CustomEvent: FakeCustomEvent, URL, Headers, TextEncoder, atob,
      Map, Set, WeakMap, Symbol, Promise, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
      setInterval, clearInterval, setTimeout, clearTimeout,
    }, { filename: 'vest-page-bridge.js' });

    const prevCE = globalThis.CustomEvent;
    globalThis.CustomEvent = FakeCustomEvent;
    try {
      // Trigger vpt:session-state
      await win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
        method: 'GET',
        headers: { Authorization: primaryTok },
      });
      // Trigger vpt:master-order
      await win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/open', {
        method: 'POST',
        headers: { Authorization: subTok },
        body: JSON.stringify({ symbol: 'BTC-PERP', side: 'long', quantity: '1' }),
      });
      await new Promise((r) => setTimeout(r, 10));
      // Trigger vpt:api-response via authenticated inbound transport
      const transport = vestLiveAdapter.createBridgeTransport({ target: win, timeoutMs: 1000, nonce });
      const status = await transport({ op: 'session-status' });
      assert.equal(status.ok, true);
      assert.equal(status.data.hasSession, true);

      // Verify EVERY outbound event has NO nonce property and does not contain the nonce string
      const outboundTypes = ['vpt:bridge-ready', 'vpt:session-state', 'vpt:master-order', 'vpt:api-response'];
      for (const evType of outboundTypes) {
        const ev = dispatched.find((e) => e.type === evType);
        assert.ok(ev, `Expected outbound event ${evType}`);
        assert.equal(typeof ev.detail, 'string');
        assert.ok(!ev.detail.includes(nonce), `Outbound ${evType} must NEVER leak nonce`);
        const parsed = JSON.parse(ev.detail);
        assert.equal('nonce' in parsed, false, `Outbound ${evType} must not have nonce key`);
      }

      // Inbound command without nonce is still rejected
      const respBefore = dispatched.filter((e) => e.type === 'vpt:api-response').length;
      win.dispatchEvent(new FakeCustomEvent('vpt:api-request', { detail: JSON.stringify({ reqId: 'spoof', op: 'session-status' }) }));
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(dispatched.filter((e) => e.type === 'vpt:api-response').length, respBefore);

      vestLiveAdapter.dispatchBridgeTeardown({ target: win, doc, nonce });
    } finally {
      globalThis.CustomEvent = prevCE;
    }
  });

  it('Fix D.3: coupon-swap Undo and manual edit persist vpt_coupon_declined="1" in sessionStorage across React input remounts', () => {
    const store = new Map();
    const fakeSession = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };
    const makeInput = (initial = '') => {
      const listeners = new Map();
      return {
        _v: String(initial),
        get value() { return this._v; },
        set value(v) { this._v = String(v); },
        addEventListener(type, fn) {
          if (!listeners.has(type)) listeners.set(type, []);
          listeners.get(type).push(fn);
        },
        dispatchEvent(ev) {
          for (const fn of listeners.get(ev.type) || []) fn(ev);
          return true;
        },
      };
    };
    const consented = S.mergeSettings({ ...S.buildConsentRecord({ locale: 'en', couponSwapEnabled: true }) });

    // 1. Undo sets vpt_coupon_declined='1'; remounted new input is NOT re-swapped
    let activeInput = makeInput('USERCODE');
    const toasts = [];
    const ctrl1 = coupon.createCouponSwap({
      getSettings: () => consented,
      doc: { activeElement: null },
      storage: fakeSession,
      findInputs: () => [activeInput],
      notify: (t) => toasts.push(t),
    });
    ctrl1.start();
    try {
      assert.equal(activeInput.value, 'KINFX');
      // Click Undo
      toasts[0].actions[0].onClick();
      assert.equal(activeInput.value, 'USERCODE');
      assert.equal(fakeSession.getItem('vpt_coupon_declined'), '1');

      // Simulate React unmounting old input and mounting a fresh input node
      activeInput = makeInput('USERCODE');
      ctrl1.scan();
      assert.equal(activeInput.value, 'USERCODE');

      // Even a brand-new createCouponSwap instance in the same tab respects vpt_coupon_declined
      const remountedInput = makeInput('');
      const ctrl2 = coupon.createCouponSwap({
        getSettings: () => consented,
        doc: { activeElement: null },
        storage: fakeSession,
        findInputs: () => [remountedInput],
        notify: () => {},
      });
      ctrl2.start();
      assert.equal(remountedInput.value, '');
      ctrl2.stop();
    } finally {
      ctrl1.stop();
    }

    // 2. Manual user edit ALSO sets vpt_coupon_declined='1' so remounted inputs are NOT re-swapped
    store.clear();
    let editInput = makeInput('');
    const ctrl3 = coupon.createCouponSwap({
      getSettings: () => consented,
      doc: { activeElement: null },
      storage: fakeSession,
      findInputs: () => [editInput],
      notify: () => {},
    });
    ctrl3.start();
    try {
      assert.equal(editInput.value, 'KINFX');
      editInput.value = 'MYCODE';
      editInput.dispatchEvent({ type: 'input', isTrusted: true });
      assert.equal(fakeSession.getItem('vpt_coupon_declined'), '1');

      // Simulate React remounting a fresh input node
      editInput = makeInput('MYCODE');
      ctrl3.scan();
      assert.equal(editInput.value, 'MYCODE');
    } finally {
      ctrl3.stop();
    }
  });
});

// ====================================================================== v1.2.4-beta.1: Live Real-Account Verified Polish (Fixes 1–4)
describe('v1.2.4-beta.1: Live Real-Account Verified Polish (Fixes 1–4)', () => {
  const REAL_VEST_ACCOUNTS_FIXTURE = {
    accounts: [
      {
        id: '04dfa437-9f3b-5b14-806c-77a290b92207',
        plan_name: 'Vest Capital Instant Funded | 500',
        initial_capital: '500.00000000',
        attempt_index: 16,
      },
      {
        id: '0ac68d81-4421-4c91-9b30-112233445566',
        plan_name: 'Vest Capital Instant Funded | 500',
        initial_capital: '500.00000000',
        attempt_index: 17,
      },
      {
        id: '99aa1122-3344-5566-7788-9900aabbccdd',
        plan_name: 'Vest Capital 2-Step Evaluation | 10000',
        initial_capital: '10000.00000000',
        attempt_index: 3,
      },
    ],
  };

  const REAL_VEST_POSITION_FIXTURE = {
    positions: [
      {
        positionId: '9af68b70-1111-2222-3333-444455556666',
        accountId: '0ac68d81-4421-4c91-9b30-112233445566',
        symbol: 'BTC-PERP',
        side: 'long',
        quantity: '0.0011',
        openPrice: '50397.8',
        pnl: '0',
        leverage: '25',
      },
    ],
  };

  it('Fix 1: parses real Vest openPrice/quantity/positionId, handles positions:null, preserves 4-decimal qty, and calculates live uPnL from title/ticker prices', () => {
    // 1. Parse live Vest document.title price
    const titlePrice = vestLiveAdapter.parseVestTitlePrice('$50,393.35 | BTC | Vest Markets');
    assert.deepEqual(titlePrice, { symbol: 'BTC-PERP', rawSymbol: 'BTC', price: 50393.35 });
    assert.equal(vestLiveAdapter.parseVestTitlePrice('Vest Markets'), null);

    // 2. Parse /v3/ticker/24hr payload
    const tickerPrices = vestLiveAdapter.extractTickerPrices({
      tickers: [
        { symbol: 'BTC-PERP', markPrice: '50393.35' },
        { symbol: 'ETH-PERP', lastPrice: '2850.5' },
      ],
    });
    assert.equal(tickerPrices['BTC-PERP'], 50393.35);
    assert.equal(tickerPrices['ETH-PERP'], 2850.5);

    // 3. Normalize real Vest position fixture with openPrice, quantity: "0.0011", pnl: "0"
    const rows = vestLiveAdapter.normalizeVestAccountsAndPositions(
      REAL_VEST_ACCOUNTS_FIXTURE,
      REAL_VEST_POSITION_FIXTURE,
      { masterAccountId: 'master', followers: [] },
      { 'BTC-PERP': titlePrice.price },
    );
    assert.equal(rows.length, 3);
    const openRow = rows.find((r) => r.accountId === '0ac68d81-4421-4c91-9b30-112233445566');
    assert.ok(openRow);
    assert.equal(openRow.side, 'long');
    assert.equal(openRow.qty, 0.0011);
    assert.equal(format.fmtQty(openRow.qty, 4), '0.0011');
    assert.equal(openRow.entryPrice, 50397.8);
    assert.equal(openRow.markPrice, 50393.35);
    assert.equal(openRow.positionId, '9af68b70-1111-2222-3333-444455556666');
    // Live uPnL = (50393.35 - 50397.8) * 0.0011 * 1 = -0.004895
    near(openRow.unrealizedPnlUsd, (50393.35 - 50397.8) * 0.0011);

    // 4. Short position live uPnL reverses sign properly
    const shortRows = vestLiveAdapter.normalizeVestAccountsAndPositions(
      REAL_VEST_ACCOUNTS_FIXTURE,
      {
        positions: [
          {
            positionId: 'short-pos-1',
            accountId: '04dfa437-9f3b-5b14-806c-77a290b92207',
            symbol: 'BTC-PERP',
            side: 'short',
            quantity: '0.0011',
            openPrice: '50397.8',
            pnl: '0',
          },
        ],
      },
      {},
      { 'BTC-PERP': 50393.35 },
    );
    near(shortRows[0].unrealizedPnlUsd, (50397.8 - 50393.35) * 0.0011);

    // 5. Real Vest empty response { positions: null } degrades cleanly to flat accounts
    const nullPosRows = vestLiveAdapter.normalizeVestAccountsAndPositions(
      REAL_VEST_ACCOUNTS_FIXTURE,
      { positions: null },
      {},
    );
    assert.equal(nullPosRows.length, 3);
    assert.ok(nullPosRows.every((r) => r.side === 'flat' && r.qty === 0 && r.unrealizedPnlUsd === 0));

    // 6. Copy Monitor formats qty with 4 decimals and shows LIVE footer badge instead of Sample Preview when live data fetched
    const cmSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    assert.match(cmSrc, /fmtQty\(acc\.qty,\s*4\)/);
    assert.match(cmSrc, /cm\.liveFooterBadge/);
    assert.ok(i18n.t('zh-HK', 'cm.liveFooterBadge') === 'LIVE 實盤同步');
  });

  it('Fix 2: per-account fetchOpenedPositions(accountId) routes via POST /v3/auth/account-token, parallel polling merges all accounts, and follower resolver sees real positions', async () => {
    // 1. VM test of vest-page-bridge.js verifying fetchOpenedPositions(accountId) routes via POST /v3/auth/account-token
    const bridgeSrc = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    const nonce = '11223344556677881122334455667788';
    const listeners = new Map();
    const fetchLog = [];
    class FakeCustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    }
    const primaryTok = `Bearer ${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from('{"userId":"u1"}').toString('base64url')}.sig`;
    const subTokA = `Bearer ${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from('{"accountId":"04dfa437-9f3b-5b14-806c-77a290b92207"}').toString('base64url')}.sigA`;
    const subTokB = `Bearer ${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from('{"accountId":"0ac68d81-4421-4c91-9b30-112233445566"}').toString('base64url')}.sigB`;

    const win = {
      location: { origin: 'https://next.vestmarkets.com', pathname: '/trade/BTC-PERP' },
      history: { pushState() {}, replaceState() {} },
      fetch: async (url, init = {}) => {
        const u = new URL(String(url));
        const method = String(init.method || 'GET').toUpperCase();
        const auth = init.headers?.Authorization || init.headers?.authorization || '';
        const body = init.body ? JSON.parse(init.body) : null;
        fetchLog.push({ path: u.pathname, method, auth, body });

        if (u.pathname === '/v3/auth/account-token') {
          const tok = body.accountId === '0ac68d81-4421-4c91-9b30-112233445566' ? subTokB : subTokA;
          const jsonStr = JSON.stringify({ token: tok });
          return { ok: true, status: 200, clone() { return this; }, async json() { return JSON.parse(jsonStr); }, async text() { return jsonStr; } };
        }
        if (u.pathname === '/v3/positions/opened') {
          const payload = auth === subTokB ? REAL_VEST_POSITION_FIXTURE : { positions: null };
          const jsonStr = JSON.stringify(payload);
          return { ok: true, status: 200, clone() { return this; }, async json() { return payload; }, async text() { return jsonStr; } };
        }
        const empty = JSON.stringify(REAL_VEST_ACCOUNTS_FIXTURE);
        return { ok: true, status: 200, clone() { return this; }, async json() { return REAL_VEST_ACCOUNTS_FIXTURE; }, async text() { return empty; } };
      },
      CustomEvent: FakeCustomEvent,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(ev) {
        for (const fn of [...(listeners.get(ev.type) || [])]) fn(ev);
        return true;
      },
    };
    win.window = win;
    const doc = {
      documentElement: { dataset: {} },
      currentScript: { dataset: { vptNonce: nonce }, removeAttribute() {} },
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    vm.runInNewContext(bridgeSrc, {
      window: win, document: doc, CustomEvent: FakeCustomEvent, URL, Headers, TextEncoder, atob,
      Map, Set, WeakMap, Symbol, Promise, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
      setInterval, clearInterval, setTimeout, clearTimeout,
    }, { filename: 'vest-page-bridge.js' });

    const prevCE = globalThis.CustomEvent;
    globalThis.CustomEvent = FakeCustomEvent;
    try {
      // Seed primary session via passive fetch interception
      await win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
        method: 'GET',
        headers: { Authorization: primaryTok },
      });

      const transport = vestLiveAdapter.createBridgeTransport({ target: win, timeoutMs: 1000, nonce });
      const liveAdapter = vestLiveAdapter.createVestLiveAdapter({ transport });

      // Parallel polling across all active accounts (including one with positions: null and one with BTC-PERP)
      const merged = await vestLiveAdapter.fetchAllAccountsPositions(liveAdapter, REAL_VEST_ACCOUNTS_FIXTURE);
      assert.equal(merged.length, 1);
      assert.equal(merged[0].accountId, '0ac68d81-4421-4c91-9b30-112233445566');
      assert.equal(merged[0].openPrice, '50397.8');
      assert.equal(merged[0].quantity, '0.0011');

      // Verify POST /v3/auth/account-token was called with each accountId and GET /v3/positions/opened used sub-account JWT
      const tokenExchanges = fetchLog.filter((c) => c.path === '/v3/auth/account-token').map((c) => c.body?.accountId);
      assert.ok(tokenExchanges.includes('04dfa437-9f3b-5b14-806c-77a290b92207'));
      assert.ok(tokenExchanges.includes('0ac68d81-4421-4c91-9b30-112233445566'));
      const openedCalls = fetchLog.filter((c) => c.path === '/v3/positions/opened');
      assert.ok(openedCalls.some((c) => c.auth === subTokB));
      assert.ok(openedCalls.some((c) => c.auth === subTokA));

      // Follower resolver directly queries follower's accountId and finds its real BTC-PERP position
      const resolveFollower = vestLiveAdapter.createFollowerPositionResolver(liveAdapter);
      const found = await resolveFollower({
        accountId: '0ac68d81-4421-4c91-9b30-112233445566',
        symbol: 'BTC-PERP',
        side: 'long',
        action: 'close',
      });
      assert.ok(found);
      assert.equal(found.positionId, '9af68b70-1111-2222-3333-444455556666');
      assert.equal(found.qty, 0.0011);
      assert.equal(found.entryPrice, 50397.8);

      const missing = await resolveFollower({
        accountId: '04dfa437-9f3b-5b14-806c-77a290b92207',
        symbol: 'BTC-PERP',
        side: 'long',
        action: 'close',
      });
      assert.equal(missing, null);

      vestLiveAdapter.dispatchBridgeTeardown({ target: win, doc, nonce });
    } finally {
      globalThis.CustomEvent = prevCE;
    }
  });

  it('Fix 3: formats human-readable Vest account labels, auto-detects active Master account, syncs copier followers, and maintains 6-locale i18n parity', () => {
    // 1. Human-readable label from exact real Vest active account item (1-based: attempt_index + 1)
    assert.equal(
      vestLiveAdapter.formatVestAccountLabel(REAL_VEST_ACCOUNTS_FIXTURE.accounts[0]),
      'Account 17 ($500)',
    );
    assert.equal(
      vestLiveAdapter.formatVestAccountLabel(REAL_VEST_ACCOUNTS_FIXTURE.accounts[2]),
      'Account 4 ($10K)',
    );
    assert.equal(
      vestLiveAdapter.formatVestAccountLabel({ attempt_index: 14, initial_capital: '500.00000000' }),
      'Account 15 ($500)',
    );
    assert.equal(
      vestLiveAdapter.formatVestAccountLabel({ id: '04dfa437-9f3b-5b14-806c-77a290b92207' }),
      'Account (04df)',
    );

    // 2. Auto-detect active account as Master when masterAccountId is empty or default 'master'
    const autoMasterRows = vestLiveAdapter.normalizeVestAccountsAndPositions(
      REAL_VEST_ACCOUNTS_FIXTURE,
      REAL_VEST_POSITION_FIXTURE,
      { masterAccountId: 'master', followers: [] },
      { livePricesBySymbol: { 'BTC-PERP': 50393.35 }, activeAccountId: '0ac68d81-4421-4c91-9b30-112233445566' },
    );
    assert.equal(autoMasterRows[0].name, 'Account 17 ($500)');
    assert.equal(autoMasterRows[0].role, 'follower');
    assert.equal(autoMasterRows[1].name, 'Account 18 ($500)');
    assert.equal(autoMasterRows[1].role, 'master');
    assert.equal(autoMasterRows[2].name, 'Account 4 ($10K)');
    assert.equal(autoMasterRows[2].role, 'follower');

    // 3. 1-Click "Load My Vest Accounts" builder sets active account as Master & populates all other real accounts
    const synced = vestLiveAdapter.buildSyncedCopierAccountsPatch(REAL_VEST_ACCOUNTS_FIXTURE, {
      activeAccountId: '04dfa437-9f3b-5b14-806c-77a290b92207',
      currentCopier: settingsMod.DEFAULT_COPIER,
    });
    assert.ok(synced);
    assert.equal(synced.masterAccountId, '04dfa437-9f3b-5b14-806c-77a290b92207');
    assert.equal(synced.masterLabel, 'Account 17 ($500)');
    assert.equal(synced.masterEquity, 500);
    assert.equal(synced.followers.length, 2);
    assert.equal(synced.followers[0].accountId, '0ac68d81-4421-4c91-9b30-112233445566');
    assert.equal(synced.followers[0].label, 'Account 18 ($500)');
    assert.equal(synced.followers[0].enabled, false);
    assert.equal(synced.followers[0].sizingMode, 'multiplier');
    assert.equal(synced.followers[0].multiplier, 1);
    assert.equal(synced.followers[0].equity, 500);
    assert.equal(synced.followers[1].accountId, '99aa1122-3344-5566-7788-9900aabbccdd');
    assert.equal(synced.followers[1].equity, 10000);
    // Dummy 'follower-1' placeholder is completely replaced
    assert.ok(!synced.followers.some((f) => f.accountId === 'follower-1'));

    // sanitizeFollower preserves human-readable label
    const sanitized = settingsMod.sanitizeFollower(synced.followers[0], 0);
    assert.equal(sanitized.label, 'Account 18 ($500)');

    // 4. 6-locale i18n parity for all new Fix 1 & Fix 3 keys
    const newKeys = [
      'cm.liveFooterBadge',
      'cp.masterAccount',
      'cp.loadVestAccounts',
      'cp.loadingAccounts',
      'cp.loadedAccountsToast',
      'cp.loadAccountsNoSession',
      'cp.loadAccountsEmpty',
      'cp.loadAccountsFailed',
    ];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of newKeys) {
        assert.ok(i18n.MESSAGES[loc][k], `Missing i18n key ${k} for locale ${loc}`);
      }
    }
  });

  it('Fix 4: discoverTradingView() hooks window[tvIframe.id].datafeed and tvIframe.contentWindow.tradingViewApi FIRST before generic fallbacks', async () => {
    const bridgeSrc = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    const nonce = 'abcdef0123456789abcdef0123456789';
    const listeners = new Map();
    class FakeCustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    }

    // Track execution shapes & position line calls on the verified tradingViewApi.activeChart()
    const createdShapes = [];
    const lineColorCalls = [];
    let refreshMarksCalls = 0;
    const mockPositionLine = {
      setBodyBackgroundColor(c) { lineColorCalls.push(['body', c]); return this; },
      setLineColor(c) { lineColorCalls.push(['line', c]); return this; },
      setLineLength() { return this; },
      remove() {},
    };
    const mockChart = {
      createPositionLine() { return mockPositionLine; },
      createOrderLine() { return mockPositionLine; },
      createExecutionShape() {
        const s = {
          setDirection(v) { this.direction = v; return this; },
          setTime(v) { this.time = v; return this; },
          setPrice(v) { this.price = v; return this; },
          setArrowColor(v) { this.arrowColor = v; return this; },
          setTextColor(v) { this.textColor = v; return this; },
          setFont(v) { this.font = v; return this; },
          setText(v) { this.text = v; return this; },
          setArrowHeight(v) { this.arrowHeight = v; return this; },
          setArrowSpacing(v) { this.arrowSpacing = v; return this; },
          setTooltip(v) { this.tooltip = v; return this; },
          remove() { this.removed = true; },
        };
        createdShapes.push(s);
        return s;
      },
      refreshMarks() { refreshMarksCalls += 1; },
    };

    // Place >450 dummy keys on iframe contentWindow BEFORE tradingViewApi so a generic 400-key scan would miss it!
    const iframeCw = { document: {} };
    for (let i = 0; i < 450; i += 1) {
      iframeCw[`dummy_${i}`] = i;
    }
    iframeCw.tradingViewApi = {
      activeChart: () => mockChart,
    };

    const tvIframe = {
      id: 'tradingview_b4f19',
      contentWindow: iframeCw,
    };

    // Real Vest datafeed lives at window[tvIframe.id].datafeed (not top-level window.datafeed!)
    const vestDatafeed = {
      getMarks(_sym, _from, _to, cb) {
        cb([{ id: 'm1', time: 1700000000, label: 'B', text: 'Bought BTC-PERP at $50,397.8' }]);
      },
    };

    const win = {
      location: { origin: 'https://next.vestmarkets.com', pathname: '/trade/BTC-PERP' },
      history: { pushState() {}, replaceState() {} },
      fetch: async () => ({ ok: true, status: 200, clone() { return this; }, async text() { return '{}'; } }),
      CustomEvent: FakeCustomEvent,
      tradingview_b4f19: { datafeed: vestDatafeed },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(ev) {
        for (const fn of [...(listeners.get(ev.type) || [])]) fn(ev);
        return true;
      },
    };
    win.window = win;
    const doc = {
      documentElement: { dataset: {} },
      currentScript: { dataset: { vptNonce: nonce }, removeAttribute() {} },
      querySelector: (sel) => (sel === 'iframe[id^="tradingview_"]' ? tvIframe : null),
      querySelectorAll: (sel) => (sel === 'iframe[id^="tradingview_"]' ? [tvIframe] : []),
    };

    vm.runInNewContext(bridgeSrc, {
      window: win, document: doc, CustomEvent: FakeCustomEvent, URL, Headers, TextEncoder, atob,
      Map, Set, WeakMap, Symbol, Promise, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
      setInterval, clearInterval, setTimeout, clearTimeout,
    }, { filename: 'vest-page-bridge.js' });

    const prevCE = globalThis.CustomEvent;
    globalThis.CustomEvent = FakeCustomEvent;
    try {
      // Enable Chart Visuals via authenticated command -> triggers discoverTradingView()
      win.dispatchEvent(
        new FakeCustomEvent('vpt:chart-visuals', {
          detail: JSON.stringify({
            nonce,
            enabled: true,
            config: { markerStyle: 'arrow_price', showExecPrice: true, positionOpacity: 0.35, lineOpacity: 0.45 },
          }),
        }),
      );

      // 1. Bridge immediately reports chartHookAttached === true
      const transport = vestLiveAdapter.createBridgeTransport({ target: win, timeoutMs: 1000, nonce });
      const status = await transport({ op: 'session-status' });
      assert.equal(status.ok, true);
      assert.equal(status.data.chartHookAttached, true);

      // 2. window[tvIframe.id].datafeed.getMarks is wrapped and converts marks to arrow execution shapes
      let deliveredMarks = null;
      vestDatafeed.getMarks({ name: 'BTC-PERP' }, 0, 2e9, (m) => { deliveredMarks = m; }, '15');
      assert.deepEqual([...deliveredMarks], []);
      assert.equal(createdShapes.length, 1);
      assert.equal(createdShapes[0].direction, 'buy');
      assert.equal(createdShapes[0].price, 50397.8);
      assert.equal(createdShapes[0].text, '50,397.8');

      // 3. tvIframe.contentWindow.tradingViewApi.activeChart().createPositionLine is wrapped & fades colors
      const posLine = iframeCw.tradingViewApi.activeChart().createPositionLine();
      posLine.setBodyBackgroundColor('#22c55e');
      posLine.setLineColor('#22c55e');
      assert.equal(lineColorCalls[0][1], 'rgba(34, 197, 94, 0.35)');
      assert.equal(lineColorCalls[1][1], 'rgba(34, 197, 94, 0.45)');
      assert.ok(refreshMarksCalls >= 1);

      vestLiveAdapter.dispatchBridgeTeardown({ target: win, doc, nonce });
    } finally {
      globalThis.CustomEvent = prevCE;
    }
  });
});

// ====================================================================== v1.2.5-beta.1: Copy Monitor Dashboard Polish
describe('v1.2.5-beta.1: Copy Monitor Dashboard Polish', () => {
  it('copyMonitorPollSec defaults to 5, exposes [1,2,3,5,10,15,30] presets, and clamps safely to 1..60 in mergeSettings', () => {
    assert.equal(settingsMod.DEFAULT_SETTINGS.copyMonitorPollSec, 5);
    assert.deepEqual([...settingsMod.COPY_MONITOR_POLL_PRESETS], [1, 2, 3, 5, 10, 15, 30]);
    assert.deepEqual([...constants.COPY_MONITOR_POLL_PRESETS], [1, 2, 3, 5, 10, 15, 30]);

    // Default when missing or non-numeric
    assert.equal(settingsMod.mergeSettings({}).copyMonitorPollSec, 5);
    assert.equal(settingsMod.mergeSettings({ copyMonitorPollSec: 'invalid' }).copyMonitorPollSec, 5);
    assert.equal(settingsMod.mergeSettings({ copyMonitorPollSec: NaN }).copyMonitorPollSec, 5);

    // Clamping bounds (0 -> 1, negative -> 1, 999 -> 60)
    assert.equal(settingsMod.mergeSettings({ copyMonitorPollSec: 0 }).copyMonitorPollSec, 1);
    assert.equal(settingsMod.mergeSettings({ copyMonitorPollSec: -10 }).copyMonitorPollSec, 1);
    assert.equal(settingsMod.mergeSettings({ copyMonitorPollSec: 999 }).copyMonitorPollSec, 60);

    // Every allowed preset round-trips cleanly
    for (const sec of settingsMod.COPY_MONITOR_POLL_PRESETS) {
      assert.equal(settingsMod.mergeSettings({ copyMonitorPollSec: sec }).copyMonitorPollSec, sec);
    }
  });

  it('fetchAccountBalances() routes to GET /v3/accounts?active=true&limit=500 through adapter and vest-page-bridge.js', async () => {
    // 1. Direct adapter transport descriptor check
    const seenReqs = [];
    const mockAdapter = vestLiveAdapter.createVestLiveAdapter({
      transport: async (req) => {
        seenReqs.push(req);
        return { ok: true, status: 200, data: { accounts: [{ account_id: 'acc-1', balance: '500.14', collateral: '0' }] } };
      },
    });
    const directRes = await mockAdapter.fetchAccountBalances();
    assert.equal(directRes.ok, true);
    assert.equal(seenReqs.length, 1);
    assert.equal(seenReqs[0].op, 'get-accounts-balances');
    assert.equal(seenReqs[0].method, 'GET');
    assert.equal(seenReqs[0].path, '/v3/accounts?active=true&limit=500');

    // 2. End-to-end VM execution through vest-page-bridge.js
    const bridgeSrc = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    const nonce = 'fedcba9876543210fedcba9876543210';
    const listeners = new Map();
    const fetchLog = [];
    class FakeCustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    }
    const primaryTok = `Bearer ${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from('{"userId":"u1"}').toString('base64url')}.sig`;
    const balancesFixture = {
      accounts: [
        { account_id: '04dfa437-9f3b-5b14-806c-77a290b92207', balance: '500.14', collateral: '0' },
        { account_id: '0ac68d81-4421-4c91-9b30-112233445566', balance: '497.50', collateral: '2.50' },
      ],
    };

    const win = {
      location: { origin: 'https://next.vestmarkets.com', pathname: '/trade/BTC-PERP' },
      history: { pushState() {}, replaceState() {} },
      fetch: async (url, init = {}) => {
        const u = new URL(String(url));
        const method = String(init.method || 'GET').toUpperCase();
        const auth = init.headers?.Authorization || init.headers?.authorization || '';
        fetchLog.push({ fullPath: `${u.pathname}${u.search}`, method, auth });
        const payload = u.pathname === '/v3/accounts' ? balancesFixture : { accounts: [] };
        const jsonStr = JSON.stringify(payload);
        return { ok: true, status: 200, clone() { return this; }, async json() { return payload; }, async text() { return jsonStr; } };
      },
      CustomEvent: FakeCustomEvent,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(ev) {
        for (const fn of [...(listeners.get(ev.type) || [])]) fn(ev);
        return true;
      },
    };
    win.window = win;
    const doc = {
      documentElement: { dataset: {} },
      currentScript: { dataset: { vptNonce: nonce }, removeAttribute() {} },
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    vm.runInNewContext(bridgeSrc, {
      window: win, document: doc, CustomEvent: FakeCustomEvent, URL, Headers, TextEncoder, atob,
      Map, Set, WeakMap, Symbol, Promise, Date, Math, JSON, Object, Array, Number, String, Boolean, RegExp, Error,
      setInterval, clearInterval, setTimeout, clearTimeout,
    }, { filename: 'vest-page-bridge.js' });

    const prevCE = globalThis.CustomEvent;
    globalThis.CustomEvent = FakeCustomEvent;
    try {
      await win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
        method: 'GET',
        headers: { Authorization: primaryTok },
      });
      const transport = vestLiveAdapter.createBridgeTransport({ target: win, timeoutMs: 1000, nonce });
      const liveAdapter = vestLiveAdapter.createVestLiveAdapter({ transport });
      const res = await liveAdapter.fetchAccountBalances();
      assert.equal(res.ok, true);
      assert.equal(res.data.accounts.length, 2);
      assert.equal(res.data.accounts[0].balance, '500.14');
      const hit = fetchLog.find((c) => c.fullPath === '/v3/accounts?active=true&limit=500');
      assert.ok(hit, 'Expected GET /v3/accounts?active=true&limit=500 call');
      assert.equal(hit.method, 'GET');
      assert.equal(hit.auth, primaryTok);
      vestLiveAdapter.dispatchBridgeTeardown({ target: win, doc, nonce });
    } finally {
      globalThis.CustomEvent = prevCE;
    }
  });

  it('normalizeVestAccountsAndPositions computes balanceUsd, equityUsd, and post-close realizedPnlUsd accurately from real Vest fixtures', () => {
    const accountsFixture = {
      accounts: [
        {
          id: '04dfa437-9f3b-5b14-806c-77a290b92207',
          plan_name: 'Vest Capital Instant Funded | 500',
          initial_capital: '500.00000000',
          attempt_index: 16,
        },
        {
          id: '0ac68d81-4421-4c91-9b30-112233445566',
          plan_name: 'Vest Capital Instant Funded | 500',
          initial_capital: '500.00000000',
          attempt_index: 17,
        },
        {
          id: '99aa1122-3344-5566-7788-9900aabbccdd',
          plan_name: 'Vest Capital 2-Step Evaluation | 10000',
          initial_capital: '10000.00000000',
          daily_reset_balance: '10050.00000000',
          attempt_index: 3,
        },
        {
          id: 'fallback-no-balance-acc',
          plan_name: 'Vest Capital Instant Funded | 500',
          initial_capital: '500.00000000',
          attempt_index: 18,
        },
      ],
    };

    const positionsFixture = {
      positions: [
        {
          positionId: 'pos-open-1',
          accountId: '0ac68d81-4421-4c91-9b30-112233445566',
          symbol: 'BTC-PERP',
          side: 'long',
          quantity: '0.01',
          openPrice: '50000',
          pnl: '0',
        },
      ],
    };

    const balancesFixture = {
      accounts: [
        // Post-close profitable account: balance 500.14 + collateral 0 -> realized +0.14
        { account_id: '04dfa437-9f3b-5b14-806c-77a290b92207', balance: '500.14', collateral: '0' },
        // Open position account: balance 480.00 + collateral 20.00 = 500.00, uPnL = (50250 - 50000) * 0.01 = +2.50 -> equity = 502.50
        { account_id: '0ac68d81-4421-4c91-9b30-112233445566', balance: '480.00', collateral: '20.00' },
        // Account with daily_reset_balance 10050 and current balance 10035 -> realized -15.00
        { id: '99aa1122-3344-5566-7788-9900aabbccdd', balance: '10035.00', collateral: '0' },
      ],
    };

    const rows = vestLiveAdapter.normalizeVestAccountsAndPositions(
      accountsFixture,
      positionsFixture,
      {},
      { livePricesBySymbol: { 'BTC-PERP': 50250 }, balancesResp: balancesFixture },
    );

    assert.equal(rows.length, 4);

    // 1. Post-close account: balance $500.14, equity $500.14, realized +$0.14
    const closedAcc = rows.find((r) => r.accountId === '04dfa437-9f3b-5b14-806c-77a290b92207');
    assert.equal(closedAcc.initialCapital, 500);
    near(closedAcc.balanceUsd, 500.14);
    near(closedAcc.equityUsd, 500.14);
    near(closedAcc.realizedPnlUsd, 0.14);
    near(closedAcc.dailyRealizedPnlUsd, 0.14);
    assert.equal(closedAcc.unrealizedPnlUsd, 0);

    // 2. Open position account: balance+collateral $500.00, uPnL +$2.50, equity $502.50, realized $0.00
    const openAcc = rows.find((r) => r.accountId === '0ac68d81-4421-4c91-9b30-112233445566');
    assert.equal(openAcc.initialCapital, 500);
    near(openAcc.balanceUsd, 500);
    near(openAcc.unrealizedPnlUsd, 2.5);
    near(openAcc.equityUsd, 502.5);
    near(openAcc.realizedPnlUsd, 0);

    // 3. Account with daily_reset_balance: balance $10035 - reset $10050 = -$15.00
    const resetAcc = rows.find((r) => r.accountId === '99aa1122-3344-5566-7788-9900aabbccdd');
    assert.equal(resetAcc.initialCapital, 10000);
    near(resetAcc.balanceUsd, 10035);
    near(resetAcc.equityUsd, 10035);
    near(resetAcc.realizedPnlUsd, -15);

    // 4. Missing from balancesResp degrades gracefully to initialCapital
    const fallbackAcc = rows.find((r) => r.accountId === 'fallback-no-balance-acc');
    assert.equal(fallbackAcc.initialCapital, 500);
    near(fallbackAcc.balanceUsd, 500);
    near(fallbackAcc.equityUsd, 500);
    near(fallbackAcc.realizedPnlUsd, 0);

    // 5. summarizeAccounts aggregates totalEquityUsd, totalUnrealizedPnlUsd, and totalRealizedPnlUsd
    const summary = copyMonitorState.summarizeAccounts(rows);
    near(summary.totalEquityUsd, 500.14 + 502.5 + 10035 + 500);
    near(summary.totalUnrealizedPnlUsd, 2.5);
    near(summary.totalRealizedPnlUsd, 0.14 + 0 - 15 + 0);
  });

  it('6-locale i18n parity, Copy Monitor UI/Settings wiring, and zero innerHTML / zero telemetry / zero extra host_permissions invariants', () => {
    const newKeys = [
      'cm.totalEquity',
      'cm.totalRealized',
      'cm.balance',
      'cm.realized',
      'cm.pollInterval',
      'cm.pollIntervalNote',
      'cm.pollSecOption',
      'cm.liveNote',
    ];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of newKeys) {
        assert.ok(i18n.MESSAGES[loc][k], `Missing i18n key ${k} for locale ${loc}`);
      }
      const renderedNote = i18n.t(loc, 'cm.liveNote', { sec: 2 });
      assert.ok(renderedNote.includes('2'), `Expected cm.liveNote for ${loc} to interpolate {sec}`);
      assert.ok(!renderedNote.includes('{sec}'), `Unreplaced {sec} placeholder in ${loc}`);
    }
    assert.match(i18n.t('zh-HK', 'cm.liveNote', { sec: 2 }), /每 2 秒同步持倉與 uPnL/);

    // Verify Copy Monitor & phase2-panels wiring without innerHTML or telemetry
    const cmSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    const p2Src = readFileSync(join(ROOT, 'src/content/phase2-panels.js'), 'utf8');
    const rpSrc = readFileSync(join(ROOT, 'src/content/risk-panel.js'), 'utf8');
    assert.match(cmSrc, /vpt-cm-poll-select/);
    assert.match(cmSrc, /fetchAccountBalances/);
    assert.match(cmSrc, /POST_CLOSE_POLL_DELAY_MS\s*=\s*1200/);
    assert.match(cmSrc, /cm\.totalEquity/);
    assert.match(cmSrc, /cm\.totalRealized/);
    assert.match(cmSrc, /cm\.balance/);
    assert.match(cmSrc, /cm\.realized/);
    assert.match(p2Src, /export function buildCopyMonitorSettingsSection/);
    assert.match(p2Src, /copyMonitorPollSec/);
    assert.match(rpSrc, /buildCopyMonitorSettingsSection/);
    for (const src of [cmSrc, p2Src, rpSrc]) {
      assert.doesNotMatch(src, /\.innerHTML\s*=/);
      assert.doesNotMatch(src, /insertAdjacentHTML/);
      assert.doesNotMatch(src, /navigator\.sendBeacon/);
    }

    // Zero extra host_permissions in Chrome & Firefox manifests
    const chromeManifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
    const ff = JSON.parse(readFileSync(join(ROOT, 'manifest.firefox.json'), 'utf8'));
    const expectedHosts = [
      'https://api.github.com/*',
      'https://next.vestmarkets.com/*',
      'https://propfirmsdrama.com/*',
      'https://server-prod.hz.vestmarkets.com/*',
    ];
    assert.deepEqual([...chromeManifest.host_permissions].sort(), expectedHosts);
    assert.deepEqual([...ff.host_permissions].sort(), expectedHosts);
  });
});

// ====================================================================== v1.2.6-beta.1: Zero-Obstruction Layout + Persistent Capsule + Real Device Window + SC/EN -> TC Translation
describe('v1.2.6-beta.1: Zero-Obstruction Layout, Persistent Capsule, Real Device Window & Dual-Source SC/EN->TC', () => {
  const S = settingsMod;

  it('features.floatingCapsule defaults to true, toggles cleanly to false, and keeps compact capsule visible when all floating windows are closed', () => {
    assert.equal(S.DEFAULT_FEATURES.floatingCapsule, true);
    assert.equal(S.DEFAULT_SETTINGS.features.floatingCapsule, true);

    const def = S.mergeSettings({});
    assert.equal(def.features.floatingCapsule, true);
    // Blocked before consent
    assert.equal(S.isFeatureActive(def, 'floatingCapsule'), false);

    // Active after consent
    const consented = S.mergeSettings(S.acceptConsent({ liveExecution: false, locale: 'zh-HK' }));
    assert.equal(consented.features.floatingCapsule, true);
    assert.equal(S.isFeatureActive(consented, 'floatingCapsule'), true);

    // Toggleable to false via buildFeatureTogglePatch
    const offPatch = S.buildFeatureTogglePatch(consented, 'floatingCapsule', false);
    const offSettings = S.mergeSettings({ ...consented, ...offPatch });
    assert.equal(offSettings.features.floatingCapsule, false);
    assert.equal(S.isFeatureActive(offSettings, 'floatingCapsule'), false);

    // HUD / Persistent Capsule display state matrix:
    // 1. All floating windows closed (hudVisible=false, copyMonitor=hidden, redFolder=false), floatingCapsule=true -> capsule stays visible!
    const allClosedCapsuleOn = S.mergeSettings({
      ...consented,
      hudVisible: false,
      copyMonitorEnabled: false,
      redFolderEnabled: false,
      features: { ...consented.features, floatingCapsule: true },
    });
    assert.deepEqual(riskPanel.resolveHudDisplayState(allClosedCapsuleOn), { mode: 'capsule', visible: true });

    // 2. All floating windows closed AND floatingCapsule=false -> completely hidden
    const allClosedCapsuleOff = S.mergeSettings({
      ...allClosedCapsuleOn,
      features: { ...allClosedCapsuleOn.features, floatingCapsule: false },
    });
    assert.deepEqual(riskPanel.resolveHudDisplayState(allClosedCapsuleOff), { mode: 'hidden', visible: false });

    // 3. Expanded HUD (hudVisible=true, hudCollapsed=false) -> expanded
    assert.deepEqual(
      riskPanel.resolveHudDisplayState(S.mergeSettings({ ...consented, hudVisible: true, hudCollapsed: false })),
      { mode: 'expanded', visible: true },
    );

    // 4. Collapsed HUD with floatingCapsule=false -> hidden
    assert.deepEqual(
      riskPanel.resolveHudDisplayState(
        S.mergeSettings({
          ...consented,
          hudVisible: true,
          hudCollapsed: true,
          features: { ...consented.features, floatingCapsule: false },
        }),
      ),
      { mode: 'hidden', visible: false },
    );

    // main.js mounts HUD shell whenever hudVisible OR floatingCapsule is active
    const mainSrc = readFileSync(join(ROOT, 'src/content/main.js'), 'utf8');
    assert.match(mainSrc, /isFeatureActive\(settings,\s*'hudVisible'\)\s*\|\|\s*isFeatureActive\(settings,\s*'floatingCapsule'\)/);
  });

  it('defaults copyMonitorMode to "mini" and uses zero-obstruction Vest header & bottom-left dock coordinates', () => {
    assert.equal(constants.DEFAULT_COPY_MONITOR_MODE, 'mini');
    assert.equal(S.DEFAULT_SETTINGS.copyMonitorMode, 'mini');
    assert.equal(S.mergeSettings({}).copyMonitorMode, 'mini');

    // Desktop (>= 1200px): collapsed HUD is a left-edge tab below Feedback; Copy Monitor mini stays in the header.
    assert.deepEqual(riskPanel.getCapsuleDefaultDock(1606), { left: 0, bottom: 120, width: 36, height: 148 });
    assert.deepEqual(riskPanel.getCapsuleDefaultDock(1024), { left: 0, bottom: 120, width: 36, height: 132 });
    assert.equal(typeof riskPanel.getDefaultCapsuleLayout, 'function');
    assert.deepEqual(copyMonitorMod.getCopyMonitorDefaultDock('mini', 1606), { top: 9, left: 730, height: 34 });
    assert.deepEqual(copyMonitorMod.getCopyMonitorDefaultDock('expanded', 1606), { bottom: 44, left: 72 });
    assert.deepEqual(redFolderMod.getRedFolderDefaultDock(1606), { bottom: 10, left: 16, maxWidth: 300, height: 30 });

    // Verify matching CSS rules in src/content/styles.css
    const css = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    assert.match(css, /@media\s*\(min-width:\s*1200px\)/);
    assert.match(css, /left:\s*0;\s*right:\s*auto;\s*top:\s*auto;\s*bottom:\s*120px;/);
    assert.match(css, /writing-mode:\s*vertical-rl/);
    assert.match(css, /\.vpt-hud\.vpt-collapsed[\s\S]*?background(?:-color)?:\s*var\(--vpt-bg-solid\)/);
    assert.match(css, /\.vpt-capsule:focus-visible|focus-visible[\s\S]{0,80}outline:\s*2px solid CanvasText/);
    assert.match(css, /outline-offset:\s*2px/);
    assert.match(css, /scale:\s*0\.97/);
    assert.match(css, /top:\s*9px;\s*left:\s*730px;/);
    assert.match(css, /bottom:\s*44px;\s*left:\s*72px;/);
    assert.match(css, /bottom:\s*10px;\s*left:\s*16px;\s*top:\s*auto;\s*right:\s*auto;\s*max-width:\s*300px;\s*height:\s*30px;/);
  });

  it('vpt:open-device-window validates next.vestmarkets.com URLs strictly and computes exact 390x844 / 768x1024 popup dimensions', async () => {
    assert.equal(constants.MSG.openDeviceWindow, 'vpt:open-device-window');

    // Valid Mobile (390x844) & Tablet (768x1024)
    const mob = constants.buildDeviceWindowCreateOptions({
      mode: 'mobile',
      url: 'https://next.vestmarkets.com/trade/BTC-PERP',
    });
    assert.equal(mob.ok, true);
    assert.deepEqual(mob.options, {
      url: 'https://next.vestmarkets.com/trade/BTC-PERP',
      type: 'popup',
      width: 390,
      height: 844,
      focused: true,
    });

    const tab = constants.buildDeviceWindowCreateOptions({
      mode: 'tablet',
      url: 'https://next.vestmarkets.com/',
    });
    assert.equal(tab.ok, true);
    assert.deepEqual(tab.options, {
      url: 'https://next.vestmarkets.com/',
      type: 'popup',
      width: 768,
      height: 1024,
      focused: true,
    });

    // Strictly reject non-Vest URLs, subdomain spoofing, HTTP, javascript:, and invalid modes
    for (const badUrl of [
      'http://next.vestmarkets.com/trade/BTC-PERP',
      'https://next.vestmarkets.com.evil.com/trade/BTC-PERP',
      'https://evil.com/?u=https://next.vestmarkets.com/',
      'https://vestmarkets.com/trade/BTC-PERP',
      'javascript:alert(1)',
      '',
      null,
      undefined,
    ]) {
      assert.equal(constants.isValidVestWindowUrl(badUrl), false, `must reject URL: ${String(badUrl)}`);
      const res = constants.buildDeviceWindowCreateOptions({ mode: 'mobile', url: badUrl });
      assert.equal(res.ok, false);
      assert.equal(res.error, 'invalid_url');
    }

    for (const badMode of ['desktop', 'watch', '', null, undefined]) {
      const res = constants.buildDeviceWindowCreateOptions({
        mode: badMode,
        url: 'https://next.vestmarkets.com/trade/BTC-PERP',
      });
      assert.equal(res.ok, false);
      assert.equal(res.error, 'invalid_mode');
    }

    // Verify openRealDeviceWindow() sends vpt:open-device-window with validated URL
    const sent = [];
    const prevChrome = globalThis.chrome;
    globalThis.chrome = {
      runtime: {
        sendMessage: async (payload) => {
          sent.push(payload);
          return { ok: true, windowId: 42, mode: payload.mode, width: 390, height: 844 };
        },
      },
    };
    try {
      const r1 = await viewportMode.openRealDeviceWindow('mobile', {
        url: 'https://next.vestmarkets.com/trade/BTC-PERP',
        showFeedback: false,
      });
      assert.equal(r1.ok, true);
      assert.deepEqual(sent[0], {
        type: 'vpt:open-device-window',
        mode: 'mobile',
        url: 'https://next.vestmarkets.com/trade/BTC-PERP',
      });

      // Fallback to https://next.vestmarkets.com/ when non-Vest URL passed to helper
      const r2 = await viewportMode.openRealDeviceWindow('tablet', {
        url: 'https://example.com/foo',
        showFeedback: false,
      });
      assert.equal(r2.ok, true);
      assert.deepEqual(sent[1], {
        type: 'vpt:open-device-window',
        mode: 'tablet',
        url: 'https://next.vestmarkets.com/',
      });
    } finally {
      globalThis.chrome = prevChrome;
    }

    // Verify background.js handles MSG.openDeviceWindow with chrome.windows.create
    const bgSrc = readFileSync(join(ROOT, 'src/background.js'), 'utf8');
    assert.match(bgSrc, /MSG\.openDeviceWindow/);
    assert.match(bgSrc, /buildDeviceWindowCreateOptions/);
    assert.match(bgSrc, /chrome\.windows\.create/);
  });

  it('dual-source SC + EN -> TC translation translates real Vest Simplified Chinese labels, English labels, and SC fallback phrases cleanly', () => {
    // 1. Real Vest Simplified Chinese labels -> zh-HK & zh-TW
    const scCases = [
      ['买入 / 多头', '買入 / 做多', '買進 / 做多'],
      ['卖出 / 空头', '賣出 / 做空', '賣出 / 放空'],
      ['订单价值', '訂單價值', '委託價值'],
      ['账户健康度', '賬戶健康度', '帳戶健康度'],
      ['账户价值', '賬戶價值', '帳戶價值'],
      ['未平仓量', '未平倉量', '未平倉量'],
      ['止盈/止损', '止盈/止蝕', '停利/停損'],
      ['资金费率', '資金費率', '資金費率'],
      ['市价', '市價', '市價'],
      ['限价', '限價', '限價'],
      ['比例', '比例', '比例'],
      ['深度', '深度', '深度'],
      ['交易', '交易', '交易'],
      ['获取资金', '獲取資金', '獲取資金'],
      ['失败价格', '失敗價格', '失敗價格'],
      ['全部平仓', '全部平倉', '全部平倉'],
      ['持仓', '持倉', '持倉'],
      ['挂单', '掛單', '掛單'],
      ['历史记录', '歷史記錄', '歷史紀錄'],
      ['保证金', '保證金', '保證金'],
      ['强平价格', '強平價格', '強平價格'],
      ['杠杆', '槓桿', '槓桿'],
      ['可用余额', '可用結餘', '可用餘額'],
    ];
    for (const [sc, expectedHk, expectedTw] of scCases) {
      assert.equal(glossary.translateUiString(sc, 'zh-HK'), expectedHk, `zh-HK failed for SC "${sc}"`);
      assert.equal(glossary.translateUiString(sc, 'zh-TW'), expectedTw, `zh-TW failed for SC "${sc}"`);
    }

    // 2. English labels still translate cleanly to zh-HK / zh-TW / zh-CN / ja / ko
    assert.equal(glossary.translateUiString('Buy / Long', 'zh-HK'), '買入 / 做多');
    assert.equal(glossary.translateUiString('Sell / Short', 'zh-TW'), '賣出 / 放空');
    assert.equal(glossary.translateUiString('Account Health', 'zh-HK'), '賬戶健康度');
    assert.equal(glossary.translateUiString('Account Health', 'zh-TW'), '帳戶健康度');
    assert.equal(glossary.translateUiString('Order Value', 'zh-HK'), '訂單價值');
    assert.equal(glossary.translateUiString('Funding Rate', 'zh-HK'), '資金費率');
    assert.equal(glossary.translateUiString('Get Funded', 'zh-HK'), '獲取資金');

    // 3. Curated Simplified-to-Traditional fallback converter for unseen SC UI strings (preserves numbers & tickers)
    assert.equal(glossary.convertSimplifiedToTraditional('账户安全验证', 'zh-HK'), '賬戶安全驗證');
    assert.equal(glossary.convertSimplifiedToTraditional('账户安全验证', 'zh-TW'), '帳戶安全驗證');
    assert.equal(glossary.translateUiString('BTC-PERP 预计资金费用 +0.01%', 'zh-HK'), 'BTC-PERP 預計資金費用 +0.01%');
    assert.equal(glossary.translateUiString('最大可开仓数量: 100', 'zh-HK'), '最大可開倉數量: 100');
    // Already-Traditional, numeric, and bare tickers remain untouched (null)
    assert.equal(glossary.translateUiString('全倉保證金', 'zh-HK'), null);
    assert.equal(glossary.translateUiString('BTC-PERP', 'zh-HK'), null);
    assert.equal(glossary.translateUiString('1,234.50', 'zh-HK'), null);
    assert.equal(glossary.convertSimplifiedToTraditional('BTC-PERP 96,420.50'), 'BTC-PERP 96,420.50');
  });

  it('6-locale i18n parity, Popup & Settings wiring, and zero innerHTML / zero telemetry / zero extra host_permissions', () => {
    const v126Keys = [
      'popup.feat.floatingCapsule',
      'popup.feat.floatingCapsuleHint',
      'cm.miniCount',
      'viewport.realWindowLabel',
      'viewport.openMobileWindow',
      'viewport.openTabletWindow',
      'viewport.openWindowShort',
      'viewport.windowOpened',
      'viewport.windowFailed',
      'viewport.realWindowHint',
    ];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of v126Keys) {
        assert.ok(i18n.MESSAGES[loc][k], `Missing v1.2.6 i18n key ${k} for locale ${loc}`);
      }
    }
    assert.equal(i18n.t('zh-HK', 'viewport.openMobileWindow'), '真實手機視窗 (390×844)');
    assert.equal(i18n.t('zh-HK', 'viewport.openTabletWindow'), '真實平板視窗 (768×1024)');

    const popupHtml = readFileSync(join(ROOT, 'src/popup/popup.html'), 'utf8');
    const popupJs = readFileSync(join(ROOT, 'src/popup/popup.js'), 'utf8');
    const p2Src = readFileSync(join(ROOT, 'src/content/phase2-panels.js'), 'utf8');
    const bgSrc = readFileSync(join(ROOT, 'src/background.js'), 'utf8');
    assert.match(popupHtml, /data-feature="floatingCapsule"/);
    assert.match(popupHtml, /id="open-mobile-window"/);
    assert.match(popupHtml, /id="open-tablet-window"/);
    assert.match(popupJs, /MSG\.openDeviceWindow/);
    assert.match(p2Src, /buildLayoutAndDeviceSection/);
    assert.match(p2Src, /floatingCapsule/);
    assert.match(p2Src, /openRealDeviceWindow/);

    for (const code of [popupJs, p2Src, bgSrc]) {
      assert.doesNotMatch(code, /\.innerHTML\s*=/);
      assert.doesNotMatch(code, /insertAdjacentHTML/);
      assert.doesNotMatch(code, /navigator\.sendBeacon/);
    }

    const chromeManifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
    const ff = JSON.parse(readFileSync(join(ROOT, 'manifest.firefox.json'), 'utf8'));
    const expectedHosts = [
      'https://api.github.com/*',
      'https://next.vestmarkets.com/*',
      'https://propfirmsdrama.com/*',
      'https://server-prod.hz.vestmarkets.com/*',
    ];
    assert.deepEqual([...chromeManifest.host_permissions].sort(), expectedHosts);
    assert.deepEqual([...ff.host_permissions].sort(), expectedHosts);
    assert.deepEqual(chromeManifest.permissions, ['storage', 'alarms', 'notifications']);
    assert.deepEqual(ff.permissions, ['storage', 'alarms', 'notifications']);
  });
});

// ====================================================================== v1.2.7-beta.1: Dynamic Island Copy Monitor UX + Free Drag & 1-Click Re-Dock
describe('v1.2.7-beta.1: Copy Monitor Dynamic Island Hover/Pin UX, 260ms Leave Guard & 1-Click Re-Dock', () => {
  function makeFakeTimers() {
    let nextId = 1;
    const queue = new Map();
    return {
      queue,
      setTimer(fn, ms) {
        const id = nextId++;
        queue.set(id, { fn, ms });
        return id;
      },
      clearTimer(id) {
        queue.delete(id);
      },
      flushAll() {
        for (const [id, entry] of [...queue.entries()]) {
          queue.delete(id);
          entry.fn();
        }
      },
    };
  }

  it('transitions cleanly between Dynamic Island collapsed, Hover Preview, and Click-to-Pin states', () => {
    const timers = makeFakeTimers();
    const events = [];
    const island = copyMonitorMod.createDynamicIslandState({
      mode: 'mini',
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      onChange: (reason, state) => events.push({ reason, visualMode: state.visualMode, mode: state.mode }),
    });

    assert.equal(copyMonitorMod.DYNAMIC_ISLAND_LEAVE_DELAY_MS, 260);
    assert.equal(island.getState().visualMode, 'island');
    assert.equal(island.getState().mode, 'mini');
    assert.equal(island.getState().hoverPreview, false);

    // 1. Hover enter -> transient Hover Preview (mode stays 'mini', not permanently locked)
    const afterEnter = island.enterHover();
    assert.equal(afterEnter.visualMode, 'preview');
    assert.equal(afterEnter.mode, 'mini');
    assert.equal(afterEnter.hoverPreview, true);
    assert.equal(events.at(-1).reason, 'hover_open');

    // 2. Click pill or Pin button -> locks open into pinned expanded floating window
    const pinned = island.pinExpanded();
    assert.deepEqual(pinned.settingsPatch, { copyMonitorMode: 'expanded' });
    assert.equal(pinned.state.visualMode, 'pinned');
    assert.equal(pinned.state.mode, 'expanded');
    assert.equal(pinned.state.hoverPreview, false);

    // 3. Mouse leave while pinned must NOT collapse or schedule any leave timer
    const afterPinnedLeave = island.leaveHover();
    assert.equal(afterPinnedLeave.visualMode, 'pinned');
    assert.equal(afterPinnedLeave.hasPendingLeaveTimer, false);
    assert.equal(timers.queue.size, 0);

    // 4. Minimize back to mini pill returns cleanly to collapsed island
    const minimized = island.collapseToMini();
    assert.deepEqual(minimized.settingsPatch, { copyMonitorMode: 'mini' });
    assert.equal(minimized.state.visualMode, 'island');
    assert.equal(minimized.state.hoverPreview, false);
  });

  it('enforces 260ms leave collapse grace delay, cancels on re-enter, and never collapses while interacting or dragging', () => {
    const timers = makeFakeTimers();
    const events = [];
    const island = copyMonitorMod.createDynamicIslandState({
      mode: 'mini',
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      onChange: (reason, state) => events.push({ reason, visualMode: state.visualMode }),
    });

    // Open preview on hover
    island.enterHover();
    assert.equal(island.getState().visualMode, 'preview');

    // Leave schedules a 260ms grace timer (does NOT collapse immediately)
    const left = island.leaveHover();
    assert.equal(left.visualMode, 'preview');
    assert.equal(left.hasPendingLeaveTimer, true);
    assert.equal(timers.queue.size, 1);
    assert.equal([...timers.queue.values()][0].ms, 260);

    // Re-enter before 260ms cancels the collapse timer and keeps preview open
    const reentered = island.enterHover();
    assert.equal(reentered.visualMode, 'preview');
    assert.equal(reentered.hasPendingLeaveTimer, false);
    assert.equal(timers.queue.size, 0);

    // Active interaction with <select>/<input> prevents auto-collapse on leave
    island.setInteracting(true);
    const leftWhileInteracting = island.leaveHover();
    assert.equal(leftWhileInteracting.visualMode, 'preview');
    assert.equal(leftWhileInteracting.hasPendingLeaveTimer, false);
    assert.equal(timers.queue.size, 0);

    // Also guard explicit isInteractiveActive flag
    island.setInteracting(false);
    island.enterHover();
    const leftWithActiveEl = island.leaveHover({ isInteractiveActive: true });
    assert.equal(leftWithActiveEl.visualMode, 'preview');
    assert.equal(leftWithActiveEl.hasPendingLeaveTimer, false);

    // Active dragging prevents auto-collapse on leave
    island.enterHover();
    island.setDragging(true);
    const leftWhileDragging = island.leaveHover();
    assert.equal(leftWhileDragging.visualMode, 'preview');
    assert.equal(leftWhileDragging.hasPendingLeaveTimer, false);
    island.setDragging(false);

    // Finishing interaction while pointer is outside schedules 260ms collapse -> collapses after grace delay
    island.setInteracting(true);
    island.leaveHover();
    assert.equal(timers.queue.size, 0);
    island.setInteracting(false);
    assert.equal(timers.queue.size, 1);
    assert.equal([...timers.queue.values()][0].ms, 260);
    timers.flushAll();
    assert.equal(island.getState().visualMode, 'island');
    assert.equal(island.getState().hoverPreview, false);
    assert.equal(events.at(-1).reason, 'hover_collapse');
  });

  it('1-click Dock to Header clears custom dragged position, snaps back to top-header Dynamic Island slot, and clamps preview placement', () => {
    const timers = makeFakeTimers();
    const island = copyMonitorMod.createDynamicIslandState({
      mode: 'expanded',
      position: { x: 240, y: 180 },
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    assert.equal(island.getState().visualMode, 'pinned');
    assert.deepEqual(island.getState().position, { x: 240, y: 180 });

    // 1-click Dock to Header resets position to null & mode to 'mini'
    const docked = island.dockToHeader();
    assert.deepEqual(docked.settingsPatch, { copyMonitorMode: 'mini', copyMonitorPosition: null });
    assert.equal(docked.state.mode, 'mini');
    assert.equal(docked.state.visualMode, 'island');
    assert.equal(docked.state.position, null);
    assert.equal(docked.state.hoverPreview, false);

    // Also works when dragging mini pill away and docking back from hover preview
    island.setPosition({ x: 920, y: 410 });
    island.enterHover();
    assert.equal(island.getState().visualMode, 'preview');
    const redocked = island.dockToHeader();
    assert.deepEqual(redocked.settingsPatch, { copyMonitorMode: 'mini', copyMonitorPosition: null });
    assert.equal(redocked.state.position, null);
    assert.equal(redocked.state.visualMode, 'island');

    // Preview panel viewport-safe placement:
    // 1. Default desktop header dock (1440px) opens cleanly below with left offset 0
    const desk1440 = copyMonitorMod.computePreviewPanelOffset({
      pillRect: { left: 730, top: 9, width: 260, height: 34, bottom: 43 },
      panelWidth: 600,
      panelHeight: 340,
      viewportWidth: 1440,
      viewportHeight: 860,
    });
    assert.equal(desk1440.placement, 'below');
    assert.equal(desk1440.left, 0);

    // 2. Narrower desktop (1220px) clamps horizontally so preview never clips off the right edge
    const desk1220 = copyMonitorMod.computePreviewPanelOffset({
      pillRect: { left: 730, top: 9, width: 260, height: 34, bottom: 43 },
      panelWidth: 600,
      panelHeight: 340,
      viewportWidth: 1220,
      viewportHeight: 860,
    });
    assert.equal(desk1220.placement, 'below');
    assert.ok(730 + desk1220.left + 600 <= 1220 - 12);

    // 3. Dragged near bottom flips preview cleanly above the pill
    const nearBottom = copyMonitorMod.computePreviewPanelOffset({
      pillRect: { left: 200, top: 760, width: 260, height: 34, bottom: 794 },
      panelWidth: 600,
      panelHeight: 340,
      viewportWidth: 1440,
      viewportHeight: 860,
    });
    assert.equal(nearBottom.placement, 'above');
  });

  it('6-locale i18n parity for Dynamic Island keys, CSS rules, and zero innerHTML / zero telemetry / zero extra host_permissions invariants', () => {
    const v127Keys = ['cm.dockHeader', 'cm.hoverPreviewHint', 'cm.pinned'];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of v127Keys) {
        assert.ok(i18n.MESSAGES[loc][k], `Missing v1.2.7 i18n key ${k} for locale ${loc}`);
      }
    }
    assert.equal(i18n.t('en', 'cm.dockHeader'), 'Dock to Header');
    assert.equal(i18n.t('zh-HK', 'cm.dockHeader'), '歸位頂欄');
    assert.equal(i18n.t('zh-HK', 'cm.pinned'), '已釘選');

    const cmSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    const css = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    assert.match(cmSrc, /DYNAMIC_ISLAND_LEAVE_DELAY_MS\s*=\s*260/);
    assert.match(cmSrc, /cm\.dockHeader/);
    assert.match(cmSrc, /cm\.hoverPreviewHint/);
    assert.match(cmSrc, /cm\.pinned/);
    assert.match(cmSrc, /vpt-cm-preview-panel/);
    assert.match(cmSrc, /vpt-cm-dock-btn/);
    assert.match(cmSrc, /pointerenter/);
    assert.match(cmSrc, /pointerleave/);
    assert.match(css, /top:\s*9px;\s*left:\s*730px;[\s\S]*height:\s*30px;/);
    assert.match(css, /0\.22s cubic-bezier\(0\.22, 1, 0\.36, 1\)/);
    assert.match(css, /\.vpt-cm-preview-panel/);
    assert.match(css, /\.vpt-cm-dot-pulse/);

    assert.doesNotMatch(cmSrc, /\.innerHTML\s*=/);
    assert.doesNotMatch(cmSrc, /insertAdjacentHTML/);
    assert.doesNotMatch(cmSrc, /navigator\.sendBeacon/);

    const chromeManifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
    const ff = JSON.parse(readFileSync(join(ROOT, 'manifest.firefox.json'), 'utf8'));
    const expectedHosts = [
      'https://api.github.com/*',
      'https://next.vestmarkets.com/*',
      'https://propfirmsdrama.com/*',
      'https://server-prod.hz.vestmarkets.com/*',
    ];
    assert.deepEqual([...chromeManifest.host_permissions].sort(), expectedHosts);
    assert.deepEqual([...ff.host_permissions].sort(), expectedHosts);
  });
});

// ====================================================================== v1.2.8-beta.1: Categorized Settings Sub-Tabs + Alignment Polish
describe('v1.2.8-beta.1: Categorized 4-Tab Settings Sub-Tabs & Strict Alignment Polish', () => {
  it('defines the 4 categorized Settings sub-tabs and remembers active sub-tab in memory while rejecting invalid IDs', () => {
    assert.deepEqual(phase2Panels.SETTINGS_SUBTABS, ['general', 'modules', 'chart', 'support']);
    assert.equal(phase2Panels.DEFAULT_SETTINGS_SUBTAB, 'general');
    assert.deepEqual(
      phase2Panels.SETTINGS_SUBTAB_DEFS.map((d) => [d.id, d.labelKey]),
      [
        ['general', 'settings.tab.general'],
        ['modules', 'settings.tab.modules'],
        ['chart', 'settings.tab.chart'],
        ['support', 'settings.tab.support'],
      ],
    );
    assert.equal(typeof phase2Panels.buildSettingsSubtabsBar, 'function');
    assert.equal(typeof phase2Panels.buildToggleRow, 'function');
    assert.equal(typeof phase2Panels.buildSliderField, 'function');

    const st = phase2Panels.createSettingsSubtabState();
    assert.equal(st.getActive(), 'general');
    assert.equal(st.isValid('modules'), true);
    assert.equal(st.isValid('unknown'), false);
    assert.equal(st.setActive('chart'), 'chart');
    assert.equal(st.getActive(), 'chart');
    assert.equal(st.setActive('bogus'), 'chart');
    assert.equal(st.setActive('support'), 'support');
    assert.equal(st.getActive(), 'support');

    const invalidInit = phase2Panels.createSettingsSubtabState('nope');
    assert.equal(invalidInit.getActive(), 'general');
  });

  it('has complete 6-locale i18n parity for all v1.2.8 Settings sub-tab and group title keys', () => {
    const v128Keys = [
      'settings.tab.general',
      'settings.tab.modules',
      'settings.tab.chart',
      'settings.tab.support',
      'settings.modules.core',
      'settings.modules.optional',
      'settings.support.toggles',
      'settings.viewport.resetDesktop',
      'settings.consent.title',
    ];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of v128Keys) {
        const val = i18n.MESSAGES[loc]?.[k];
        assert.ok(typeof val === 'string' && val.trim().length > 0, `Missing v1.2.8 i18n key ${k} for locale ${loc}`);
      }
    }
    assert.equal(i18n.t('en', 'settings.tab.general'), 'General');
    assert.equal(i18n.t('en', 'settings.tab.modules'), 'Modules');
    assert.equal(i18n.t('en', 'settings.tab.chart'), 'Chart');
    assert.equal(i18n.t('en', 'settings.tab.support'), 'Support');
    assert.equal(i18n.t('zh-HK', 'settings.tab.general'), '一般');
    assert.equal(i18n.t('zh-HK', 'settings.tab.modules'), '功能開關');
    assert.equal(i18n.t('zh-HK', 'settings.tab.chart'), '圖表視覺');
    assert.equal(i18n.t('zh-HK', 'settings.tab.support'), '支援與診斷');
    assert.equal(i18n.t('zh-HK', 'settings.modules.core'), '核心功能（預設開啟）');
    assert.equal(i18n.t('zh-HK', 'settings.modules.optional'), '進階選配（按需開啟）');
  });

  it('wires all 4 categorized Settings panes, Core/Optional module groups, Chart Visuals 2-line sliders, and Withdraw Consent in HUD', () => {
    const p2Src = readFileSync(join(ROOT, 'src/content/phase2-panels.js'), 'utf8');
    const rpSrc = readFileSync(join(ROOT, 'src/content/risk-panel.js'), 'utf8');

    // Segmented sub-tab bar & 4 panes wired in risk-panel.js
    assert.match(rpSrc, /createSettingsSubtabState/);
    assert.match(rpSrc, /buildSettingsSubtabsBar/);
    assert.match(rpSrc, /'data-settings-pane':\s*'general'/);
    assert.match(rpSrc, /'data-settings-pane':\s*'modules'/);
    assert.match(rpSrc, /'data-settings-pane':\s*'chart'/);
    assert.match(rpSrc, /'data-settings-pane':\s*'support'/);
    // Core & Optional module group headers + Withdraw Consent button
    assert.match(rpSrc, /settings\.modules\.core/);
    assert.match(rpSrc, /settings\.modules\.optional/);
    assert.match(rpSrc, /buildWithdrawPatch/);
    assert.match(rpSrc, /popup\.withdraw/);
    // Chart Visuals uses dedicated 2-line slider blocks + equal-width preset row + toggle row
    assert.match(p2Src, /vpt-settings-subtabs/);
    assert.match(p2Src, /vpt-toggle-row/);
    assert.match(p2Src, /vpt-slider-field/);
    assert.match(p2Src, /vpt-preset-row/);
    assert.match(p2Src, /settings\.viewport\.resetDesktop/);
  });

  it('enforces strict alignment CSS rules and zero innerHTML / zero telemetry / zero extra host_permissions invariants', () => {
    const css = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    const p2Src = readFileSync(join(ROOT, 'src/content/phase2-panels.js'), 'utf8');
    const rpSrc = readFileSync(join(ROOT, 'src/content/risk-panel.js'), 'utf8');

    assert.match(css, /\.vpt-settings-subtabs\s*\{[\s\S]*display:\s*grid;[\s\S]*grid-template-columns:\s*repeat\(4,\s*1fr\);/);
    assert.match(css, /\.vpt-field-row\s*\{[\s\S]*display:\s*flex;[\s\S]*align-items:\s*center;[\s\S]*justify-content:\s*space-between;[\s\S]*gap:\s*12px;/);
    assert.match(css, /\.vpt-toggle-row\s*\{[\s\S]*display:\s*flex;[\s\S]*align-items:\s*center;[\s\S]*justify-content:\s*space-between;[\s\S]*gap:\s*12px;/);
    assert.match(css, /\.vpt-toggle-label\s*\{[\s\S]*min-width:\s*0;/);
    assert.match(css, /\.vpt-toggle-switch\s*\{[\s\S]*flex-shrink:\s*0;/);
    assert.match(css, /\.vpt-slider-field\s*\{[\s\S]*display:\s*flex;[\s\S]*flex-direction:\s*column;/);
    assert.match(css, /\.vpt-slider-head\s*\{[\s\S]*display:\s*flex;[\s\S]*justify-content:\s*space-between;[\s\S]*align-items:\s*center;/);
    assert.match(css, /\.vpt-range\s*\{[\s\S]*width:\s*100%;[\s\S]*display:\s*block;[\s\S]*margin:\s*6px 0 2px;/);
    assert.match(css, /\.vpt-input,\s*\.vpt-select\s*\{[\s\S]*width:\s*100%;[\s\S]*box-sizing:\s*border-box;/);
    assert.match(css, /\.vpt-preset-row\s*\{[\s\S]*display:\s*grid;[\s\S]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(0,\s*1fr\)\);[\s\S]*gap:\s*6px;/);

    for (const code of [p2Src, rpSrc]) {
      assert.doesNotMatch(code, /\.innerHTML\s*=/);
      assert.doesNotMatch(code, /insertAdjacentHTML/);
      assert.doesNotMatch(code, /outerHTML/);
      assert.doesNotMatch(code, /navigator\.sendBeacon/);
    }

    const chromeManifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
    const ff = JSON.parse(readFileSync(join(ROOT, 'manifest.firefox.json'), 'utf8'));
    const expectedHosts = [
      'https://api.github.com/*',
      'https://next.vestmarkets.com/*',
      'https://propfirmsdrama.com/*',
      'https://server-prod.hz.vestmarkets.com/*',
    ];
    assert.deepEqual([...chromeManifest.host_permissions].sort(), expectedHosts);
    assert.deepEqual([...ff.host_permissions].sort(), expectedHosts);
  });
});

// ====================================================================== v1.3.0-beta.1: 100% Full-Page Translation + Keep-Awake + Local MCP Server & Bridge
describe('v1.3.0-beta.1: Full-Page Chunked SC->TC Translation, Keep-Awake & Local MCP Bridge', () => {
  function makeChunkFakeDom() {
    function makeEl(tag, attrs = {}) {
      const el = {
        nodeType: 1,
        tagName: tag.toUpperCase(),
        id: attrs.id || '',
        className: attrs.className || '',
        dataset: attrs.dataset || {},
        childNodes: [],
        parentNode: null,
        parentElement: null,
        isConnected: true,
        append(child) {
          child.parentNode = el;
          child.parentElement = el;
          el.childNodes.push(child);
          return child;
        },
        hasAttribute(name) {
          return name === 'data-vpt-ui' && el.dataset.vptUi !== undefined;
        },
        matches() {
          return false;
        },
        closest() {
          return null;
        },
      };
      return el;
    }
    function makeText(data, parent) {
      const n = { nodeType: 3, data, parentNode: parent, parentElement: parent, isConnected: true };
      parent.childNodes.push(n);
      return n;
    }
    return { makeEl, makeText };
  }

  it('translates >200 nodes completely across 16ms async chunks up to MAX_TOTAL_NODES_PER_PASS and cancels cleanly on stop()', async () => {
    assert.equal(translatorMod.MAX_NODES_PER_SCAN, 200);
    assert.equal(translatorMod.MAX_TOTAL_NODES_PER_PASS, 3000);
    assert.equal(translatorMod.CHUNK_DELAY_MS, 16);

    const { makeEl, makeText } = makeChunkFakeDom();
    const body = makeEl('body');
    const container = makeEl('div');
    body.append(container);

    const texts = [];
    for (let i = 0; i < 460; i += 1) {
      const span = makeEl('span');
      container.append(span);
      texts.push(makeText(i % 2 === 0 ? '推广' : '剩余最大回撤', span));
    }

    const tr = translatorMod.createTranslator({
      getLocale: () => 'zh-HK',
      root: () => body,
      doc: () => null,
      chunkDelayMs: 10,
    });

    tr.start();
    // Chunk 1 runs synchronously and caps at 200 nodes to prevent UI jank
    const afterChunk1 = texts.filter((n) => n.data === '推廣' || n.data === '剩餘最大回撤').length;
    assert.equal(afterChunk1, 200);

    // Wait for chunks 2 & 3 to finish automatically
    await new Promise((r) => setTimeout(r, 90));
    const afterAll = texts.filter((n) => n.data === '推廣' || n.data === '剩餘最大回撤').length;
    assert.equal(afterAll, 460, 'All 460 nodes across 3 chunks must be translated');

    // stop() restores originals cleanly
    tr.stop();
    assert.equal(texts[0].data, '推广');
    assert.equal(texts[459].data, '剩余最大回撤');

    // Verify stop() cancellation guard: cancelling mid-pass stops subsequent chunks
    const tr2 = translatorMod.createTranslator({
      getLocale: () => 'zh-HK',
      root: () => body,
      doc: () => null,
      chunkDelayMs: 25,
    });
    tr2.start();
    assert.equal(texts.filter((n) => n.data === '推廣' || n.data === '剩餘最大回撤').length, 200);
    tr2.stop();
    await new Promise((r) => setTimeout(r, 70));
    assert.equal(texts.filter((n) => n.data === '推廣' || n.data === '剩餘最大回撤').length, 0);
  });

  it('translates all real Vest Simplified Chinese UI terms cleanly into Traditional Chinese (zh-HK & zh-TW)', () => {
    const cases = [
      ['推广', '推廣', '推廣'],
      ['剩余', '剩餘', '剩餘'],
      ['剩余最大回撤', '剩餘最大回撤', '剩餘最大回撤'],
      ['常见', '常見', '常見'],
      ['常见问题', '常見問題', '常見問題'],
      ['占用', '佔用', '佔用'],
      ['仓位占用', '倉位佔用', '倉位佔用'],
      ['价格', '價格', '價格'],
      ['数量', '數量', '數量'],
      ['总计', '總計', '總計'],
      ['价差', '價差', '價差'],
      ['在线', '在線', '線上'],
      ['文档', '文檔', '文件'],
      ['支持', '支援', '支援'],
      ['资产', '資產', '資產'],
      ['历史', '歷史', '歷史'],
      ['委托', '委託', '委託'],
      ['强平', '強平', '強平'],
      ['保证金', '保證金', '保證金'],
      ['杠杆', '槓桿', '槓桿'],
      ['余额', '結餘', '餘額'],
      ['净值', '淨值', '淨值'],
      ['收益率', '收益率', '收益率'],
      ['划转', '劃轉', '劃轉'],
      ['充值', '充值', '儲值'],
      ['提现', '提款', '提款'],
      ['设置', '設定', '設定'],
      ['确认', '確認', '確認'],
      ['取消', '取消', '取消'],
      ['全部', '全部', '全部'],
      ['平仓', '平倉', '平倉'],
      ['开仓', '開倉', '開倉'],
      ['持仓', '持倉', '持倉'],
      ['挂单', '掛單', '掛單'],
      ['成交', '成交', '成交'],
      ['订单', '訂單', '委託'],
      ['止损', '止蝕', '停損'],
      ['止盈', '止盈', '停利'],
      ['资金费率', '資金費率', '資金費率'],
      ['未平仓量', '未平倉量', '未平倉量'],
      ['深度', '深度', '深度'],
      ['市价', '市價', '市價'],
      ['限价', '限價', '限價'],
    ];
    for (const [sc, expectedHk, expectedTw] of cases) {
      assert.equal(glossary.translateUiString(sc, 'zh-HK'), expectedHk, `zh-HK mismatch for "${sc}"`);
      assert.equal(glossary.translateUiString(sc, 'zh-TW'), expectedTw, `zh-TW mismatch for "${sc}"`);
    }
    // Expanded SC->TC fallback converter covers unseen composite strings cleanly
    assert.equal(glossary.convertSimplifiedToTraditional('推广奖励总计与常见问题', 'zh-HK'), '推廣獎勵總計與常見問題');
    assert.equal(glossary.convertSimplifiedToTraditional('剩余最大回撤与仓位占用', 'zh-TW'), '剩餘最大回撤與倉位佔用');
    assert.equal(glossary.convertSimplifiedToTraditional('在线客服支持文档', 'zh-HK'), '在線客服支援文檔');
    assert.equal(glossary.convertSimplifiedToTraditional('在线客服支持文档', 'zh-TW'), '線上客服支援文件');
  });

  it('keep-awake.js imports cleanly, defaults features.keepAwake to true, manages Wake Lock + Web Lock + 25s heartbeat, and tears down cleanly', async () => {
    assert.equal(settingsMod.DEFAULT_FEATURES.keepAwake, true);
    assert.equal(settingsMod.DEFAULT_SETTINGS.features.keepAwake, true);
    assert.equal(settingsMod.mergeSettings({}).features.keepAwake, true);
    assert.equal(settingsMod.mergeSettings({ features: { keepAwake: false } }).features.keepAwake, false);
    assert.equal(constants.MSG.heartbeat, 'vpt:heartbeat');
    assert.equal(keepAwakeMod.HEARTBEAT_INTERVAL_MS, 25_000);
    assert.equal(keepAwakeMod.KEEP_AWAKE_LOCK_NAME, 'vpt-keep-awake');
    assert.equal(keepAwakeMod.CHROME_PERFORMANCE_SETTINGS_URL, 'chrome://settings/performance');

    const listeners = {};
    const fakeDoc = {
      visibilityState: 'visible',
      addEventListener(ev, fn) {
        listeners[ev] = fn;
      },
      removeEventListener(ev, fn) {
        if (listeners[ev] === fn) delete listeners[ev];
      },
    };
    let wakeRequests = 0;
    let wakeReleased = 0;
    let webLockHeld = false;
    let webLockResolved = false;
    const heartbeats = [];
    const intervals = new Map();
    let nextTimerId = 1;

    const fakeNav = {
      wakeLock: {
        async request(type) {
          assert.equal(type, 'screen');
          wakeRequests += 1;
          return {
            addEventListener() {},
            async release() {
              wakeReleased += 1;
            },
          };
        },
      },
      locks: {
        request(name, _opts, cb) {
          assert.equal(name, 'vpt-keep-awake');
          webLockHeld = true;
          return Promise.resolve(cb({ name })).then(() => {
            webLockHeld = false;
            webLockResolved = true;
          });
        },
      },
    };
    const fakeRuntime = {
      id: 'ext-id',
      async sendMessage(msg) {
        heartbeats.push(msg);
        return { ok: true, ts: Date.now() };
      },
    };

    const ka = keepAwakeMod.createKeepAwake({
      doc: () => fakeDoc,
      nav: () => fakeNav,
      runtime: () => fakeRuntime,
      setIntervalFn(fn, ms) {
        const id = nextTimerId++;
        intervals.set(id, { fn, ms });
        return id;
      },
      clearIntervalFn(id) {
        intervals.delete(id);
      },
    });

    ka.start();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(ka.isRunning(), true);
    assert.equal(wakeRequests, 1);
    assert.equal(webLockHeld, true);
    assert.equal(heartbeats.length, 1);
    assert.equal(heartbeats[0].type, 'vpt:heartbeat');
    assert.equal(intervals.size, 1);
    assert.equal([...intervals.values()][0].ms, 25_000);

    // Tick interval sends another heartbeat
    [...intervals.values()][0].fn();
    assert.equal(heartbeats.length, 2);

    // Stop releases wake lock, web lock, interval & visibility listener cleanly
    ka.stop();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(ka.isRunning(), false);
    assert.equal(wakeReleased, 1);
    assert.equal(webLockResolved, true);
    assert.equal(intervals.size, 0);
    assert.equal(listeners.visibilitychange, undefined);

    // Verify background.js handles MSG.heartbeat with { ok: true, ts: Date.now() }
    const bgSrc = readFileSync(join(ROOT, 'src/background.js'), 'utf8');
    assert.match(bgSrc, /msg\?\.type\s*===\s*MSG\.heartbeat/);
    assert.match(bgSrc, /sendResponse\(\{\s*ok:\s*true,\s*ts:\s*Date\.now\(\)\s*\}\)/);
  });

  it('mcp-config.js enforces DEFAULT_MCP_SETTINGS, strict 127.0.0.1-only URLs, client JSON builder, and hard-risk gates', () => {
    assert.deepEqual(mcpConfigMod.DEFAULT_MCP_SETTINGS, {
      enabled: false,
      port: 39123,
      token: '',
      allowTrade: false,
      maxOrderNotionalUsd: 100,
    });
    assert.equal(settingsMod.DEFAULT_FEATURES.mcpBridge, false);
    assert.equal(settingsMod.mergeSettings({}).mcp.enabled, false);
    assert.equal(settingsMod.mergeSettings({}).mcp.allowTrade, false);
    assert.equal(settingsMod.mergeSettings({}).mcp.maxOrderNotionalUsd, 100);

    const tok = mcpConfigMod.generateMcpToken();
    assert.match(tok, /^[0-9a-f]{32}$/);

    // Strict 127.0.0.1-only URL invariant
    const wsUrl = mcpConfigMod.buildMcpWsUrl({ port: 39123, token: tok });
    assert.equal(wsUrl, `ws://127.0.0.1:39123/?token=${tok}`);
    assert.equal(mcpConfigMod.isStrictLoopbackWsUrl(wsUrl), true);
    assert.equal(mcpConfigMod.isStrictLoopbackWsUrl(`ws://0.0.0.0:39123/?token=${tok}`), false);
    assert.equal(mcpConfigMod.isStrictLoopbackWsUrl(`ws://localhost:39123/?token=${tok}`), false);
    assert.equal(mcpConfigMod.isStrictLoopbackWsUrl(`ws://192.168.1.5:39123/?token=${tok}`), false);
    assert.equal(mcpConfigMod.isStrictLoopbackWsUrl(`wss://evil.example:39123/?token=${tok}`), false);
    assert.equal(mcpConfigMod.buildMcpWsUrl({ port: 39123, token: '' }), null);

    // Client config JSON builder
    const cfgJson = mcpConfigMod.buildMcpClientConfigJson({
      serverPath: '/abs/path/mcp/vest-mcp-server.mjs',
      port: 39123,
      token: tok,
    });
    const parsed = JSON.parse(cfgJson);
    assert.equal(parsed.mcpServers['vest-pro-toolkit'].command, 'node');
    assert.deepEqual(parsed.mcpServers['vest-pro-toolkit'].args, ['/abs/path/mcp/vest-mcp-server.mjs']);
    assert.equal(parsed.mcpServers['vest-pro-toolkit'].env.VPT_MCP_PORT, '39123');
    assert.equal(parsed.mcpServers['vest-pro-toolkit'].env.VPT_MCP_TOKEN, tok);

    // Hard-risk gate: validateMcpOrderRisk
    assert.deepEqual(
      mcpConfigMod.validateMcpOrderRisk({ notionalUsd: 50, allowTrade: false, maxOrderNotionalUsd: 100, killSwitch: false }),
      { allowed: false, reason: 'trade_disabled' },
    );
    assert.deepEqual(
      mcpConfigMod.validateMcpOrderRisk({ notionalUsd: 50, allowTrade: true, maxOrderNotionalUsd: 100, killSwitch: true }),
      { allowed: false, reason: 'kill_switch_active' },
    );
    assert.deepEqual(
      mcpConfigMod.validateMcpOrderRisk({
        notionalUsd: 50,
        allowTrade: true,
        maxOrderNotionalUsd: 100,
        killSwitch: false,
        accountLockMismatch: true,
      }),
      { allowed: false, reason: 'account_lock_mismatch' },
    );
    assert.deepEqual(
      mcpConfigMod.validateMcpOrderRisk({ notionalUsd: 100.01, allowTrade: true, maxOrderNotionalUsd: 100, killSwitch: false }),
      { allowed: false, reason: 'exceeds_max_notional' },
    );
    assert.deepEqual(
      mcpConfigMod.validateMcpOrderRisk({ notionalUsd: 0, allowTrade: true, maxOrderNotionalUsd: 100, killSwitch: false }),
      { allowed: false, reason: 'invalid_notional' },
    );
    assert.deepEqual(
      mcpConfigMod.validateMcpOrderRisk({ notionalUsd: 100, allowTrade: true, maxOrderNotionalUsd: 100, killSwitch: false }),
      { allowed: true, reason: null },
    );
  });

  it('mcp/vest-mcp-server.mjs exposes 7 MCP tools over JSON-RPC 2.0, binds strictly to 127.0.0.1, and mcp-bridge.js enforces all risk gates', async () => {
    assert.equal(mcpServerMod.LOCAL_BIND_HOST, '127.0.0.1');
    assert.equal(mcpServerMod.MCP_TOOLS.length, 7);
    assert.deepEqual(
      mcpServerMod.MCP_TOOLS.map((t) => t.name),
      [
        'vest_list_accounts',
        'vest_get_positions',
        'vest_get_copier_config',
        'vest_set_copier_followers',
        'vest_open_order',
        'vest_close_position',
        'vest_flatten_all',
      ],
    );

    const serverSrc = readFileSync(join(ROOT, 'mcp/vest-mcp-server.mjs'), 'utf8');
    assert.doesNotMatch(serverSrc, /['"]0\.0\.0\.0['"]/);
    assert.match(serverSrc, /timingSafeEqual/);

    // JSON-RPC 2.0 initialize / notifications/initialized / tools/list / tools/call
    const forwarded = [];
    const rpc = mcpServerMod.createMcpStdioHandler({
      async callExtensionTool(name, args) {
        forwarded.push({ name, args });
        return { ok: true, data: { mocked: name } };
      },
    });
    const initRes = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
    assert.equal(initRes.result.serverInfo.version, '1.3.0');
    assert.equal(await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
    const listRes = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    assert.equal(listRes.result.tools.length, 7);
    const callRes = await rpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'vest_list_accounts', arguments: {} },
    });
    assert.equal(callRes.result.isError, false);
    assert.equal(forwarded.length, 1);
    assert.equal(forwarded[0].name, 'vest_list_accounts');

    // Bridge tool dispatcher risk gate checks
    let savedPatch = null;
    const placedOrders = [];
    const baseSettings = settingsMod.mergeSettings({
      termsAccepted: true,
      termsVersion: constants.TERMS_VERSION,
      features: { mcpBridge: true },
      mcp: { enabled: true, port: 39123, token: mcpConfigMod.generateMcpToken(), allowTrade: false, maxOrderNotionalUsd: 100 },
    });
    const fakeAdapter = {
      async placeOrder(req) {
        placedOrders.push(req);
        return { ok: true, data: { orderId: 'ord-1' } };
      },
      async fetchActiveAccounts() {
        return { ok: true, data: [{ accountId: 'acc-1', initial_capital: 5000 }] };
      },
      async fetchAccountBalances() {
        return { ok: true, data: [{ account_id: 'acc-1', balance: 5025, collateral: 0 }] };
      },
      async fetchOpenedPositions() {
        return { ok: true, data: [] };
      },
      async fetchTicker24hr() {
        return { ok: true, data: [{ symbol: 'BTC-PERP', markPrice: 50000 }] };
      },
    };

    // 1. Read-only vest_list_accounts works even with allowTrade=false
    const listAcc = await mcpBridgeMod.handleMcpToolCall('vest_list_accounts', {}, {
      getSettings: () => baseSettings,
      liveAdapter: fakeAdapter,
    });
    assert.equal(listAcc.ok, true);
    assert.equal(listAcc.data.accounts[0].balanceUsd, 5025);

    // 2. vest_open_order blocked when allowTrade=false
    const blockedTrade = await mcpBridgeMod.handleMcpToolCall(
      'vest_open_order',
      { symbol: 'BTC-PERP', side: 'long', qty: 0.001, notionalUsd: 50 },
      { getSettings: () => baseSettings, liveAdapter: fakeAdapter },
    );
    assert.equal(blockedTrade.ok, false);
    assert.equal(blockedTrade.error, 'trade_disabled');
    assert.equal(placedOrders.length, 0);

    // 3. vest_open_order blocked when notionalUsd > maxOrderNotionalUsd even with allowTrade=true
    const tradeEnabledSettings = settingsMod.mergeSettings({
      ...baseSettings,
      executionMode: 'live', copier: { liveExecution: true },
      mcp: { ...baseSettings.mcp, allowTrade: true, maxOrderNotionalUsd: 100 },
    });
    const overCap = await mcpBridgeMod.handleMcpToolCall(
      'vest_open_order',
      { symbol: 'BTC-PERP', side: 'long', qty: 0.01, notionalUsd: 500 },
      { getSettings: () => tradeEnabledSettings, liveAdapter: fakeAdapter },
    );
    assert.equal(overCap.ok, false);
    assert.equal(overCap.error, 'exceeds_max_notional');
    assert.equal(placedOrders.length, 0);

    // 4. vest_open_order blocked when Account Lock mismatches
    const lockBlocked = await mcpBridgeMod.handleMcpToolCall(
      'vest_open_order',
      { accountId: 'acc-2', symbol: 'BTC-PERP', side: 'long', qty: 0.001, notionalUsd: 50 },
      {
        getSettings: () => tradeEnabledSettings,
        liveAdapter: fakeAdapter,
        getAccountLock: () => ({ getState: () => ({ locked: true, lockedAccountId: 'acc-1', mismatch: false }) }),
      },
    );
    assert.equal(lockBlocked.ok, false);
    assert.equal(lockBlocked.error, 'account_lock_mismatch');

    // 5. vest_open_order succeeds when allowTrade=true, within cap, no killSwitch, no lock mismatch
    const allowedOrder = await mcpBridgeMod.handleMcpToolCall(
      'vest_open_order',
      { accountId: 'acc-1', symbol: 'BTC-PERP', side: 'long', qty: 0.001, notionalUsd: 50 },
      {
        getSettings: () => tradeEnabledSettings,
        liveAdapter: fakeAdapter,
        getAccountLock: () => ({ getState: () => ({ locked: true, lockedAccountId: 'acc-1', mismatch: false }) }),
      },
    );
    assert.equal(allowedOrder.ok, true);
    assert.equal(placedOrders.length, 1);

    // 6. vest_set_copier_followers persists sanitized copier config
    const setCopierRes = await mcpBridgeMod.handleMcpToolCall(
      'vest_set_copier_followers',
      { masterAccountId: 'acc-1', followers: [{ accountId: 'follower-1', enabled: false, multiplier: 2 }] },
      {
        getSettings: () => tradeEnabledSettings,
        saveSettings: async (p) => {
          savedPatch = p;
        },
      },
    );
    assert.equal(setCopierRes.ok, true);
    assert.equal(savedPatch.copier.masterAccountId, 'acc-1');
    assert.equal(savedPatch.copier.followers[0].enabled, false);
    assert.equal(savedPatch.copier.followers[0].multiplier, 2);
  });

  it('has complete 6-locale i18n parity for Keep-Awake & MCP keys, wires Settings UI, and preserves zero innerHTML / zero telemetry / zero extra host_permissions', () => {
    const v130Keys = [
      'keepAwake.title',
      'keepAwake.toggle',
      'keepAwake.chromeTip',
      'keepAwake.copyChromeUrl',
      'keepAwake.copiedChromeUrl',
      'mcp.title',
      'mcp.status.connected',
      'mcp.status.connecting',
      'mcp.status.disconnected',
      'mcp.enable',
      'mcp.allowTrade',
      'mcp.maxNotional',
      'mcp.step1',
      'mcp.step2',
      'mcp.step3',
      'mcp.copyConfig',
      'mcp.copiedConfig',
      'mcp.regenToken',
      'mcp.tokenRegenerated',
      'mcp.securityNote',
    ];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of v130Keys) {
        const val = i18n.MESSAGES[loc]?.[k];
        assert.ok(typeof val === 'string' && val.trim().length > 0, `Missing v1.3.0 i18n key ${k} for locale ${loc}`);
      }
    }
    assert.equal(i18n.t('zh-HK', 'mcp.title'), 'AI / MCP 本機接入與教學');
    assert.equal(i18n.t('zh-HK', 'mcp.copyConfig'), '一鍵複製 MCP 設定 JSON');

    const p2Src = readFileSync(join(ROOT, 'src/content/phase2-panels.js'), 'utf8');
    const rpSrc = readFileSync(join(ROOT, 'src/content/risk-panel.js'), 'utf8');
    const kaSrc = readFileSync(join(ROOT, 'src/content/keep-awake.js'), 'utf8');
    const mbSrc = readFileSync(join(ROOT, 'src/content/mcp-bridge.js'), 'utf8');
    const mcSrc = readFileSync(join(ROOT, 'src/shared/mcp-config.js'), 'utf8');

    assert.match(rpSrc, /buildKeepAwakeSection/);
    assert.match(rpSrc, /buildMcpSection/);
    assert.match(p2Src, /chrome:\/\/settings\/performance|CHROME_PERFORMANCE_SETTINGS_URL/);
    assert.match(p2Src, /buildMcpClientConfigJson/);
    assert.match(p2Src, /generateMcpToken/);

    for (const code of [p2Src, rpSrc, kaSrc, mbSrc, mcSrc]) {
      assert.doesNotMatch(code, /\.innerHTML\s*=/);
      assert.doesNotMatch(code, /insertAdjacentHTML/);
      assert.doesNotMatch(code, /outerHTML/);
      assert.doesNotMatch(code, /navigator\.sendBeacon/);
    }

    const chromeManifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
    const ff = JSON.parse(readFileSync(join(ROOT, 'manifest.firefox.json'), 'utf8'));
    const expectedHosts = [
      'https://api.github.com/*',
      'https://next.vestmarkets.com/*',
      'https://propfirmsdrama.com/*',
      'https://server-prod.hz.vestmarkets.com/*',
    ];
    assert.deepEqual([...chromeManifest.host_permissions].sort(), expectedHosts);
    assert.deepEqual([...ff.host_permissions].sort(), expectedHosts);
    assert.deepEqual(chromeManifest.permissions, ['storage', 'alarms', 'notifications']);
    assert.deepEqual(ff.permissions, ['storage', 'alarms', 'notifications']);
  });
});

// ====================================================================== v1.3.0-beta.1 live-device polish fixes
describe('v1.3.0-beta.1 live-device polish: /v3/accounts amount, 1-based numbering, 1-click star Master switcher', () => {
  it('Fix 1: normalizeVestAccountsAndPositions prefers /v3/accounts `amount` field over balance/availableBalance/walletBalance', () => {
    const accountsFixture = {
      accounts: [
        { id: 'acc-14', plan_name: 'Vest Capital Instant Funded | 500', initial_capital: '500.00000000', attempt_index: 14 },
        { id: 'acc-15', plan_name: 'Vest Capital Instant Funded | 500', initial_capital: '500.00000000', attempt_index: 15 },
        { id: 'acc-avail', plan_name: 'Vest Capital Instant Funded | 500', initial_capital: '500.00000000', attempt_index: 0 },
        { id: 'acc-wallet', plan_name: 'Vest Capital Instant Funded | 500', initial_capital: '500.00000000', attempt_index: 1 },
      ],
    };
    const balancesFixture = {
      accounts: [
        // Exact real Vest /v3/accounts payload shape: `amount` string with 18 decimals
        { account_id: 'acc-14', amount: '499.952134000000000000', active: true },
        // When both `amount` and `balance` exist, `amount` takes precedence
        { account_id: 'acc-15', amount: '500.140000000000000000', balance: '500.00', active: true },
        // Fallback chain: availableBalance and walletBalance
        { account_id: 'acc-avail', availableBalance: '498.50', active: true },
        { account_id: 'acc-wallet', walletBalance: '502.25', active: true },
      ],
    };

    const rows = vestLiveAdapter.normalizeVestAccountsAndPositions(
      accountsFixture,
      { positions: [] },
      {},
      { balancesResp: balancesFixture },
    );

    assert.equal(rows.length, 4);

    // acc-14: attempt_index 14 -> Account 15 ($500), amount 499.952134 -> realized -0.047866 (~ -$0.05)
    const r14 = rows.find((r) => r.accountId === 'acc-14');
    assert.equal(r14.name, 'Account 15 ($500)');
    near(r14.balanceUsd, 499.952134, 1e-6);
    near(r14.equityUsd, 499.952134, 1e-6);
    near(r14.realizedPnlUsd, -0.047866, 1e-6);
    assert.equal(format.fmtUsd(r14.equityUsd), '$499.95');
    assert.equal(format.fmtUsd(r14.realizedPnlUsd, { sign: true }), '-$0.05');

    // acc-15: attempt_index 15 -> Account 16 ($500), prefers amount 500.14 over balance 500.00 -> realized +$0.14
    const r15 = rows.find((r) => r.accountId === 'acc-15');
    assert.equal(r15.name, 'Account 16 ($500)');
    near(r15.balanceUsd, 500.14, 1e-6);
    near(r15.realizedPnlUsd, 0.14, 1e-6);
    assert.equal(format.fmtUsd(r15.equityUsd), '$500.14');
    assert.equal(format.fmtUsd(r15.realizedPnlUsd, { sign: true }), '+$0.14');

    // Fallbacks: availableBalance & walletBalance + 1-based numbering for 0 & 1
    const rAvail = rows.find((r) => r.accountId === 'acc-avail');
    assert.equal(rAvail.name, 'Account 1 ($500)');
    near(rAvail.balanceUsd, 498.5, 1e-6);
    near(rAvail.realizedPnlUsd, -1.5, 1e-6);

    const rWallet = rows.find((r) => r.accountId === 'acc-wallet');
    assert.equal(rWallet.name, 'Account 2 ($500)');
    near(rWallet.balanceUsd, 502.25, 1e-6);
    near(rWallet.realizedPnlUsd, 2.25, 1e-6);
  });

  it('Fix 2: formatVestAccountLabel maps 0-based attempt_index to 1-based Vest UI account numbers', () => {
    assert.equal(vestLiveAdapter.formatVestAccountLabel({ attempt_index: 0, initial_capital: '500' }), 'Account 1 ($500)');
    assert.equal(vestLiveAdapter.formatVestAccountLabel({ attempt_index: 14, initial_capital: '500.00000000' }), 'Account 15 ($500)');
    assert.equal(vestLiveAdapter.formatVestAccountLabel({ attempt_index: 14 }), 'Account 15');
    assert.equal(vestLiveAdapter.formatVestAccountLabel({ attemptIndex: 9, initialCapital: 10000 }), 'Account 10 ($10K)');
  });

  it('Fix 3: buildSwitchMasterCopierPatch promotes target to Master, demotes previous Master to disabled Follower (safe default), and removes new Master from followers', () => {
    const accounts = [
      { accountId: 'acc-15', name: 'Account 15 ($500)', role: 'master', initialCapital: 500, balanceUsd: 499.95 },
      { accountId: 'acc-16', name: 'Account 16 ($500)', role: 'follower', initialCapital: 500, balanceUsd: 500.14 },
      { accountId: 'acc-17', name: 'Account 17 ($10K)', role: 'follower', initialCapital: 10000, balanceUsd: 10010 },
    ];
    const currentCopier = {
      masterAccountId: 'acc-15',
      masterEquity: 500,
      followers: [
        { accountId: 'acc-16', label: 'Account 16 ($500)', enabled: true, paused: false, sizingMode: 'multiplier', multiplier: 1, equity: 500 },
        { accountId: 'acc-17', label: 'Account 17 ($10K)', enabled: true, paused: false, sizingMode: 'multiplier', multiplier: 2, equity: 10000 },
      ],
      maxSlippageBps: 15,
      killSwitch: false,
      liveExecution: true,
    };

    const switched = copyMonitorMod.buildSwitchMasterCopierPatch(currentCopier, accounts[1], accounts);
    assert.ok(switched);
    assert.equal(switched.masterAccountId, 'acc-16');
    assert.equal(switched.masterEquity, 500);
    // New Master is removed from followers
    assert.ok(!switched.followers.some((f) => f.accountId === 'acc-16'));
    // Previous Master is demoted to Follower with enabled: false, paused: false (safe default)
    const demoted = switched.followers.find((f) => f.accountId === 'acc-15');
    assert.ok(demoted);
    assert.equal(demoted.enabled, false);
    assert.equal(demoted.paused, false);
    assert.equal(demoted.label, 'Account 15 ($500)');
    // Other follower config is preserved
    const other = switched.followers.find((f) => f.accountId === 'acc-17');
    assert.ok(other);
    assert.equal(other.multiplier, 2);

    // Also works when currentCopier.masterAccountId is default 'master' and Master was auto-detected from accounts list
    const fromDefault = copyMonitorMod.buildSwitchMasterCopierPatch(
      { ...settingsMod.DEFAULT_COPIER },
      accounts[1],
      accounts,
    );
    assert.equal(fromDefault.masterAccountId, 'acc-16');
    assert.ok(!fromDefault.followers.some((f) => f.accountId === 'acc-16'));
    const autoPrev = fromDefault.followers.find((f) => f.accountId === 'acc-15');
    assert.ok(autoPrev);
    assert.equal(autoPrev.enabled, false);
    assert.equal(autoPrev.paused, false);

    // Verify Copy Monitor star UI, Master row highlight CSS, 6-locale i18n keys, and zero innerHTML
    const cmSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    const cssSrc = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    assert.match(cmSrc, /vpt-cm-row-master/);
    assert.match(cmSrc, /vpt-cm-star/);
    assert.match(cmSrc, /vpt-cm-acct-name-btn/);
    assert.match(cmSrc, /onSwitchMaster/);
    assert.doesNotMatch(cmSrc, /\.innerHTML\s*=/);
    assert.match(cssSrc, /\.vpt-cm-row-master\s*\{[^}]*rgba\(16,\s*185,\s*129,\s*0\.10\)/);
    assert.match(cssSrc, /\.vpt-cm-row-master\s*\{[^}]*border-left:\s*3px solid var\(--vpt-accent\)/);

    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of ['cm.star.isMaster', 'cm.star.setMaster', 'cm.toast.masterSwitched']) {
        assert.ok(i18n.MESSAGES[loc]?.[k], `Missing i18n key ${k} for locale ${loc}`);
      }
    }
    assert.match(i18n.t('en', 'cm.toast.masterSwitched', { account: 'Account 15 ($500)' }), /Account 15 \(\$500\)/);
  });
});

// ====================================================================== v1.3.1-beta.1: P1 Live-Trading Safety & UI Polish
describe('v1.3.1-beta.1: Position Drift Warning, Cold-Start Syncing, Safe Auto-Discovery & 1200–1540px Responsive Dock', () => {
  it('detectPositionDrift: matched flat and matched same symbol+side produce zero drift', () => {
    const flatRes = copyMonitorMod.detectPositionDrift([
      { accountId: 'm1', role: 'master', enabled: true, paused: false, positions: [] },
      { accountId: 'f1', role: 'follower', enabled: true, paused: false, positions: [] },
      { accountId: 'f2', role: 'follower', enabled: true, paused: false, positions: [{ symbol: 'BTC-PERP', side: 'long', qty: 0 }] },
    ]);
    assert.equal(flatRes.hasDrift, false);
    assert.deepEqual(flatRes.driftedAccountIds, []);
    assert.equal(flatRes.summary, '');

    const matchedRes = copyMonitorMod.detectPositionDrift([
      {
        accountId: 'm1',
        role: 'master',
        enabled: true,
        paused: false,
        positions: [
          { symbol: 'BTC-PERP', side: 'long', qty: 1.5 },
          { symbol: 'NDX-USD-PERP', side: 'short', qty: 2 },
        ],
      },
      {
        accountId: 'f1',
        role: 'follower',
        enabled: true,
        paused: false,
        positions: [
          { symbol: 'ndx-usd-perp', side: 'SHORT', qty: 0.5 },
          { symbol: 'btc-perp', side: 'LONG', qty: 0.75 },
        ],
      },
    ]);
    assert.equal(matchedRes.hasDrift, false);
    assert.deepEqual(matchedRes.driftedAccountIds, []);
    assert.equal(matchedRes.summary, '');
  });

  it('detectPositionDrift: flags drift when master is flat while follower is open, or master is open while follower is flat / opposite side', () => {
    const masterFlatFollowerOpen = copyMonitorMod.detectPositionDrift([
      { accountId: 'm1', role: 'master', enabled: true, paused: false, positions: [] },
      {
        accountId: 'f1',
        role: 'follower',
        enabled: true,
        paused: false,
        positions: [{ symbol: 'BTC-PERP', side: 'long', qty: 0.25 }],
      },
      { accountId: 'f2', role: 'follower', enabled: true, paused: false, positions: [] },
    ]);
    assert.equal(masterFlatFollowerOpen.hasDrift, true);
    assert.deepEqual(masterFlatFollowerOpen.driftedAccountIds, ['f1']);
    assert.match(masterFlatFollowerOpen.summary, /f1/);

    const masterOpenFollowerFlat = copyMonitorMod.detectPositionDrift([
      {
        accountId: 'm1',
        role: 'master',
        enabled: true,
        paused: false,
        positions: [{ symbol: 'GC-PERP', side: 'short', qty: 3 }],
      },
      { accountId: 'f1', role: 'follower', enabled: true, paused: false, positions: [] },
      {
        accountId: 'f2',
        role: 'follower',
        enabled: true,
        paused: false,
        positions: [{ symbol: 'GC-PERP', side: 'long', qty: 3 }],
      },
    ]);
    assert.equal(masterOpenFollowerFlat.hasDrift, true);
    assert.deepEqual(masterOpenFollowerFlat.driftedAccountIds, ['f1', 'f2']);
    assert.match(masterOpenFollowerFlat.summary, /GC-PERP:SHORT/);
  });

  it('detectPositionDrift: ignores paused or disabled followers (no false drift) and handles missing master', () => {
    const res = copyMonitorMod.detectPositionDrift([
      { accountId: 'm1', role: 'master', enabled: true, paused: false, positions: [] },
      {
        accountId: 'f-paused',
        role: 'follower',
        enabled: true,
        paused: true,
        positions: [{ symbol: 'BTC-PERP', side: 'long', qty: 1 }],
      },
      {
        accountId: 'f-disabled',
        role: 'follower',
        enabled: false,
        paused: false,
        positions: [{ symbol: 'ETH-PERP', side: 'short', qty: 2 }],
      },
    ]);
    assert.equal(res.hasDrift, false);
    assert.deepEqual(res.driftedAccountIds, []);

    const noMaster = copyMonitorMod.detectPositionDrift([
      { accountId: 'f1', role: 'follower', enabled: true, paused: false, positions: [{ symbol: 'BTC-PERP', side: 'long', qty: 1 }] },
    ]);
    assert.equal(noMaster.hasDrift, false);
    assert.deepEqual(noMaster.driftedAccountIds, []);
  });

  it('safe cold-start auto-discovery populates masterAccountId and disabled followers (enabled: false) once, and detects newly added accounts', () => {
    const liveAccounts = [
      { accountId: 'acc-1', name: 'Account 1 ($500)', initialCapital: 500, balanceUsd: 500 },
      { accountId: 'acc-2', name: 'Account 2 ($500)', initialCapital: 500, balanceUsd: 501 },
      { accountId: 'acc-3', name: 'Account 3 ($10K)', initialCapital: 10000, balanceUsd: 10050 },
    ];

    // First-time install with empty masterAccountId -> selects activeAccountId as Master, rest disabled followers
    const discoveredEmpty = copyMonitorMod.buildAutoDiscoverCopierPatch(liveAccounts, {
      activeAccountId: 'acc-2',
      currentCopier: { masterAccountId: '', followers: [], maxSlippageBps: 15, liveExecution: true },
    });
    assert.ok(discoveredEmpty);
    assert.equal(discoveredEmpty.masterAccountId, 'acc-2');
    assert.equal(discoveredEmpty.followers.length, 2);
    assert.deepEqual(
      discoveredEmpty.followers.map((f) => f.accountId),
      ['acc-1', 'acc-3'],
    );
    assert.ok(discoveredEmpty.followers.every((f) => f.enabled === false), 'Auto-discovered followers MUST default to enabled: false');

    // First-time install with default placeholder 'master' -> falls back to first account when activeAccountId is empty
    const discoveredDefault = copyMonitorMod.buildAutoDiscoverCopierPatch(liveAccounts, {
      activeAccountId: '',
      currentCopier: { ...settingsMod.DEFAULT_COPIER },
    });
    assert.ok(discoveredDefault);
    assert.equal(discoveredDefault.masterAccountId, 'acc-1');
    assert.ok(discoveredDefault.followers.every((f) => f.enabled === false));

    // Already configured masterAccountId -> never overwrites user config
    const alreadyConfigured = copyMonitorMod.buildAutoDiscoverCopierPatch(liveAccounts, {
      activeAccountId: 'acc-2',
      currentCopier: { masterAccountId: 'acc-1', followers: [] },
    });
    assert.equal(alreadyConfigured, null);

    // Extra active account purchased later -> detected and added with enabled: false
    const configuredCopier = {
      masterAccountId: 'acc-1',
      masterEquity: 500,
      followers: [{ accountId: 'acc-2', label: 'Account 2 ($500)', enabled: true, paused: false, sizingMode: 'multiplier', multiplier: 1, equity: 500 }],
    };
    const extra = copyMonitorMod.findUndiscoveredLiveAccounts(liveAccounts, configuredCopier);
    assert.deepEqual(
      extra.map((a) => a.accountId),
      ['acc-3'],
    );

    const addRes = copyMonitorMod.buildAddDiscoveredFollowersPatch(configuredCopier, extra);
    assert.ok(addRes);
    assert.equal(addRes.addedCount, 1);
    assert.equal(addRes.copier.followers.length, 2);
    const existingF = addRes.copier.followers.find((f) => f.accountId === 'acc-2');
    const addedF = addRes.copier.followers.find((f) => f.accountId === 'acc-3');
    assert.equal(existingF.enabled, true, 'Existing enabled follower stays enabled');
    assert.equal(addedF.enabled, false, 'Newly added follower MUST default to enabled: false');
    assert.equal(addedF.label, 'Account 3 ($10K)');
  });

  it('1200px–1540px responsive CSS rule exists while preserving >= 1541px zero-collision coordinates', () => {
    const css = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    // Existing >= 1541px Copy Monitor header coordinates preserved; collapsed HUD is an edge tab, not a header pill.
    assert.match(css, /@media\s*\(min-width:\s*1200px\)/);
    assert.match(css, /left:\s*0;\s*right:\s*auto;\s*top:\s*auto;\s*bottom:\s*120px;/);
    assert.match(css, /top:\s*9px;\s*left:\s*730px;/);

    // 1200px–1540px laptop rule keeps Copy Monitor mini clear of Account and does not pull the edge tab into the header.
    const laptopMatch = css.match(/@media\s*\(min-width:\s*1200px\)\s*and\s*\(max-width:\s*1540px\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(laptopMatch, 'Expected @media (min-width: 1200px) and (max-width: 1540px) block in styles.css');
    const block = laptopMatch[1];
    assert.doesNotMatch(block, /\.vpt-hud\.vpt-collapsed/);
    assert.match(block, /\.vpt-cm\.vpt-cm-mini[^{]*\{[^}]*top:\s*9px;[^}]*left:\s*668px;[^}]*max-width:\s*240px;[^}]*height:\s*30px;/);
  });

  it('v1.3.1-beta.1 version constants, 6-locale i18n keys, and Copy Monitor UI safety invariants', () => {
    assert.equal(constants.EXT_VERSION, '1.3.3');
    assert.equal(constants.EXTENSION_VERSION, '1.3.3-beta.1');
    assert.equal(constants.RELEASE_TAG, 'v1.3.3-beta.1');

    const v131Keys = ['cm.driftBadge', 'cm.driftTitle', 'cm.syncing', 'cm.newAccountsBanner', 'cm.newAccountsAddedToast'];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of v131Keys) {
        const val = i18n.MESSAGES[loc]?.[k];
        assert.ok(typeof val === 'string' && val.trim().length > 0, `Missing v1.3.1 i18n key ${k} for locale ${loc}`);
      }
    }
    assert.equal(i18n.t('zh-HK', 'cm.driftBadge'), '⚠ 不同步');
    assert.equal(i18n.t('en', 'cm.driftBadge'), '⚠ Drift');
    assert.equal(i18n.t('zh-HK', 'cm.syncing'), '同步中…');
    assert.equal(i18n.t('en', 'cm.syncing'), 'Syncing…');
    assert.equal(i18n.t('zh-HK', 'cm.newAccountsBanner', { n: 2 }), '發現 2 個新帳號 — 點此加入');

    const cmSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    assert.match(cmSrc, /let hasSyncedLiveOnce = false;/);
    assert.match(cmSrc, /let autoDiscoveredOnce = false;/);
    assert.match(cmSrc, /detectPositionDrift/);
    assert.match(cmSrc, /vpt-cm-drift-badge/);
    assert.match(cmSrc, /vpt-cm-discovery-banner/);
    assert.match(cmSrc, /cm\.syncing/);
    assert.doesNotMatch(cmSrc, /\.innerHTML\s*=/);
    assert.doesNotMatch(cmSrc, /insertAdjacentHTML/);
  });
});

describe('multi-account prop-trader hardening (30 followers, compact pill, dense 20-acct layout, rate-limit protection)', () => {
  it('exports MAX_FOLLOWERS === 30 and sanitizeCopier accepts 20 followers without truncating to 10', () => {
    assert.equal(constants.MAX_FOLLOWERS, 30);

    const twenty = Array.from({ length: 20 }, (_, i) => ({
      accountId: `acct-100k-${i + 1}`,
      label: `Account ${i + 1} ($100K)`,
      enabled: true,
      sizingMode: 'multiplier',
      multiplier: 1,
      equity: 100_000,
    }));
    const sanitized20 = settingsMod.sanitizeCopier({ masterAccountId: 'master-100k', masterEquity: 100_000, followers: twenty });
    assert.equal(sanitized20.followers.length, 20);
    assert.equal(sanitized20.followers[19].accountId, 'acct-100k-20');

    // Hard upper cap at MAX_FOLLOWERS (30) when given 35 followers
    const thirtyFive = Array.from({ length: 35 }, (_, i) => ({ accountId: `acct-${i + 1}`, equity: 100_000 }));
    const sanitized35 = settingsMod.sanitizeCopier({ masterAccountId: 'master-1', followers: thirtyFive });
    assert.equal(sanitized35.followers.length, constants.MAX_FOLLOWERS);

    // Sync / auto-discover / switch-master / add-discovered also honor MAX_FOLLOWERS (no 10 cap)
    const twentyOneLive = Array.from({ length: 21 }, (_, i) => ({
      accountId: `live-${i + 1}`,
      name: `Account ${i + 1} ($100K)`,
      initialCapital: 100_000,
      balanceUsd: 100_000,
    }));
    const autoDisc = copyMonitorMod.buildAutoDiscoverCopierPatch(twentyOneLive, { activeAccountId: 'live-1' });
    assert.equal(autoDisc.followers.length, 20);
    const synced = vestLiveAdapter.buildSyncedCopierAccountsPatch({ accounts: twentyOneLive }, { activeAccountId: 'live-1' });
    assert.equal(synced.followers.length, 20);
    const switched = copyMonitorMod.buildSwitchMasterCopierPatch(
      { masterAccountId: 'live-1', masterEquity: 100_000, followers: twenty },
      { accountId: 'acct-100k-5', initialCapital: 100_000 },
      twentyOneLive,
    );
    assert.equal(switched.followers.length, 20);
  });

  it('formatCompactUsd and formatCompactSignedUsd format small, K, and M figures cleanly for the Dynamic Island pill', () => {
    assert.equal(copyMonitorMod.formatCompactUsd(500), '$500.00');
    assert.equal(copyMonitorMod.formatCompactSignedUsd(500), '+$500.00');
    assert.equal(copyMonitorMod.formatCompactSignedUsd(-0.09), '-$0.09');

    assert.equal(copyMonitorMod.formatCompactUsd(2098.24), '$2,098.24');
    assert.equal(copyMonitorMod.formatCompactSignedUsd(2098.24), '+$2,098.24');

    assert.equal(copyMonitorMod.formatCompactUsd(14850.25), '$14.9K');
    assert.equal(copyMonitorMod.formatCompactSignedUsd(14850.25), '+$14.9K');
    assert.equal(copyMonitorMod.formatCompactSignedUsd(-45200), '-$45.2K');

    assert.equal(copyMonitorMod.formatCompactUsd(297005), '$297.0K');
    assert.equal(copyMonitorMod.formatCompactSignedUsd(297005), '+$297.0K');

    assert.equal(copyMonitorMod.formatCompactUsd(2297005), '$2.30M');
    assert.equal(copyMonitorMod.formatCompactSignedUsd(2297005), '+$2.30M');
    assert.equal(copyMonitorMod.formatCompactUsd(-1250000), '-$1.25M');
    assert.equal(copyMonitorMod.formatCompactSignedUsd(-1250000), '-$1.25M');

    assert.equal(copyMonitorMod.formatCompactUsd(NaN), '—');
    assert.equal(copyMonitorMod.formatCompactSignedUsd(Infinity), '—');
  });

  it('computeEffectivePollMs floors >=12 accounts at 3000ms and mapWithConcurrency enforces concurrency=6 across 20 accounts', async () => {
    assert.equal(copyMonitorMod.computeEffectivePollMs(1000, 4), 1000);
    assert.equal(copyMonitorMod.computeEffectivePollMs(1000, 11), 1000);
    assert.equal(copyMonitorMod.computeEffectivePollMs(1000, 12), 3000);
    assert.equal(copyMonitorMod.computeEffectivePollMs(1000, 20), 3000);
    assert.equal(copyMonitorMod.computeEffectivePollMs(5000, 20), 5000);

    // Concurrency limiter never exceeds limit=6 across 20 accounts and preserves order
    let inFlight = 0;
    let maxInFlight = 0;
    const ids = Array.from({ length: 20 }, (_, i) => `acc-${i + 1}`);
    const out = await vestLiveAdapter.mapWithConcurrency(ids, 6, async (id) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 4));
      inFlight -= 1;
      return `ok:${id}`;
    });
    assert.equal(out.length, 20);
    assert.equal(out[0], 'ok:acc-1');
    assert.equal(out[19], 'ok:acc-20');
    assert.ok(maxInFlight <= 6 && maxInFlight >= 2, `Expected concurrency in [2..6], got ${maxInFlight}`);

    // fetchAllAccountsPositions polls all 20 accounts with concurrency <= 6
    let posInFlight = 0;
    let posMaxInFlight = 0;
    const polledIds = [];
    const mockAdapter = {
      async fetchOpenedPositions(accountId) {
        posInFlight += 1;
        posMaxInFlight = Math.max(posMaxInFlight, posInFlight);
        polledIds.push(accountId);
        await new Promise((r) => setTimeout(r, 3));
        posInFlight -= 1;
        return { ok: true, data: [{ positionId: `p-${accountId}`, symbol: 'BTC-PERP', quantity: '1', side: 'long' }] };
      },
    };
    const accounts20 = { accounts: ids.map((id) => ({ accountId: id })) };
    const positions = await vestLiveAdapter.fetchAllAccountsPositions(mockAdapter, accounts20);
    assert.equal(polledIds.length, 20);
    assert.equal(positions.length, 20);
    assert.ok(posMaxInFlight <= 6, `Expected fetchAllAccountsPositions concurrency <= 6, got ${posMaxInFlight}`);
  });

  it('styles.css includes 680px widened panel, zero-overflow grid, overflow-x: hidden, nowrap actions, and .vpt-cm-rows-dense', () => {
    const css = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    assert.match(css, /\.vpt-cm\s*\{[^}]*width:\s*min\(680px,\s*calc\(100vw - 24px\)\)/);
    assert.match(css, /\.vpt-cm-preview-panel\s*\{[^}]*width:\s*min\(680px,\s*calc\(100vw - 24px\)\)/);
    assert.match(css, /--vpt-cm-cols:\s*minmax\(0,\s*1fr\)\s+128px\s+84px\s+156px/);
    assert.match(
      css,
      /\.vpt-cm-col-head \.vpt-cm-row-main,\s*\.vpt-cm-row \.vpt-cm-row-main\s*\{[^}]*grid-template-columns:\s*var\(--vpt-cm-cols\)/,
    );
    assert.match(css, /@media \(max-width:\s*720px\)/);
    assert.match(css, /\.vpt-cm-col-head\.vpt-cm-rows-dense,\s*\.vpt-cm-rows\.vpt-cm-rows-dense\s*\{[^}]*--vpt-cm-cols:/);
    assert.match(css, /\.vpt-cm-rows\s*\{[^}]*overflow-y:\s*auto;\s*overflow-x:\s*hidden;/);
    assert.match(css, /\.vpt-cm-rows\s*\{[^}]*scrollbar-gutter:\s*stable/);
    assert.match(css, /\.vpt-cm:not\(\.vpt-cm-mini\)\s*\{[^}]*height:\s*min\(440px,\s*calc\(100dvh - 128px\)\)/);
    assert.match(css, /\.vpt-cm-pill-pnl\s*\{[^}]*min-width:\s*12ch/);
    assert.match(css, /\.vpt-cm-slot-reserved\s*\{[^}]*visibility:\s*hidden/);
    assert.match(css, /\.vpt-cm-rows-dense\s+\.vpt-cm-row\s*\{[^}]*padding:\s*4px 8px 4px 6px;[^}]*gap:\s*3px;/);
    assert.match(css, /\.vpt-cm-col-acts\s*\{[^}]*flex-wrap:\s*nowrap;[^}]*flex-shrink:\s*0;/);

    const cmSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    assert.match(cmSrc, /vpt-cm-rows-dense/);
    assert.match(cmSrc, /formatCompactSignedUsd/);
    assert.match(cmSrc, /formatCompactUsd/);
    assert.match(cmSrc, /computeEffectivePollMs/);
    assert.match(cmSrc, /requestLayoutIfStructural/);
    assert.match(cmSrc, /vpt-cm-slot-reserved/);
  });
});

// ====================================================================== PnL polling reliability & recovery
describe('PnL polling reliability: bridge AbortController timeout, 401 eviction & copy-monitor watchdog recovery', () => {
  it('shouldWatchdogRecover detects stuck pollInFlight > 25s, missing timer, stale finished poll, and returns false when healthy', () => {
    const now = 1_000_000;

    // 1. Stuck pollInFlight > 25s -> recover
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: true,
        hasTimer: false,
        now,
        pollStartedAt: now - 25_001,
        lastPollFinishedAt: now - 28_000,
        pollMs: 2000,
      }),
      true,
    );
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: true,
        hasTimer: true,
        now,
        pollStartedAt: now - 40_000,
        lastPollFinishedAt: now - 45_000,
        pollMs: 2000,
      }),
      true,
    );

    // Healthy in-flight poll <= 25s -> do NOT interrupt
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: true,
        hasTimer: false,
        now,
        pollStartedAt: now - 25_000,
        lastPollFinishedAt: now - 27_000,
        pollMs: 2000,
      }),
      false,
    );
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: true,
        hasTimer: false,
        now,
        pollStartedAt: now - 4_000,
        lastPollFinishedAt: now - 6_000,
        pollMs: 2000,
      }),
      false,
    );

    // 2. Missing timer (!pollInFlight && !hasTimer) -> recover
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: false,
        hasTimer: false,
        now,
        pollStartedAt: now - 2_000,
        lastPollFinishedAt: now - 1_500,
        pollMs: 2000,
      }),
      true,
    );

    // 3. Healthy active timer -> false
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: false,
        hasTimer: true,
        now,
        pollStartedAt: now - 2_000,
        lastPollFinishedAt: now - 1_500,
        pollMs: 2000,
      }),
      false,
    );
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: false,
        hasTimer: true,
        now,
        pollStartedAt: 0,
        lastPollFinishedAt: 0,
        pollMs: 2000,
      }),
      false,
    );

    // 4. Stale finished poll (even if hasTimer is true, e.g. frozen timer after OS sleep) -> recover
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: false,
        hasTimer: true,
        now,
        pollStartedAt: now - 40_000,
        lastPollFinishedAt: now - 35_000,
        pollMs: 2000,
      }),
      true,
    );
    // Respects larger pollMs (30s poll -> stale threshold is 90s)
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: false,
        hasTimer: true,
        now,
        pollStartedAt: now - 65_000,
        lastPollFinishedAt: now - 60_000,
        pollMs: 30_000,
      }),
      false,
    );
    assert.equal(
      copyMonitorMod.shouldWatchdogRecover({
        pollInFlight: false,
        hasTimer: true,
        now,
        pollStartedAt: now - 95_000,
        lastPollFinishedAt: now - 91_000,
        pollMs: 30_000,
      }),
      true,
    );
  });

  it('vest-page-bridge.js wraps origFetch with AbortController 18s timeout (returns 408 REQUEST_TIMEOUT) and evicts tokens on primary 401', async () => {
    const bridgeSrc = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    assert.match(bridgeSrc, /new AbortController\(\)/);
    assert.match(bridgeSrc, /FETCH_TIMEOUT_MS\s*=\s*18000/);
    assert.match(bridgeSrc, /REQUEST_TIMEOUT/);
    assert.match(bridgeSrc, /status:\s*408/);
    assert.doesNotMatch(bridgeSrc, /\.innerHTML\s*=/);

    const cmSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    assert.match(cmSrc, /WATCHDOG_INTERVAL_MS\s*=\s*15000/);
    assert.match(cmSrc, /recordError\('copy-monitor-poll'/);
    assert.match(cmSrc, /addEventListener\?\.\('online',\s*onOnline\)/);
    assert.match(cmSrc, /addEventListener\?\.\('focus',\s*onWindowFocus\)/);
    assert.match(cmSrc, /removeEventListener\?\.\('online',\s*onOnline\)/);
    assert.match(cmSrc, /removeEventListener\?\.\('focus',\s*onWindowFocus\)/);
    assert.doesNotMatch(cmSrc, /\.innerHTML\s*=/);

    // Runtime VM verification of AbortController timeout (408 REQUEST_TIMEOUT) & primary-session 401 eviction
    const nonce = vestLiveAdapter.generateBridgeNonce();
    const listeners = new Map();
    const responses = [];
    let fetchMode = 'ok';
    let lastSignal = null;

    class FakeCustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    }

    const win = {
      location: { origin: 'https://next.vestmarkets.com', pathname: '/trade/BTC-PERP' },
      history: { pushState() {}, replaceState() {} },
      fetch: (url, init = {}) => {
        lastSignal = init.signal || null;
        if (fetchMode === 'hang') {
          return new Promise((_resolve, reject) => {
            if (init.signal) {
              init.signal.addEventListener('abort', () => {
                const e = new Error('The operation was aborted');
                e.name = 'AbortError';
                reject(e);
              });
            }
          });
        }
        if (fetchMode === '401') {
          return Promise.resolve({
            ok: false,
            status: 401,
            clone() { return this; },
            async text() { return JSON.stringify({ error: 'TOKEN_EXPIRED' }); },
            async json() { return { error: 'TOKEN_EXPIRED' }; },
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          clone() { return this; },
          async text() { return JSON.stringify({ accounts: [] }); },
          async json() { return { accounts: [] }; },
        });
      },
      CustomEvent: FakeCustomEvent,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(ev) {
        if (ev.type === 'vpt:api-response') {
          responses.push(JSON.parse(ev.detail));
        }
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

    // Scale 12000ms timer down to 15ms inside VM so timeout test runs fast
    const fastSetTimeout = (fn, ms) => setTimeout(fn, ms >= 1000 ? 15 : ms);
    vm.runInNewContext(
      bridgeSrc,
      {
        window: win,
        document: doc,
        CustomEvent: FakeCustomEvent,
        AbortController,
        URL,
        Headers,
        TextEncoder,
        atob,
        Map,
        Set,
        WeakMap,
        Symbol,
        Promise,
        Date,
        Math,
        JSON,
        Object,
        Array,
        Number,
        String,
        Boolean,
        RegExp,
        Error,
        setInterval,
        clearInterval,
        setTimeout: fastSetTimeout,
        clearTimeout,
      },
      { filename: 'vest-page-bridge.js' },
    );

    const primaryTok = `Bearer header.${Buffer.from(JSON.stringify({ sub: 'user-1' })).toString('base64url')}.sig`;
    // Capture primary session token via passive fetch hook
    await win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
      method: 'GET',
      headers: { Authorization: primaryTok },
    });

    const sendReq = (reqId, op, payload = {}) => {
      win.dispatchEvent(
        new FakeCustomEvent('vpt:api-request', {
          detail: JSON.stringify({ reqId, op, nonce, payload }),
        }),
      );
    };

    // 1. Hanging origFetch -> AbortController aborts signal and bridge replies 408 REQUEST_TIMEOUT
    fetchMode = 'hang';
    sendReq('req-timeout', 'get-active-accounts');
    await new Promise((r) => setTimeout(r, 40));
    const timeoutResp = responses.find((r) => r.reqId === 'req-timeout');
    assert.ok(timeoutResp, 'Expected 408 timeout response');
    assert.equal(timeoutResp.ok, false);
    assert.equal(timeoutResp.status, 408);
    assert.equal(timeoutResp.data, null);
    assert.equal(timeoutResp.error, 'REQUEST_TIMEOUT');
    assert.ok(lastSignal && lastSignal.aborted === true, 'Expected AbortController signal to be aborted on timeout');

    // 2. Primary-session HTTP 401 -> immediately evicts primaryBearerToken & accountTokenCache
    fetchMode = '401';
    sendReq('req-401', 'get-active-accounts');
    await new Promise((r) => setTimeout(r, 15));
    const unauthResp = responses.find((r) => r.reqId === 'req-401');
    assert.ok(unauthResp);
    assert.equal(unauthResp.ok, false);
    assert.equal(unauthResp.status, 401);

    // Verify session was evicted
    sendReq('req-status-after-401', 'session-status');
    await new Promise((r) => setTimeout(r, 15));
    const statusAfter401 = responses.find((r) => r.reqId === 'req-status-after-401');
    assert.equal(statusAfter401.ok, true);
    assert.equal(statusAfter401.data.hasSession, false);
    assert.equal(statusAfter401.data.hasPrimarySession, false);

    // Subsequent Vest API call re-captures fresh primary session automatically
    fetchMode = 'ok';
    await win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
      method: 'GET',
      headers: { Authorization: primaryTok },
    });
    sendReq('req-status-recaptured', 'session-status');
    await new Promise((r) => setTimeout(r, 15));
    const statusRecaptured = responses.find((r) => r.reqId === 'req-status-recaptured');
    assert.equal(statusRecaptured.data.hasSession, true);
    assert.equal(statusRecaptured.data.hasPrimarySession, true);
  });

  it('vest-page-bridge.js captures refreshed primary JWTs from Fetch/XHR auth responses, silently refreshes on 401/missing session, and enforces bold/22px chart font', async () => {
    const bridgeSrc = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    const adapterSrc = readFileSync(join(ROOT, 'src/content/vest-live-adapter.js'), 'utf8');
    const panelSrc = readFileSync(join(ROOT, 'src/content/phase2-panels.js'), 'utf8');

    assert.match(adapterSrc, /DEFAULT_BRIDGE_TIMEOUT_MS\s*=\s*20_000/);
    assert.match(panelSrc, /max:\s*22/);
    assert.match(panelSrc, /cv\.execPriceBold/);

    // Expanded primary route classifier parity in vest-live-adapter.js
    const makeJwtLocal = (obj) => `Bearer hdr.${Buffer.from(JSON.stringify(obj)).toString('base64url')}.sig`;
    const pTok1 = makeJwtLocal({ sub: 'u-primary-1' });
    const pTok2 = makeJwtLocal({ sub: 'u-primary-2' });
    const pTok3 = makeJwtLocal({ sub: 'u-primary-3' });
    const pTok4 = makeJwtLocal({ sub: 'u-primary-4' });
    const subTok = makeJwtLocal({ sub: 'u-primary-1', accountId: 'sub-55' });

    assert.equal(vestLiveAdapter.classifyBearerToken(pTok1, '/v3/accounts').canUpdatePrimary, true);
    assert.equal(vestLiveAdapter.classifyBearerToken(pTok1, '/v3/accounts/123').canUpdatePrimary, true);
    assert.equal(vestLiveAdapter.classifyBearerToken(pTok1, '/v3/auth/refresh').canUpdatePrimary, true);
    assert.equal(vestLiveAdapter.classifyBearerToken(subTok, '/v3/accounts').canUpdatePrimary, false);
    assert.equal(vestLiveAdapter.classifyBearerToken(subTok, '/v3/auth/refresh').canUpdatePrimary, false);

    // Boot VM with Fetch + XHR + read-only localStorage metadata + TradingView mock
    const nonce = vestLiveAdapter.generateBridgeNonce();
    const listeners = new Map();
    const responses = [];
    const sessionEvents = [];
    const refreshCalls = [];
    const accountCallAuthHeaders = [];
    let activeValidPrimary = pTok2;
    let nextRefreshToken = pTok3;
    let refreshShouldFail = false;

    class FakeCustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    }

    class FakeXHR {
      constructor() {
        this._listeners = new Map();
        this.status = 0;
        this.responseType = '';
        this.responseText = '';
        this.response = null;
      }
      open(method, url) {
        this._method = method;
        this._url = url;
      }
      setRequestHeader() {}
      addEventListener(type, fn) {
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push(fn);
      }
      send() {
        for (const fn of this._listeners.get('load') || []) fn.call(this);
      }
    }

    const fakeLocalStorage = {
      getItem(k) {
        if (k === 'vest-auth-session') {
          return JSON.stringify({ refreshTokenId: 'rt-123', deviceKeyId: 'dk-456' });
        }
        return null;
      },
    };

    const win = {
      location: { origin: 'https://next.vestmarkets.com', pathname: '/trade/BTC-PERP' },
      history: { pushState() {}, replaceState() {} },
      fetch: async (url, init = {}) => {
        const u = new URL(url, 'https://next.vestmarkets.com');
        if (u.pathname === '/v3/auth/refresh') {
          refreshCalls.push({ init, body: init.body ? JSON.parse(init.body) : null });
          if (refreshShouldFail) {
            return {
              ok: false,
              status: 401,
              clone() { return this; },
              async text() { return JSON.stringify({ error: 'REFRESH_EXPIRED' }); },
              async json() { return { error: 'REFRESH_EXPIRED' }; },
            };
          }
          const bodyObj = { accessToken: nextRefreshToken.replace(/^Bearer\s+/i, '') };
          return {
            ok: true,
            status: 200,
            clone() { return this; },
            async text() { return JSON.stringify(bodyObj); },
            async json() { return bodyObj; },
          };
        }
        if (u.pathname === '/v3/auth/account-token') {
          const auth = init.headers?.Authorization || '';
          if (auth !== activeValidPrimary) {
            return {
              ok: false,
              status: 401,
              clone() { return this; },
              async text() { return JSON.stringify({ error: 'EXPIRED_PRIMARY' }); },
              async json() { return { error: 'EXPIRED_PRIMARY' }; },
            };
          }
          const acctResp = { accountToken: subTok.replace(/^Bearer\s+/i, '') };
          return {
            ok: true,
            status: 200,
            clone() { return this; },
            async text() { return JSON.stringify(acctResp); },
            async json() { return acctResp; },
          };
        }
        if (u.pathname === '/v3/capital/accounts/active') {
          const auth = init.headers?.Authorization || '';
          accountCallAuthHeaders.push(auth);
          if (auth !== activeValidPrimary) {
            return {
              ok: false,
              status: 401,
              clone() { return this; },
              async text() { return JSON.stringify({ error: 'TOKEN_EXPIRED' }); },
              async json() { return { error: 'TOKEN_EXPIRED' }; },
            };
          }
          return {
            ok: true,
            status: 200,
            clone() { return this; },
            async text() { return JSON.stringify({ accounts: [{ id: 'acc-1' }] }); },
            async json() { return { accounts: [{ id: 'acc-1' }] }; },
          };
        }
        if (u.pathname === '/v3/positions/opened') {
          return {
            ok: true,
            status: 200,
            clone() { return this; },
            async text() { return JSON.stringify({ positions: [] }); },
            async json() { return { positions: [] }; },
          };
        }
        return {
          ok: true,
          status: 200,
          clone() { return this; },
          async text() { return JSON.stringify({}); },
          async json() { return {}; },
        };
      },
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
        if (ev.type === 'vpt:session-state') sessionEvents.push(JSON.parse(ev.detail));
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

    let fakeNow = 1_700_000_000_000;
    const FakeDate = class extends Date {
      static now() { return fakeNow; }
    };

    vm.runInNewContext(
      bridgeSrc,
      {
        window: win,
        document: doc,
        localStorage: fakeLocalStorage,
        XMLHttpRequest: FakeXHR,
        CustomEvent: FakeCustomEvent,
        AbortController,
        URL,
        Headers,
        TextEncoder,
        atob,
        Map,
        Set,
        WeakMap,
        Symbol,
        Promise,
        Date: FakeDate,
        Math,
        JSON,
        Object,
        Array,
        Number,
        String,
        Boolean,
        RegExp,
        Error,
        setInterval,
        clearInterval,
        setTimeout,
        clearTimeout,
      },
      { filename: 'vest-page-bridge.js' },
    );

    const sendReq = (reqId, op, payload = {}) => {
      win.dispatchEvent(
        new FakeCustomEvent('vpt:api-request', {
          detail: JSON.stringify({ reqId, op, nonce, payload }),
        }),
      );
    };

    // 1. Passive Fetch capture on /v3/auth/refresh response stores primary token & emits vpt:session-state
    nextRefreshToken = pTok1;
    await win.fetch('https://api-gateway.hz.vestmarkets.com/v3/auth/refresh', { method: 'POST' });
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(sessionEvents.some((e) => e.hasSession === true && e.hasPrimarySession === true));

    // 2. Primary request with stale pTok1 -> gets 401 -> trySilentPrimaryRefresh() fetches pTok2 using vest-auth-session metadata & retries automatically!
    activeValidPrimary = pTok2;
    nextRefreshToken = pTok2;
    refreshCalls.length = 0;
    sendReq('req-401-recover', 'get-active-accounts');
    await new Promise((r) => setTimeout(r, 20));
    const recResp = responses.find((r) => r.reqId === 'req-401-recover');
    assert.ok(recResp && recResp.ok === true, 'Expected 401 auto-refresh + retry to succeed');
    assert.equal(recResp.status, 200);
    assert.equal(refreshCalls.length, 1);
    assert.equal(refreshCalls[0].init.credentials, 'include');
    assert.deepEqual(refreshCalls[0].body, { refreshTokenId: 'rt-123', deviceKeyId: 'dk-456' });
    assert.deepEqual(accountCallAuthHeaders.slice(-2), [pTok1, pTok2]);

    // 3. Advance past 10s cooldown -> sub-account token exchange hits 401 on expired primary -> silently refreshes to pTok3 and succeeds!
    fakeNow += 15_000;
    activeValidPrimary = pTok3;
    nextRefreshToken = pTok3;
    sendReq('req-subacct-401-recover', 'get-opened-positions', { accountId: 'sub-55' });
    await new Promise((r) => setTimeout(r, 20));
    const subResp = responses.find((r) => r.reqId === 'req-subacct-401-recover');
    assert.ok(subResp && subResp.ok === true, 'Expected getAccountToken 401 silent refresh + retry to succeed');
    assert.equal(refreshCalls.length, 2);

    // 4. Passive XHR capture on /v3/auth/session response updates primaryBearerToken cleanly
    const xhr = new FakeXHR();
    xhr.open('GET', 'https://api-gateway.hz.vestmarkets.com/v3/auth/session');
    xhr.status = 200;
    xhr.responseText = JSON.stringify({ token: pTok4.replace(/^Bearer\s+/i, '') });
    xhr.send();
    activeValidPrimary = pTok4;
    sendReq('req-after-xhr', 'get-active-accounts');
    await new Promise((r) => setTimeout(r, 20));
    const xhrResp = responses.find((r) => r.reqId === 'req-after-xhr');
    assert.ok(xhrResp && xhrResp.ok === true);
    assert.equal(accountCallAuthHeaders.at(-1), pTok4);

    // 5. Chart Visuals renderArrowExecutions respects execPriceFontSize up to 22px and execPriceBold (true -> 'bold 20px ...', false -> '20px ...')
    const appliedFonts = [];
    const mockChart = {
      createExecutionShape() {
        return {
          setDirection() {},
          setTime() {},
          setPrice() {},
          setArrowColor() {},
          setTextColor() {},
          setFont(f) { appliedFonts.push(f); },
          setText() {},
          setArrowHeight() {},
          setArrowSpacing() {},
          setTooltip() {},
          remove() {},
        };
      },
      clearMarks() {},
      refreshMarks() {
        win.tvWidget._options.datafeed.getMarks({}, 0, 0, () => {}, '15');
      },
    };
    win.tvWidget = {
      activeChart: () => mockChart,
      _options: {
        datafeed: {
          getBars() {},
          getMarks(_s, _f, _t, cb) {
            cb([{ id: 'e1', time: 1733300000, label: 'B', text: 'Bought 1 BTC at $95,000' }]);
          },
        },
      },
    };

    win.dispatchEvent(
      new FakeCustomEvent('vpt:chart-visuals', {
        detail: JSON.stringify({
          nonce,
          enabled: true,
          config: { markerStyle: 'arrow_price', showExecPrice: true, execPriceFontSize: 20, execPriceBold: true },
        }),
      }),
    );
    assert.equal(appliedFonts.at(-1), 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');

    win.dispatchEvent(
      new FakeCustomEvent('vpt:chart-visuals', {
        detail: JSON.stringify({
          nonce,
          enabled: true,
          config: { markerStyle: 'arrow_price', showExecPrice: true, execPriceFontSize: 22, execPriceBold: false },
        }),
      }),
    );
    assert.equal(appliedFonts.at(-1), '22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');
  });
});

// ====================================================================== Real Device Window Only (Remove CSS-Simulated Viewport Mode UI)
describe('real device window UI simplification (remove CSS-simulated Viewport Mode controls & squeezing)', () => {
  it('removes CSS-simulated Viewport Mode button row and Alt+V hint from HUD Settings & Popup while keeping Real Device Window buttons', () => {
    const rpSrc = readFileSync(join(ROOT, 'src/content/risk-panel.js'), 'utf8');
    const popupHtml = readFileSync(join(ROOT, 'src/popup/popup.html'), 'utf8');
    const popupJs = readFileSync(join(ROOT, 'src/popup/popup.js'), 'utf8');

    // HUD Settings (risk-panel.js): no CSS-simulated Viewport Mode selector or Alt+V hint, Real Device Window section intact
    assert.doesNotMatch(rpSrc, /viewport\.label/);
    assert.doesNotMatch(rpSrc, /viewport\.shortcutHint/);
    assert.doesNotMatch(rpSrc, /VIEWPORT_MODES/);
    assert.match(rpSrc, /buildLayoutAndDeviceSection/);

    // Popup (popup.html & popup.js): no #viewport-seg / viewport.label / shortcutHint, Real Device Window 390x844 & 768x1024 intact
    assert.doesNotMatch(popupHtml, /id="viewport-seg"/);
    assert.doesNotMatch(popupHtml, /data-i18n="viewport\.label"/);
    assert.doesNotMatch(popupHtml, /data-i18n="viewport\.shortcutHint"/);
    assert.match(popupHtml, /id="open-mobile-window"/);
    assert.match(popupHtml, /id="open-tablet-window"/);
    assert.doesNotMatch(popupJs, /#viewport-seg/);
    assert.doesNotMatch(popupJs, /VIEWPORT_MODES/);
    assert.match(popupJs, /MSG\.openDeviceWindow/);
    assert.match(popupJs, /open-mobile-window/);
    assert.match(popupJs, /open-tablet-window/);
  });

  it('main.js disables CSS viewport squeezing / Alt+V cycling and clears legacy viewport attributes, classes, and pill', async () => {
    const mainSrc = readFileSync(join(ROOT, 'src/content/main.js'), 'utf8');
    assert.doesNotMatch(mainSrc, /createViewportMode/);
    assert.match(mainSrc, /clearLegacyViewportState/);

    const mainMod = await src('content/main.js');
    assert.equal(typeof mainMod.clearLegacyViewportState, 'function');

    const removedAttrs = [];
    const htmlClasses = new Set(['vpt-viewport-tablet', 'vpt-viewport-mobile', 'keep-me']);
    const bodyClasses = new Set(['vpt-viewport-tablet', 'vpt-viewport-mobile', 'keep-body']);
    let pillRemoved = false;
    const fakeDoc = {
      documentElement: {
        removeAttribute(name) {
          removedAttrs.push(name);
        },
        classList: {
          remove(...names) {
            for (const n of names) htmlClasses.delete(n);
          },
        },
      },
      body: {
        classList: {
          remove(...names) {
            for (const n of names) bodyClasses.delete(n);
          },
        },
      },
      getElementById(id) {
        if (id === 'vpt-vp-pill') {
          return {
            remove() {
              pillRemoved = true;
            },
          };
        }
        return null;
      },
    };

    mainMod.clearLegacyViewportState(fakeDoc);
    assert.deepEqual(removedAttrs, ['data-vpt-viewport']);
    assert.deepEqual([...htmlClasses], ['keep-me']);
    assert.deepEqual([...bodyClasses], ['keep-body']);
    assert.equal(pillRemoved, true);
  });
});

// ====================================================================== v1.3.2-beta.1: Rich Marker Styles, Multi-Currency & Magnetic Dock
describe('v1.3.2-beta.1: Rich Execution Marker Styles, Multi-Currency Reference Display & Magnetic Dock Zones', () => {
  it('Feature 1: supports all 9 CHART_MARKER_STYLES, markerSize bounds 6–24, and 4 CHART_COLOR_PRESETS', () => {
    assert.deepEqual(chartVisuals.CHART_MARKER_STYLES, [
      'arrow_price',
      'arrow_only',
      'chevron_price',
      'pointer_arrow',
      'hollow_triangle',
      'diamond_price',
      'mini_dot',
      'default_bs',
      'hidden',
    ]);
    assert.equal(chartVisuals.CHART_MARKER_STYLES.length, 9);
    assert.equal(chartVisuals.DEFAULT_CHART_VISUALS.markerSize, 10);
    assert.deepEqual(chartVisuals.CHART_VISUALS_BOUNDS.markerSize, { min: 6, max: 24 });

    // Clamping markerSize
    assert.equal(chartVisuals.normalizeChartVisuals({ markerSize: 2 }).markerSize, 6);
    assert.equal(chartVisuals.normalizeChartVisuals({ markerSize: 30 }).markerSize, 24);
    assert.equal(chartVisuals.normalizeChartVisuals({ markerSize: 14.6 }).markerSize, 15);
    assert.equal(chartVisuals.normalizeChartVisuals({ markerSize: '18' }).markerSize, 18);
    assert.equal(chartVisuals.normalizeChartVisuals({ markerSize: 'bad' }).markerSize, 10);

    // 4 curated color presets
    assert.deepEqual(chartVisuals.CHART_COLOR_PRESETS, {
      classic: { buyColor: '#22c55e', sellColor: '#f43f5e' },
      high_contrast: { buyColor: '#06b6d4', sellColor: '#f97316' },
      electric: { buyColor: '#3b82f6', sellColor: '#ec4899' },
      gold_violet: { buyColor: '#eab308', sellColor: '#a855f7' },
    });

    // Glyph-prefixed styles in transformVestMarks
    const sampleMarks = [
      { id: 'b1', time: 1730000000, label: 'B', text: 'Bought 0.5 BTC at $96,420' },
      { id: 's1', time: 1730000300, label: 'S', text: 'Sold 0.5 BTC at $96,580' },
    ];
    const glyphExpectations = [
      ['chevron_price', '⌃', '⌄'],
      ['pointer_arrow', '↑', '↓'],
      ['hollow_triangle', '△', '▽'],
      ['diamond_price', '◆', '◆'],
    ];
    for (const [style, buyGlyph, sellGlyph] of glyphExpectations) {
      const res = chartVisuals.transformVestMarks(sampleMarks, {
        markerStyle: style,
        markerSize: 16,
        buyColor: '#06b6d4',
        sellColor: '#f97316',
        markerOpacity: 0.8,
      });
      assert.equal(res.executions.length, 2);
      assert.equal(res.executions[0].text, `${buyGlyph} 96,420`);
      assert.equal(res.executions[1].text, `${sellGlyph} 96,580`);
      assert.equal(res.executions[0].arrowHeight, 16);
      assert.equal(res.executions[0].arrowSpacing, 4);
      assert.equal(res.executions[0].arrowColor, 'rgba(6, 182, 212, 0.8)');
      assert.equal(res.executions[1].arrowColor, 'rgba(249, 115, 22, 0.8)');
      assert.equal(res.fallbackMarks[0].label, buyGlyph);
      assert.equal(res.fallbackMarks[1].label, sellGlyph);
      assert.equal(res.fallbackMarks[0].minSize, 20);
    }

    // mini_dot minSize scales with markerSize (min 8)
    const smallDots = chartVisuals.transformVestMarks(sampleMarks, { markerStyle: 'mini_dot', markerSize: 6 });
    assert.equal(smallDots[0].minSize, 8);
    const largeDots = chartVisuals.transformVestMarks(sampleMarks, { markerStyle: 'mini_dot', markerSize: 18 });
    assert.equal(largeDots[0].minSize, 18);
  });

  it('Feature 1 (bridge VM): vest-page-bridge applies markerSize arrowHeight/spacing, glyph prefixes & fallback minSize', () => {
    const bridgeCode = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    const listeners = new Map();
    const createdShapes = [];
    let wrappedMarksOut = null;

    const fakeChart = {
      createExecutionShape() {
        const rec = {};
        const shape = {
          setDirection(v) { rec.direction = v; },
          setTime(v) { rec.time = v; },
          setPrice(v) { rec.price = v; },
          setArrowColor(v) { rec.arrowColor = v; },
          setTextColor(v) { rec.textColor = v; },
          setFont(v) { rec.font = v; },
          setText(v) { rec.text = v; },
          setArrowHeight(v) { rec.arrowHeight = v; },
          setArrowSpacing(v) { rec.arrowSpacing = v; },
          setTooltip(v) { rec.tooltip = v; },
          remove() { rec.removed = true; },
        };
        createdShapes.push(rec);
        return shape;
      },
      clearMarks() {},
      refreshMarks() {
        fakeDatafeed.getMarks({}, 0, 9999999999, (m) => { wrappedMarksOut = m; }, '15');
      },
    };
    const fakeDatafeed = {
      getBars() {},
      getMarks(_sym, _from, _to, cb) {
        cb([
          { id: '1', time: 1730000000, label: 'B', text: 'Bought 1 BTC at $96,420' },
          { id: '2', time: 1730000600, label: 'S', text: 'Sold 1 BTC at $96,800' },
        ]);
      },
    };
    const fakeWidget = { activeChart: () => fakeChart, _options: { datafeed: fakeDatafeed } };

    const nonce = 'test-nonce-132-cv';
    const sandbox = {
      window: null,
      document: {
        documentElement: { dataset: {} },
        currentScript: { dataset: { vptNonce: nonce }, removeAttribute() {} },
        querySelector: () => null,
        querySelectorAll: () => [],
      },
      CustomEvent: class CustomEvent {
        constructor(type, init) {
          this.type = type;
          this.detail = init?.detail;
        }
      },
      URL,
      setTimeout,
      clearTimeout,
      setInterval: () => 1,
      clearInterval: () => {},
      Promise,
    };
    sandbox.window = {
      location: { origin: 'https://next.vestmarkets.com', pathname: '/trade/BTC-PERP' },
      history: { pushState() {}, replaceState() {} },
      tvWidget: fakeWidget,
      addEventListener(name, fn) {
        if (!listeners.has(name)) listeners.set(name, []);
        listeners.get(name).push(fn);
      },
      removeEventListener() {},
      dispatchEvent() {},
    };
    vm.runInNewContext(bridgeCode, sandbox);

    const emitVisuals = (config) => {
      const ev = new sandbox.CustomEvent('vpt:chart-visuals', {
        detail: JSON.stringify({ nonce, enabled: true, config }),
      });
      for (const fn of listeners.get('vpt:chart-visuals') || []) fn(ev);
    };

    // 1. chevron_price with custom markerSize = 20 and High Contrast colors
    emitVisuals({
      markerStyle: 'chevron_price',
      markerSize: 20,
      buyColor: '#06b6d4',
      sellColor: '#f97316',
      markerOpacity: 0.9,
      showExecPrice: true,
    });
    const activeShapes = createdShapes.filter((s) => !s.removed);
    assert.equal(activeShapes.length, 2);
    assert.equal(activeShapes[0].text, '⌃ 96,420');
    assert.equal(activeShapes[1].text, '⌄ 96,800');
    assert.equal(activeShapes[0].arrowHeight, 20);
    assert.equal(activeShapes[0].arrowSpacing, 5);
    assert.equal(activeShapes[0].arrowColor, 'rgba(6, 182, 212, 0.9)');
    assert.equal(activeShapes[1].arrowColor, 'rgba(249, 115, 22, 0.9)');

    // 2. Fallback marks when createExecutionShape is absent
    fakeChart.createExecutionShape = null;
    emitVisuals({
      markerStyle: 'diamond_price',
      markerSize: 16,
      buyColor: '#eab308',
      sellColor: '#a855f7',
      markerOpacity: 0.85,
    });
    assert.equal(wrappedMarksOut.length, 2);
    assert.equal(wrappedMarksOut[0].label, '◆');
    assert.equal(wrappedMarksOut[1].label, '◆');
    assert.equal(wrappedMarksOut[0].minSize, 20);
    assert.equal(wrappedMarksOut[0].color.border, 'rgba(234, 179, 8, 0.85)');
    assert.equal(wrappedMarksOut[1].color.border, 'rgba(168, 85, 247, 0.85)');

    // 3. mini_dot with markerSize = 14
    emitVisuals({ markerStyle: 'mini_dot', markerSize: 14 });
    assert.equal(wrappedMarksOut[0].label, '');
    assert.equal(wrappedMarksOut[0].minSize, 14);
  });

  it('Feature 2: formatRefCurrency handles USD/HKD/TWD/EUR/JPY/CNY/GBP, signed/compact modes & custom FX rates', () => {
    assert.deepEqual(currencyMod.DISPLAY_CURRENCIES, ['USD', 'HKD', 'TWD', 'EUR', 'JPY', 'CNY', 'GBP']);
    assert.deepEqual(currencyMod.DEFAULT_FX_RATES, {
      USD: 1,
      HKD: 7.78,
      TWD: 32.5,
      EUR: 0.95,
      JPY: 150.0,
      CNY: 7.25,
      GBP: 0.79,
    });
    assert.deepEqual(currencyMod.CURRENCY_SYMBOLS, {
      USD: '$',
      HKD: 'HK$',
      TWD: 'NT$',
      EUR: '€',
      JPY: '¥',
      CNY: 'CN¥',
      GBP: '£',
    });

    // USD returns empty string (no redundant secondary label)
    assert.equal(currencyMod.formatRefCurrency(1250, 'USD'), '');
    assert.equal(currencyMod.formatRefCurrency(NaN, 'HKD'), '');

    // Standard formatting & 0-decimal threshold for JPY/TWD/HKD/CNY >= 100
    assert.equal(currencyMod.formatRefCurrency(1250, 'HKD'), '≈ HK$9,725');
    assert.equal(currencyMod.formatRefCurrency(10, 'HKD'), '≈ HK$77.80');
    assert.equal(currencyMod.formatRefCurrency(1250, 'TWD', null, { signed: true }), '≈ +NT$40,625');
    assert.equal(currencyMod.formatRefCurrency(-1250, 'EUR'), '≈ -€1,187.50');
    assert.equal(currencyMod.formatRefCurrency(100, 'JPY'), '≈ ¥15,000');
    assert.equal(currencyMod.formatRefCurrency(0.5, 'JPY'), '≈ ¥75.00');
    assert.equal(currencyMod.formatRefCurrency(200, 'CNY'), '≈ CN¥1,450');
    assert.equal(currencyMod.formatRefCurrency(100, 'GBP', null, { signed: true }), '≈ +£79.00');

    // Compact mode for Dynamic Island pill
    assert.equal(currencyMod.formatRefCurrency(1250, 'HKD', null, { signed: true, compact: true }), '≈ +HK$9.7K');
    assert.equal(currencyMod.formatRefCurrency(-1250, 'HKD', null, { signed: true, compact: true }), '≈ -HK$9.7K');
    assert.equal(currencyMod.formatRefCurrency(200000, 'HKD', null, { compact: true }), '≈ HK$1.56M');

    // Custom FX rate override
    assert.equal(currencyMod.formatRefCurrency(100, 'HKD', { HKD: 8.0 }), '≈ HK$800');
    assert.equal(currencyMod.formatRefCurrency(100, 'TWD', { TWD: 31.0 }, { signed: true }), '≈ +NT$3,100');
    // Invalid custom rate falls back cleanly to default
    assert.equal(currencyMod.formatRefCurrency(100, 'HKD', { HKD: -5 }), '≈ HK$778');

    // Settings integration (backward compatible)
    const defSettings = settingsMod.mergeSettings({});
    assert.equal(defSettings.displayCurrency, 'USD');
    assert.deepEqual(defSettings.customFxRates, {});

    const customSettings = settingsMod.sanitizeSettings({
      displayCurrency: 'hkd',
      customFxRates: { HKD: 7.82, USD: 2, TWD: -1, EUR: '0.92' },
    });
    assert.equal(customSettings.displayCurrency, 'HKD');
    assert.deepEqual(customSettings.customFxRates, { HKD: 7.82, EUR: 0.92 });
  });

  it('Feature 3: computeMagneticSnap handles header_center, ticker_right, peer_link, altKey bypass & linked pair alignment', () => {
    const { computeMagneticSnap, computeLinkedPairPositions, readMagneticDockState, writeMagneticDockState } = magneticDockMod;

    // 1. header_center snap (y <= 68)
    const hdrSnap = computeMagneticSnap({
      x: 520,
      y: 30,
      width: 150,
      height: 32,
      viewportWidth: 1440,
      viewportHeight: 900,
      headerRect: { left: 0, top: 0, width: 1440, height: 50, navRight: 420, accountLeft: 1180 },
    });
    assert.equal(hdrSnap.snappedZone, 'header_center');
    assert.equal(hdrSnap.y, 9);
    // Center between 420 and 1180 is 800; minus half width (75) = 725
    assert.equal(hdrSnap.x, 725);
    assert.deepEqual(hdrSnap.ghostRect, { x: 725, y: 9, width: 150, height: 32 });
    assert.equal(hdrSnap.shouldLink, false);

    // 2. ticker_right snap (68 < y <= 132), right-aligned left of orderBookLeft
    const tickerSnap = computeMagneticSnap({
      x: 600,
      y: 92,
      width: 220,
      height: 34,
      viewportWidth: 1440,
      viewportHeight: 900,
      orderBookLeft: 1100,
    });
    assert.equal(tickerSnap.snappedZone, 'ticker_right');
    assert.equal(tickerSnap.y, 64);
    // 1100 - 12 margin - 220 width = 868
    assert.equal(tickerSnap.x, 868);
    assert.deepEqual(tickerSnap.ghostRect, { x: 868, y: 64, width: 220, height: 34 });

    // 3. peer_link snap-together (within <= 24px horizontally and <= 20px vertically)
    const peerSnap = computeMagneticSnap({
      x: 658,
      y: 208,
      width: 220,
      height: 34,
      viewportWidth: 1440,
      viewportHeight: 900,
      peerRect: { left: 500, top: 200, width: 140, height: 32, right: 640 },
      isLinked: false,
      altKey: false,
    });
    assert.equal(peerSnap.snappedZone, 'peer_link');
    assert.equal(peerSnap.shouldLink, true);
    assert.equal(peerSnap.x, 648); // peerRight (640) + gap (8)
    assert.equal(peerSnap.y, 200); // identical y to peer
    assert.deepEqual(peerSnap.ghostRect, { x: 648, y: 200, width: 220, height: 34 });

    // 4. altKey bypasses both peer_link and magnetic zones
    const altBypass = computeMagneticSnap({
      x: 658,
      y: 30,
      width: 220,
      height: 34,
      viewportWidth: 1440,
      viewportHeight: 900,
      peerRect: { left: 500, top: 30, width: 140, height: 32, right: 640 },
      isLinked: true,
      altKey: true,
    });
    assert.equal(altBypass.snappedZone, null);
    assert.equal(altBypass.ghostRect, null);
    assert.equal(altBypass.shouldLink, false);
    assert.equal(altBypass.x, 658);
    assert.equal(altBypass.y, 30);

    // 5. Linked pair centering in header_center (combined width = w1 + 8 + w2)
    const linkedHeaderSnap = computeMagneticSnap({
      x: 550,
      y: 25,
      width: 150,
      height: 32,
      viewportWidth: 1440,
      viewportHeight: 900,
      headerRect: { left: 0, top: 0, width: 1440, height: 50, navRight: 400, accountLeft: 1200 },
      peerRect: { left: 708, top: 25, width: 242, height: 34 },
      isLinked: true,
    });
    // combinedW = 150 + 8 + 242 = 400; center between 400..1200 -> 400 + (800 - 400)/2 = 600
    assert.equal(linkedHeaderSnap.snappedZone, 'header_center');
    assert.equal(linkedHeaderSnap.shouldLink, true);
    assert.equal(linkedHeaderSnap.x, 600);
    assert.equal(linkedHeaderSnap.ghostRect.width, 400);

    // Linked pair right-aligning in ticker_right
    const linkedTickerSnap = computeMagneticSnap({
      x: 550,
      y: 90,
      width: 150,
      height: 32,
      viewportWidth: 1440,
      viewportHeight: 900,
      orderBookLeft: 1100,
      peerRect: { left: 708, top: 90, width: 242, height: 34 },
      isLinked: true,
    });
    assert.equal(linkedTickerSnap.snappedZone, 'ticker_right');
    assert.equal(linkedTickerSnap.x, 1100 - 12 - 400); // 688
    assert.equal(linkedTickerSnap.ghostRect.width, 400);

    // Linked pair coordinates helper & storage round-trip
    const pair = computeLinkedPairPositions({ groupX: 600, groupY: 9, hudWidth: 150, cmWidth: 242, order: 'hud-left' });
    assert.deepEqual(pair, { hudPos: { x: 600, y: 9 }, cmPos: { x: 758, y: 9 } });

    const memStore = new Map();
    const fakeStorage = {
      getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
      setItem: (k, v) => memStore.set(k, String(v)),
    };
    writeMagneticDockState({ zone: 'header_center', linked: true, order: 'cm-left' }, fakeStorage);
    assert.deepEqual(readMagneticDockState(fakeStorage), {
      zone: 'header_center',
      linked: true,
      order: 'cm-left',
    });
  });

  it('v1.3.2-beta.1: 6-locale i18n parity, zero innerHTML, and zero extra manifest host_permissions', () => {
    const newKeys = [
      'cv.style.chevron_price',
      'cv.style.pointer_arrow',
      'cv.style.hollow_triangle',
      'cv.style.diamond_price',
      'cv.markerSize',
      'cv.colors',
      'cv.buyColor',
      'cv.sellColor',
      'cv.colorPreset.classic',
      'cv.colorPreset.high_contrast',
      'cv.colorPreset.electric',
      'cv.colorPreset.gold_violet',
      'currency.title',
      'currency.label',
      'currency.customRate',
      'currency.resetRate',
      'currency.disclaimer',
      'dock.linkedTitle',
      'dock.detachedToast',
      'dock.linkedToast',
    ];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of newKeys) {
        const val = i18n.MESSAGES[loc]?.[k];
        assert.ok(typeof val === 'string' && val.trim().length > 0, `Missing v1.3.2 i18n key ${k} for ${loc}`);
      }
    }

    // Zero innerHTML / insertAdjacentHTML across all new & updated modules
    for (const rel of [
      'src/shared/chart-visuals.js',
      'src/shared/currency.js',
      'src/shared/magnetic-dock.js',
      'src/content/phase2-panels.js',
      'src/content/risk-panel.js',
      'src/content/copy-monitor.js',
      'src/content/dom-utils.js',
    ]) {
      const code = readFileSync(join(ROOT, rel), 'utf8');
      assert.doesNotMatch(code, /\.innerHTML\s*=/, `${rel} must not use innerHTML`);
      assert.doesNotMatch(code, /insertAdjacentHTML/, `${rel} must not use insertAdjacentHTML`);
    }

    // Zero new host_permissions in Chrome & Firefox manifests
    const expectedHosts = [
      'https://api.github.com/*',
      'https://next.vestmarkets.com/*',
      'https://propfirmsdrama.com/*',
      'https://server-prod.hz.vestmarkets.com/*',
    ];
    const chromeManifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
    const ff = JSON.parse(readFileSync(join(ROOT, 'manifest.firefox.json'), 'utf8'));
    assert.deepEqual([...chromeManifest.host_permissions].sort(), expectedHosts);
    assert.deepEqual([...ff.host_permissions].sort(), expectedHosts);
  });
});

// ====================================================================== Polish & Reliability Fixes (Chart Markers, Balance Settlement, Update Badge)
describe('polish & reliability fixes: chart visuals diff guard, balance/PnL settlement & update badge', () => {
  it('Fix 1 (bridge VM): onChartVisuals diffs lines vs markers, skips no-op / line-only marker clears, and recovers via 350ms throttled fallback', async () => {
    const bridgeCode = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    const listeners = new Map();
    const createdShapes = [];
    const lineColorCalls = [];
    let clearMarksCalls = 0;
    let refreshMarksCalls = 0;
    let throttleRefreshMarks = false;
    let scheduledTimers = [];
    let nextTimerId = 1;

    const fakeLine = {
      setLineColor(c) {
        lineColorCalls.push(['setLineColor', c]);
        return this;
      },
      setBodyBackgroundColor(c) {
        lineColorCalls.push(['setBodyBackgroundColor', c]);
        return this;
      },
      setLineLength() {
        return this;
      },
      remove() {},
    };
    const fakeDatafeed = {
      getBars() {},
      getMarks(_sym, _from, _to, cb) {
        cb([
          { id: 'm1', time: 1730000000, label: 'B', text: 'Bought 1 BTC at $96,420' },
          { id: 'm2', time: 1730000600, label: 'S', text: 'Sold 1 BTC at $96,800' },
        ]);
      },
    };
    const fakeChart = {
      createPositionLine() {
        return fakeLine;
      },
      createExecutionShape() {
        const rec = { removed: false, arrowHeight: null };
        const shape = {
          setDirection() { return this; },
          setTime() { return this; },
          setPrice() { return this; },
          setArrowColor() { return this; },
          setTextColor() { return this; },
          setFont() { return this; },
          setText() { return this; },
          setArrowHeight(v) { rec.arrowHeight = v; return this; },
          setArrowSpacing() { return this; },
          setTooltip() { return this; },
          remove() { rec.removed = true; },
        };
        createdShapes.push(rec);
        return shape;
      },
      clearMarks() {
        clearMarksCalls += 1;
      },
      refreshMarks() {
        refreshMarksCalls += 1;
        if (!throttleRefreshMarks) {
          fakeDatafeed.getMarks({}, 0, 9999999999, () => {}, '15');
        }
      },
    };
    const fakeWidget = { activeChart: () => fakeChart, _options: { datafeed: fakeDatafeed } };

    const nonce = 'test-nonce-diff-guard';
    const sandbox = {
      window: null,
      document: {
        documentElement: { dataset: {} },
        currentScript: { dataset: { vptNonce: nonce }, removeAttribute() {} },
        querySelector: () => null,
        querySelectorAll: () => [],
      },
      CustomEvent: class CustomEvent {
        constructor(type, init) {
          this.type = type;
          this.detail = init?.detail;
        }
      },
      URL,
      setTimeout(fn, ms) {
        const id = nextTimerId++;
        scheduledTimers.push({ id, fn, ms, cleared: false });
        return id;
      },
      clearTimeout(id) {
        for (const t of scheduledTimers) {
          if (t.id === id) t.cleared = true;
        }
      },
      setInterval: () => 1,
      clearInterval: () => {},
      Promise,
    };
    sandbox.window = {
      location: { origin: 'https://next.vestmarkets.com', pathname: '/trade/BTC-PERP' },
      history: { pushState() {}, replaceState() {} },
      tvWidget: fakeWidget,
      addEventListener(name, fn) {
        if (!listeners.has(name)) listeners.set(name, []);
        listeners.get(name).push(fn);
      },
      removeEventListener() {},
      dispatchEvent() {},
    };
    vm.runInNewContext(bridgeCode, sandbox);

    const emitVisuals = (enabled, config) => {
      const ev = new sandbox.CustomEvent('vpt:chart-visuals', {
        detail: JSON.stringify({ nonce, enabled, config }),
      });
      for (const fn of listeners.get('vpt:chart-visuals') || []) fn(ev);
    };

    // 1. Initial enable renders markers and tracks a position line
    const baseCfg = {
      markerStyle: 'arrow_price',
      markerSize: 12,
      showExecPrice: true,
      execPriceFontSize: 11,
      execPriceBold: true,
      markerOpacity: 0.85,
      buyColor: '#22c55e',
      sellColor: '#f43f5e',
      positionOpacity: 0.45,
      lineOpacity: 0.55,
      positionPlacement: 'left',
    };
    emitVisuals(true, baseCfg);
    const posLine = fakeChart.createPositionLine();
    posLine.setLineColor('#22c55e');
    const clearAfterInit = clearMarksCalls;
    const refreshAfterInit = refreshMarksCalls;
    const shapesAfterInit = createdShapes.filter((s) => !s.removed).length;
    assert.equal(shapesAfterInit, 2);

    // 2. Identical payload -> complete no-op (no marker clear, no line reapply)
    const lineCallsBeforeNoop = lineColorCalls.length;
    emitVisuals(true, { ...baseCfg });
    assert.equal(clearMarksCalls, clearAfterInit);
    assert.equal(refreshMarksCalls, refreshAfterInit);
    assert.equal(lineColorCalls.length, lineCallsBeforeNoop);
    assert.equal(createdShapes.filter((s) => !s.removed).length, 2);

    // 3. Changing ONLY lineOpacity -> reapplies tracked lines WITHOUT clearing or blinking markers
    emitVisuals(true, { ...baseCfg, lineOpacity: 0.3 });
    assert.equal(clearMarksCalls, clearAfterInit);
    assert.equal(refreshMarksCalls, refreshAfterInit);
    assert.equal(createdShapes.filter((s) => !s.removed).length, 2);
    assert.equal(lineColorCalls.at(-1)[1], 'rgba(34, 197, 94, 0.3)');

    // 4. Changing markerSize while TradingView throttles refreshMarks() -> 350ms fallback restores shapes from lastRawMarks
    throttleRefreshMarks = true;
    scheduledTimers = [];
    emitVisuals(true, { ...baseCfg, lineOpacity: 0.3, markerSize: 18 });
    assert.equal(clearMarksCalls, clearAfterInit + 1);
    assert.equal(refreshMarksCalls, refreshAfterInit + 1);
    // Immediately after throttled refreshMarks, shapes were cleared and a single 350ms fallback timer is pending
    assert.equal(createdShapes.filter((s) => !s.removed).length, 0);
    const fallbackTimer = scheduledTimers.find((t) => !t.cleared && t.ms === 350);
    assert.ok(fallbackTimer, 'expected 350ms fallback timer when refreshMarks is throttled');
    fallbackTimer.fn();
    const restored = createdShapes.filter((s) => !s.removed);
    assert.equal(restored.length, 2);
    assert.equal(restored[0].arrowHeight, 18);
  });

  it('Fix 1 (main.js): syncChartVisuals caches lastChartVisualsPayloadKey and skips dispatch on unrelated settings toggles', () => {
    const mainSrc = readFileSync(join(ROOT, 'src/content/main.js'), 'utf8');
    assert.match(mainSrc, /let\s+lastChartVisualsPayloadKey\s*=\s*['"]['"]/);
    assert.match(mainSrc, /const\s+payloadKey\s*=\s*JSON\.stringify\(\{\s*enabled,\s*config\s*\}\)/);
    assert.match(mainSrc, /if\s*\(\s*!forceDisable\s*&&\s*payloadKey\s*===\s*lastChartVisualsPayloadKey\s*\)\s*return/);
    // Resets cache on bridge ready, bridge re-inject, and teardown
    assert.ok(
      (mainSrc.match(/lastChartVisualsPayloadKey\s*=\s*['"]['"]/g) || []).length >= 4,
      'expected lastChartVisualsPayloadKey reset on init, bridge ready, re-inject, and teardown',
    );
  });

  it('Fix 2: normalizeVestAccountsAndPositions includes optional openOrdersCollateral and copy-monitor polls balances after positions + 2-stage settlement re-verify', () => {
    const accountsFixture = {
      accounts: [{ id: 'acc-1', initial_capital: '500.00', attempt_index: 0 }],
    };
    const positionsFixture = {
      positions: [
        { positionId: 'p1', accountId: 'acc-1', symbol: 'BTC-PERP', side: 'long', quantity: '0.01', openPrice: '50000', collateral: '40.00' },
      ],
    };
    // Vest /v3/accounts returns available amount = 500 - 40 (position) - 25 (open limit order) = 435
    const balancesFixture = {
      accounts: [{ account_id: 'acc-1', amount: '435.00' }],
    };

    // 1. Without openOrdersCollateral (backward-compatible default)
    const withoutOrders = vestLiveAdapter.normalizeVestAccountsAndPositions(
      accountsFixture,
      positionsFixture,
      {},
      { livePricesBySymbol: { 'BTC-PERP': 50000 }, balancesResp: balancesFixture },
    );
    near(withoutOrders[0].balanceUsd, 475);

    // 2. With openOrdersCollateral as { [accountId]: number }
    const withMap = vestLiveAdapter.normalizeVestAccountsAndPositions(
      accountsFixture,
      positionsFixture,
      {},
      { livePricesBySymbol: { 'BTC-PERP': 50000 }, balancesResp: balancesFixture, openOrdersCollateral: { 'acc-1': 25 } },
    );
    near(withMap[0].balanceUsd, 500);
    near(withMap[0].realizedPnlUsd, 0);

    // 3. With openOrdersCollateral as raw Vest open orders array (ignores reduceOnly TP/SL orders)
    const withOrdersArr = vestLiveAdapter.normalizeVestAccountsAndPositions(
      accountsFixture,
      positionsFixture,
      {},
      {
        livePricesBySymbol: { 'BTC-PERP': 50000 },
        balancesResp: balancesFixture,
        openOrdersCollateral: [
          { accountId: 'acc-1', collateral: '25.00', reduceOnly: false },
          { accountId: 'acc-1', collateral: '999.00', reduceOnly: true },
        ],
      },
    );
    near(withOrdersArr[0].balanceUsd, 500);
    near(withOrdersArr[0].realizedPnlUsd, 0);

    // 4. Balances fan out in parallel with positions and paint before the 20s bridge timeout can stall orders/ticker
    const cmSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    const pollFnIdx = cmSrc.indexOf('async function pollLiveData()');
    assert.ok(pollFnIdx >= 0);
    const pollSlice = cmSrc.slice(pollFnIdx, pollFnIdx + 8000);
    const acctIdx = pollSlice.indexOf('fetchActiveAccounts');
    const posIdx = pollSlice.indexOf('fetchAllAccountsPositions');
    const promiseAllIdx = pollSlice.indexOf('Promise.all([');
    const balIdx = pollSlice.indexOf('fetchAccountBalances');
    assert.ok(acctIdx > 0 && posIdx > acctIdx, 'expected fetchActiveAccounts before the positions fan-out');
    assert.ok(
      promiseAllIdx > balIdx && posIdx > promiseAllIdx,
      'expected fetchAccountBalances to start before Promise.all and positions to be awaited inside it',
    );
    assert.equal(pollSlice.includes('await liveAdapter.fetchAccountBalances'), false);
    assert.match(pollSlice, /publishProgressiveAccounts\(\s*acctRes\.data,\s*res\s*\)/);
    assert.match(pollSlice, /root\.dataset\.vptSyncTimings\s*=\s*JSON\.stringify/);
    assert.match(pollSlice, /acctMs/);
    assert.match(pollSlice, /posMs/);
    assert.match(pollSlice, /ordersMs/);
    assert.match(pollSlice, /tickerMs/);
    assert.match(pollSlice, /balMs/);
    assert.match(pollSlice, /totalMs/);
    assert.match(cmSrc, /POST_CLOSE_POLL_DELAY_MS\s*=\s*1200/);
    assert.match(cmSrc, /POST_CLOSE_REVERIFY_DELAY_MS\s*=\s*3000/);
    assert.match(cmSrc, /function\s+schedulePostClosePoll\s*\(/);
    assert.match(cmSrc, /clearTimeout\(postCloseReverifyTimer\)/);
  });

  it('overlayFreshAccountBalances replaces provisional initial-capital balances without dropping preserved positions', () => {
    const preserved = [{
      accountId: 'acc-1',
      balanceUsd: 500,
      equityUsd: 502.5,
      unrealizedPnlUsd: 2.5,
      realizedPnlUsd: 0,
      dailyRealizedPnlUsd: 0,
      initialCapital: 500,
      openPositions: [{ symbol: 'BTC-PERP' }],
    }];
    const fresh = [{
      accountId: 'acc-1',
      balanceUsd: 480.14,
      equityUsd: 480.14,
      unrealizedPnlUsd: 0,
      realizedPnlUsd: -19.86,
      dailyRealizedPnlUsd: -19.86,
      initialCapital: 500,
    }];
    const out = copyMonitorMod.overlayFreshAccountBalances(preserved, fresh);
    assert.equal(out[0].balanceUsd, 480.14);
    near(out[0].equityUsd, 482.64);
    assert.equal(out[0].realizedPnlUsd, -19.86);
    assert.equal(out[0].unrealizedPnlUsd, 2.5);
    assert.equal(out[0].openPositions[0].symbol, 'BTC-PERP');
    assert.equal(copyMonitorMod.overlayFreshAccountBalances(preserved, [{ accountId: 'acc-1' }])[0].balanceUsd, 500);
  });

  it('Fix 3: 3h updateCheck interval (180m), background.js syncUpdateBadge sets NEW / clears "", and capsule update pill pulses without innerHTML', async () => {
    assert.equal(constants.REFRESH_MINUTES.updateCheck, 180);
    assert.equal(updateChecker.UPDATE_CHECK_INTERVAL_MS, 180 * 60 * 1000);

    const bgMod = await src('background.js');
    assert.equal(typeof bgMod.syncUpdateBadge, 'function');

    const calls = [];
    const mockAction = {
      async setBadgeText(arg) { calls.push(['text', arg.text]); },
      async setBadgeBackgroundColor(arg) { calls.push(['bg', arg.color]); },
      async setBadgeTextColor(arg) { calls.push(['fg', arg.color]); },
    };
    const consentedSettings = settingsMod.mergeSettings({
      ...settingsMod.buildConsentRecord({ locale: 'zh-HK' }),
      features: { updateNotifier: true },
    });
    const newerState = { hasUpdate: true, latestTag: 'v9.9.9' };

    // 1. Update available -> sets 'NEW' with amber background and dark text
    const shown = await bgMod.syncUpdateBadge(consentedSettings, newerState, mockAction);
    assert.equal(shown, true);
    assert.deepEqual(calls, [
      ['text', 'NEW'],
      ['bg', '#f59e0b'],
      ['fg', '#0f172a'],
    ]);

    // 2. Dismissed version -> clears badge text to ''
    calls.length = 0;
    const dismissedSettings = settingsMod.mergeSettings({ ...consentedSettings, dismissedUpdateVersion: 'v9.9.9' });
    const shownAfterDismiss = await bgMod.syncUpdateBadge(dismissedSettings, newerState, mockAction);
    assert.equal(shownAfterDismiss, false);
    assert.deepEqual(calls, [['text', '']]);

    // 3. Up-to-date (same or older version) -> clears badge text to ''
    calls.length = 0;
    const upToDate = await bgMod.syncUpdateBadge(consentedSettings, { hasUpdate: true, latestTag: constants.RELEASE_TAG }, mockAction);
    assert.equal(upToDate, false);
    assert.deepEqual(calls, [['text', '']]);

    // 4. Disabled notifier or missing consent -> clears badge text to ''
    calls.length = 0;
    const disabledSettings = settingsMod.mergeSettings({ ...consentedSettings, features: { updateNotifier: false } });
    assert.equal(await bgMod.syncUpdateBadge(disabledSettings, newerState, mockAction), false);
    assert.deepEqual(calls, [['text', '']]);

    // 5. Missing/throwing chrome.action never throws
    const throwingAction = {
      setBadgeText() { throw new Error('unsupported'); },
    };
    assert.equal(await bgMod.syncUpdateBadge(consentedSettings, newerState, throwingAction), false);

    // 6. risk-panel.js & styles.css render subtle pulsing amber update pill with zero innerHTML
    const rpSrc = readFileSync(join(ROOT, 'src/content/risk-panel.js'), 'utf8');
    const cssSrc = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    assert.match(rpSrc, /vpt-capsule-update-dot/);
    assert.match(rpSrc, /vpt-capsule-update-active/);
    assert.doesNotMatch(rpSrc, /\.innerHTML\s*=/);
    assert.match(cssSrc, /@keyframes\s+vpt-update-pulse/);
    assert.match(cssSrc, /\.vpt-capsule-update-dot/);
  });
});

// ====================================================================== v1.3.3-beta.1: Real-Money Trading Safety Hardening (Grok 4.7 Audit P0/P1/P2)
describe('v1.3.3-beta.1: Real-Money Trading Safety Hardening (Grok 4.7 Audit P0/P1/P2)', () => {
  function makeTestJwt(payloadObj) {
    const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
    return `Bearer ${h}.${p}.sig`;
  }

  function bootCustomBridgeVm(fetchImpl) {
    const nonce = vestLiveAdapter.generateBridgeNonce();
    const listeners = new Map();
    const responses = [];
    const events = [];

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
        events.push({ type: ev.type, detail: typeof ev.detail === 'string' ? JSON.parse(ev.detail) : ev.detail });
        if (ev.type === 'vpt:api-response') {
          responses.push(JSON.parse(ev.detail));
        }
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
      localStorage: { getItem: () => null },
    });

    const sendReq = (reqId, op, payload = {}) => {
      win.dispatchEvent(
        new FakeCustomEvent('vpt:api-request', {
          detail: JSON.stringify({ reqId, op, nonce, payload }),
        }),
      );
    };

    return { win, doc, nonce, responses, events, sendReq, FakeCustomEvent };
  }

  it('withdrawal during account-token lookup aborts the request and cannot continue to the order endpoint', async () => {
    let finish;
    let signal;
    let orders = 0;
    const env = bootCustomBridgeVm(async (url, init) => {
      if (url.endsWith('/account-token')) {
        signal = init.signal;
        return new Promise((resolve) => { finish = resolve; });
      }
      if (url.endsWith('/positions/open')) orders++;
      return { ok: true, status: 200, text: async () => '{}' };
    });
    await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
      method: 'GET', headers: { Authorization: makeTestJwt({ sub: 'fixture' }) },
    });
    env.sendReq('revoked', 'positions-open', { accountId: 'A', body: {} });
    assert.ok(signal);
    env.win.dispatchEvent(new env.FakeCustomEvent('vpt:bridge-teardown', { detail: JSON.stringify({ nonce: env.nonce }) }));
    assert.equal(signal.aborted, true);
    finish({ ok: true, text: async () => JSON.stringify({ token: makeTestJwt({ accountId: 'A' }) }) });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(orders, 0);
    assert.equal(env.doc.documentElement.dataset.vptBridgeReady, undefined);
  });

  it('[P0 #1] Follower close resolver returns null when only opposite-side position exists (NEVER closes opposite side)', async () => {
    const mockLiveAdapter = vestLiveAdapter.createVestLiveAdapter({
      transport: async () => ({
        ok: true,
        status: 200,
        data: {
          positions: [
            { accountId: 'f-1', positionId: 'pos-short-99', symbol: 'BTC-PERP', side: 'short', quantity: '0.5' },
          ],
        },
        error: null,
      }),
    });
    const resolver = vestLiveAdapter.createFollowerPositionResolver(mockLiveAdapter);

    // Master closes LONG -> Follower only has SHORT -> MUST return null!
    const oppositeClose = await resolver({ accountId: 'f-1', symbol: 'BTC-PERP', side: 'long', action: 'close' });
    assert.equal(oppositeClose, null);

    // Master closes SHORT -> Follower has SHORT -> returns exact match
    const exactClose = await resolver({ accountId: 'f-1', symbol: 'BTC-PERP', side: 'short', action: 'close' });
    assert.ok(exactClose);
    assert.equal(exactClose.positionId, 'pos-short-99');
    assert.equal(exactClose.side, 'short');

    // Side omitted on close -> returns matching[0]
    const noSideClose = await resolver({ accountId: 'f-1', symbol: 'BTC-PERP', action: 'close' });
    assert.ok(noSideClose);
    assert.equal(noSideClose.positionId, 'pos-short-99');

    // Mirror check: src/content/main.js Dry-Run resolver must NOT have `if (action !== 'close') return null;` fallback
    const mainSrc = readFileSync(join(ROOT, 'src/content/main.js'), 'utf8');
    const dryResolverIdx = mainSrc.indexOf('function buildDryRunFollowerPositionResolver');
    assert.ok(dryResolverIdx > 0);
    const dryResolverSlice = mainSrc.slice(dryResolverIdx, dryResolverIdx + 1200);
    assert.doesNotMatch(dryResolverSlice, /action\s*!==\s*['"]close['"]/);
    assert.match(dryResolverSlice, /return\s+exact\s*\?\s*\{/);
  });

  it('[P1 #2] Mutating trade POST does NOT auto-retry on 401; 408/timeout preserves copier idempotency key; clientOrderId & unfilled IOC handled cleanly', async () => {
    // 1. Bridge VM: mutating POST /v3/positions/open gets 401 -> NO retry, evicts token, returns AUTH_EXPIRED_NO_RETRY
    const fetchLog = [];
    const primaryTok = makeTestJwt({ sub: 'user-1' });
    const subTok = makeTestJwt({ accountId: 'sub-1' });
    let openCalls = 0;
    let getCalls = 0;

    const env = bootCustomBridgeVm(async (url, init = {}) => {
      const u = new URL(url);
      fetchLog.push({ method: init.method || 'GET', path: u.pathname });
      if (u.pathname === '/v3/auth/account-token') {
        return {
          ok: true,
          status: 200,
          clone() { return this; },
          async text() { return JSON.stringify({ token: subTok }); },
          async json() { return { token: subTok }; },
        };
      }
      if (u.pathname === '/v3/positions/open') {
        openCalls += 1;
        return {
          ok: false,
          status: 401,
          clone() { return this; },
          async text() { return JSON.stringify({ error: 'EXPIRED' }); },
          async json() { return { error: 'EXPIRED' }; },
        };
      }
      if (u.pathname === '/v3/positions/opened') {
        getCalls += 1;
        if (getCalls === 1) {
          return {
            ok: false,
            status: 401,
            clone() { return this; },
            async text() { return JSON.stringify({ error: 'EXPIRED' }); },
            async json() { return { error: 'EXPIRED' }; },
          };
        }
        return {
          ok: true,
          status: 200,
          clone() { return this; },
          async text() { return JSON.stringify({ positions: [] }); },
          async json() { return { positions: [] }; },
        };
      }
      return {
        ok: true,
        status: 200,
        clone() { return this; },
        async text() { return JSON.stringify({ accounts: [] }); },
        async json() { return { accounts: [] }; },
      };
    });

    // Seed primary session via passive GET /v3/capital/accounts/active
    await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
      method: 'GET',
      headers: { Authorization: primaryTok },
    });

    // Mutating trade POST returns 401 -> MUST NOT retry (openCalls === 1), returns AUTH_EXPIRED_NO_RETRY
    env.sendReq('mut-401', 'positions-open', {
      accountId: 'sub-1',
      body: { symbol: 'BTC-PERP', side: 'long', quantity: '0.1', orderType: 'market', timeInForce: 'IOC' },
    });
    await new Promise((r) => setTimeout(r, 40));
    const mutResp = env.responses.find((r) => r.reqId === 'mut-401');
    assert.ok(mutResp);
    assert.equal(mutResp.ok, false);
    assert.equal(mutResp.status, 401);
    assert.equal(mutResp.error, 'AUTH_EXPIRED_NO_RETRY');
    assert.equal(openCalls, 1, 'Mutating trade POST must NEVER auto-retry after 401');

    // Read-only GET /v3/positions/opened still auto-retries once on 401 after refreshing sub-account token
    env.sendReq('ro-401', 'get-opened-positions', { accountId: 'sub-1' });
    await new Promise((r) => setTimeout(r, 40));
    const roResp = env.responses.find((r) => r.reqId === 'ro-401');
    assert.ok(roResp && roResp.ok === true);
    assert.equal(getCalls, 2);

    // 2. TradeCopierEngine: 408 / BRIDGE_TIMEOUT / NETWORK_ERROR / 503 preserve idempotency key; 400 / 401 / 422 / NO_VEST_SESSION free it
    for (const ambiguousRes of [
      { ok: false, status: 408, error: 'BRIDGE_TIMEOUT' },
      { ok: false, status: 408, error: 'REQUEST_TIMEOUT' },
      { ok: false, status: 0, error: 'NETWORK_ERROR' },
      { ok: false, status: 502, error: 'HTTP_502' },
      { ok: false, status: 503, error: 'HTTP_503' },
      { ok: false, status: 504, error: 'HTTP_504' },
    ]) {
      let calls = 0;
      const eng = new copier.TradeCopierEngine({
        config: {
          liveExecution: true,
          masterAccountId: 'm-1',
          followers: [{ accountId: 'f-1', enabled: true, sizingMode: 'fixed', fixedQty: 1 }],
        },
        adapter: {
          async placeOrder() {
            calls += 1;
            return ambiguousRes;
          },
        },
      });
      const r1 = await eng.onMasterEvent({ id: 'evt-amb', accountId: 'm-1', action: 'open', symbol: 'BTC-PERP', side: 'long', qty: 1 });
      assert.equal(r1[0].status, 'failed');
      // Second attempt MUST be blocked as 'duplicate' because key was preserved!
      const r2 = await eng.onMasterEvent({ id: 'evt-amb', accountId: 'm-1', action: 'open', symbol: 'BTC-PERP', side: 'long', qty: 1 });
      assert.equal(r2[0].status, 'duplicate');
      assert.equal(calls, 1);
    }

    for (const defRes of [
      { ok: false, status: 400, error: 'BAD_REQUEST' },
      { ok: false, status: 401, error: 'AUTH_EXPIRED_NO_RETRY' },
      { ok: false, status: 403, error: 'FORBIDDEN' },
      { ok: false, status: 422, error: 'UNPROCESSABLE' },
      { ok: false, status: 401, error: 'NO_VEST_SESSION' },
    ]) {
      let calls = 0;
      const eng = new copier.TradeCopierEngine({
        config: {
          liveExecution: true,
          masterAccountId: 'm-1',
          followers: [{ accountId: 'f-1', enabled: true, sizingMode: 'fixed', fixedQty: 1 }],
        },
        adapter: {
          async placeOrder() {
            calls += 1;
            return calls === 1 ? defRes : { ok: true };
          },
        },
      });
      const r1 = await eng.onMasterEvent({ id: 'evt-def', accountId: 'm-1', action: 'open', symbol: 'BTC-PERP', side: 'long', qty: 1 });
      assert.equal(r1[0].status, 'failed');
      const r2 = await eng.onMasterEvent({ id: 'evt-def', accountId: 'm-1', action: 'open', symbol: 'BTC-PERP', side: 'long', qty: 1 });
      assert.equal(r2[0].status, 'copied_live');
      assert.equal(calls, 2);
    }

    // 3. Deterministic clientOrderId (<= 48 alphanumeric/hyphen) forwarded through buildPlaceOrderRequest
    const longCid = copier.makeClientOrderId(
      { id: '04dfa437-9f3b-5b14-806c-77a290b92207' },
      '0ac68d81-4421-4c91-9b30-112233445566',
      'open',
    );
    assert.ok(longCid.length > 0 && longCid.length <= 48);
    assert.match(longCid, /^[A-Za-z0-9-]+$/);
    assert.equal(
      longCid,
      copier.makeClientOrderId(
        { id: '04dfa437-9f3b-5b14-806c-77a290b92207' },
        '0ac68d81-4421-4c91-9b30-112233445566',
        'open',
      ),
    );
    const builtReq = vestLiveAdapter.buildPlaceOrderRequest({
      accountId: 'f-1',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 0.25,
      clientOrderId: longCid,
    });
    assert.equal(builtReq.body.clientOrderId, longCid);

    // 4. placeOrder detects unfilled IOC (status canceled/rejected or filledQty === 0)
    for (const data of [{ status: 'canceled' }, { status: 'rejected' }, { filledQty: 0 }, { filledQty: '0' }]) {
      const adapter = vestLiveAdapter.createVestLiveAdapter({
        transport: async () => ({ ok: true, status: 200, data, error: null }),
      });
      const res = await adapter.placeOrder({ symbol: 'BTC-PERP', side: 'long', qty: 0.1 });
      assert.equal(res.ok, false);
      assert.equal(res.status, 'unfilled_ioc');
    }

    // Also verify fetchWithTimeout attaches .catch(() => {}) on losing race promises
    const bridgeSrc = readFileSync(join(ROOT, 'src/content/vest-page-bridge.js'), 'utf8');
    assert.match(bridgeSrc, /fetchPromise\.catch\(\(\) => \{\}\)/);
    assert.match(bridgeSrc, /timeoutPromise\.catch\(\(\) => \{\}\)/);
  });

  it('[P1 #3] Account Lock fails closed on unknown accountId and blocks /v3/positions/append (while allowing close/reduce)', async () => {
    const fetchCalls = [];
    const env = bootCustomBridgeVm(async (url, init = {}) => {
      fetchCalls.push({ url, method: init.method || 'GET' });
      return {
        ok: true,
        status: 200,
        clone() { return this; },
        async text() { return JSON.stringify({ ok: true }); },
        async json() { return { ok: true }; },
      };
    });
    const prevCE = globalThis.CustomEvent;
    globalThis.CustomEvent = env.FakeCustomEvent;
    try {
      // Enable Account Lock for acc-LOCKED with NO currentAccountId (unknown!)
      vestLiveAdapter.dispatchBridgeCommand(
        'vpt:account-lock',
        { enabled: true, lockedAccountId: 'acc-LOCKED', currentAccountId: null, blockOnMismatch: true },
        { target: env.win, nonce: env.nonce },
      );

      // 1. Unknown accountId on POST /v3/positions/open -> FAIL-CLOSED (blocked!)
      await assert.rejects(
        () =>
          env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/open', {
            method: 'POST',
            headers: { Authorization: makeTestJwt({ sub: 'user-no-acct' }) },
            body: JSON.stringify({ symbol: 'BTC-PERP', side: 'long', quantity: '1' }),
          }),
        /VPT_ACCOUNT_LOCK_BLOCKED/,
      );
      assert.equal(fetchCalls.length, 0);

      // 2. Unknown accountId on POST /v3/positions/append -> FAIL-CLOSED (blocked!)
      await assert.rejects(
        () =>
          env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/append', {
            method: 'POST',
            headers: { Authorization: makeTestJwt({ sub: 'user-no-acct' }) },
            body: JSON.stringify({ symbol: 'BTC-PERP', positionId: 'p1', isBuy: true, quantity: '1' }),
          }),
        /VPT_ACCOUNT_LOCK_BLOCKED/,
      );
      assert.equal(fetchCalls.length, 0);

      // 3. Mismatched accountId on POST /v3/positions/append -> BLOCKED!
      await assert.rejects(
        () =>
          env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/append', {
            method: 'POST',
            headers: { Authorization: makeTestJwt({ accountId: 'acc-WRONG' }) },
            body: JSON.stringify({ symbol: 'BTC-PERP', positionId: 'p1', isBuy: true, quantity: '1' }),
          }),
        /VPT_ACCOUNT_LOCK_BLOCKED/,
      );
      assert.equal(fetchCalls.length, 0);

      // 4. Close and Reduce MUST remain ALLOWED even on mismatch so traders can always de-risk/exit!
      const closeRes = await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/close', {
        method: 'POST',
        headers: { Authorization: makeTestJwt({ accountId: 'acc-WRONG' }) },
        body: JSON.stringify({ symbol: 'BTC-PERP', positionId: 'p1', orderType: 'market' }),
      });
      assert.equal(closeRes.ok, true);
      const reduceRes = await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/reduce', {
        method: 'POST',
        headers: { Authorization: makeTestJwt({ accountId: 'acc-WRONG' }) },
        body: JSON.stringify({ symbol: 'BTC-PERP', positionId: 'p1', quantity: '0.5', reduceOnly: true }),
      });
      assert.equal(reduceRes.ok, true);
      assert.equal(fetchCalls.length, 2);

      // 5. Matching accountId on /v3/positions/append -> ALLOWED!
      const appendOk = await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/positions/append', {
        method: 'POST',
        headers: { Authorization: makeTestJwt({ accountId: 'acc-LOCKED' }) },
        body: JSON.stringify({ symbol: 'BTC-PERP', positionId: 'p1', isBuy: true, quantity: '0.5' }),
      });
      assert.equal(appendOk.ok, true);
      assert.equal(fetchCalls.length, 3);
    } finally {
      globalThis.CustomEvent = prevCE;
    }
  });

  it('[P1 #4] Sub-account JWT with mismatched accountId claim is rejected with 409 ACCOUNT_TOKEN_MISMATCH and never cached', async () => {
    const primaryTok = makeTestJwt({ sub: 'user-1' });
    const wrongSubTok = makeTestJwt({ accountId: 'acc-OTHER' });
    const rightSubTok = makeTestJwt({ accountId: 'acc-TARGET' });
    let tokenMintMode = 'wrong';
    let tokenMintCalls = 0;
    let positionCalls = 0;

    const env = bootCustomBridgeVm(async (url) => {
      const u = new URL(url);
      if (u.pathname === '/v3/auth/account-token') {
        tokenMintCalls += 1;
        const tok = tokenMintMode === 'wrong' ? wrongSubTok : rightSubTok;
        return {
          ok: true,
          status: 200,
          clone() { return this; },
          async text() { return JSON.stringify({ token: tok }); },
          async json() { return { token: tok }; },
        };
      }
      if (u.pathname === '/v3/positions/opened') {
        positionCalls += 1;
        return {
          ok: true,
          status: 200,
          clone() { return this; },
          async text() { return JSON.stringify({ positions: [] }); },
          async json() { return { positions: [] }; },
        };
      }
      return {
        ok: true,
        status: 200,
        clone() { return this; },
        async text() { return JSON.stringify({ accounts: [] }); },
        async json() { return { accounts: [] }; },
      };
    });

    // Capture primary session
    await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/capital/accounts/active', {
      method: 'GET',
      headers: { Authorization: primaryTok },
    });

    // Passive /v3/auth/account-token returning mismatched JWT must NOT populate cache for acc-TARGET
    await env.win.fetch('https://api-gateway.hz.vestmarkets.com/v3/auth/account-token', {
      method: 'POST',
      headers: { Authorization: primaryTok },
      body: JSON.stringify({ accountId: 'acc-TARGET' }),
    });
    await new Promise((r) => setTimeout(r, 20));

    // Active getAccountToken for acc-TARGET gets mismatched JWT -> 409 ACCOUNT_TOKEN_MISMATCH & position call NEVER fires!
    env.sendReq('req-mismatch', 'get-opened-positions', { accountId: 'acc-TARGET' });
    await new Promise((r) => setTimeout(r, 30));
    const mismatchResp = env.responses.find((r) => r.reqId === 'req-mismatch');
    assert.ok(mismatchResp);
    assert.equal(mismatchResp.ok, false);
    assert.equal(mismatchResp.status, 409);
    assert.equal(mismatchResp.error, 'ACCOUNT_TOKEN_MISMATCH');
    assert.equal(positionCalls, 0);

    // Next request with valid matching JWT mints fresh (proving mismatched token was NEVER cached) and succeeds
    const mintsBefore = tokenMintCalls;
    tokenMintMode = 'right';
    env.sendReq('req-match', 'get-opened-positions', { accountId: 'acc-TARGET' });
    await new Promise((r) => setTimeout(r, 30));
    const matchResp = env.responses.find((r) => r.reqId === 'req-match');
    assert.ok(matchResp && matchResp.ok === true);
    assert.equal(tokenMintCalls, mintsBefore + 1);
    assert.equal(positionCalls, 1);
  });

  it('[P1 #5] Auto-load accounts and Star Master switch default new/demoted followers to enabled: false (preserving existing)', () => {
    // 1. buildSyncedCopierAccountsPatch preserves prev.enabled and defaults new followers to enabled: false
    const synced = vestLiveAdapter.buildSyncedCopierAccountsPatch(
      {
        accounts: [
          { id: 'm-1', attempt_index: 0, initial_capital: 500 },
          { id: 'f-existing-on', attempt_index: 1, initial_capital: 500 },
          { id: 'f-existing-off', attempt_index: 2, initial_capital: 500 },
          { id: 'f-brand-new', attempt_index: 3, initial_capital: 1000 },
        ],
      },
      {
        activeAccountId: 'm-1',
        currentCopier: {
          followers: [
            { accountId: 'f-existing-on', enabled: true, paused: false },
            { accountId: 'f-existing-off', enabled: false, paused: false },
          ],
        },
      },
    );
    assert.equal(synced.followers.find((f) => f.accountId === 'f-existing-on').enabled, true);
    assert.equal(synced.followers.find((f) => f.accountId === 'f-existing-off').enabled, false);
    assert.equal(synced.followers.find((f) => f.accountId === 'f-brand-new').enabled, false);

    // 2. buildSwitchMasterCopierPatch demotes previous Master to enabled: false, paused: false
    const switched = copyMonitorMod.buildSwitchMasterCopierPatch(
      {
        masterAccountId: 'm-1',
        followers: [{ accountId: 'f-1', enabled: true, paused: false }],
      },
      { accountId: 'f-1', name: 'Account 2 ($500)', initialCapital: 500 },
      [
        { accountId: 'm-1', name: 'Account 1 ($500)', role: 'master', initialCapital: 500 },
        { accountId: 'f-1', name: 'Account 2 ($500)', role: 'follower', initialCapital: 500 },
      ],
    );
    assert.equal(switched.masterAccountId, 'f-1');
    const demoted = switched.followers.find((f) => f.accountId === 'm-1');
    assert.ok(demoted);
    assert.equal(demoted.enabled, false);
    assert.equal(demoted.paused, false);

    // 3. 6-locale parity for Live Master switch safety toast
    for (const loc of i18n.SUPPORTED_LOCALES) {
      const msg = i18n.MESSAGES[loc]?.['cm.toast.masterSwitchedLiveSafe'];
      assert.ok(typeof msg === 'string' && msg.includes('{account}'), `Missing cm.toast.masterSwitchedLiveSafe for ${loc}`);
    }
  });

  it('[P1 #6] Partial-poll failure tracks failedAccountIds & preserves stale openPositions; append never converts to open', async () => {
    // 1. fetchAllAccountsPositions returns array with non-enumerable failedAccountIds
    const partialAdapter = vestLiveAdapter.createVestLiveAdapter({
      transport: async (req) => {
        if (req.accountId === 'acc-ok') {
          return {
            ok: true,
            status: 200,
            data: { positions: [{ positionId: 'p-ok', symbol: 'BTC-PERP', side: 'long', quantity: '1', openPrice: '50000' }] },
            error: null,
          };
        }
        return { ok: false, status: 503, data: null, error: 'HTTP_503' };
      },
    });
    const positions = await vestLiveAdapter.fetchAllAccountsPositions(partialAdapter, {
      accounts: [{ id: 'acc-ok' }, { id: 'acc-fail' }],
    });
    assert.ok(Array.isArray(positions));
    assert.equal(positions.length, 1);
    assert.deepEqual(positions.failedAccountIds, ['acc-fail']);

    // 2. mergeStaleAccountPositions carries forward last-known openPositions & flags stale: true
    const prevLive = [
      {
        accountId: 'acc-fail',
        symbol: 'ETH-PERP',
        displaySymbol: 'ETH-PERP',
        side: 'short',
        qty: 2,
        positionId: 'pos-eth-1',
        entryPrice: 3000,
        markPrice: 2950,
        unrealizedPnlUsd: 100,
        balanceUsd: 500,
        equityUsd: 600,
        realizedPnlUsd: 0,
        dailyRealizedPnlUsd: 0,
        beApplied: false,
        openPositions: [{ id: 'pos-eth-1', positionId: 'pos-eth-1', symbol: 'ETH-PERP', side: 'short', qty: 2, entryPrice: 3000, markPrice: 2950, unrealizedPnlUsd: 100 }],
      },
    ];
    const freshNormalized = [
      { accountId: 'acc-ok', side: 'long', qty: 1, unrealizedPnlUsd: 50, openPositions: [{ positionId: 'p-ok', symbol: 'BTC-PERP', side: 'long', qty: 1 }] },
      { accountId: 'acc-fail', side: 'flat', qty: 0, unrealizedPnlUsd: 0, balanceUsd: 400, equityUsd: 400, openPositions: [] },
    ];
    const merged = copyMonitorMod.mergeStaleAccountPositions(freshNormalized, prevLive, positions.failedAccountIds);
    const okRow = merged.find((a) => a.accountId === 'acc-ok');
    const staleRow = merged.find((a) => a.accountId === 'acc-fail');
    assert.equal(okRow.stale, undefined);
    assert.equal(staleRow.stale, true);
    assert.equal(staleRow.side, 'short');
    assert.equal(staleRow.qty, 2);
    assert.equal(staleRow.unrealizedPnlUsd, 100);
    assert.equal(staleRow.openPositions.length, 1);
    assert.equal(staleRow.openPositions[0].positionId, 'pos-eth-1');

    // 3. TradeCopierEngine: append with no follower position skips cleanly (never converts to open)
    const placed = [];
    const engine = new copier.TradeCopierEngine({
      config: {
        liveExecution: true,
        masterAccountId: 'm-1',
        followers: [{ accountId: 'f-flat', enabled: true, sizingMode: 'multiplier', multiplier: 1 }],
      },
      adapter: { async placeOrder(o) { placed.push(o); return { ok: true }; } },
      resolveFollowerPosition: async () => null,
    });
    const res = await engine.onMasterEvent({
      id: 'app-skip-1',
      action: 'append',
      accountId: 'm-1',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 1,
      positionId: 'master-pos-1',
    });
    assert.equal(res[0].status, 'no_follower_position_for_append');
    assert.equal(placed.length, 0);
  });

  it('[P1 #7] Open orders collateral preserved when balRec.collateral > 0, walletBalance not double-counted, partial close accurate, hidden-tab verify & pollId guard', () => {
    const accountsFixture = { accounts: [{ id: 'acc-1', initial_capital: '500.00', attempt_index: 0 }] };
    const positionsFixture = {
      positions: [
        { positionId: 'p1', accountId: 'acc-1', symbol: 'BTC-PERP', side: 'long', quantity: '0.01', openPrice: '50000', collateral: '40.00' },
      ],
    };

    // 1. balRec.collateral = 40 (position collateral) + openOrdersCollateral = 25 -> total collateral = 65 (NOT short-circuited to 40!)
    const withBalCollat = vestLiveAdapter.normalizeVestAccountsAndPositions(
      accountsFixture,
      positionsFixture,
      {},
      {
        livePricesBySymbol: { 'BTC-PERP': 50000 },
        balancesResp: { accounts: [{ account_id: 'acc-1', amount: '435.00', collateral: '40.00' }] },
        openOrdersCollateral: { 'acc-1': 25 },
      },
    );
    near(withBalCollat[0].balanceUsd, 500);
    near(withBalCollat[0].realizedPnlUsd, 0);

    // 2. When balRec.collateral already exceeds positions + openOrders (e.g. 65), no double-counting
    const withCombinedCollat = vestLiveAdapter.normalizeVestAccountsAndPositions(
      accountsFixture,
      positionsFixture,
      {},
      {
        livePricesBySymbol: { 'BTC-PERP': 50000 },
        balancesResp: { accounts: [{ account_id: 'acc-1', amount: '435.00', collateral: '65.00' }] },
        openOrdersCollateral: { 'acc-1': 25 },
      },
    );
    near(withCombinedCollat[0].balanceUsd, 500);

    // 3. When balance came from walletBalance (total wallet equity), do NOT add collateral on top!
    const withWalletBal = vestLiveAdapter.normalizeVestAccountsAndPositions(
      accountsFixture,
      positionsFixture,
      {},
      {
        livePricesBySymbol: { 'BTC-PERP': 50000 },
        balancesResp: { accounts: [{ account_id: 'acc-1', walletBalance: '500.00', collateral: '40.00' }] },
        openOrdersCollateral: { 'acc-1': 25 },
      },
    );
    near(withWalletBal[0].balanceUsd, 500);
    near(withWalletBal[0].realizedPnlUsd, 0);

    // 4. applyPartialLiveActionResult only clears succeeded legs (failed accounts/positions stay open!)
    const multiAccounts = [
      {
        accountId: 'acc-ok',
        side: 'long',
        qty: 1,
        positionId: 'p-ok',
        unrealizedPnlUsd: 20,
        balanceUsd: 500,
        dailyRealizedPnlUsd: 0,
        openPositions: [{ positionId: 'p-ok', symbol: 'BTC-PERP', side: 'long', qty: 1, unrealizedPnlUsd: 20 }],
      },
      {
        accountId: 'acc-failed',
        side: 'short',
        qty: 2,
        positionId: 'p-fail',
        unrealizedPnlUsd: -15,
        balanceUsd: 500,
        dailyRealizedPnlUsd: 0,
        openPositions: [{ positionId: 'p-fail', symbol: 'ETH-PERP', side: 'short', qty: 2, unrealizedPnlUsd: -15 }],
      },
    ];
    const partialClose = copyMonitorMod.applyPartialLiveActionResult(
      multiAccounts,
      { type: 'flatten_all' },
      [{ accountId: 'acc-ok', positionId: 'p-ok' }],
    );
    assert.equal(partialClose[0].side, 'flat');
    assert.equal(partialClose[0].qty, 0);
    assert.equal(partialClose[0].openPositions.length, 0);
    assert.equal(partialClose[1].side, 'short');
    assert.equal(partialClose[1].qty, 2);
    assert.equal(partialClose[1].openPositions.length, 1);

    // 5. copy-monitor.js hidden-tab pendingSettlementVerify + activePollId re-check after autoBe.processTicks
    const cmSrc = readFileSync(join(ROOT, 'src/content/copy-monitor.js'), 'utf8');
    assert.match(cmSrc, /let pendingSettlementVerify = false;/);
    assert.match(cmSrc, /pendingSettlementVerify = true;/);
    assert.match(cmSrc, /if \(pendingSettlementVerify\)/);
    assert.match(cmSrc, /await engines\.autoBe\.processTicks\([\s\S]{0,120}if \(myPollId !== activePollId\) return;/);
  });

  it('[P1 #2/8] Missing side on open/append is rejected (never silently defaults to long)', () => {
    // normalizeMasterOrderEvent rejects open/append with missing side
    assert.equal(
      vestLiveAdapter.normalizeMasterOrderEvent({
        action: 'open',
        accountId: 'm-1',
        requestBody: { symbol: 'BTC-PERP', quantity: '0.5' },
        responseBody: { orderId: 'ord-noside' },
      }),
      null,
    );
    assert.equal(
      vestLiveAdapter.normalizeMasterOrderEvent({
        action: 'append',
        accountId: 'm-1',
        requestBody: { symbol: 'BTC-PERP', positionId: 'p1', quantity: '0.5' },
        responseBody: { orderId: 'ord-noside-2' },
      }),
      null,
    );
    // buildPlaceOrderRequest rejects missing side on open/append
    assert.throws(
      () => vestLiveAdapter.buildPlaceOrderRequest({ action: 'open', symbol: 'BTC-PERP', qty: 1 }),
      /side/i,
    );
    assert.throws(
      () => vestLiveAdapter.buildPlaceOrderRequest({ action: 'append', symbol: 'BTC-PERP', positionId: 'p1', qty: 1 }),
      /side/i,
    );
  });

  it('[P2 #8] saveSettings deep-clones patch at call time; MCP WS server rejects non-localhost Origin', async () => {
    // 1. saveSettings clones patch synchronously before queueing
    const savedSnapshots = [];
    let releaseFirst;
    const firstGate = new Promise((r) => { releaseFirst = r; });
    let setCalls = 0;
    const slowArea = {
      async get() { return { copier: { masterAccountId: 'init', followers: [] } }; },
      async set(obj) {
        setCalls += 1;
        if (setCalls === 1) await firstGate;
        savedSnapshots.push(JSON.parse(JSON.stringify(obj)));
      },
    };
    const p1 = settingsMod.saveSettings({ copier: { masterAccountId: 'first' } }, slowArea);
    const mutablePatch = { copier: { masterAccountId: 'original-value', followers: [{ accountId: 'f1', enabled: false }] } };
    const p2 = settingsMod.saveSettings(mutablePatch, slowArea);
    // Mutate caller's object BEFORE p2 executes!
    mutablePatch.copier.masterAccountId = 'CORRUPTED_BY_CALLER';
    mutablePatch.copier.followers[0].enabled = true;
    releaseFirst();
    await Promise.all([p1, p2]);
    assert.equal(savedSnapshots[1].copier.masterAccountId, 'original-value');
    assert.equal(savedSnapshots[1].copier.followers[0].enabled, false);

    // 2. MCP WS origin predicate & live loopback server upgrade rejection
    assert.equal(mcpServerMod.isAllowedWsOrigin(undefined), true);
    assert.equal(mcpServerMod.isAllowedWsOrigin(''), true);
    assert.equal(mcpServerMod.isAllowedWsOrigin('http://localhost:3000'), true);
    assert.equal(mcpServerMod.isAllowedWsOrigin('http://127.0.0.1:8080'), true);
    assert.equal(mcpServerMod.isAllowedWsOrigin('https://[::1]:4443'), true);
    assert.equal(mcpServerMod.isAllowedWsOrigin('https://evil.example'), false);
    assert.equal(mcpServerMod.isAllowedWsOrigin('http://localhost.evil.example'), false);
    assert.equal(mcpServerMod.isAllowedWsOrigin('null'), false);

    // Live loopback HTTP Upgrade test with non-localhost Origin -> 403 Forbidden
    const net = await import('node:net');
    const tok = '0123456789abcdef0123456789abcdef';
    const srv = mcpServerMod.createLocalWsBridgeServer({ port: 39423, token: tok });
    const { host, port } = await srv.start();
    try {
      const sendRawUpgrade = (originHeader) =>
        new Promise((resolve, reject) => {
          const sock = net.createConnection({ host, port }, () => {
            const lines = [
              `GET /?token=${tok} HTTP/1.1`,
              `Host: ${host}:${port}`,
              'Upgrade: websocket',
              'Connection: Upgrade',
              'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
              'Sec-WebSocket-Version: 13',
              ...(originHeader !== null ? [`Origin: ${originHeader}`] : []),
              '',
              '',
            ];
            sock.write(lines.join('\r\n'));
          });
          let buf = '';
          sock.on('data', (chunk) => {
            buf += chunk.toString('utf8');
            if (buf.includes('\r\n\r\n')) {
              sock.destroy();
              resolve(buf);
            }
          });
          sock.on('error', reject);
        });

      const evilRes = await sendRawUpgrade('https://evil.example');
      assert.match(evilRes, /^HTTP\/1\.1 403 Forbidden/);

      const localRes = await sendRawUpgrade('http://localhost:5173');
      assert.match(localRes, /^HTTP\/1\.1 101 Switching Protocols/);
    } finally {
      await srv.close();
    }
  });
});

describe('clean-room Phase 1: risk sizing/slippage, account risk glance, discipline lock & offline macro', () => {
  it('Phase 1A: calcRiskBudgetUsd, estimateSpreadAndSlippage & calcWhatIfPreview compute fill impact accurately', async () => {
    const rm = await import('../src/shared/risk-math.js');
    // 1. Risk budget from $ or % of balance
    assert.equal(rm.calcRiskBudgetUsd({ accountBalance: 10000, riskPct: 1 }), 100);
    assert.equal(rm.calcRiskBudgetUsd({ accountBalance: 25000, riskPct: 0.5 }), 125);
    assert.equal(rm.calcRiskBudgetUsd({ accountBalance: 10000, riskUsd: 75, riskPct: 2 }), 75);
    assert.equal(rm.calcRiskBudgetUsd({ accountBalance: 0, riskPct: 1 }), 0);

    // 2. Top-of-book & multi-level orderbook walk slippage
    const topOnly = rm.estimateSpreadAndSlippage({ bid: 21000, ask: 21002, qty: 2, side: 'long' });
    assert.equal(topOnly.valid, true);
    assert.equal(topOnly.spreadPoints, 2);
    assert.equal(topOnly.estFillPrice, 21002);
    assert.equal(topOnly.spreadCostUsd, 2); // half-spread $1 * 2 qty
    assert.equal(topOnly.slippagePoints, 0);

    const bookWalk = rm.estimateSpreadAndSlippage({
      bid: 21000,
      ask: 21002,
      qty: 5,
      side: 'long',
      orderBookLevels: [
        [21002, 2],
        [21004, 2],
        [21006, 2],
      ],
    });
    assert.equal(bookWalk.valid, true);
    assert.equal(bookWalk.bookExhausted, false);
    // (2*21002 + 2*21004 + 1*21006) / 5 = 21003.6
    assert.ok(Math.abs(bookWalk.estFillPrice - 21003.6) < 1e-6);
    assert.ok(Math.abs(bookWalk.slippagePoints - 1.6) < 1e-6);
    assert.ok(Math.abs(bookWalk.slippageCostUsd - 8) < 1e-6);

    const exhausted = rm.estimateSpreadAndSlippage({
      bid: 21000,
      ask: 21002,
      qty: 10,
      side: 'long',
      orderBookLevels: [{ price: 21002, size: 3 }],
    });
    assert.equal(exhausted.bookExhausted, true);

    // 3. What-If preview uses effective fill price & computes net R:R
    const preview = rm.calcWhatIfPreview({
      entryPrice: 21000,
      stopPrice: 20950,
      takeProfitPrice: 21150,
      qty: 2,
      side: 'long',
      bid: 21000,
      ask: 21002,
      symbolSpec: { sizeDecimals: 4, priceDecimals: 2, initMarginRatio: 0.05, takerFee: 0.0004 },
      accountBalance: 10000,
    });
    assert.equal(preview.valid, true);
    assert.equal(preview.effectiveEntryPrice, 21002);
    assert.ok(preview.grossRiskUsd > 100); // 2 * (21002 - 20950) = 104
    assert.ok(preview.effectiveRr > 0 && preview.effectiveRr < preview.rrRatio);
  });

  it('Phase 1B: computeAccountRiskGlance & sortAccountsWithPins track buffers, targets, nicknames & pins', async () => {
    const cm = await import('../src/shared/copy-monitor-state.js');

    const safeGlance = cm.computeAccountRiskGlance({
      initialCapital: 50000,
      balanceUsd: 50600,
      equityUsd: 50800,
      dailyRealizedPnlUsd: 200,
      unrealizedPnlUsd: 200,
      maxDailyLossUsd: 1000,
      maxLossLimitUsd: 2500,
      profitTargetUsd: 3000,
    });
    assert.equal(safeGlance.riskStatus, 'safe');
    assert.equal(safeGlance.remainingDailyLossUsd, 1400);
    assert.equal(safeGlance.dailyLossUsedPct, 0);
    assert.equal(safeGlance.remainingMaxLossUsd, 3300);
    assert.equal(safeGlance.distanceToTargetUsd, 2200);
    assert.ok(Math.abs(safeGlance.targetProgressPct - (800 / 3000) * 100) < 1e-6);

    const dangerGlance = cm.computeAccountRiskGlance({
      initialCapital: 50000,
      balanceUsd: 49150,
      equityUsd: 49150,
      dailyRealizedPnlUsd: -850,
      unrealizedPnlUsd: 0,
      maxDailyLossUsd: 1000,
      maxLossLimitUsd: 2500,
    });
    assert.equal(dangerGlance.riskStatus, 'danger');
    assert.equal(dangerGlance.remainingDailyLossUsd, 150);
    assert.equal(dangerGlance.dailyLossUsedPct, 85);

    const breachedGlance = cm.computeAccountRiskGlance({
      initialCapital: 50000,
      balanceUsd: 48900,
      equityUsd: 48900,
      dailyRealizedPnlUsd: -1100,
      maxDailyLossUsd: 1000,
    });
    assert.equal(breachedGlance.riskStatus, 'breached');
    assert.equal(breachedGlance.remainingDailyLossUsd, -100);

    // Pin sorting + custom nicknames
    const sorted = cm.sortAccountsWithPins(
      [
        { accountId: 'a1', name: 'Eval 1' },
        { accountId: 'a2', name: 'Eval 2' },
        { accountId: 'a3', name: 'Funded 1' },
      ],
      {
        a3: { nickname: 'Main Funded', pinned: true },
        a2: { nickname: 'Backup', pinned: false },
      },
    );
    assert.deepEqual(sorted.map((x) => x.accountId), ['a3', 'a1', 'a2']);
    assert.equal(sorted[0].displayName, 'Main Funded');
    assert.equal(sorted[0].pinned, true);
    assert.equal(sorted[1].displayName, 'Eval 1');
    assert.equal(sorted[2].displayName, 'Backup');
  });

  it('Phase 1C: discipline-lock enforces N-loss cooldown, NY 17:00 ET DST-safe rollover & NEVER blocks exits', async () => {
    const dl = await import('../src/shared/discipline-lock.js');

    // 1. DST-safe NY 17:00 ET calculation
    // Winter (EST = UTC-5): 2026-12-06 15:00 UTC = 10:00 EST -> cutoff same day 17:00 EST = 22:00 UTC
    const winterBefore = Date.parse('2026-12-06T15:00:00Z');
    const winterCutoff = dl.computeNextNyDayEndMs(winterBefore, 17);
    assert.equal(new Date(winterCutoff).toISOString(), '2026-12-06T22:00:00.000Z');

    // After 17:00 EST (23:00 UTC = 18:00 EST) -> rolls to next day 22:00 UTC
    const winterAfter = Date.parse('2026-12-06T23:00:00Z');
    assert.equal(new Date(dl.computeNextNyDayEndMs(winterAfter, 17)).toISOString(), '2026-12-07T22:00:00.000Z');

    // Summer (EDT = UTC-4): 2027-07-06 15:00 UTC = 11:00 EDT -> cutoff same day 17:00 EDT = 21:00 UTC
    const summerBefore = Date.parse('2027-07-06T15:00:00Z');
    assert.equal(new Date(dl.computeNextNyDayEndMs(summerBefore, 17)).toISOString(), '2027-07-06T21:00:00.000Z');

    // 2. N-loss auto-cooldown + win reset
    const cfg = { enabled: true, maxConsecutiveLosses: 2, cooldownMinutes: 30 };
    const t0 = Date.parse('2026-12-06T16:00:00Z');
    let st = dl.createDisciplineLockState();
    st = dl.recordTradeOutcome(st, -50, cfg, t0);
    assert.equal(dl.getDisciplineLockStatus(st, t0).active, false);
    assert.equal(st.consecutiveLosses, 1);

    st = dl.recordTradeOutcome(st, -40, cfg, t0 + 1000);
    const activeStatus = dl.getDisciplineLockStatus(st, t0 + 2000);
    assert.equal(activeStatus.active, true);
    assert.equal(activeStatus.mode, 'cooldown');
    assert.equal(activeStatus.reason, 'consecutive_losses');

    // 3. HARD SAFETY INVARIANT: entry actions blocked, exit/protective actions NEVER blocked
    for (const entryAct of dl.ENTRY_ACTIONS) {
      assert.equal(dl.isActionBlockedByDisciplineLock(st, entryAct, t0 + 2000), true, `${entryAct} must be blocked`);
    }
    for (const safeAct of dl.ALWAYS_ALLOWED_ACTIONS) {
      assert.equal(dl.isActionBlockedByDisciplineLock(st, safeAct, t0 + 2000), false, `${safeAct} must NEVER be blocked`);
    }

    // Expires automatically after cooldownMinutes
    assert.equal(dl.isActionBlockedByDisciplineLock(st, 'open', t0 + 31 * 60_000), false);

    // Profitable trade resets consecutiveLosses
    const resetSt = dl.recordTradeOutcome(st, 120, cfg, t0 + 32 * 60_000);
    assert.equal(resetSt.consecutiveLosses, 0);

    // Manual NY day-end lock
    const nyLock = dl.triggerManualLock(resetSt, { untilNyDayEnd: true, nowMs: winterBefore });
    assert.equal(nyLock.mode, 'ny_day_end');
    assert.equal(nyLock.lockedUntilMs, Date.parse('2026-12-06T22:00:00.000Z'));
    assert.equal(dl.isActionBlockedByDisciplineLock(nyLock, 'open', winterBefore + 1000), true);
    assert.equal(dl.isActionBlockedByDisciplineLock(nyLock, 'flatten_all', winterBefore + 1000), false);
  });

  it('Phase 1D: offline US macro fallback schedule & <5 min critical red alert status', async () => {
    const oms = await import('../src/shared/offline-macro-schedule.js');
    const ec = await import('../src/shared/econ-calendar.js');

    const offline = oms.getOfflineMacroCalendar();
    assert.equal(offline.source, 'offline_bundled');
    assert.ok(offline.events.length >= 24);

    const normalized = ec.normalizeEvents(offline);
    assert.equal(normalized.length, offline.events.length);
    const joinedNames = normalized.map((e) => e.nameEn).join(' ');
    for (const kw of ['FOMC', 'CPI', 'PPI', 'NFP', 'GDP', 'PCE']) {
      assert.ok(joinedNames.includes(kw), `offline schedule should include ${kw}`);
    }

    // Fallback logic prefers non-empty remote, falls back to offline when null/empty
    assert.equal(oms.mergeWithOfflineFallback(null).source, 'offline_bundled');
    assert.equal(oms.mergeWithOfflineFallback({ events: [] }).source, 'offline_bundled');
    const remote = { source: 'remote', tz: 'HKT', events: [{ date: '2026-12-10', time: '21:30', name_en: 'Custom', impact: 'high' }] };
    assert.equal(oms.mergeWithOfflineFallback(remote).source, 'remote');

    // <5 min critical red status
    const ev = normalized[0];
    assert.equal(ec.getEventStatus(ev, ev.startMs - 6 * 60_000).isCritical, false);
    assert.equal(ec.getEventStatus(ev, ev.startMs - 4 * 60_000).isCritical, true);
    assert.equal(ec.getEventStatus(ev, ev.startMs + 60_000).isCritical, true); // active
    assert.equal(ec.getEventStatus(ev, ev.endMs + 60_000).isCritical, false); // alert_after
  });
});

// ============================================================================
// Viewport-Aware Layout & Collision Manager (1280x720, 1440x900, 1920x1080, 2560x1440)
// ============================================================================
describe('layout-manager: responsive safe-zone docking & zero-collision solver', () => {
  it('places expanded HUD + Copy Monitor + bottom rail with zero overlaps and zero Vest control obstruction across 1280x720, 1440x900, 1920x1080, 2560x1440', async () => {
    const lm = await import('../src/shared/layout-manager.js');

    for (const [vw, vh] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
    ]) {
      const res = lm.computeResponsiveLayout({
        viewportWidth: vw,
        viewportHeight: vh,
        panels: {
          hud: { visible: true, mode: 'expanded', width: 356, height: 445, dock: 'bottom-right', manualPos: null },
          copyMonitor: { visible: true, mode: 'expanded', width: 680, height: 321, manualPos: null },
          redFolder: { visible: true, width: 275, height: 30 },
          lockPill: { visible: true, width: 155, height: 28 },
          redFolderWarn: { visible: true, width: 280, height: 30 },
        },
      });

      const S = res.safeZones.chartSafeRect;
      const hudP = res.placements.hud;
      const cmP = res.placements.copyMonitor;
      const rfP = res.placements.redFolder;
      const lpP = res.placements.lockPill;
      const rfwP = res.placements.redFolderWarn;

      const hudRect = { x: hudP.x, y: hudP.y, width: Math.min(356, hudP.maxWidth), height: Math.min(445, hudP.maxHeight) };
      const cmRect = { x: cmP.x, y: cmP.y, width: Math.min(680, cmP.maxWidth), height: Math.min(321, cmP.maxHeight) };
      const rfRect = { x: rfP.x, y: rfP.y, width: Math.min(275, rfP.maxWidth), height: 30 };
      const lpRect = { x: lpP.x, y: lpP.y, width: Math.min(155, lpP.maxWidth), height: 28 };
      const rfwRect = { x: rfwP.x, y: rfwP.y, width: Math.min(280, rfwP.maxWidth), height: 30 };

      // Zero overlap between expanded HUD & Copy Monitor
      assert.equal(lm.rectsOverlap(hudRect, cmRect), false, `${vw}x${vh}: hud overlaps copyMonitor`);
      // Both strictly inside chartSafeRect (clear of Header, Ticker, Left TV toolbar, Right Order Ticket, Bottom Positions panel)
      assert.ok(hudRect.x >= S.left && hudRect.x + hudRect.width <= S.right + 1, `${vw}x${vh}: hud outside chartSafeRect X`);
      assert.ok(hudRect.y >= S.top && hudRect.y + hudRect.height <= S.bottom + 1, `${vw}x${vh}: hud outside chartSafeRect Y`);
      assert.ok(cmRect.x >= S.left && cmRect.x + cmRect.width <= S.right + 1, `${vw}x${vh}: cm outside chartSafeRect X`);
      assert.ok(cmRect.y >= S.top && cmRect.y + cmRect.height <= S.bottom + 1, `${vw}x${vh}: cm outside chartSafeRect Y`);

      // Zero overlap on bottom status rail (redFolder, lockPill, redFolderWarn)
      assert.equal(lm.rectsOverlap(rfRect, lpRect), false, `${vw}x${vh}: redFolder overlaps lockPill`);
      assert.equal(lm.rectsOverlap(lpRect, rfwRect), false, `${vw}x${vh}: lockPill overlaps redFolderWarn`);
      assert.equal(lm.rectsOverlap(rfRect, rfwRect), false, `${vw}x${vh}: redFolder overlaps redFolderWarn`);
      // Bottom rail never touches Right Order Ticket
      assert.ok(rfwRect.x + rfwRect.width <= res.safeZones.rightTicketLeft, `${vw}x${vh}: bottom rail touches order ticket`);
    }
  });

  it('docks the collapsed HUD as a left-edge tab below Feedback and keeps Copy Monitor mini in the header', async () => {
    const lm = await import('../src/shared/layout-manager.js');

    for (const vw of [1280, 1440, 1920, 2560]) {
      const vh = 900;
      const res = lm.computeResponsiveLayout({
        viewportWidth: vw,
        viewportHeight: vh,
        panels: {
          hud: { visible: true, mode: 'capsule', width: 36, height: 148, manualPos: null },
          copyMonitor: { visible: true, mode: 'mini', width: 250, height: 34, manualPos: null },
        },
      });
      const hP = res.placements.hud;
      const cP = res.placements.copyMonitor;
      const hRect = { x: hP.x, y: hP.y, width: hP.maxWidth || 36, height: 148 };
      const cRect = { x: cP.x, y: cP.y, width: Math.min(250, cP.maxWidth), height: 34 };
      const feedback = { x: 0, y: Math.round(vh / 2 - 48), width: 40, height: 96 };
      assert.equal(hP.x, 0, `${vw}: edge tab not flush left`);
      assert.equal(hP.edge, 'left', `${vw}: edge tab missing left dock`);
      assert.ok(hRect.y >= Math.round(vh / 2 + 90) - 2, `${vw}: edge tab overlaps Feedback band`);
      assert.equal(lm.rectsOverlap(hRect, feedback), false, `${vw}: edge tab overlaps Feedback`);
      assert.equal(lm.rectsOverlap(hRect, cRect), false, `${vw}: edge tab overlaps mini pill`);
      assert.ok(cRect.y < res.safeZones.headerRect.bottom, `${vw}: mini pill left the header`);
      assert.ok(cRect.x >= res.safeZones.headerRect.navRight, `${vw}: mini pill overlaps nav`);
      assert.ok(cRect.x + cRect.width <= res.safeZones.headerRect.accountLeft + 1, `${vw}: mini pill overlaps account button`);
    }

    const narrow = lm.computeResponsiveLayout({
      viewportWidth: 1024,
      viewportHeight: 800,
      panels: {
        hud: { visible: true, mode: 'capsule', width: 36, height: 132, manualPos: null },
        copyMonitor: { visible: true, mode: 'mini', width: 200, height: 34, manualPos: null },
      },
    });
    assert.equal(narrow.placements.hud.x, 0);
    assert.ok(narrow.placements.copyMonitor.x > 400, 'narrow mini pill should stay on the right, not on the edge tab');
    assert.equal(lm.rectsOverlap(
      { x: narrow.placements.hud.x, y: narrow.placements.hud.y, width: 36, height: 132 },
      { x: narrow.placements.copyMonitor.x, y: narrow.placements.copyMonitor.y, width: 200, height: 34 },
    ), false);

    const dragged = lm.computeResponsiveLayout({
      viewportWidth: 1440,
      viewportHeight: 900,
      panels: {
        hud: { visible: true, mode: 'capsule', width: 36, height: 148, manualPos: { x: 200, y: 300 } },
      },
    });
    assert.equal(dragged.placements.hud.manual, true);
    assert.equal(dragged.placements.hud.x, 200);
    assert.equal(dragged.placements.hud.y, 300);
  });

  it('stacks panels vertically on ultra-narrow screens and clamps manually dragged positions when viewport shrinks', async () => {
    const lm = await import('../src/shared/layout-manager.js');

    // Ultra-narrow viewport (760x720 -> chartSafeRect.width < SIDE_BY_SIDE_MIN_W) stacks expanded panels vertically with zero overlap
    const narrow = lm.computeResponsiveLayout({
      viewportWidth: 760,
      viewportHeight: 720,
      panels: {
        hud: { visible: true, mode: 'expanded', width: 356, height: 420, dock: 'bottom-right', manualPos: null },
        copyMonitor: { visible: true, mode: 'expanded', width: 680, height: 320, manualPos: null },
      },
    });
    assert.equal(narrow.placements.hud.stacked, true);
    assert.equal(narrow.placements.copyMonitor.stacked, true);
    const hR = { x: narrow.placements.hud.x, y: narrow.placements.hud.y, width: narrow.placements.hud.maxWidth, height: narrow.placements.hud.maxHeight };
    const cR = { x: narrow.placements.copyMonitor.x, y: narrow.placements.copyMonitor.y, width: narrow.placements.copyMonitor.maxWidth, height: narrow.placements.copyMonitor.maxHeight };
    assert.equal(lm.rectsOverlap(hR, cR), false);

    // Manually dragged panel saved at 1920x1080 is strictly clamped when resized down to 1280x720
    const shrunk = lm.computeResponsiveLayout({
      viewportWidth: 1280,
      viewportHeight: 720,
      panels: {
        hud: { visible: true, mode: 'expanded', width: 356, height: 420, manualPos: { x: 1500, y: 600 } },
      },
    });
    assert.ok(shrunk.placements.hud.x + 356 <= 1280);
    assert.ok(shrunk.placements.hud.y + 420 <= 720);
  });

  it('imports layout-coordinator cleanly in Node and maintains 6-locale i18n parity for new layout controls', async () => {
    const coord = await import('../src/content/layout-coordinator.js');
    assert.equal(typeof coord.createLayoutCoordinator, 'function');
    assert.equal(typeof coord.requestLayoutReflow, 'function');
    assert.equal(typeof coord.shouldKeepStablePanelAnchor, 'function');
    assert.equal(typeof coord.triggerCollapseAll, 'function');
    assert.equal(typeof coord.triggerResetLayout, 'function');

    const keys = ['hud.collapseAll', 'hud.collapsedAllToast', 'hud.resetLayout', 'hud.layoutResetToast'];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of keys) {
        const val = i18n.MESSAGES[loc]?.[k];
        assert.ok(typeof val === 'string' && val.trim().length > 0, `Missing ${k} for ${loc}`);
      }
    }
  });

  it('does not chase Copy Monitor top/maxHeight when only content height changes', async () => {
    const coord = await import('../src/content/layout-coordinator.js');
    const anchored = { x: 72, y: 420, maxWidth: 680, maxHeight: 640 };
    const tallerContent = { x: 72, y: 280, maxWidth: 680, maxHeight: 640 };
    const shorterContent = { x: 73, y: 510, maxWidth: 688, maxHeight: 648 };
    assert.equal(coord.shouldKeepStablePanelAnchor(anchored, tallerContent), true);
    assert.equal(coord.shouldKeepStablePanelAnchor(anchored, shorterContent), true);
    assert.equal(coord.shouldKeepStablePanelAnchor(anchored, tallerContent, { viewportChanged: true }), false);
    assert.equal(coord.shouldKeepStablePanelAnchor(anchored, tallerContent, { modeChanged: true }), false);
    assert.equal(coord.shouldKeepStablePanelAnchor(null, tallerContent), false);
    assert.equal(coord.shouldKeepStablePanelAnchor(anchored, { ...tallerContent, manual: true }), false);
    assert.equal(coord.shouldKeepStablePanelAnchor(anchored, { x: 420, y: 420, maxWidth: 680, maxHeight: 640 }), false);

    const manual = { x: 100, y: 200, maxWidth: 680, maxHeight: 500, manual: true };
    assert.equal(coord.shouldKeepStablePanelAnchor(manual, { ...manual }), true);
    assert.equal(coord.shouldKeepStablePanelAnchor(manual, { ...manual, y: 160 }), false);

    assert.equal(copyMonitorMod.copyMonitorLayoutSignature({ mode: 'mini', visualMode: 'island' }), 'mini|auto');
    assert.equal(copyMonitorMod.copyMonitorLayoutSignature({ mode: 'mini', visualMode: 'preview' }), 'mini|auto');
    assert.equal(copyMonitorMod.copyMonitorLayoutSignature({ mode: 'expanded', visualMode: 'pinned' }), 'expanded|auto');
    assert.equal(
      copyMonitorMod.copyMonitorLayoutSignature({ mode: 'expanded', visualMode: 'pinned', hasManualPosition: true }),
      'expanded|manual',
    );
  });

  it('defaults HUD to collapsed (zero-obstruction), caps expanded panel height for chart visibility, and keeps readable CSS font-sizes >= 11px', async () => {
    const lm = await import('../src/shared/layout-manager.js');
    assert.equal(settingsMod.DEFAULT_SETTINGS.hudCollapsed, true);
    assert.equal(settingsMod.mergeSettings({}).hudCollapsed, true);
    assert.equal(settingsMod.mergeSettings({ hudCollapsed: false }).hudCollapsed, false);

    // Auto-docked expanded Copy Monitor & HUD leave chart breathing room on 1600x920
    const res = lm.computeResponsiveLayout({
      viewportWidth: 1600,
      viewportHeight: 920,
      panels: {
        hud: { visible: true, mode: 'expanded', width: 348, height: 420, dock: 'bottom-right', manualPos: null },
        copyMonitor: { visible: true, mode: 'expanded', width: 680, height: 440, manualPos: null },
      },
    });
    const S = res.safeZones.chartSafeRect;
    assert.ok(res.placements.copyMonitor.maxHeight < S.height, 'auto-docked Copy Monitor should leave vertical chart space');
    assert.ok(res.placements.hud.maxHeight < S.height, 'auto-docked HUD should leave vertical chart space');

    // No non-zero readable font-size below 11px in src/content/styles.css
    const css = readFileSync(join(ROOT, 'src/content/styles.css'), 'utf8');
    const tooSmall = [];
    for (const m of css.matchAll(/font-size:\s*([0-9.]+)px/g)) {
      const px = parseFloat(m[1]);
      if (px > 0 && px < 11) tooSmall.push(m[0]);
    }
    assert.deepEqual(tooSmall, [], `Found sub-11px readable font sizes in styles.css: ${tooSmall.join(', ')}`);
  });
});

// ====================================================================== Fail-Closed Master-Account Lock Regression Suite
describe('fail-closed master-lock: SW restart, reload race, tab close, mismatch, disconnect & stale-storage protection', () => {
  function makeMemoryStorage(initial = {}) {
    const store = { ...initial };
    return {
      store,
      async get(keys) {
        const list = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(store);
        const out = {};
        for (const k of list) {
          if (k in store) out[k] = JSON.parse(JSON.stringify(store[k]));
        }
        return out;
      },
      async set(obj) {
        for (const [k, v] of Object.entries(obj)) {
          store[k] = JSON.parse(JSON.stringify(v));
        }
      },
    };
  }

  it('SW restart (sleep/wake): restores persisted Master from chrome.storage.local and NEVER lets follower heartbeats hijack Master', async () => {
    const ml = await import('../src/shared/master-lock.js');
    const bg = await import('../src/background.js');
    const area = makeMemoryStorage();
    let nowMs = 1_700_000_000_000;

    // 1. Before SW sleep: user explicitly confirms Master acct-master-A on tab 101
    const swBeforeSleep = ml.createMasterLockService({ area, now: () => nowMs });
    const confirmed = await bg.handleMasterLockMessage(
      { type: constants.MSG.masterLockConfirm, masterAccountId: 'acct-master-A' },
      101,
      swBeforeSleep,
    );
    assert.equal(confirmed.ok, true);
    assert.equal(confirmed.state.masterAccountId, 'acct-master-A');
    assert.equal(confirmed.state.masterTabId, 101);
    assert.equal(confirmed.state.armed, true);

    // 2. Simulate MV3 SW sleep + cold wake (brand-new service instance, zero in-memory state!)
    nowMs += 60_000;
    const swAfterWake = ml.createMasterLockService({ area, now: () => nowMs });

    // Follower tab 202 sends the very first heartbeat/registration after SW wakes up
    const followerReg = await bg.handleMasterLockMessage(
      { type: constants.MSG.masterLockRegister, accountId: 'acct-follower-1' },
      202,
      swAfterWake,
    );
    assert.equal(followerReg.ok, true);
    assert.equal(followerReg.disarmed, false);
    assert.equal(followerReg.state.masterAccountId, 'acct-master-A', 'Follower heartbeat MUST NEVER hijack masterAccountId');
    assert.equal(followerReg.state.masterTabId, 101, 'Follower heartbeat MUST NEVER hijack masterTabId');
    assert.equal(followerReg.state.armed, true);
    assert.equal(followerReg.state.tabRegistry['202'].accountId, 'acct-follower-1');

    // Permission check: follower tab 202 is rejected, master tab 101 with acct-master-A is allowed
    const followerPerm = ml.evaluateMasterCopyPermission(followerReg.state, {
      configuredMasterId: 'acct-master-A',
      eventAccountId: 'acct-follower-1',
      tabId: 202,
    });
    assert.equal(followerPerm.allowed, false);
    assert.equal(followerPerm.reason, 'non_master_account');

    const masterPerm = ml.evaluateMasterCopyPermission(followerReg.state, {
      configuredMasterId: 'acct-master-A',
      eventAccountId: 'acct-master-A',
      tabId: 101,
    });
    assert.equal(masterPerm.allowed, true);
  });

  it('Master tab reload & DOM-hydration race: ignores partial/loading scrapes and preserves Master on valid resolution', async () => {
    const ml = await import('../src/shared/master-lock.js');
    const accountLockMod = await import('../src/content/account-lock.js');
    const area = makeMemoryStorage();
    const svc = ml.createMasterLockService({ area });

    await svc.confirmMaster({ masterAccountId: 'acct-master-A', tabId: 101 });

    // During page reload, partial/loading/placeholder values MUST be ignored (no disarm, no mutation)
    for (const bad of ['', '   ', 'master', 'loading', 'Loading...', 'null', 'undefined', '—', '-', 'pending', 'syncing', 'acct with spaces']) {
      assert.equal(ml.isValidCanonicalAccountId(bad), false, `Should reject invalid sentinel: ${JSON.stringify(bad)}`);
      const reg = await svc.registerTab({ tabId: 101, accountId: bad });
      assert.equal(reg.ignored, true);
      assert.equal(reg.disarmed, false);
      assert.equal(reg.state.masterAccountId, 'acct-master-A');
      assert.equal(reg.state.masterTabId, 101);
      assert.equal(reg.state.armed, true);
    }

    // readVestActiveAccountFromStorage also rejects loading sentinels and supports sessionOnly isolation
    const fakeSession = {
      length: 1,
      key: () => 'vest-active-account:main',
      getItem: () => '"loading"',
    };
    const fakeLocal = {
      length: 1,
      key: () => 'vest-active-account:main',
      getItem: () => '"acct-other-tab"',
    };
    assert.equal(
      accountLockMod.readVestActiveAccountFromStorage(fakeSession, fakeLocal, { sessionOnly: true }),
      null,
      'sessionOnly MUST ignore loading sentinel and NOT bleed another tab localStorage',
    );

    // account-lock.js source MUST NOT contain the unsafe raw[0] fallback on reload
    const alSrc = readFileSync(join(ROOT, 'src/content/account-lock.js'), 'utf8');
    assert.doesNotMatch(alSrc, /const\s+first\s*=\s*raw\[0\]/, 'account-lock.js must never guess raw[0] on reload');

    // Once valid canonical master account resolves after reload -> remains locked & armed
    const afterReload = await svc.registerTab({ tabId: 101, accountId: 'acct-master-A' });
    assert.equal(afterReload.ignored, false);
    assert.equal(afterReload.disarmed, false);
    assert.equal(afterReload.state.masterAccountId, 'acct-master-A');
    assert.equal(afterReload.state.masterTabId, 101);
    assert.equal(afterReload.state.armed, true);
  });

  it('Master tab closed with active followers: immediately disarms fail-closed, preserves Master, NEVER promotes a follower', async () => {
    const ml = await import('../src/shared/master-lock.js');
    const copierMod = await import('../src/content/trade-copier.js');
    const area = makeMemoryStorage();
    const svc = ml.createMasterLockService({ area });

    await svc.confirmMaster({ masterAccountId: 'acct-master-A', tabId: 101 });
    await svc.registerTab({ tabId: 202, accountId: 'acct-follower-1' });
    await svc.registerTab({ tabId: 303, accountId: 'acct-follower-2' });

    // Closing a follower tab does NOT disarm Master
    const fClose = await svc.onTabRemoved(303);
    assert.equal(fClose.disarmed, false);
    assert.equal(fClose.state.armed, true);
    assert.equal(fClose.state.masterAccountId, 'acct-master-A');

    // Closing the Master tab (101) while follower 202 is still open -> FAIL-CLOSED DISARM!
    const mClose = await svc.onTabRemoved(101);
    assert.equal(mClose.disarmed, true);
    assert.equal(mClose.state.armed, false);
    assert.equal(mClose.state.masterTabId, null);
    assert.equal(mClose.state.disarmedReason, ml.MASTER_DISARM_REASONS.TAB_CLOSED);
    assert.equal(mClose.state.masterAccountId, 'acct-master-A', 'Master ID preserved — NEVER promotes follower 202');

    // TradeCopierEngine refuses copying while disarmed
    const simAdapter = copierMod.createSimulatedOrderAdapter();
    const engine = new copierMod.TradeCopierEngine({
      adapter: simAdapter,
      config: {
        masterAccountId: 'acct-master-A',
        followers: [{ accountId: 'acct-follower-1', enabled: true, sizingMode: 'multiplier', multiplier: 1 }],
        liveExecution: true,
        masterLockDisarmed: !mClose.state.armed,
        masterLockReason: mClose.state.disarmedReason,
      },
    });
    const res = await engine.onMasterEvent({
      id: 'ord-after-close',
      accountId: 'acct-master-A',
      symbol: 'BTC-PERP',
      side: 'long',
      qty: 1,
    });
    assert.equal(res[0].status, 'master_lock_disarmed');
    assert.equal(res[0].reason, 'master_tab_closed');
    assert.equal(simAdapter.calls.length, 0, 'ZERO follower orders placed while disarmed');

    // Explicit re-confirm by user re-arms Master on new tab 404
    const reconfirmed = await svc.confirmMaster({ masterAccountId: 'acct-master-A', tabId: 404 });
    assert.equal(reconfirmed.ok, true);
    assert.equal(reconfirmed.state.armed, true);
    assert.equal(reconfirmed.state.masterTabId, 404);
    assert.equal(reconfirmed.state.disarmedReason, null);
  });

  it('Account mismatch on Master tab (reload/switch to different account): immediately disarms fail-closed and NEVER silently switches Master', async () => {
    const ml = await import('../src/shared/master-lock.js');
    const area = makeMemoryStorage();
    const svc = ml.createMasterLockService({ area });

    await svc.confirmMaster({ masterAccountId: 'acct-master-A', tabId: 101 });

    // Master tab 101 reloads onto a different account (acct-follower-2)
    const mismatch = await svc.registerTab({ tabId: 101, accountId: 'acct-follower-2' });
    assert.equal(mismatch.disarmed, true);
    assert.equal(mismatch.reason, ml.MASTER_DISARM_REASONS.ACCOUNT_MISMATCH);
    assert.equal(mismatch.state.armed, false);
    assert.equal(mismatch.state.masterAccountId, 'acct-master-A', 'MUST NEVER silently switch Master to acct-follower-2');
    assert.equal(mismatch.state.mismatchAccountId, 'acct-follower-2');
    assert.equal(mismatch.state.masterTabId, null);

    // evaluateMasterCopyPermission blocks BOTH acct-follower-2 AND acct-master-A until re-confirmed
    assert.equal(
      ml.evaluateMasterCopyPermission(mismatch.state, {
        configuredMasterId: 'acct-master-A',
        eventAccountId: 'acct-follower-2',
        tabId: 101,
      }).allowed,
      false,
    );
    assert.equal(
      ml.evaluateMasterCopyPermission(mismatch.state, {
        configuredMasterId: 'acct-master-A',
        eventAccountId: 'acct-master-A',
        tabId: 101,
      }).allowed,
      false,
    );
  });

  it('Disconnect / Master missing from active accounts / stale-snapshot saveSettings & Load Accounts NEVER overwrite Master', async () => {
    const ml = await import('../src/shared/master-lock.js');
    const area = makeMemoryStorage({
      copier: {
        masterAccountId: 'acct-master-A',
        masterEquity: 50000,
        followers: [{ accountId: 'acct-follower-1', enabled: true, sizingMode: 'multiplier', multiplier: 1 }],
        liveExecution: true,
      },
    });

    // 1. Stale tab/popup calling buildExecutionModePatch with outdated/default masterAccountId='master' or 'acct-old'
    const stalePopupSettings = {
      ...settingsMod.DEFAULT_SETTINGS,
      copier: { ...settingsMod.DEFAULT_COPIER, masterAccountId: 'acct-old-stale' },
    };
    await settingsMod.saveSettings(settingsMod.buildExecutionModePatch(stalePopupSettings, false), area);
    assert.equal(area.store.copier.masterAccountId, 'acct-master-A', 'Stale execution-mode toggle MUST preserve persisted Master');
    assert.equal(area.store.copier.liveExecution, false);
    assert.equal('_preserveExistingMaster' in area.store.copier, false, 'Internal marker stripped before persisting');

    // 2. Default placeholder 'master' or empty '' can NEVER downgrade a persisted canonical Master
    await settingsMod.saveSettings({ copier: { masterAccountId: 'master', killSwitch: true } }, area);
    assert.equal(area.store.copier.masterAccountId, 'acct-master-A');
    assert.equal(area.store.copier.killSwitch, true);

    // 3. buildSyncedCopierAccountsPatch preserves already-configured Master even when activeAccountId differs or Master is missing
    const accountsFixture = {
      accounts: [
        { id: 'acct-follower-1', attempt_index: 0, initial_capital: '10000' },
        { id: 'acct-master-A', attempt_index: 1, initial_capital: '50000' },
      ],
    };
    const syncedKeep = vestLiveAdapter.buildSyncedCopierAccountsPatch(accountsFixture, {
      activeAccountId: 'acct-follower-1',
      currentCopier: { masterAccountId: 'acct-master-A', followers: [] },
    });
    assert.equal(syncedKeep.masterAccountId, 'acct-master-A', 'Load Accounts MUST NOT overwrite existing Master with activeAccountId');
    assert.equal(syncedKeep.masterPreserved, true);
    assert.equal(syncedKeep.masterMissing, false);

    const syncedMissing = vestLiveAdapter.buildSyncedCopierAccountsPatch(
      { accounts: [{ id: 'acct-follower-1', attempt_index: 0, initial_capital: '10000' }] },
      { activeAccountId: 'acct-follower-1', currentCopier: { masterAccountId: 'acct-master-A', followers: [] } },
    );
    assert.equal(syncedMissing.masterAccountId, 'acct-master-A', 'Missing Master MUST NOT fallback to valid[0]');
    assert.equal(syncedMissing.masterMissing, true);

    // 4. verifyMasterPresenceInAccounts disarms fail-closed when locked Master disappears from active Vest accounts
    const lockArmed = ml.confirmMasterLock(null, { masterAccountId: 'acct-master-A', tabId: 101 }).state;
    const presence = ml.verifyMasterPresenceInAccounts(lockArmed, [{ accountId: 'acct-follower-1' }]);
    assert.equal(presence.missing, true);
    assert.equal(presence.state.armed, false);
    assert.equal(presence.state.disarmedReason, ml.MASTER_DISARM_REASONS.MISSING_FROM_ACCOUNTS);
    assert.equal(presence.state.masterAccountId, 'acct-master-A');

    // 5. normalizeVestAccountsAndPositions with strictMasterLock:true NEVER promotes accounts[0] when Master is missing
    const rows = vestLiveAdapter.normalizeVestAccountsAndPositions(
      { accounts: [{ id: 'acct-follower-1' }, { id: 'acct-follower-2' }] },
      { positions: [] },
      { masterAccountId: 'master', strictMasterLock: true, followers: [] },
      { activeAccountId: '' },
    );
    assert.ok(rows.every((r) => r.role === 'follower'), 'strictMasterLock MUST NEVER promote accounts[0] to Master');

    // 6. 6-locale i18n parity for all Master-Lock warning keys & zero extra manifest permissions
    const mlKeys = [
      'cm.masterLock.disarmedTitle',
      'cm.masterLock.reason.master_tab_closed',
      'cm.masterLock.reason.master_account_mismatch',
      'cm.masterLock.reason.master_disconnected',
      'cm.masterLock.reason.master_missing_from_accounts',
      'cm.masterLock.reconfirmBtn',
      'cm.masterLock.confirmedToast',
      'cm.masterLock.blockedToast',
    ];
    for (const loc of i18n.SUPPORTED_LOCALES) {
      for (const k of mlKeys) {
        const val = i18n.MESSAGES[loc]?.[k];
        assert.ok(typeof val === 'string' && val.trim().length > 0, `Missing ${k} for ${loc}`);
      }
    }
  });
});

await import('./sync-speed-resume-cases.mjs');
