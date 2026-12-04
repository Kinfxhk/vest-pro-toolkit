// Privacy-preserving diagnostics & GitHub issue link builder.
// Pure module: zero telemetry, zero network requests, no DOM/chrome access at import time.
// Explicitly excludes all PII, account balances, followers, prices, positions, tokens, emails, and URL query strings.
import { GITHUB_REPO, THEMES, DEFAULT_THEME, VIEWPORT_MODES, DEFAULT_VIEWPORT_MODE } from './constants.js';
import { normalizeLocale, DEFAULT_LOCALE } from './i18n.js';
import { sanitizeErrorEntry } from './error-log.js';

export const MAX_DIAGNOSTICS_ERRORS = 8;

const FEATURE_FLAG_KEYS = Object.freeze([
  'hudVisible',
  'translationEnabled',
  'newsTranslateEnabled',
  'riskPanelEnabled',
  'watchlistEnabled',
  'redFolderEnabled',
  'copyMonitorEnabled',
  'autoBeEnabled',
  'tradeCopierEnabled',
  'couponSwapEnabled',
  'redFolderWarnBadge',
  'redFolderNotify',
]);

/**
 * Parse a coarse browser family + major version from User-Agent without keeping
 * full fingerprint details (OS build, patch numbers, architecture, WebKit strings).
 */
export function parseBrowserFamily(userAgent) {
  if (typeof userAgent !== 'string' || !userAgent.trim()) return 'Unknown';
  const ua = userAgent;
  const edge = ua.match(/\bEdgA?\/(\d+)/);
  if (edge) return `Edge ${edge[1]}`;
  const opera = ua.match(/\bOPR\/(\d+)/);
  if (opera) return `Opera ${opera[1]}`;
  const vivaldi = ua.match(/\bVivaldi\/(\d+)/);
  if (vivaldi) return `Vivaldi ${vivaldi[1]}`;
  const brave = ua.match(/\bBrave\/(\d+)/);
  if (brave) return `Brave ${brave[1]}`;
  const firefox = ua.match(/\bFirefox\/(\d+)/);
  if (firefox) return `Firefox ${firefox[1]}`;
  const chrome = ua.match(/\bChrome\/(\d+)/);
  if (chrome) return `Chrome ${chrome[1]}`;
  const chromium = ua.match(/\bChromium\/(\d+)/);
  if (chromium) return `Chromium ${chromium[1]}`;
  const safari = ua.match(/\bVersion\/(\d+)[^\s]*\s+Safari\//);
  if (safari) return `Safari ${safari[1]}`;
  return 'Other';
}

/**
 * Map a URL or pathname to a coarse category, stripping all query params,
 * hashes, IDs, referral codes, and account identifiers.
 */
export function categorizePath(currentPath) {
  if (typeof currentPath !== 'string' || !currentPath.trim()) return 'other';
  let path = currentPath.trim();
  // Strip protocol + host if a full URL was passed
  path = path.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '');
  // Strip query string and hash
  path = path.split(/[?#]/)[0].toLowerCase();
  const seg = path.split('/').filter(Boolean)[0] || '';
  if (!seg) return 'home';
  if (seg === 'trade' || seg === 'perp' || seg === 'perps' || seg === 'futures') return 'trade';
  if (seg === 'portfolio' || seg === 'account' || seg === 'positions' || seg === 'wallet') return 'portfolio';
  if (seg === 'checkout' || seg === 'signup' || seg === 'register' || seg === 'challenge' || seg === 'evaluation' || seg === 'billing') return 'checkout';
  if (seg === 'markets' || seg === 'market') return 'markets';
  if (seg === 'rewards' || seg === 'points' || seg === 'referrals' || seg === 'referral') return 'rewards';
  if (seg === 'leaderboard') return 'leaderboard';
  if (seg === 'settings') return 'settings';
  return 'other';
}

function sanitizeRecentErrors(recentErrors) {
  if (!Array.isArray(recentErrors) || recentErrors.length === 0) return [];
  return recentErrors
    .filter((e) => e && typeof e === 'object')
    .slice(-MAX_DIAGNOSTICS_ERRORS)
    .map((e) => sanitizeErrorEntry(e));
}

function sanitizeBridgeStatus(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    injected: r.injected === true,
    hasPrimarySession: r.hasPrimarySession === true,
    chartHookAttached: r.chartHookAttached === true,
    accountLockBlocking: r.accountLockBlocking === true,
  };
}

/**
 * Build a strictly non-PII diagnostics object.
 * NEVER includes accountBalance, followers, entryPrice, stopPrice, positions,
 * tokens, emails, or URL query strings.
 */
export function buildSanitizedDiagnostics({
  settings = {},
  manifestVersion = 'unknown',
  userAgent = '',
  currentPath = '',
  recentErrors = [],
  bridgeStatus = null,
} = {}) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const version = typeof manifestVersion === 'string' && /^[\w.+-]{1,32}$/.test(manifestVersion.trim()) ? manifestVersion.trim() : 'unknown';
  const locale = normalizeLocale(s.locale, DEFAULT_LOCALE);
  const theme = THEMES.includes(s.theme) ? s.theme : DEFAULT_THEME;
  const viewportMode = VIEWPORT_MODES.includes(s.viewportMode) ? s.viewportMode : DEFAULT_VIEWPORT_MODE;

  const featureFlags = {};
  for (const key of FEATURE_FLAG_KEYS) {
    featureFlags[key] = s[key] === true;
  }

  const out = {
    extensionVersion: version,
    browserFamily: parseBrowserFamily(userAgent),
    locale,
    theme,
    viewportMode,
    featureFlags,
    pathCategory: categorizePath(currentPath),
    bridgeStatus: sanitizeBridgeStatus(bridgeStatus),
  };

  const scrubbedErrors = sanitizeRecentErrors(recentErrors);
  if (scrubbedErrors.length > 0) {
    out.recentErrors = scrubbedErrors;
  }
  return out;
}

