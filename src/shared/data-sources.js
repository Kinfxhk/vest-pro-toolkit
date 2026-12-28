// Public-data fetching & caching (used by the background service worker; unit-testable via injected fetch/storage).
import { URLS, CACHE_KEYS } from './constants.js';
import { toNum } from './risk-math.js';

/**
 * Bidirectional symbol alias map discovered on live next.vestmarkets.com:
 * Trade URLs can use futures aliases (e.g. /trade/NQ-PERP) while exchangeInfo lists
 * canonical perpetual symbols (e.g. NDX-USD-PERP).
 */
export const SYMBOL_ALIASES = Object.freeze({
  'NQ-PERP': 'NDX-USD-PERP',
  'NDX-USD-PERP': 'NQ-PERP',
  'ES-PERP': 'SPX-USD-PERP',
  'SPX-USD-PERP': 'ES-PERP',
  'RTY-PERP': 'RTY-USD-PERP',
  'RTY-USD-PERP': 'RTY-PERP',
});

const SHORT_TO_CANONICAL_ALIAS = Object.freeze({
  NQ: 'NDX-USD-PERP',
  ES: 'SPX-USD-PERP',
  RTY: 'RTY-USD-PERP',
});

/** Return all known equivalent symbol identifiers (uppercase) for a given symbol/alias. */
export function getSymbolCandidates(id) {
  if (!id || typeof id !== 'string') return [];
  const raw = id.trim().toUpperCase();
  if (!raw) return [];
  const set = new Set([raw]);
  if (SYMBOL_ALIASES[raw]) set.add(SYMBOL_ALIASES[raw]);
  if (SHORT_TO_CANONICAL_ALIAS[raw]) {
    const canon = SHORT_TO_CANONICAL_ALIAS[raw];
    set.add(canon);
    if (SYMBOL_ALIASES[canon]) set.add(SYMBOL_ALIASES[canon]);
  }
  return [...set];
}

/** Resolve an alias to its paired symbol if present in SYMBOL_ALIASES, otherwise return uppercase input. */
export function resolveSymbolAlias(id) {
  if (!id || typeof id !== 'string') return '';
  const raw = id.trim().toUpperCase();
  return SYMBOL_ALIASES[raw] || SHORT_TO_CANONICAL_ALIAS[raw] || raw;
}

const OPT_IN_TRANSLATE_HOSTS = new Set(['translate.googleapis.com', 'api-free.deepl.com']);

export async function fetchJson(url, { fetchImpl = globalThis.fetch, timeoutMs = 15_000 } = {}) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    // credentials 'omit': public data only, never send cookies / session state.
    const res = await fetchImpl(url, { method: 'GET', credentials: 'omit', cache: 'no-store', signal: ctrl?.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).host}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Opt-in translation fetch boundary (called ONLY by background.js when user explicitly enables
 * google_free or deepl_free and grants optional host permission). Always sends credentials: 'omit'.
 */
export async function fetchOptInTranslationJson(url, { method = 'GET', headers = {}, body, fetchImpl = globalThis.fetch, timeoutMs = 12_000 } = {}) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !OPT_IN_TRANSLATE_HOSTS.has(parsed.host.toLowerCase())) {
    throw new Error(`Disallowed translation host: ${parsed.host}`);
  }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const init = {
      method,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      headers,
      signal: ctrl?.signal,
    };
    if (body !== undefined) init.body = body;
    const res = await fetchImpl(url, init);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${parsed.host}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const optNum = (v) => {
  const n = toNum(v);
  return Number.isFinite(n) ? n : null;
};

