// Pure 3-Tier Free Announcement / News Translator helpers & eligibility filters.
// Zero DOM / chrome.* dependencies — fully unit-testable in Node.
import {
  URLS,
  NEWS_TRANSLATE_ENGINES,
  DEFAULT_NEWS_TRANSLATE_ENGINE,
  OPTIONAL_TRANSLATE_ORIGINS,
} from './constants.js';
import { normalizeLocale } from './i18n.js';
import { isNumericLike, isTickerLike } from './glossary.js';

export { NEWS_TRANSLATE_ENGINES, DEFAULT_NEWS_TRANSLATE_ENGINE, OPTIONAL_TRANSLATE_ORIGINS };

export const MIN_NEWS_BLOCK_CHARS = 24;
export const MAX_NEWS_BLOCK_CHARS = 2000;

export const LEGAL_DISCLAIMER_KEYS = Object.freeze([
  'legal.mtDisclaimer',
  'legal.mtCompact',
  'legal.hkCompliance',
]);

/** Map toolkit locale -> engine-specific target language code (null for 'en' since source is English). */
export function mapTargetLanguage(locale, engine = DEFAULT_NEWS_TRANSLATE_ENGINE) {
  const loc = normalizeLocale(locale, 'en');
  if (loc === 'en') return null;

  if (engine === 'deepl_free') {
    const map = { 'zh-HK': 'ZH-HANT', 'zh-TW': 'ZH-HANT', 'zh-CN': 'ZH-HANS', ja: 'JA', ko: 'KO' };
    return map[loc] || null;
  }
  if (engine === 'google_free') {
    const map = { 'zh-HK': 'zh-TW', 'zh-TW': 'zh-TW', 'zh-CN': 'zh-CN', ja: 'ja', ko: 'ko' };
    return map[loc] || null;
  }
  // chrome_builtin (BCP-47)
  const map = { 'zh-HK': 'zh-Hant', 'zh-TW': 'zh-Hant', 'zh-CN': 'zh-Hans', ja: 'ja', ko: 'ko' };
  return map[loc] || null;
}

/** Validate and normalize an engine selection. */
export function normalizeTranslateEngine(engine) {
  return NEWS_TRANSLATE_ENGINES.includes(engine) ? engine : DEFAULT_NEWS_TRANSLATE_ENGINE;
}

/** Return the optional host permission origin required for an engine (null for local chrome_builtin). */
export function getRequiredOriginForEngine(engine) {
  const e = normalizeTranslateEngine(engine);
  return OPTIONAL_TRANSLATE_ORIGINS[e] || null;
}

const SKIP_TAGS = new Set([
  'INPUT', 'TEXTAREA', 'SELECT', 'OPTION', 'BUTTON', 'LABEL', 'FORM',
  'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH',
  'CANVAS', 'SVG', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'KBD', 'SAMP', 'IFRAME',
]);

const ANNOUNCEMENT_HINT_RE = /\b(announce|announcement|banner|notice|news|alert|feed|toast|system-msg|maintenance|status-bar|bulletin|advisory|update-note)\b/i;
const PROSE_TAGS = new Set(['P', 'ARTICLE', 'BLOCKQUOTE', 'LI', 'SECTION', 'DIV', 'SPAN', 'H1', 'H2', 'H3', 'H4']);

/**
 * Pure text check: true iff `text` looks like a public English announcement/news/prose block
 * (>= 24 chars, not numeric/price/ticker, mostly English words rather than already CJK/JA/KO).
 */
