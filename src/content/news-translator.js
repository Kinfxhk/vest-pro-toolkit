// 3-Tier Free Announcement / News Translator (opt-in content script).
// Scans ONLY public announcement banners, system notices, news/feed cards, and long English paragraphs (>=24 chars).
// Strictly skips order forms, inputs, tables, charts, prices, and tickers.
// Attaches a subtle [原文 / 譯文] toggle pill + compact machine-translation disclaimer note to every translated block.
// Pure DOM construction, zero top-level DOM/chrome access.
import { MSG } from '../shared/constants.js';
import { t } from '../shared/i18n.js';
import {
  isEligibleAnnouncementBlock,
  mapTargetLanguage,
  normalizeTranslateEngine,
} from '../shared/news-translate.js';
import { h, isOwnUi, isVisible, showToast } from './dom-utils.js';

const SKIP_ANCESTOR_SELECTOR = 'form, input, textarea, select, button, table, thead, tbody, tr, td, th, canvas, svg, code, pre, [data-vpt-ui], [contenteditable=""], [contenteditable="true"], [translate="no"]';
const CHART_ANCESTOR_SELECTOR = '[class*="chart" i], [class*="tv-" i], [class*="tradingview" i], [class*="orderbook" i], [class*="order-book" i], [class*="order-form" i], [class*="ticket" i]';
const CANDIDATE_SELECTOR = [
  '[role="alert"]',
  '[role="status"]',
  '[role="banner"]',
  'article',
  'blockquote',
  'p',
  '[class*="announce" i]',
  '[class*="banner" i]',
  '[class*="notice" i]',
  '[class*="news" i]',
  '[class*="alert" i]',
  '[class*="feed" i]',
  '[class*="bulletin" i]',
  '[class*="advisory" i]',
].join(',');

/** True when Chrome's built-in local Translator API is exposed in the current browser runtime (false on Firefox). */
export function isChromeBuiltinAvailable(env = globalThis) {
  return typeof env?.Translator?.create === 'function' || typeof env?.translation?.createTranslator === 'function';
}

/** Find a Chrome built-in local translator instance (standard self.Translator or legacy window.translation). */
export async function createChromeBuiltinTranslator(targetLang, env = globalThis) {
  const g = env;
  if (!isChromeBuiltinAvailable(g)) return null;
  if (typeof g.Translator?.create === 'function') {
    if (typeof g.Translator.availability === 'function') {
      const avail = await g.Translator.availability({ sourceLanguage: 'en', targetLanguage: targetLang });
      if (avail === 'unavailable') return null;
    }
    return await g.Translator.create({ sourceLanguage: 'en', targetLanguage: targetLang });
  }
  if (typeof g.translation?.createTranslator === 'function') {
    if (typeof g.translation.canTranslate === 'function') {
      const can = await g.translation.canTranslate({ sourceLanguage: 'en', targetLanguage: targetLang });
      if (can === 'no') return null;
    }
    return await g.translation.createTranslator({ sourceLanguage: 'en', targetLanguage: targetLang });
  }
  return null;
}

