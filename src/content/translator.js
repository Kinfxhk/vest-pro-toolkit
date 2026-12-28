// Safe, React-compatible UI translator. Only mutates the `data` of text nodes (never removes/replaces
// nodes), remembers originals in a WeakMap, and restores them when the language is switched back to English.
// Hardened with self-mutation suppression (isApplying + takeRecords), 150ms debounce, chunked async scanning
// (MAX_NODES_PER_SCAN = 200 per synchronous chunk, up to MAX_TOTAL_NODES_PER_PASS = 3000 via 16ms chunks),
// own-.vpt-* exclusion, and non-throwing scrubbed error logging.
import { translateUiString } from '../shared/glossary.js';
import { recordError } from '../shared/error-log.js';
import { debounce } from './dom-utils.js';

export const MAX_NODES_PER_SCAN = 200;
export const MAX_TOTAL_NODES_PER_PASS = 3000;
export const CHUNK_DELAY_MS = 16;
export const OBSERVER_DEBOUNCE_MS = 150;

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const DOCUMENT_NODE = 9;

const SKIP_SELECTOR = [
  'input', 'textarea', 'select', 'code', 'pre', 'kbd', 'samp', 'canvas', 'svg', 'script', 'style', 'noscript', 'iframe',
  '[contenteditable=""]', '[contenteditable="true"]', '[translate="no"]', '[data-vpt-ui]',
].join(',');

/** True when a node or any ancestor is part of the extension's own UI ([data-vpt-ui], #vpt-*, or .vpt-*). */
export function isOwnExtensionNode(node) {
  let cur = node?.nodeType === ELEMENT_NODE ? node : node?.parentElement || node?.parentNode || null;
  while (cur && cur.nodeType === ELEMENT_NODE) {
    if (typeof cur.hasAttribute === 'function' && cur.hasAttribute('data-vpt-ui')) return true;
    if (cur.dataset?.vptUi !== undefined) return true;
    if (typeof cur.id === 'string' && cur.id.startsWith('vpt-')) return true;
    // Root flags (e.g. vpt-has-rf and compact mode) describe the page,
    // not extension-owned subtrees.
    if (cur.tagName === 'HTML' || cur.tagName === 'BODY') return false;
    if (cur.classList) {
      for (const cls of cur.classList) {
        if (typeof cls === 'string' && cls.startsWith('vpt-')) return true;
      }
    } else if (typeof cur.className === 'string' && /(?:^|\s)vpt-/.test(cur.className)) {
      return true;
    }
    cur = cur.parentElement || cur.parentNode || null;
  }
  return false;
}

