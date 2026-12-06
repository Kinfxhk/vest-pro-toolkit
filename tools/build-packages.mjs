// Builds clean, ready-to-load Chrome (.zip) and Firefox (.xpi) MV3 packages into dist/.
// Usage: node tools/build-packages.mjs
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

const RUNTIME_ENTRIES = ['src', 'icons', 'LICENSE'];

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function getReleaseTag(chromeManifest) {
  const fromVersionName = typeof chromeManifest.version_name === 'string'
    ? chromeManifest.version_name.trim().split(/\s+/)[0]
    : '';
  const tag = fromVersionName && /^[\w.-]+$/.test(fromVersionName)
    ? fromVersionName
    : chromeManifest.version;
  return tag.startsWith('v') ? tag : `v${tag}`;
}

function copyRuntimeFiles(targetDir, manifestSourcePath) {
  mkdirSync(targetDir, { recursive: true });
  // Copy selected manifest as manifest.json inside the package
  writeFileSync(join(targetDir, 'manifest.json'), readFileSync(manifestSourcePath, 'utf8'));

  for (const entry of RUNTIME_ENTRIES) {
    const srcPath = join(ROOT, entry);
    if (!existsSync(srcPath)) {
      throw new Error(`Missing required runtime path: ${entry}`);
    }
    cpSync(srcPath, join(targetDir, entry), {
      recursive: true,
      filter: (p) => !basename(p).startsWith('.'),
    });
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
  const versionTag = getReleaseTag(chromeManifest);
  const releaseSemver = versionTag.replace(/^v/, '');
  if (
    chromeManifest.version !== firefoxManifest.version ||
    (pkg.version !== chromeManifest.version && pkg.version !== releaseSemver)
  ) {
    throw new Error(`Version mismatch: manifest.json (${chromeManifest.version}), manifest.firefox.json (${firefoxManifest.version}), package.json (${pkg.version})`);
  }
  const constantsSrc = readFileSync(join(ROOT, 'src/shared/constants.js'), 'utf8');
  if (!constantsSrc.includes(`EXT_VERSION = '${chromeManifest.version}'`)) {
    throw new Error(`Version mismatch: src/shared/constants.js EXT_VERSION does not match manifest.json (${chromeManifest.version})`);
  }
  if (!constantsSrc.includes(`RELEASE_TAG = '${versionTag}'`)) {
    throw new Error(`Version mismatch: src/shared/constants.js RELEASE_TAG does not match manifest.json (${versionTag})`);
  }
  if (!firefoxManifest.browser_specific_settings?.gecko?.id) {
    throw new Error('manifest.firefox.json is missing browser_specific_settings.gecko.id');
  }
  const hasBridge = (m) =>
    (m.web_accessible_resources || []).some((entry) => Array.isArray(entry.resources) && entry.resources.includes('src/content/vest-page-bridge.js'));
  if (!hasBridge(chromeManifest) || !hasBridge(firefoxManifest)) {
    throw new Error('Both manifests must expose src/content/vest-page-bridge.js in web_accessible_resources.');
  }
  if (!existsSync(join(ROOT, 'src/shared/chart-visuals.js'))) {
    throw new Error('Missing required Chart Visuals module: src/shared/chart-visuals.js');
  }
  if (!existsSync(join(ROOT, 'src/shared/currency.js'))) {
    throw new Error('Missing required Multi-Currency module: src/shared/currency.js');
  }
  if (!existsSync(join(ROOT, 'src/shared/magnetic-dock.js'))) {
    throw new Error('Missing required Magnetic Dock module: src/shared/magnetic-dock.js');
  }
  if (!existsSync(join(ROOT, 'src/shared/partner-codes.js'))) {
    throw new Error('Missing required Partner Codes module: src/shared/partner-codes.js');
  }
  if (!existsSync(join(ROOT, 'src/shared/mcp-config.js'))) {
    throw new Error('Missing required MCP Config module: src/shared/mcp-config.js');
  }
  if (!existsSync(join(ROOT, 'src/content/keep-awake.js'))) {
    throw new Error('Missing required Keep-Awake module: src/content/keep-awake.js');
  }
  if (!existsSync(join(ROOT, 'src/content/mcp-bridge.js'))) {
    throw new Error('Missing required MCP Bridge module: src/content/mcp-bridge.js');
  }
  if (!existsSync(join(ROOT, 'mcp/vest-mcp-server.mjs'))) {
    throw new Error('Missing required Local MCP Server: mcp/vest-mcp-server.mjs');
  }
  const EXPECTED_HOSTS = [
    'https://api.github.com/*',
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

  // Start clean
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });

  // 1. Chrome package: unwrapped folder + zip wrapping vest-pro-toolkit-chrome/ for 1-step Load unpacked
  copyRuntimeFiles(chromeDir, chromeManifestPath);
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
  copyRuntimeFiles(firefoxDir, firefoxManifestPath);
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