/** Extract single direct/descendant primary text node or combined text for an announcement block. */
function collectTranslatableTextNodes(el) {
  const nodes = [];
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (!n.data || !n.data.trim()) return NodeFilter.FILTER_REJECT;
      const p = n.parentElement;
      if (!p || p.closest('[data-vpt-ui]')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let n = walker.nextNode();
  while (n) {
    nodes.push(n);
    n = walker.nextNode();
  }
  return nodes;
}

export function createNewsTranslator({ getSettings, root = () => document.body }) {
  const records = new Map(); // HTMLElement -> { origText, translatedText, textNodes, origNodeData, showTranslated, controlsEl, pillBtn, locale, engine }
  const cache = new Map(); // `${engine}|${locale}|${origText}` -> translatedText
  const inFlight = new Set();
  const builtinTranslators = new Map(); // targetLang -> translator instance | null
  let observer = null;
  let timer = null;
  let running = false;
  let warnedUnavailable = false;
  let warnedPermission = false;

  function isElementEligible(el) {
    if (!el || !el.isConnected || isOwnUi(el)) return false;
    if (el.dataset?.vptMtDone === '1') return false;
    if (!isVisible(el)) return false;
    if (el.closest(SKIP_ANCESTOR_SELECTOR) || el.closest(CHART_ANCESTOR_SELECTOR)) return false;
    // Skip container elements that hold nested candidate blocks (translate the leaf block instead)
    if (el.querySelector('p, article, blockquote, [role="alert"], [role="status"]')) return false;
    if (el.querySelector('input, textarea, select, table, canvas, svg')) return false;

    const textNodes = collectTranslatableTextNodes(el);
    if (!textNodes.length) return false;
    const text = textNodes.map((n) => n.data).join(' ').replace(/\s+/g, ' ').trim();

    return isEligibleAnnouncementBlock({
      text,
      tagName: el.tagName,
      role: el.getAttribute('role') || '',
      className: typeof el.className === 'string' ? el.className : '',
      insideOwnUi: false,
      insideForm: false,
      insideInteractive: false,
      insideTable: false,
      insideChart: false,
    });
  }

  function notifyBuiltinUnavailable(locale) {
    if (warnedUnavailable) return;
    warnedUnavailable = true;
    showToast({ message: t(locale, 'nt.builtinUnavailable'), timeoutMs: 8000 });
  }

  async function translateText(text, locale, engine) {
    const cacheKey = `${engine}|${locale}|${text}`;
    if (cache.has(cacheKey)) return { ok: true, translated: cache.get(cacheKey) };

    const eng = normalizeTranslateEngine(engine);
    const targetLang = mapTargetLanguage(locale, eng);
    if (!targetLang) return { ok: false, reason: 'english_locale' };

    if (eng === 'chrome_builtin') {
      let trInst = builtinTranslators.get(targetLang);
      if (trInst === undefined) {
        try {
          trInst = await createChromeBuiltinTranslator(targetLang);
        } catch {
          trInst = null;
        }
        builtinTranslators.set(targetLang, trInst);
      }
      if (!trInst) {
        notifyBuiltinUnavailable(locale);
        return { ok: false, reason: 'chrome_builtin_unavailable' };
      }
      try {
        const translated = await trInst.translate(text);
        if (typeof translated === 'string' && translated.trim()) {
          cache.set(cacheKey, translated.trim());
          return { ok: true, translated: translated.trim() };
        }
        return { ok: false, reason: 'empty_result' };
      } catch (err) {
        return { ok: false, reason: String(err?.message || err) };
      }
    }

    // google_free or deepl_free -> route strictly through our own background service worker
    try {
      const res = await chrome.runtime.sendMessage({
        type: MSG.translateNews,
        text,
        locale,
        engine: eng,
      });
      if (res?.ok && typeof res.translated === 'string' && res.translated.trim()) {
        cache.set(cacheKey, res.translated.trim());
        return { ok: true, translated: res.translated.trim() };
      }
      if (res?.error === 'permission_required' && !warnedPermission) {
        warnedPermission = true;
        showToast({ message: t(locale, 'nt.permMissing'), timeoutMs: 7000 });
      }
      return { ok: false, reason: res?.error || 'translate_failed' };
    } catch (err) {
      return { ok: false, reason: String(err?.message || err) };
    }
  }

  function applyView(rec) {
    const { textNodes, origNodeData, translatedText, showTranslated, pillBtn, locale } = rec;
    if (showTranslated) {
      // Put full translated text into the first text node and clear extras cleanly (restorable on flip/stop)
      textNodes.forEach((n, i) => {
        if (n.isConnected) n.data = i === 0 ? translatedText : '';
      });
      pillBtn.textContent = `[${t(locale, 'nt.toggleOriginal')}]`;
      pillBtn.title = t(locale, 'nt.showingTranslated');
      pillBtn.classList.add('vpt-mt-pill-on');
    } else {
      textNodes.forEach((n, i) => {
        if (n.isConnected) n.data = origNodeData[i];
      });
      pillBtn.textContent = `[${t(locale, 'nt.toggleOriginal')}]`;
      pillBtn.title = t(locale, 'nt.showingOriginal');
      pillBtn.classList.remove('vpt-mt-pill-on');
    }
  }

  function restoreElement(el) {
    const rec = records.get(el);
    if (!rec) return;
    rec.textNodes.forEach((n, i) => {
      if (n.isConnected && rec.showTranslated && n.data === (i === 0 ? rec.translatedText : '')) n.data = rec.origNodeData[i];
    });
    rec.controlsEl?.remove();
    if (el.dataset) delete el.dataset.vptMtDone;
    records.delete(el);
  }

  function restoreAll() {
    for (const el of [...records.keys()]) restoreElement(el);
    records.clear();
  }

  async function processElement(el) {
    if (!running || inFlight.has(el) || records.has(el)) return;
    if (!isElementEligible(el)) return;
    const settings = getSettings();
    const locale = settings.locale;
    const engine = normalizeTranslateEngine(settings.newsTranslateEngine);
    if (locale === 'en') return;

    const textNodes = collectTranslatableTextNodes(el);
    if (!textNodes.length) return;
    const origNodeData = textNodes.map((n) => n.data);
    const origText = origNodeData.join(' ').replace(/\s+/g, ' ').trim();

    inFlight.add(el);
    try {
      const res = await translateText(origText, locale, engine);
      if (!running || !el.isConnected || !res.ok) return;
      const latest = getSettings();
      if (locale !== latest.locale || engine !== normalizeTranslateEngine(latest.newsTranslateEngine) ||
          textNodes.some((node, i) => !el.contains(node) || node.data !== origNodeData[i])) {
        scheduleScan();
        return;
      }
      if (res.translated === origText) return;

      const pillBtn = h(
        'button',
        {
          type: 'button',
          class: 'vpt-mt-pill',
          onClick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            const r = records.get(el);
            if (!r) return;
            r.showTranslated = !r.showTranslated;
            applyView(r);
          },
        },
        `[${t(locale, 'nt.toggleOriginal')}]`,
      );
      const disclaimer = h('span', { class: 'vpt-mt-note' }, t(locale, 'legal.mtCompact'));
      const controlsEl = h(
        'span',
        { class: 'vpt-mt-controls', 'data-vpt-ui': '1', 'data-vpt-mt-controls': '1' },
        pillBtn,
        disclaimer,
      );

      const rec = {
        origText,
        translatedText: res.translated,
        textNodes,
        origNodeData,
        showTranslated: true,
        controlsEl,
        pillBtn,
        locale,
        engine,
      };
      records.set(el, rec);
      el.dataset.vptMtDone = '1';
      el.append(controlsEl);
      applyView(rec);
    } finally {
      inFlight.delete(el);
    }
  }

  function scan() {
    if (!running) return;
    const body = root();
    if (!body) return;
    const settings = getSettings();
    if (settings.locale === 'en') {
      restoreAll();
      return;
    }
    const engine = normalizeTranslateEngine(settings.newsTranslateEngine);
    if (engine === 'chrome_builtin' && !isChromeBuiltinAvailable()) {
      notifyBuiltinUnavailable(settings.locale);
      return;
    }
    const els = body.querySelectorAll(CANDIDATE_SELECTOR);
    let queued = 0;
    for (const el of els) {
      if (queued >= 15) break; // cap per scan pass to stay gentle on CPU/API
      if (!records.has(el) && !inFlight.has(el) && isElementEligible(el)) {
        queued += 1;
        processElement(el);
      }
    }
  }

  function scheduleScan() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      scan();
    }, 350);
  }

  return {
    start() {
      if (running) return;
      running = true;
      warnedUnavailable = false;
      warnedPermission = false;
      const body = root();
      if (!body) return;
      observer = new MutationObserver(() => scheduleScan());
      observer.observe(body, { childList: true, subtree: true });
      scheduleScan();
    },
    refresh() {
      if (!running) return;
      warnedUnavailable = false;
      warnedPermission = false;
      restoreAll();
      scheduleScan();
    },
    stop() {
      running = false;
      observer?.disconnect();
      observer = null;
      if (timer) clearTimeout(timer);
      timer = null;
      inFlight.clear();
      restoreAll();
    },
  };
}
