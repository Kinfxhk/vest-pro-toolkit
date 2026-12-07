// Curated One-Click Watchlist Presets for verified Vest TRADING symbols.
// Pure module: zero DOM / chrome.* dependencies — fully unit-testable in Node.
import { URLS } from './constants.js';
import { SYMBOL_ALIASES } from './data-sources.js';

/** Friendly futures / commodity metadata and preferred Vest trade route slugs. */
export const SYMBOL_META = Object.freeze({
  'NDX-USD-PERP': Object.freeze({ shortAlias: 'NQ', tradeRoute: 'NQ-PERP', category: 'futures_core' }),
  'SPX-USD-PERP': Object.freeze({ shortAlias: 'ES', tradeRoute: 'ES-PERP', category: 'futures_core' }),
  'RTY-USD-PERP': Object.freeze({ shortAlias: 'RTY', tradeRoute: 'RTY-PERP', category: 'futures_core' }),
  'GC-PERP': Object.freeze({ shortAlias: 'Gold', tradeRoute: 'GC-PERP', category: 'metals_energy' }),
  'SI-PERP': Object.freeze({ shortAlias: 'Silver', tradeRoute: 'SI-PERP', category: 'metals_energy' }),
  'PL-PERP': Object.freeze({ shortAlias: 'Platinum', tradeRoute: 'PL-PERP', category: 'metals_energy' }),
  'HG-PERP': Object.freeze({ shortAlias: 'Copper', tradeRoute: 'HG-PERP', category: 'metals_energy' }),
  'CL-PERP': Object.freeze({ shortAlias: 'WTI Crude', tradeRoute: 'CL-PERP', category: 'metals_energy' }),
  'BZ-PERP': Object.freeze({ shortAlias: 'Brent', tradeRoute: 'BZ-PERP', category: 'metals_energy' }),
  'NG-PERP': Object.freeze({ shortAlias: 'NatGas', tradeRoute: 'NG-PERP', category: 'metals_energy' }),
  'EUR-USD-PERP': Object.freeze({ shortAlias: 'EURUSD', tradeRoute: 'EUR-USD-PERP', category: 'forex_majors' }),
  'GBP-USD-PERP': Object.freeze({ shortAlias: 'GBPUSD', tradeRoute: 'GBP-USD-PERP', category: 'forex_majors' }),
  'JPY-USD-PERP': Object.freeze({ shortAlias: 'JPYUSD', tradeRoute: 'JPY-USD-PERP', category: 'forex_majors' }),
  'AUD-USD-PERP': Object.freeze({ shortAlias: 'AUDUSD', tradeRoute: 'AUD-USD-PERP', category: 'forex_majors' }),
  'CAD-USD-PERP': Object.freeze({ shortAlias: 'CADUSD', tradeRoute: 'CAD-USD-PERP', category: 'forex_majors' }),
  'CHF-USD-PERP': Object.freeze({ shortAlias: 'CHFUSD', tradeRoute: 'CHF-USD-PERP', category: 'forex_majors' }),
  'NZD-USD-PERP': Object.freeze({ shortAlias: 'NZDUSD', tradeRoute: 'NZD-USD-PERP', category: 'forex_majors' }),
  'BTC-PERP': Object.freeze({ shortAlias: 'BTC', tradeRoute: 'BTC-PERP', category: 'crypto' }),
  'ETH-PERP': Object.freeze({ shortAlias: 'ETH', tradeRoute: 'ETH-PERP', category: 'crypto' }),
  'SOL-PERP': Object.freeze({ shortAlias: 'SOL', tradeRoute: 'SOL-PERP', category: 'crypto' }),
  'HYPE-PERP': Object.freeze({ shortAlias: 'HYPE', tradeRoute: 'HYPE-PERP', category: 'crypto' }),
  'NVDA-USD-PERP': Object.freeze({ shortAlias: 'NVDA', tradeRoute: 'NVDA-USD-PERP', category: 'us_tech' }),
  'TSLA-USD-PERP': Object.freeze({ shortAlias: 'TSLA', tradeRoute: 'TSLA-USD-PERP', category: 'us_tech' }),
  'AAPL-USD-PERP': Object.freeze({ shortAlias: 'AAPL', tradeRoute: 'AAPL-USD-PERP', category: 'us_tech' }),
  'MSFT-USD-PERP': Object.freeze({ shortAlias: 'MSFT', tradeRoute: 'MSFT-USD-PERP', category: 'us_tech' }),
  'META-USD-PERP': Object.freeze({ shortAlias: 'META', tradeRoute: 'META-USD-PERP', category: 'us_tech' }),
  'AMZN-USD-PERP': Object.freeze({ shortAlias: 'AMZN', tradeRoute: 'AMZN-USD-PERP', category: 'us_tech' }),
  'GOOGL-USD-PERP': Object.freeze({ shortAlias: 'GOOGL', tradeRoute: 'GOOGL-USD-PERP', category: 'us_tech' }),
  'TSM-USD-PERP': Object.freeze({ shortAlias: 'TSM', tradeRoute: 'TSM-USD-PERP', category: 'us_tech' }),
  'AMD-USD-PERP': Object.freeze({ shortAlias: 'AMD', tradeRoute: 'AMD-USD-PERP', category: 'us_tech' }),
  'PLTR-USD-PERP': Object.freeze({ shortAlias: 'PLTR', tradeRoute: 'PLTR-USD-PERP', category: 'us_tech' }),
});