/** Keep only the fields the toolkit needs, with numeric coercion. Throws on unusable payloads. */
export function sanitizeExchangeInfo(json) {
  if (!json || !Array.isArray(json.symbols)) throw new Error('exchangeInfo: missing symbols[]');
  const symbols = [];
  for (const s of json.symbols) {
    if (!s || typeof s.symbol !== 'string') continue;
    symbols.push({
      symbol: s.symbol,
      displaySymbol: typeof s.displaySymbol === 'string' ? s.displaySymbol : s.symbol,
      displayName: typeof s.displayName === 'string' ? s.displayName : '',
      base: typeof s.base === 'string' ? s.base : '',
      quote: typeof s.quote === 'string' ? s.quote : '',
      asset: typeof s.asset === 'string' ? s.asset : '',
      tradingStatus: typeof s.tradingStatus === 'string' ? s.tradingStatus : '',
      sizeDecimals: optNum(s.sizeDecimals),
      priceDecimals: optNum(s.priceDecimals),
      initMarginRatio: optNum(s.initMarginRatio),
      fundedInitMarginRatio: optNum(s.fundedInitMarginRatio),
      maintMarginRatio: optNum(s.maintMarginRatio),
      takerFee: optNum(s.takerFee),
      tickSizes: Array.isArray(s.tickSizes) ? s.tickSizes.map(String).slice(0, 32) : [],
    });
  }
  if (!symbols.length) throw new Error('exchangeInfo: no usable symbols');
  return symbols;
}

export function sanitizeEconCalendar(json) {
  if (!json || !Array.isArray(json.events)) throw new Error('econ-calendar: missing events[]');
  const events = json.events
    .filter((e) => e && typeof e === 'object' && typeof e.date === 'string' && typeof e.time === 'string')
    .map((e) => ({
      date: e.date,
      time: e.time,
      name_zh: typeof e.name_zh === 'string' ? e.name_zh : '',
      name_en: typeof e.name_en === 'string' ? e.name_en : '',
      impact: typeof e.impact === 'string' ? e.impact.toLowerCase() : 'low',
      duration_min: toNum(e.duration_min) >= 0 ? toNum(e.duration_min) : 0,
      source_url: typeof e.source_url === 'string' ? e.source_url : '',
    }));
  return { generated: typeof json.generated === 'string' ? json.generated : null, tz: typeof json.tz === 'string' ? json.tz : 'HKT', events };
}

function defaultArea() {
  return globalThis.chrome?.storage?.local;
}

export async function refreshExchangeInfo({ fetchImpl, area = defaultArea(), now = Date.now } = {}) {
  const json = await fetchJson(URLS.exchangeInfo, { fetchImpl });
  const symbols = sanitizeExchangeInfo(json);
  await area.set({ [CACHE_KEYS.exchangeInfo]: { fetchedAt: now(), symbols } });
  return symbols.length;
}

export async function refreshEconCalendar({ fetchImpl, area = defaultArea(), now = Date.now } = {}) {
  const json = await fetchJson(URLS.econCalendar, { fetchImpl });
  const cal = sanitizeEconCalendar(json);
  await area.set({ [CACHE_KEYS.econCalendar]: { fetchedAt: now(), ...cal } });
  return cal.events.length;
}

export function isStale(cache, maxAgeMs, nowMs = Date.now()) {
  return !cache || typeof cache.fetchedAt !== 'number' || nowMs - cache.fetchedAt > maxAgeMs;
}

/** Find a symbol spec by exact symbol, displaySymbol, or bidirectional SYMBOL_ALIASES (case-insensitive). */
export function findSymbolSpec(symbols, id) {
  if (!Array.isArray(symbols) || !id) return null;
  const candidates = getSymbolCandidates(String(id));
  if (!candidates.length) return null;
  const candidateSet = new Set(candidates.map((c) => c.toLowerCase()));
  return (
    symbols.find((s) => candidateSet.has(s.symbol.toLowerCase())) ||
    symbols.find((s) => s.displaySymbol && candidateSet.has(s.displaySymbol.toLowerCase())) ||
    symbols.find((s) => {
      const alias = SYMBOL_ALIASES[s.symbol.toUpperCase()];
      return alias && candidateSet.has(alias.toLowerCase());
    }) ||
    null
  );
}

/** Alias of findSymbolSpec for Phase 3 callers. */
export const lookupSymbolSpec = findSymbolSpec;