export function isTranslatableEnglishText(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (trimmed.length < MIN_NEWS_BLOCK_CHARS || trimmed.length > MAX_NEWS_BLOCK_CHARS) return false;
  if (isNumericLike(trimmed) || isTickerLike(trimmed)) return false;

  // Reject pure ticker lists or price/stat lines (e.g. "BTC-PERP 65,000.50 +2.3% 24h Vol $1.2B")
  const words = trimmed.match(/[A-Za-z]{2,}/g) || [];
  if (words.length < 4) return false;

  // Count non-whitespace letters vs digits/symbols
  const latinChars = (trimmed.match(/[A-Za-z]/g) || []).length;
  const cjkChars = (trimmed.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
  const nonSpace = trimmed.replace(/\s+/g, '').length;
  if (nonSpace === 0) return false;

  // Already mostly CJK/Japanese/Korean -> skip
  if (cjkChars / nonSpace > 0.2) return false;
  // Too few Latin letters (mostly numbers/prices/punctuation) -> skip
  if (latinChars / nonSpace < 0.45) return false;

  // Reject strings that look like ALL-CAPS ticker strips
  const upperWords = words.filter((w) => w === w.toUpperCase() && w.length >= 2);
  if (upperWords.length / words.length > 0.75) return false;

  return true;
}

/**
 * Pure block eligibility filter (used by content DOM scanner and unit tests).
 * Strictly skips prices, inputs, order forms, tables, charts, tickers, and our own UI.
 */
export function isEligibleAnnouncementBlock(ctx) {
  if (!ctx || typeof ctx !== 'object') return false;
  if (ctx.insideOwnUi || ctx.insideForm || ctx.insideInteractive || ctx.insideTable || ctx.insideChart) return false;

  const tag = String(ctx.tagName || '').toUpperCase();
  if (SKIP_TAGS.has(tag)) return false;

  if (!isTranslatableEnglishText(ctx.text)) return false;

  const role = String(ctx.role || '').toLowerCase();
  const className = String(ctx.className || '');
  const isAnnouncementContext =
    role === 'alert' ||
    role === 'status' ||
    role === 'banner' ||
    role === 'article' ||
    ctx.isAnnouncement === true ||
    ANNOUNCEMENT_HINT_RE.test(className);

  if (isAnnouncementContext) return true;

  // Outside explicit announcement containers, only allow prose tags with sentence-like text
  if (!PROSE_TAGS.has(tag)) return false;
  const trimmed = String(ctx.text).replace(/\s+/g, ' ').trim();
  const hasLowercaseWords = /\b[a-z]{3,}\b/.test(trimmed);
  return hasLowercaseWords && trimmed.length >= MIN_NEWS_BLOCK_CHARS;
}

/** Build the Google Free public translate GET URL (no cookies, public announcement text only). */
export function buildGoogleFreeUrl(text, targetLocale) {
  const tl = mapTargetLanguage(targetLocale, 'google_free');
  if (!tl) throw new Error('No target language for locale');
  const params = new URLSearchParams({
    client: 'gtx',
    sl: 'en',
    tl,
    dt: 't',
    q: String(text || '').slice(0, MAX_NEWS_BLOCK_CHARS),
  });
  return `${URLS.googleTranslateFree}?${params.toString()}`;
}

/** Parse Google Translate `translate_a/single` JSON payload. */
export function parseGoogleFreeResponse(json) {
  if (!Array.isArray(json) || !Array.isArray(json[0])) {
    throw new Error('google_free: malformed response');
  }
  const parts = [];
  for (const seg of json[0]) {
    if (Array.isArray(seg) && typeof seg[0] === 'string') parts.push(seg[0]);
  }
  const out = parts.join('').trim();
  if (!out) throw new Error('google_free: empty translation');
  return out;
}

/** Build DeepL Free API request descriptor (uses user's own API key stored in chrome.storage.local). */
export function buildDeepLRequest(text, targetLocale, apiKey) {
  const targetLang = mapTargetLanguage(targetLocale, 'deepl_free');
  if (!targetLang) throw new Error('No target language for locale');
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key) throw new Error('deepl_free: missing API key');
  return {
    url: URLS.deeplFreeApi,
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: [String(text || '').slice(0, MAX_NEWS_BLOCK_CHARS)],
      source_lang: 'EN',
      target_lang: targetLang,
    }),
  };
}

/** Parse DeepL Free v2 translate JSON response. */
export function parseDeepLResponse(json) {
  const first = json?.translations?.[0]?.text;
  if (typeof first !== 'string' || !first.trim()) {
    throw new Error('deepl_free: empty translation');
  }
  return first.trim();
}
