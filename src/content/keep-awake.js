// Anti-Tab-Sleep / Keep-Awake module.
// Pure import: zero top-level DOM / navigator / chrome access (100% unit-testable in Node).
// Zero network calls, zero audio, 100% clean teardown on stop().
import { MSG } from '../shared/constants.js';
import { recordError } from '../shared/error-log.js';

export const HEARTBEAT_INTERVAL_MS = 25_000;
export const KEEP_AWAKE_LOCK_NAME = 'vpt-keep-awake';
export const CHROME_PERFORMANCE_SETTINGS_URL = 'chrome://settings/performance';

/**
 * Create a Keep-Awake controller combining:
 * 1. Screen Wake Lock (`navigator.wakeLock?.request('screen')`) when visible, re-acquired on visibilitychange.
 * 2. Harmless Web Lock (`navigator.locks?.request('vpt-keep-awake', ...)`) released cleanly on stop().
 * 3. Local MV3 Service Worker heartbeat (`MSG.heartbeat`) every 25s.
 */
export function createKeepAwake({
  doc = () => globalThis.document,
  nav = () => globalThis.navigator,
  runtime = () => globalThis.chrome?.runtime,
  heartbeatIntervalMs = HEARTBEAT_INTERVAL_MS,
  setIntervalFn = (...args) => globalThis.setInterval(...args),
  clearIntervalFn = (id) => globalThis.clearInterval(id),
  onError = (err) => recordError('keep-awake', err),
} = {}) {
  let running = false;
  let wakeSentinel = null;
  let wakeRequestInFlight = false;
  let releaseWebLock = null;
  let webLockAbort = null;
  let heartbeatTimer = null;
  let visibilityAttached = false;
  let lastHeartbeatAt = 0;

  async function acquireWakeLock() {
    if (!running || wakeSentinel || wakeRequestInFlight) return;
    const d = typeof doc === 'function' ? doc() : doc;
    if (d && d.visibilityState && d.visibilityState !== 'visible') return;
    const n = typeof nav === 'function' ? nav() : nav;
    if (!n?.wakeLock || typeof n.wakeLock.request !== 'function') return;
    wakeRequestInFlight = true;
    try {
      const sentinel = await n.wakeLock.request('screen');
      if (!running) {
        try {
          await sentinel?.release?.();
        } catch {
          /* ignore release race */
        }
        return;
      }
      wakeSentinel = sentinel;
      if (typeof sentinel?.addEventListener === 'function') {
        sentinel.addEventListener(
          'release',
          () => {
            if (wakeSentinel === sentinel) wakeSentinel = null;
          },
          { once: true },
        );
      }
    } catch {
      // Browser may deny wake lock when page is unfocused or under battery saver; fail silently.
    } finally {
      wakeRequestInFlight = false;
    }
  }

  function releaseWakeLock() {
    const s = wakeSentinel;
    wakeSentinel = null;
    if (s && typeof s.release === 'function') {
      try {
        Promise.resolve(s.release()).catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }

  function acquireWebLock() {
    if (!running || releaseWebLock) return;
    const n = typeof nav === 'function' ? nav() : nav;
    if (!n?.locks || typeof n.locks.request !== 'function') return;
    try {
      const ctrl = typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null;
      webLockAbort = ctrl;
      const holdPromise = () =>
        new Promise((resolve) => {
          if (!running) {
            resolve();
            return;
          }
          releaseWebLock = resolve;
        });
      const req = ctrl
        ? n.locks.request(KEEP_AWAKE_LOCK_NAME, { signal: ctrl.signal }, holdPromise)
        : n.locks.request(KEEP_AWAKE_LOCK_NAME, holdPromise);
      Promise.resolve(req).catch(() => {
        /* ignore AbortError or unsupported lock environment */
      });
    } catch {
      /* ignore */
    }
  }

  function releaseHeldWebLock() {
    if (typeof releaseWebLock === 'function') {
      const fn = releaseWebLock;
      releaseWebLock = null;
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
    if (webLockAbort) {
      const ctrl = webLockAbort;
      webLockAbort = null;
      try {
        ctrl.abort();
      } catch {
        /* ignore */
      }
    }
  }

  function sendHeartbeat() {
    if (!running) return;
    const rt = typeof runtime === 'function' ? runtime() : runtime;
    if (!rt || typeof rt.sendMessage !== 'function') return;
    if ('id' in rt && !rt.id) return;
    try {
      lastHeartbeatAt = Date.now();
      Promise.resolve(rt.sendMessage({ type: MSG.heartbeat })).catch(() => {
        /* ignore transient SW wake / invalidated context */
      });
    } catch {
      /* ignore */
    }
  }

  function onVisibilityChange() {
    if (!running) return;
    const d = typeof doc === 'function' ? doc() : doc;
    if (d?.visibilityState === 'visible') {
      void acquireWakeLock();
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      try {
        const d = typeof doc === 'function' ? doc() : doc;
        if (d && typeof d.addEventListener === 'function' && !visibilityAttached) {
          d.addEventListener('visibilitychange', onVisibilityChange);
          visibilityAttached = true;
        }
        void acquireWakeLock();
        acquireWebLock();
        sendHeartbeat();
        const interval =
          Number.isFinite(heartbeatIntervalMs) && heartbeatIntervalMs > 0
            ? Math.floor(heartbeatIntervalMs)
            : HEARTBEAT_INTERVAL_MS;
        heartbeatTimer = setIntervalFn(sendHeartbeat, interval);
      } catch (err) {
        void onError(err);
      }
    },

    stop() {
      if (!running && !wakeSentinel && !releaseWebLock && !heartbeatTimer && !visibilityAttached) return;
      running = false;
      try {
        if (heartbeatTimer !== null) {
          clearIntervalFn(heartbeatTimer);
          heartbeatTimer = null;
        }
        const d = typeof doc === 'function' ? doc() : doc;
        if (visibilityAttached && d && typeof d.removeEventListener === 'function') {
          d.removeEventListener('visibilitychange', onVisibilityChange);
        }
        visibilityAttached = false;
        releaseWakeLock();
        releaseHeldWebLock();
      } catch (err) {
        void onError(err);
      }
    },

    isRunning() {
      return running;
    },

    getState() {
      return {
        running,
        hasWakeLock: Boolean(wakeSentinel),
        hasWebLock: Boolean(releaseWebLock || webLockAbort),
        hasHeartbeatTimer: heartbeatTimer !== null,
        lastHeartbeatAt,
      };
    },
  };
}