/** 5 curated preset packs using verified Vest TRADING symbols. */
export const WATCHLIST_PRESETS = Object.freeze([
  Object.freeze({
    id: 'futures_core',
    labelKey: 'wl.pack.futures_core',
    symbols: Object.freeze(['NDX-USD-PERP', 'SPX-USD-PERP', 'RTY-USD-PERP', 'GC-PERP', 'SI-PERP', 'CL-PERP', 'NG-PERP']),
    noteKey: null,
  }),
  Object.freeze({
    id: 'metals_energy',
    labelKey: 'wl.pack.metals_energy',
    symbols: Object.freeze(['GC-PERP', 'SI-PERP', 'PL-PERP', 'HG-PERP', 'CL-PERP', 'BZ-PERP', 'NG-PERP']),
    noteKey: null,
  }),
  Object.freeze({
    id: 'forex_majors',
    labelKey: 'wl.pack.forex_majors',
    symbols: Object.freeze(['EUR-USD-PERP', 'GBP-USD-PERP', 'JPY-USD-PERP', 'AUD-USD-PERP', 'CAD-USD-PERP', 'CHF-USD-PERP', 'NZD-USD-PERP']),
    noteKey: null,
  }),
  Object.freeze({
    id: 'crypto',
    labelKey: 'wl.pack.crypto',
    symbols: Object.freeze(['BTC-PERP', 'ETH-PERP', 'SOL-PERP', 'HYPE-PERP']),
    noteKey: 'wl.note.xrpPrimaryOnly',
  }),
  Object.freeze({
    id: 'us_tech',
    labelKey: 'wl.pack.us_tech',
    symbols: Object.freeze([
      'NVDA-USD-PERP',
      'TSLA-USD-PERP',
      'AAPL-USD-PERP',
      'MSFT-USD-PERP',
      'META-USD-PERP',
      'AMZN-USD-PERP',
      'GOOGL-USD-PERP',
      'TSM-USD-PERP',
      'AMD-USD-PERP',
      'PLTR-USD-PERP',
    ]),
    noteKey: null,
  }),
]);

export const WATCHLIST_PRESET_MAP = Object.freeze(Object.fromEntries(WATCHLIST_PRESETS.map((p) => [p.id, p])));

const ALIAS_TO_CANONICAL = Object.freeze({
  'NQ-PERP': 'NDX-USD-PERP',
  NQ: 'NDX-USD-PERP',
  // Vest web UI + document.title use index-style slugs, not the exchangeInfo symbol.
  'NAS100-PERP': 'NDX-USD-PERP',
  NAS100: 'NDX-USD-PERP',
  'ES-PERP': 'SPX-USD-PERP',
  ES: 'SPX-USD-PERP',
  'US500-PERP': 'SPX-USD-PERP',
  US500: 'SPX-USD-PERP',
  'RTY-PERP': 'RTY-USD-PERP',
  RTY: 'RTY-USD-PERP',
  'US2000-PERP': 'RTY-USD-PERP',
  US2000: 'RTY-USD-PERP',
  'GOLD-PERP': 'GC-PERP',
  GOLD: 'GC-PERP',
  'SILVER-PERP': 'SI-PERP',
  SILVER: 'SI-PERP',
});

