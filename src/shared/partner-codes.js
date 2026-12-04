// Pure static partner support directory for KINFX / Propfirms Drama.
// Zero network requests, zero host_permissions, zero cross-site DOM injection — strictly user-initiated click & 1-click copy.
// Pure ES module: safe to import in Node tests with zero DOM / chrome.* dependencies.

export const PARTNER_TAGS = Object.freeze(['Perps', 'Futures']);

export const PARTNER_CODES = Object.freeze([
  Object.freeze({
    id: 'vest-markets',
    name: 'Vest Markets',
    code: 'LQKINFX',
    url: 'https://next.vestmarkets.com/r/lqkinfx',
    tag: 'Perps',
  }),
  Object.freeze({
    id: 'myfundedperps',
    name: 'MyFundedPerps',
    code: 'KINFX',
    url: 'https://myfundedperpetuals.com/@KINFX',
    tag: 'Perps',
  }),
  Object.freeze({
    id: 'tradeify-perps',
    name: 'Tradeify Perps',
    code: 'KINFX',
    url: 'https://app.tradeifyperps.co/?ref=KINFX',
    tag: 'Perps',
  }),
  Object.freeze({
    id: 'tradeify',
    name: 'Tradeify',
    code: 'KINFX',
    url: 'https://tradeify.co/?ref=kinfx',
    tag: 'Futures',
  }),
  Object.freeze({
    id: 'take-profit-trader',
    name: 'Take Profit Trader',
    code: 'KINFX',
    url: 'https://takeprofittrader.com/?referralCode=KINFX',
    tag: 'Futures',
  }),
  Object.freeze({
    id: 'lucid-trading',
    name: 'Lucid Trading',
    code: 'KINFX',
    url: 'https://lucidtrading.com/ref/2078',
    tag: 'Futures',
  }),
  Object.freeze({
    id: 'apex-trader-funding',
    name: 'Apex Trader Funding',
    code: 'KINFX',
    url: 'https://apextraderfunding.com/member/aff/go/kin2008?c=KINFX',
    tag: 'Futures',
  }),
  Object.freeze({
    id: 'phidias-propfirm',
    name: 'Phidias Propfirm',
    code: 'KINFX',
    url: 'https://member.phidiaspropfirm.com/aff/go/kinfxhk',
    tag: 'Futures',
  }),
  Object.freeze({
    id: 'ftmo',
    name: 'FTMO',
    code: '',
    url: 'https://join.ftmo.com/futures/brvTHGLQxsGObIJbKlbR',
    tag: 'Futures',
  }),
]);

/** Validate that a partner outbound URL strictly uses HTTPS before binding to an anchor element. */
export function sanitizePartnerUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}
