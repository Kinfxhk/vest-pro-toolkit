// Builds clean, ready-to-load Chrome (.zip) and Firefox (.xpi) MV3 packages into dist/.
// Usage: node tools/build-packages.mjs
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, lstatSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { EXT_VERSION, EXTENSION_VERSION, RELEASE_TAG } from '../src/shared/constants.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

// Keep backups, local files and developer tools out of browser distributions.
const RUNTIME_ENTRIES = [
  'LICENSE',
  'src/background.js',
  'src/content/account-lock.js',
  'src/content/auto-be.js',
  'src/content/consent.js',
  'src/content/copy-monitor.js',
  'src/content/coupon-swap.js',
  'src/content/dom-utils.js',
  'src/content/keep-awake.js',
  'src/content/layout-coordinator.js',
  'src/content/loader.js',
  'src/content/main.js',
  'src/content/mcp-bridge.js',
  'src/content/news-translator.js',
  'src/content/page-readers.js',
  'src/content/phase2-panels.js',
  'src/content/red-folder.js',
  'src/content/risk-panel.js',
  'src/content/styles.css',
  'src/content/trade-copier.js',
  'src/content/translator.js',
  'src/content/vest-live-adapter.js',
  'src/content/vest-page-bridge.js',
  'src/content/viewport-mode.js',
  'src/content/workspace-panel.js',
  'src/popup/popup.css',
  'src/popup/popup.html',
  'src/popup/popup.js',
  'src/shared/chart-visuals.js',
  'src/shared/constants.js',
  'src/shared/copy-monitor-state.js',
  'src/shared/currency.js',
  'src/shared/data-sources.js',
  'src/shared/diagnostics.js',
  'src/shared/discipline-lock.js',
  'src/shared/econ-calendar.js',
  'src/shared/error-log.js',
  'src/shared/format.js',
  'src/shared/glossary.js',
  'src/shared/i18n.js',
  'src/shared/layout-manager.js',
  'src/shared/magnetic-dock.js',
  'src/shared/master-lock.js',
  'src/shared/mcp-config.js',
  'src/shared/news-translate.js',
  'src/shared/offline-macro-schedule.js',
  'src/shared/page-storage.js',
  'src/shared/partner-codes.js',
  'src/shared/risk-math.js',
  'src/shared/settings.js',
  'src/shared/watchlist-presets.js',
  'src/shared/workspaces.js',
];

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function copyRuntimeFiles(targetDir, manifestSourcePath, icons) {
  rmSync(targetDir, { recursive: true, force: true });
  mkdirSync(targetDir, { recursive: true });
  copyFileSync(manifestSourcePath, join(targetDir, 'manifest.json'));
  for (const entry of [...RUNTIME_ENTRIES, ...Object.values(icons)]) {
    const srcPath = join(ROOT, entry);
    if (!lstatSync(srcPath).isFile()) throw new Error('Invalid runtime file: ' + entry);
    const dest = join(targetDir, entry);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(srcPath, dest);
  }
}