/** Normalize a symbol or futures alias to its canonical exchangeInfo symbol. */
export function normalizeWatchlistSymbol(symbol) {
  if (typeof symbol !== 'string') return '';
  const upper = symbol.trim().toUpperCase();
  if (!upper) return '';
  return ALIAS_TO_CANONICAL[upper] || upper;
}

/** Return the trade route symbol used in https://next.vestmarkets.com/trade/<slug>. */
export function getTradeRouteSymbol(symbol) {
  const canon = normalizeWatchlistSymbol(symbol);
  if (!canon) return '';
  const meta = SYMBOL_META[canon];
  return meta?.tradeRoute || canon;
}

/** Build the direct Vest trade page URL for a symbol. */
export function buildTradeUrl(symbol) {
  const slug = getTradeRouteSymbol(symbol);
  if (!slug) return URLS.vestApp;
  return `${URLS.vestTradeBase}${encodeURIComponent(slug)}`;
}

/** Format a trader-friendly label like "NQ · NDX-USD-PERP" or "Gold · GC-PERP". */
export function formatWatchlistLabel(symbol) {
  const canon = normalizeWatchlistSymbol(symbol);
  if (!canon) return '';
  const meta = SYMBOL_META[canon];
  if (meta?.shortAlias && meta.shortAlias !== canon) {
    return `${meta.shortAlias} · ${canon}`;
  }
  return canon;
}

/** Deduplicated merge preserving order (normalizes aliases to canonical symbols). */
export function mergeWatchlistSymbols(currentList, incomingList, maxLen = 60) {
  const out = [];
  const seen = new Set();
  for (const list of [currentList, incomingList]) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const sym = normalizeWatchlistSymbol(raw);
      if (!sym || seen.has(sym)) continue;
      seen.add(sym);
      out.push(sym);
      if (out.length >= maxLen) return out;
    }
  }
  return out;
}

/** Load (replace) or merge a curated preset pack into the user's watchlist. */
export function applyPresetPack(currentList, presetId, { mode = 'merge' } = {}) {
  const pack = WATCHLIST_PRESET_MAP[presetId];
  if (!pack) return mergeWatchlistSymbols(currentList, []);
  if (mode === 'replace') return [...pack.symbols];
  return mergeWatchlistSymbols(currentList, pack.symbols);
}

/** Remove a symbol (matching canonical form or alias) from a watchlist. */
export function removeWatchlistSymbol(currentList, targetSymbol) {
  const target = normalizeWatchlistSymbol(targetSymbol);
  const alt = SYMBOL_ALIASES[target] ? normalizeWatchlistSymbol(SYMBOL_ALIASES[target]) : '';
  if (!Array.isArray(currentList)) return [];
  return currentList
    .map(normalizeWatchlistSymbol)
    .filter((s) => s && s !== target && s !== alt);
}

/** Filter watchlist symbols by symbol, alias, trade route, or friendly label. */
export function filterWatchlistSymbols(list, query) {
  const items = Array.isArray(list) ? list : [];
  const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!q) return [...items];
  return items.filter((sym) => {
    const canon = normalizeWatchlistSymbol(sym);
    const meta = SYMBOL_META[canon];
    const hay = [canon, meta?.shortAlias || '', meta?.tradeRoute || '', formatWatchlistLabel(canon)].join(' ').toLowerCase();
    return hay.includes(q);
  });
}

/**
 * Compute `{ add, remove }` delta to synchronize a local watchlist with Vest Official Favorites
 * (`PATCH /v3/user-state/accounts/{accountId}/favorites`).
 */
export function buildOfficialFavoritesPatch(localList, remoteList = [], { removeMissing = false } = {}) {
  const local = mergeWatchlistSymbols([], localList);
  const remoteSet = new Set(mergeWatchlistSymbols([], remoteList));
  const localSet = new Set(local);
  const add = local.filter((sym) => !remoteSet.has(sym));
  const remove = removeMissing ? [...remoteSet].filter((sym) => !localSet.has(sym)) : [];
  return { add, remove };
}
