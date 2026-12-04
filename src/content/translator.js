// Safe, React-compatible UI translator. Only mutates the `data` of text nodes (never removes/replaces
// nodes), remembers originals in a WeakMap, and restores them when the language is switched back to English.
import { translateUiString } from '../shared/glossary.js';

const SKIP_SELECTOR = [
  'input', 'textarea', 'select', 'code', 'pre', 'kbd', 'samp', 'canvas', 'svg', 'script', 'style', 'noscript', 'iframe',
  '[contenteditable=""]', '[contenteditable="true"]', '[translate="no"]', '[data-vpt-ui]',
].join(',');

export function createTranslator({ getLocale, root = () => document.body }) {
  const records = new WeakMap(); // Text -> { orig, translated }
  const refs = new Set(); // WeakRef<Text>, so restoreAll() can iterate
  const queue = new Set();
  let observer = null;
  let raf = 0;
  let running = false;

  function translateNode(node) {
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIP_SELECTOR)) return;
    const locale = getLocale();
    const rec = records.get(node);
    const current = node.data;
    // If the text is still our own translation, the original is what we stored;
    // otherwise the app (React) wrote fresh text and that is the new original.
    const orig = rec && current === rec.translated ? rec.orig : current;
    const result = translateUiString(orig, locale);
    if (result === null) {
      if (rec && current === rec.translated) {
        node.data = orig; // restore (e.g. switched to English)
        records.delete(node);
      }
      return;
    }
    if (result !== current) node.data = result;
    records.set(node, { orig, translated: result });
    refs.add(new WeakRef(node));
  }

  function walk(start) {
    if (!start) return;
    if (start.nodeType === Node.TEXT_NODE) return translateNode(start);
    if (start.nodeType !== Node.ELEMENT_NODE && start.nodeType !== Node.DOCUMENT_NODE) return;
    if (start.nodeType === Node.ELEMENT_NODE && start.closest(SKIP_SELECTOR)) return;
    const walker = document.createTreeWalker(start, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === Node.ELEMENT_NODE) return n.matches(SKIP_SELECTOR) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
        return n.data.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    let n = walker.nextNode();
    while (n) {
      translateNode(n);
      n = walker.nextNode();
    }
  }

  function flush() {
    raf = 0;
    const nodes = [...queue];
    queue.clear();
    for (const n of nodes) if (n.isConnected) walk(n);
  }

  function schedule() {
    if (raf) return;
    raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(flush) : setTimeout(flush, 50);
  }

  function restoreAll() {
    for (const ref of refs) {
      const node = ref.deref();
      if (!node) continue;
      const rec = records.get(node);
      if (rec && node.data === rec.translated) node.data = rec.orig;
      records.delete(node);
    }
    refs.clear();
  }

  return {
    start() {
      if (running) return;
      running = true;
      const body = root();
      if (!body) return;
      observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.type === 'characterData') queue.add(m.target);
          else for (const added of m.addedNodes) queue.add(added);
        }
        schedule();
      });
      observer.observe(body, { childList: true, subtree: true, characterData: true });
      walk(body);
    },
    /** Re-translate everything for the current locale (language switch, or 'en' => restore). */
    refresh() {
      if (!running) return;
      for (const ref of [...refs]) {
        const n = ref.deref();
        if (!n) refs.delete(ref);
      }
      walk(root());
    },
    stop() {
      running = false;
      observer?.disconnect();
      observer = null;
      if (raf) (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : clearTimeout)(raf);
      raf = 0;
      queue.clear();
      restoreAll();
    },
  };
}
