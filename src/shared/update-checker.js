// Read-only, notification-only new version update checker.
// Strictly zero auto-download, zero auto-update, zero auto-open, zero telemetry, zero cookies.
// Pure ES module (safe to import in Node unit tests; fetch & storage are injectable).
import { URLS, CACHE_KEYS, GITHUB_REPO, RELEASE_TAG, REFRESH_MINUTES } from './constants.js';

export const GITHUB_RELEASES_API_URL = URLS.githubReleases;
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases`;
export const UPDATE_STATE_KEY = CACHE_KEYS.updateState;
export const UPDATE_CHECK_INTERVAL_MS = REFRESH_MINUTES.updateCheck * 60 * 1000;

const SEMVER_RE = /^(\d+)\.(\d+)(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/;
const ALLOWED_GITHUB_RELEASE_PREFIX = `https://github.com/${GITHUB_REPO.toLowerCase()}/`;

/**
 * Parse a SemVer-like tag or version string (e.g. "v1.0.0-beta.1", "1.0.0", "v1.0.1-beta.2").
 * Returns { major, minor, patch, prerelease: (number|string)[] } or null if invalid.
 */
export function parseVersion(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Support Chrome version_name strings like "1.0.0-beta.1 (Public Beta)"
  const firstToken = trimmed.split(/\s+/)[0];
  const noLeadingV = firstToken.replace(/^v/i, '');
  const withoutBuild = noLeadingV.split('+')[0];
  const match = withoutBuild.match(SEMVER_RE);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = match[3] !== undefined ? Number(match[3]) : 0;
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }

  let prerelease = [];
  if (match[4]) {
    const parts = match[4].split('.');
    if (parts.some((p) => !p)) return null;
    prerelease = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : p.toLowerCase()));
  }

  return { major, minor, patch, prerelease };
}

/**
 * SemVer 2.0.0 comparator:
 *  - Returns 1 if a > b, -1 if a < b, 0 if equal (or either side is invalid).
 *  - Stable release > prerelease of same core version (1.0.0 > 1.0.0-beta.1).
 *  - Prerelease numeric identifiers compare numerically (1.0.0-beta.10 > 1.0.0-beta.2).
 */
export function compareVersions(a, b) {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  if (!va || !vb) return 0;

  if (va.major !== vb.major) return va.major > vb.major ? 1 : -1;
  if (va.minor !== vb.minor) return va.minor > vb.minor ? 1 : -1;
  if (va.patch !== vb.patch) return va.patch > vb.patch ? 1 : -1;

  const aHasPre = va.prerelease.length > 0;
  const bHasPre = vb.prerelease.length > 0;
  if (!aHasPre && !bHasPre) return 0;
  if (!aHasPre && bHasPre) return 1; // stable > prerelease
  if (aHasPre && !bHasPre) return -1; // prerelease < stable

  const len = Math.max(va.prerelease.length, vb.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const ai = va.prerelease[i];
    const bi = vb.prerelease[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = typeof ai === 'number';
    const bNum = typeof bi === 'number';
    if (aNum && bNum) return ai > bi ? 1 : -1;
    if (aNum && !bNum) return -1; // SemVer: numeric < non-numeric
    if (!aNum && bNum) return 1;
    return ai > bi ? 1 : -1;
  }
  return 0;
}

/** Return true strictly when latestTag is a valid version strictly greater than currentVersion. */
export function isNewerVersion(latestTag, currentVersion = RELEASE_TAG) {
  if (!parseVersion(latestTag) || !parseVersion(currentVersion)) return false;
  return compareVersions(latestTag, currentVersion) > 0;
}

/** Validate that a release URL points strictly to this repository on GitHub (HTTPS). */
export function sanitizeReleaseUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return GITHUB_RELEASES_PAGE_URL;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' || parsed.host.toLowerCase() !== 'github.com') {
      return GITHUB_RELEASES_PAGE_URL;
    }
    if (!parsed.href.toLowerCase().startsWith(ALLOWED_GITHUB_RELEASE_PREFIX)) {
      return GITHUB_RELEASES_PAGE_URL;
    }
    return parsed.href;
  } catch {
    return GITHUB_RELEASES_PAGE_URL;
  }
}

