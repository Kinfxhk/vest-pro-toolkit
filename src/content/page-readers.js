// Passive page readers (never mutate Vest's DOM). Heuristics are pure and unit-tested;
// DOM finders are thin wrappers around them.
import { isVisible, isOwnUi } from './dom-utils.js';
import { parseNumber } from '../shared/format.js';
import { SYMBOL_ALIASES } from '../shared/data-sources.js';

const FIELD_RULES = [
  ['stop', /stop|\bsl\b|止蝕|止损|止損|停損|損切り|損切|逆指値|손절|스톱/i],
  ['tp', /take[\s-]?profit|\btp\b|止盈|止賺|止赚|停利|利確|익절/i],
  ['qty', /\b(size|qty|quantity|amount)\b|數量|数量|數目|建玉|수량/i],
  ['price', /\bprice\b|\blimit\b|\bentry\b|價格|价格|限價|限价|入場|入场|進場|価格|指値|エントリー|가격|지정가|진입가/i],
];

/** Classify a field by its hint strings: 'stop' | 'tp' | 'qty' | 'price' | null. */
export function classifyFieldHints(hints) {
  const text = (hints || []).filter(Boolean).join(' | ');
  if (!text) return null;
  for (const [role, re] of FIELD_RULES) if (re.test(text)) return role;
  return null;
}

const COUPON_RE = /promo|coupon|referr?al|voucher|discount|partner[\s_-]?code|affiliate|invite|優惠|折扣|推薦|推荐|合作碼|合作码|邀請|邀请|优惠|プロモ|クーポン|紹介コード|割引|프로모|쿠폰|추천\s*코드|할인/i;

/** True if hint strings describe a promo / referral / coupon input. */
export function isCouponHint(hints) {
  const text = (hints || []).filter(Boolean).join(' | ');
  return !!text && COUPON_RE.test(text);
}

/** Gather attribute + label + nearby short-text hints for an input. */
export function collectFieldHints(el) {
  const hints = [el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('name'), el.id, el.getAttribute('data-testid'), el.getAttribute('autocomplete')];
  const doc = el.ownerDocument;
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) for (const id of labelledBy.split(/\s+/)) hints.push(doc.getElementById(id)?.textContent);
  if (el.labels) for (const l of el.labels) hints.push(l.textContent);
  const closestLabel = el.closest('label');
  if (closestLabel) hints.push(closestLabel.textContent);
  // Short text of previous sibling and of the parent's previous sibling (typical "Label / input" markup).
  let node = el;
  for (let depth = 0; depth < 3 && node; depth += 1) {
    const prev = node.previousElementSibling;
    const txt = prev && !prev.querySelector?.('input,textarea') ? prev.textContent : '';
    if (txt && txt.trim().length <= 40) hints.push(txt.trim());
    node = node.parentElement;
  }
  return hints.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 80));
}

const TEXT_INPUT_SELECTOR = 'input:not([type]), input[type="text"], input[type="number"], input[type="search"], input[type="tel"], input[type="decimal"]';

export function listTextInputs(doc = document) {
  return [...doc.querySelectorAll(TEXT_INPUT_SELECTOR)].filter((el) => !isOwnUi(el) && isVisible(el));
}

/** Find order-form inputs: { price, qty, stop, tp } (each HTMLInputElement | null). */
export function findOrderInputs(doc = document) {
  const found = { price: null, qty: null, stop: null, tp: null };
  for (const el of listTextInputs(doc)) {
    const role = classifyFieldHints(collectFieldHints(el));
    if (role && !found[role]) found[role] = el;
  }
  return found;
}

export function readInputNumber(el) {
  return el ? parseNumber(el.value) : NaN;
}

/** Find promo/referral/coupon inputs on the page. */
export function findCouponInputs(doc = document) {
  const selector = 'input:not([type]), input[type="text"], input[type="search"]';
  return [...doc.querySelectorAll(selector)].filter((el) => !isOwnUi(el) && !el.disabled && !el.readOnly && isVisible(el) && isCouponHint(collectFieldHints(el)));
}

/**
 * Detect the active symbol from strings (URL, title...). Matches exact symbol / displaySymbol
 * tokens first (longest first), then a unique base-asset match (e.g. /trade/BTC).
 */
export function detectSymbol(texts, symbols) {
  if (!Array.isArray(symbols) || !symbols.length) return null;
  const haystack = (texts || [])
    .filter((x) => typeof x === 'string')
    .map((x) => {
      try {
        return decodeURIComponent(x).toUpperCase();
      } catch {
        return x.toUpperCase();
      }
    })
    .join(' ');
  if (!haystack) return null;
  const candidates = [];
  for (const s of symbols) {
    const symUpper = s.symbol.toUpperCase();
    candidates.push([symUpper, s.symbol]);
    if (s.displaySymbol && s.displaySymbol.toUpperCase() !== symUpper) {
      candidates.push([s.displaySymbol.toUpperCase(), s.symbol]);
    }
    const alias = SYMBOL_ALIASES[symUpper];
    if (alias && alias !== symUpper) {
      candidates.push([alias, s.symbol]);
    }
  }
  candidates.sort((a, b) => b[0].length - a[0].length);
  for (const [token, symbol] of candidates) {
    const esc = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^A-Z0-9-])${esc}($|[^A-Z0-9-])`).test(haystack)) return symbol;
  }
  const words = new Set(haystack.split(/[^A-Z0-9]+/).filter(Boolean));
  const byBase = new Map();
  for (const s of symbols) {
    const base = (s.base || '').toUpperCase();
    if (!base || !words.has(base)) continue;
    byBase.set(base, [...(byBase.get(base) || []), s.symbol]);
  }
  for (const list of byBase.values()) if (list.length === 1) return list[0];
  return null;
}

export function detectSymbolFromPage(symbols, loc = globalThis.location, doc = globalThis.document) {
  return detectSymbol([loc?.pathname, loc?.search, loc?.hash, doc?.title], symbols);
}
