// Pure Multi-Currency Reference Display module (zero DOM / chrome.* access, 100% unit-testable in Node).
// Reference conversion only: all real Vest orders and settlement remain strictly in USD.

export const DISPLAY_CURRENCIES = Object.freeze(['USD', 'HKD', 'TWD', 'EUR', 'JPY', 'CNY', 'GBP']);

export const DEFAULT_FX_RATES = Object.freeze({
  USD: 1,
  HKD: 7.78,
  TWD: 32.5,
  EUR: 0.95,
  JPY: 150.0,
  CNY: 7.25,
  GBP: 0.79,
});

export const CURRENCY_SYMBOLS = Object.freeze({
  USD: '$',
  HKD: 'HK$',
  TWD: 'NT$',
  EUR: '€',
  JPY: '¥',
  CNY: 'CN¥',
  GBP: '£',
});

const ZERO_DECIMAL_HIGH_VALUE_CURRENCIES = new Set(['JPY', 'TWD', 'HKD', 'CNY']);

/** Normalize a currency code to one of DISPLAY_CURRENCIES (defaults to 'USD'). */
export function normalizeDisplayCurrency(raw) {
  if (typeof raw !== 'string') return 'USD';
  const code = raw.trim().toUpperCase();
  return DISPLAY_CURRENCIES.includes(code) ? code : 'USD';
}

/** Sanitize a custom FX rate override map (`{ [currency]: positiveFiniteNumber }`). */
export function sanitizeCustomFxRates(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const code of DISPLAY_CURRENCIES) {
    if (code === 'USD') continue;
    const val = raw[code];
    const n = typeof val === 'number' ? val : typeof val === 'string' && val.trim() !== '' ? Number(val) : NaN;
    if (Number.isFinite(n) && n > 0 && n <= 1_000_000) {
      out[code] = Number(n.toFixed(6));
    }
  }
  return out;
}

/** Resolve the active FX rate for a currency (1 USD -> target currency). */
export function getEffectiveFxRate(currency, customRates) {
  const code = normalizeDisplayCurrency(currency);
  if (code === 'USD') return 1;
  if (customRates && typeof customRates === 'object') {
    const raw = customRates[code];
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    if (Number.isFinite(n) && n > 0 && n <= 1_000_000) {
      return n;
    }
  }
  return DEFAULT_FX_RATES[code] ?? 1;
}

function formatWithCommas(absValue, decimals) {
  const fixed = absValue.toFixed(decimals);
  const [intPart, fracPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fracPart !== undefined ? `${grouped}.${fracPart}` : grouped;
}

/**
 * Format a USD amount into a secondary reference currency readout with explicit unambiguous prefix.
 * - When `currency === 'USD'` (or invalid currency / non-finite amount), returns `''`.
 * - Examples:
 *   `≈ HK$9,725`, `≈ +NT$40,625`, `≈ -€1,187.50`, `≈ +HK$9.7K` (when `compact: true`).
 * - Uses 0 decimals for JPY/TWD/HKD/CNY when `|converted| >= 100`, 2 decimals otherwise.
 */
export function formatRefCurrency(usdAmount, currency, customRates, { signed = false, compact = false } = {}) {
  const code = normalizeDisplayCurrency(currency);
  if (code === 'USD') return '';
  if (typeof usdAmount !== 'number' || !Number.isFinite(usdAmount)) return '';

  const rate = getEffectiveFxRate(code, customRates);
  const rawConverted = usdAmount * rate;
  const converted = Math.abs(rawConverted) < 1e-9 ? 0 : rawConverted;
  const absVal = Math.abs(converted);
  const sym = CURRENCY_SYMBOLS[code] || `${code} `;
  const sign = converted < 0 ? '-' : signed && converted > 0 ? '+' : '';

  if (compact) {
    if (absVal >= 1_000_000) {
      return `≈ ${sign}${sym}${(absVal / 1_000_000).toFixed(2)}M`;
    }
    if (absVal >= 1_000) {
      return `≈ ${sign}${sym}${(absVal / 1_000).toFixed(1)}K`;
    }
  }

  const decimals = ZERO_DECIMAL_HIGH_VALUE_CURRENCIES.has(code) && absVal >= 100 ? 0 : 2;
  return `≈ ${sign}${sym}${formatWithCommas(absVal, decimals)}`;
}