/** Produce a compact plain-text summary from a GitHub release object (never HTML). */
function extractSummary(release) {
  const rawName = typeof release?.name === 'string' ? release.name.trim() : '';
  if (rawName) return rawName.replace(/\s+/g, ' ').slice(0, 140);
  const rawBody = typeof release?.body === 'string' ? release.body : '';
  const firstLine = rawBody
    .split(/\r?\n/)
    .map((line) => line.replace(/^[#>*\-\s]+/, '').trim())
    .find(Boolean);
  return firstLine ? firstLine.replace(/\s+/g, ' ').slice(0, 140) : '';
}

/**
 * Pick the newest non-draft release from the GitHub Releases API array (including prereleases).
 * Returns { latestTag, releaseUrl, publishedAt, summary } or null if no valid release exists.
 */
export function selectLatestRelease(releases) {
  if (!Array.isArray(releases)) return null;
  let best = null;
  let bestTime = -Infinity;

  for (const rel of releases) {
    if (!rel || typeof rel !== 'object') continue;
    if (rel.draft === true) continue;
    const tag = typeof rel.tag_name === 'string' ? rel.tag_name.trim() : '';
    if (!tag || !parseVersion(tag)) continue;

    const ts = Date.parse(rel.published_at || rel.created_at || '') || 0;
    if (!best) {
      best = rel;
      bestTime = ts;
      continue;
    }
    const cmp = compareVersions(tag, best.tag_name);
    if (cmp > 0 || (cmp === 0 && ts > bestTime)) {
      best = rel;
      bestTime = ts;
    }
  }

  if (!best) return null;
  return {
    latestTag: best.tag_name.trim().slice(0, 64),
    releaseUrl: sanitizeReleaseUrl(best.html_url),
    publishedAt: typeof best.published_at === 'string' ? best.published_at : null,
    summary: extractSummary(best),
  };
}

/** True only when settings.features.updateNotifier is explicitly true. */
export function isUpdateNotifierEnabled(settings) {
  return !!settings && typeof settings === 'object' && settings.features?.updateNotifier === true;
}

/**
 * Decide whether the UI should show the non-intrusive update banner.
 * Respects:
 *   1. settings.features.updateNotifier === true
 *   2. updateState.hasUpdate === true
 *   3. updateState.latestTag !== settings.dismissedUpdateVersion
 *   4. latestTag is still newer than currentVersion (guards stale cache after manual upgrade)
 */
export function shouldShowUpdateBanner(settings, updateState, currentVersion = RELEASE_TAG) {
  if (!isUpdateNotifierEnabled(settings)) return false;
  if (!updateState || updateState.hasUpdate !== true) return false;
  const latestTag = typeof updateState.latestTag === 'string' ? updateState.latestTag.trim() : '';
  if (!latestTag) return false;
  const dismissed = typeof settings.dismissedUpdateVersion === 'string' ? settings.dismissedUpdateVersion.trim() : '';
  if (dismissed && latestTag === dismissed) return false;
  return isNewerVersion(latestTag, currentVersion);
}

function defaultArea() {
  return globalThis.chrome?.storage?.local;
}

/** Read cached update state from chrome.storage.local (key: vpt_update_state). */
export async function getCachedUpdateState(area = defaultArea()) {
  if (!area?.get) return null;
  const res = await area.get([UPDATE_STATE_KEY]);
  const state = res?.[UPDATE_STATE_KEY];
  return state && typeof state === 'object' ? state : null;
}

/**
 * Perform a strictly read-only, cookie-less GET check against GitHub Releases.
 * - NEVER downloads files, NEVER auto-updates, NEVER opens tabs.
 * - NEVER sends any request if settings.features.updateNotifier === false (or termsAccepted === false).
 * - Respects the 12-hour cache window unless force === true.
 * - Returns { hasUpdate, latestTag, releaseUrl, publishedAt, summary }.
 */
export async function checkForUpdates({
  settings,
  currentVersion = RELEASE_TAG,
  fetchImpl = globalThis.fetch,
  area = defaultArea(),
  now = Date.now,
  force = false,
  timeoutMs = 12_000,
} = {}) {
  const empty = {
    hasUpdate: false,
    latestTag: null,
    releaseUrl: GITHUB_RELEASES_PAGE_URL,
    publishedAt: null,
    summary: '',
  };

  // Respect user opt-out and consent strictly before any network call.
  if (settings) {
    if (settings.termsAccepted === false) return empty;
    if (!isUpdateNotifierEnabled(settings)) return empty;
  }

  // Throttle to at most once every 12 hours unless force === true.
  const nowMs = now();
  if (!force && area?.get) {
    const cached = await getCachedUpdateState(area);
    if (cached && typeof cached.checkedAt === 'number' && nowMs - cached.checkedAt < UPDATE_CHECK_INTERVAL_MS) {
      const latestTag = typeof cached.latestTag === 'string' ? cached.latestTag : null;
      return {
        hasUpdate: latestTag ? isNewerVersion(latestTag, currentVersion) : false,
        latestTag,
        releaseUrl: sanitizeReleaseUrl(cached.releaseUrl),
        publishedAt: typeof cached.publishedAt === 'string' ? cached.publishedAt : null,
        summary: typeof cached.summary === 'string' ? cached.summary : '',
      };
    }
  }

  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch unavailable for update check');
  }

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  let json;
  try {
    // Public read-only GET with credentials: 'omit' (zero cookies, zero auth).
    const res = await fetchImpl(GITHUB_RELEASES_API_URL, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
      signal: ctrl?.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for api.github.com`);
    json = await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }

  const latest = selectLatestRelease(json);
  const result = {
    hasUpdate: latest ? isNewerVersion(latest.latestTag, currentVersion) : false,
    latestTag: latest ? latest.latestTag : null,
    releaseUrl: latest ? latest.releaseUrl : GITHUB_RELEASES_PAGE_URL,
    publishedAt: latest ? latest.publishedAt : null,
    summary: latest ? latest.summary : '',
  };

  if (area?.set) {
    await area.set({
      [UPDATE_STATE_KEY]: {
        checkedAt: nowMs,
        latestTag: result.latestTag,
        releaseUrl: result.releaseUrl,
        hasUpdate: result.hasUpdate,
        publishedAt: result.publishedAt,
        summary: result.summary,
      },
    });
  }

  return result;
}