/** Format sanitized diagnostics as a readable markdown block (safe to paste publicly). */
export function formatDiagnosticsMarkdown(diagnostics, recentErrors) {
  const d = diagnostics && typeof diagnostics === 'object' ? diagnostics : buildSanitizedDiagnostics();
  const flags = d.featureFlags && typeof d.featureFlags === 'object' ? d.featureFlags : {};
  const enabledFlags = Object.entries(flags)
    .filter(([, v]) => v === true)
    .map(([k]) => k);
  const scrubbedErrors = sanitizeRecentErrors(recentErrors !== undefined ? recentErrors : d.recentErrors);
  const bridgeStatus = sanitizeBridgeStatus(d.bridgeStatus);

  const payload = {
    extensionVersion: d.extensionVersion || 'unknown',
    browserFamily: d.browserFamily || 'Unknown',
    locale: d.locale || DEFAULT_LOCALE,
    theme: d.theme || DEFAULT_THEME,
    viewportMode: d.viewportMode || DEFAULT_VIEWPORT_MODE,
    pathCategory: d.pathCategory || 'other',
    featureFlags: flags,
    bridgeStatus,
  };
  if (scrubbedErrors.length > 0) {
    payload.recentErrors = scrubbedErrors;
  }

  const lines = [
    '### Anonymous Diagnostics (No PII / No Account Data)',
    '',
    `- **Extension Version:** ${payload.extensionVersion}`,
    `- **Browser:** ${payload.browserFamily}`,
    `- **Locale:** ${payload.locale}`,
    `- **Theme:** ${payload.theme}`,
    `- **Viewport Mode:** ${payload.viewportMode}`,
    `- **Page Area:** ${payload.pathCategory}`,
    `- **Bridge Status:** injected=${bridgeStatus.injected}, session=${bridgeStatus.hasPrimarySession}, chartHook=${bridgeStatus.chartHookAttached}, lockBlocking=${bridgeStatus.accountLockBlocking}`,
    `- **Enabled Features:** ${enabledFlags.length ? enabledFlags.join(', ') : 'none'}`,
  ];

  if (scrubbedErrors.length > 0) {
    lines.push('', '#### Recent Local Errors (scrubbed)', '');
    for (const err of scrubbedErrors) {
      const srcSuffix = err.source ? ` (\`${err.source}\`)` : '';
      lines.push(`- \`${err.ts}\` [${err.module}] ${err.type}: ${err.message}${srcSuffix}`);
    }
  }

  lines.push('', '```json', JSON.stringify(payload, null, 2), '```');
  return lines.join('\n');
}

const VALID_REPO_SLUG = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * Build a pre-filled GitHub New Issue URL containing only the sanitized diagnostics block.
 * Opened only on explicit user click; never contacted programmatically.
 */
export function buildGitHubIssueUrl(diagnostics, repoSlug = GITHUB_REPO) {
  const slug = typeof repoSlug === 'string' && VALID_REPO_SLUG.test(repoSlug.trim()) ? repoSlug.trim() : GITHUB_REPO;
  const diagMd = formatDiagnosticsMarkdown(diagnostics);
  const body = [
    '### What happened?',
    '<!-- Please describe the issue or suggestion. Do NOT include API keys, tokens, or personal data. -->',
    '',
    '### Steps to reproduce',
    '1. ',
    '2. ',
    '',
    diagMd,
  ].join('\n');

  const params = new URLSearchParams({
    labels: 'bug',
    title: '[Bug]: ',
    body,
  });
  return `https://github.com/${slug}/issues/new?${params.toString()}`;
}
