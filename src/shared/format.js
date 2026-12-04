// Number formatting helpers (pure).

export function fmtUsd(n, { sign = false, decimals = 2 } = {}) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const s = n < 0 ? '-' : sign && n > 0 ? '+' : '';
  return `${s}$${abs}`;
}

export function fmtNum(n, decimals = 2) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: decimals });
}

export function fmtPct(n, decimals = 2) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  return `${n.toFixed(decimals)}%`;
}

export function fmtQty(n, sizeDecimals = 4) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  return n.toFixed(sizeDecimals).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

/** Parse a user/page string such as "1,234.50" or "$50" into a number (NaN if not numeric). */
export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (typeof value !== 'string') return NaN;
  const cleaned = value.replace(/[,$\s]/g, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return NaN;
  return parseFloat(cleaned);
}