function runZip({ cwd, archivePath, targets }) {
  rmSync(archivePath, { force: true });
  const args = ['-r', '-q', '-X', archivePath, ...targets];
  const res = spawnSync('zip', args, { cwd, encoding: 'utf8' });
  if (res.error) {
    throw new Error(`Failed to execute 'zip': ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(`zip failed (${res.status}): ${(res.stderr || res.stdout || '').trim()}`);
  }
  const size = statSync(archivePath).size;
  if (size <= 0) throw new Error(`Created empty archive: ${archivePath}`);
  return size;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function main() {
  const chromeManifestPath = join(ROOT, 'manifest.json');
  const firefoxManifestPath = join(ROOT, 'manifest.firefox.json');

  const chromeManifest = readJson(chromeManifestPath);
  const firefoxManifest = readJson(firefoxManifestPath);
  const pkg = readJson(join(ROOT, 'package.json'));

  if (chromeManifest.manifest_version !== 3 || firefoxManifest.manifest_version !== 3) {
    throw new Error('Both manifest.json and manifest.firefox.json must be Manifest V3.');
  }
  const versionTag = RELEASE_TAG;
  const parts = EXT_VERSION.split('.');
  if (parts.length > 4 || !parts.every((n) => /^(0|[1-9]\d*)$/.test(n) && Number(n) <= 65535)
      || !parts.some(Number)) {
    throw new Error('Invalid extension version: ' + EXT_VERSION);
  }
  if ([pkg.version, chromeManifest.version, firefoxManifest.version, EXTENSION_VERSION]
    .some((version) => version !== EXT_VERSION) || versionTag !== 'v' + EXT_VERSION) {
    throw new Error('Package, browser and source release versions must match.');
  }
  if (!firefoxManifest.browser_specific_settings?.gecko?.id) {
    throw new Error('manifest.firefox.json is missing browser_specific_settings.gecko.id');
  }
  const hasBridge = (m) =>
    (m.web_accessible_resources || []).some((entry) => Array.isArray(entry.resources) && entry.resources.includes('src/content/vest-page-bridge.js'));
  if (!hasBridge(chromeManifest) || !hasBridge(firefoxManifest)) {
    throw new Error('Both manifests must expose src/content/vest-page-bridge.js in web_accessible_resources.');
  }
  if (!existsSync(join(ROOT, 'mcp/vest-mcp-server.mjs'))) {
    throw new Error('Missing required Local MCP Server: mcp/vest-mcp-server.mjs');
  }
  const EXPECTED_HOSTS = [
    'https://next.vestmarkets.com/*',
    'https://propfirmsdrama.com/*',
    'https://server-prod.hz.vestmarkets.com/*',
  ];
  const sameHosts = (m) =>
    JSON.stringify([...(m.host_permissions || [])].sort()) === JSON.stringify(EXPECTED_HOSTS);
  if (!sameHosts(chromeManifest) || !sameHosts(firefoxManifest)) {
    throw new Error('Manifest host_permissions changed unexpectedly; zero extra cross-site host permissions are allowed.');
  }

  const chromeDirName = 'vest-pro-toolkit-chrome';
  const firefoxDirName = 'vest-pro-toolkit-firefox';
  const chromeDir = join(DIST, chromeDirName);
  const firefoxDir = join(DIST, firefoxDirName);
  const chromeZip = join(DIST, `vest-pro-toolkit-${versionTag}-chrome.zip`);
  const cwsZip = join(DIST, `vest-pro-toolkit-${versionTag}-cws-upload.zip`);
  const firefoxXpi = join(DIST, `vest-pro-toolkit-${versionTag}-firefox.xpi`);

  // Replace only this build's output. Leave unrelated files in dist alone.
  mkdirSync(DIST, { recursive: true });

  // 1. Chrome package: unwrapped folder + zip wrapping vest-pro-toolkit-chrome/ for 1-step Load unpacked
  copyRuntimeFiles(chromeDir, chromeManifestPath, chromeManifest.icons);
  const chromeBytes = runZip({
    cwd: DIST,
    archivePath: chromeZip,
    targets: [chromeDirName],
  });

  // 1b. Chrome Web Store upload zip: manifest.json at archive root (required by CWS Developer Dashboard)
  const cwsBytes = runZip({
    cwd: chromeDir,
    archivePath: cwsZip,
    targets: ['.'],
  });

  // 2. Firefox package: unwrapped folder + .xpi with manifest.json at archive root (required by Firefox)
  copyRuntimeFiles(firefoxDir, firefoxManifestPath, firefoxManifest.icons);
  const firefoxBytes = runZip({
    cwd: firefoxDir,
    archivePath: firefoxXpi,
    targets: ['.'],
  });

  console.log('✓ Built extension packages in dist/:');
  console.log(`  - ${chromeDirName}/`);
  console.log(`  - ${basename(chromeZip)} (${formatKb(chromeBytes)}) [Load Unpacked]`);
  console.log(`  - ${basename(cwsZip)} (${formatKb(cwsBytes)}) [Chrome Web Store Upload]`);
  console.log(`  - ${firefoxDirName}/`);
  console.log(`  - ${basename(firefoxXpi)} (${formatKb(firefoxBytes)})`);
}

main();