export function createTranslator({
  getLocale,
  root = () => globalThis.document?.body,
  doc = () => globalThis.document,
  debounceMs = OBSERVER_DEBOUNCE_MS,
  maxNodesPerScan = MAX_NODES_PER_SCAN,
  maxTotalNodesPerPass = MAX_TOTAL_NODES_PER_PASS,
  chunkDelayMs = CHUNK_DELAY_MS,
  MutationObserverImpl = undefined,
  onError = (err) => recordError('translator', err),
}) {
  const records = new WeakMap(); // Text -> { orig, translated }
  const refs = new Set(); // WeakRef<Text>, so restoreTranslations() can iterate
  const queue = new Set();
  const nodeLimit = Number.isFinite(maxNodesPerScan) && maxNodesPerScan > 0 ? Math.floor(maxNodesPerScan) : MAX_NODES_PER_SCAN;
  const totalLimit =
    Number.isFinite(maxTotalNodesPerPass) && maxTotalNodesPerPass > 0
      ? Math.floor(maxTotalNodesPerPass)
      : MAX_TOTAL_NODES_PER_PASS;
  const delayMs = Number.isFinite(chunkDelayMs) && chunkDelayMs >= 0 ? Math.floor(chunkDelayMs) : CHUNK_DELAY_MS;
  let observer = null;
  let running = false;
  let isApplying = false;
  let passId = 0;
  let chunkTimer = null;
  let activePass = null;

  function cancelChunkedPass() {
    passId += 1;
    if (chunkTimer !== null) {
      clearTimeout(chunkTimer);
      chunkTimer = null;
    }
    activePass = null;
  }

  function withApplying(fn) {
    const outer = !isApplying;
    isApplying = true;
    try {
      return fn();
    } finally {
      if (outer) {
        try {
          observer?.takeRecords?.();
        } catch {
          /* ignore observer drain errors */
        }
        isApplying = false;
      }
    }
  }

  function translateNode(node) {
    if (!node || node.nodeType !== TEXT_NODE) return false;
    const parent = node.parentElement || node.parentNode;
    if (!parent || isOwnExtensionNode(node) || parent.closest?.(SKIP_SELECTOR)) return false;
    const locale = getLocale();
    const rec = records.get(node);
    const current = node.data;
    if (typeof current !== 'string' || !current.trim()) return false;
    // If the text is still our own translation, the original is what we stored;
    // otherwise the app (React) wrote fresh text and that is the new original.
    const orig = rec && current === rec.translated ? rec.orig : current;
    const result = translateUiString(orig, locale);
    if (result === null) {
      if (rec && current === rec.translated) {
        withApplying(() => {
          node.data = orig; // restore (e.g. switched to English)
        });
        if (rec.ref) refs.delete(rec.ref);
        records.delete(node);
      }
      return true;
    }
    if (result !== current) {
      withApplying(() => {
        node.data = result;
      });
    }
    if (!records.has(node)) {
      const ref = new WeakRef(node);
      refs.add(ref);
      records.set(node, { orig, translated: result, ref });
    } else {
      records.set(node, { orig, translated: result, ref: rec?.ref });
    }
    return true;
  }

  function createWalkerFor(start) {
    const d = doc();
    if (d && typeof d.createTreeWalker === 'function' && typeof globalThis.NodeFilter !== 'undefined') {
      const NF = globalThis.NodeFilter;
      return d.createTreeWalker(start, NF.SHOW_ELEMENT | NF.SHOW_TEXT, {
        acceptNode(n) {
          if (n.nodeType === ELEMENT_NODE) {
            if (isOwnExtensionNode(n) || n.matches?.(SKIP_SELECTOR)) return NF.FILTER_REJECT;
            return NF.FILTER_SKIP;
          }
          return typeof n.data === 'string' && n.data.trim() ? NF.FILTER_ACCEPT : NF.FILTER_REJECT;
        },
      });
    }
    return null;
  }

  function runChunk(pass) {
    if (!running || activePass !== pass || pass.id !== passId) return 0;
    let chunkScanned = 0;
    try {
      withApplying(() => {
        while (chunkScanned < nodeLimit && pass.totalScanned < totalLimit) {
          if (pass.walker) {
            if (pass.walker.currentNode?.isConnected === false) {
              pass.walker = null;
              pass.targetIdx += 1;
              continue;
            }
            const n = pass.walker.nextNode();
            if (!n) {
              pass.walker = null;
              pass.targetIdx += 1;
              continue;
            }
            chunkScanned += 1;
            pass.totalScanned += 1;
            translateNode(n);
            continue;
          }

          if (pass.stack) {
            if (pass.stack.length === 0) {
              pass.stack = null;
              pass.targetIdx += 1;
              continue;
            }
            const cur = pass.stack.pop();
            if (!cur || cur.isConnected === false || isOwnExtensionNode(cur)) continue;
            if (cur.nodeType === TEXT_NODE) {
              if (typeof cur.data === 'string' && cur.data.trim()) {
                chunkScanned += 1;
                pass.totalScanned += 1;
                translateNode(cur);
              }
              continue;
            }
            if (cur.nodeType === ELEMENT_NODE && cur.matches?.(SKIP_SELECTOR)) continue;
            const children = cur.childNodes;
            if (children && children.length) {
              for (let i = children.length - 1; i >= 0; i -= 1) pass.stack.push(children[i]);
            }
            continue;
          }

          if (pass.targetIdx >= pass.targets.length) break;
          const start = pass.targets[pass.targetIdx];
          if (!start || start.isConnected === false || isOwnExtensionNode(start)) {
            pass.targetIdx += 1;
            continue;
          }
          if (start.nodeType === TEXT_NODE) {
            pass.targetIdx += 1;
            if (typeof start.data === 'string' && start.data.trim()) {
              chunkScanned += 1;
              pass.totalScanned += 1;
              translateNode(start);
            }
            continue;
          }
          if (start.nodeType !== ELEMENT_NODE && start.nodeType !== DOCUMENT_NODE) {
            pass.targetIdx += 1;
            continue;
          }
          if (start.nodeType === ELEMENT_NODE && start.closest?.(SKIP_SELECTOR)) {
            pass.targetIdx += 1;
            continue;
          }

          const walker = createWalkerFor(start);
          if (walker) {
            pass.walker = walker;
          } else {
            pass.stack = [start];
          }
        }
      });

      const hasMore =
        pass.walker !== null ||
        (pass.stack !== null && pass.stack.length > 0) ||
        pass.targetIdx < pass.targets.length;

      if (hasMore && running && activePass === pass && pass.id === passId && pass.totalScanned < totalLimit) {
        chunkTimer = setTimeout(() => {
          chunkTimer = null;
          runChunk(pass);
        }, delayMs);
      } else if (activePass === pass) {
        activePass = null;
      }
      return chunkScanned;
    } catch (err) {
      if (activePass === pass) activePass = null;
      void onError(err);
      return 0;
    }
  }

  function applyTranslations(targets, { reset = false } = {}) {
    try {
      const list = (Array.isArray(targets) ? targets : [targets]).filter(Boolean);
      if (!list.length) return 0;
      if (!reset && activePass && activePass.id === passId) {
        for (const n of list) {
          if (n && n.isConnected !== false) activePass.targets.push(n);
        }
        return 0;
      }
      cancelChunkedPass();
      const pass = {
        id: passId,
        targets: list,
        targetIdx: 0,
        totalScanned: 0,
        walker: null,
        stack: null,
      };
      activePass = pass;
      return runChunk(pass);
    } catch (err) {
      cancelChunkedPass();
      void onError(err);
      return 0;
    }
  }

  function restoreTranslations() {
    try {
      withApplying(() => {
        for (const ref of refs) {
          const node = ref.deref();
          if (!node) continue;
          const rec = records.get(node);
          if (rec && node.data === rec.translated) node.data = rec.orig;
          records.delete(node);
        }
        refs.clear();
      });
    } catch (err) {
      void onError(err);
    }
  }

  function flush() {
    if (!running || queue.size === 0) return;
    const nodes = [...queue];
    queue.clear();
    applyTranslations(nodes);
  }

  const scheduleFlush = debounce(() => {
    if (!running) return;
    flush();
  }, debounceMs);

  return {
    start() {
      if (running) return;
      running = true;
      try {
        const body = root();
        if (!body) return;
        const ObserverCtor = MutationObserverImpl || globalThis.MutationObserver;
        if (typeof ObserverCtor === 'function') {
          observer = new ObserverCtor((mutations) => {
            try {
              if (!running || isApplying) return;
              let queued = false;
              for (const m of mutations || []) {
                if (!m || isOwnExtensionNode(m.target)) continue;
                if (m.type === 'characterData') {
                  queue.add(m.target);
                  queued = true;
                } else if (m.addedNodes) {
                  for (const added of m.addedNodes) {
                    if (!isOwnExtensionNode(added)) {
                      queue.add(added);
                      queued = true;
                    }
                  }
                }
              }
              if (queued) scheduleFlush();
            } catch (err) {
              void onError(err);
            }
          });
          observer.observe(body, { childList: true, subtree: true, characterData: true });
        }
        applyTranslations(body, { reset: true });
      } catch (err) {
        void onError(err);
      }
    },
    /** Re-translate everything for the current locale (language switch, or 'en' => restore). */
    refresh() {
      if (!running) return;
      try {
        for (const ref of [...refs]) {
          const n = ref.deref();
          if (!n) refs.delete(ref);
        }
        applyTranslations(root(), { reset: true });
      } catch (err) {
        void onError(err);
      }
    },
    stop() {
      running = false;
      cancelChunkedPass();
      try {
        observer?.disconnect();
      } catch (err) {
        void onError(err);
      }
      observer = null;
      queue.clear();
      restoreTranslations();
    },
    getTrackedCount() {
      return refs.size;
    },
  };
}
