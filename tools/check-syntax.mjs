// Syntax/consistency checker: parses every .json, runs `node --check` on every .js/.mjs,
// and verifies that every file referenced by manifest.json and manifest.firefox.json exists.
// Usage: node tools/check-syntax.mjs
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules', 'dist']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

function collectManifestRefs(manifest) {
  const refs = new Set();
  if (manifest.background?.service_worker) refs.add(manifest.background.service_worker);
  if (Array.isArray(manifest.background?.scripts)) {
    for (const s of manifest.background.scripts) refs.add(s);
  }
  if (manifest.action?.default_popup) refs.add(manifest.action.default_popup);
  for (const cs of manifest.content_scripts || []) {
    for (const x of [...(cs.js || []), ...(cs.css || [])]) refs.add(x);
  }
  for (const v of Object.values(manifest.icons || {})) refs.add(v);
  for (const v of Object.values(manifest.action?.default_icon || {})) refs.add(v);
  for (const group of manifest.web_accessible_resources || []) {
    for (const resource of group.resources) {
      if (resource.endsWith('/*.js')) {
        const dir = dirname(resource);
        const matches = files.map((file) => relative(root, file))
          .filter((file) => dirname(file) === dir && file.endsWith('.js'));
        if (matches.length) {
          for (const file of matches) refs.add(file);
          continue;
        }
      }
      refs.add(resource);
    }
  }
  return refs;
}

const files = walk(root);
const errors = [];
let jsCount = 0;
let jsonCount = 0;

for (const f of files) {
  const rel = relative(root, f);
  if (f.endsWith('.json')) {
    jsonCount += 1;
    try {
      JSON.parse(readFileSync(f, 'utf8'));
    } catch (e) {
      errors.push(`${rel}: invalid JSON (${e.message})`);
    }
  } else if (f.endsWith('.js') || f.endsWith('.mjs')) {
    jsCount += 1;
    const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
    if (r.status !== 0) errors.push(`${rel}: ${r.stderr.trim()}`);
  }
}

// Chrome manifest.json references
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const chromeRefs = collectManifestRefs(manifest);
for (const ref of chromeRefs) {
  if (ref && !existsSync(join(root, ref))) errors.push(`manifest.json references missing file: ${ref}`);
}

// Firefox manifest.firefox.json validation & references
const firefoxManifestPath = join(root, 'manifest.firefox.json');
let firefoxRefs = new Set();
if (!existsSync(firefoxManifestPath)) {
  errors.push('manifest.firefox.json is missing');
} else {
  const ff = JSON.parse(readFileSync(firefoxManifestPath, 'utf8'));
  if (ff.manifest_version !== 3) {
    errors.push(`manifest.firefox.json: manifest_version must be 3 (got ${ff.manifest_version})`);
  }
  const geckoId = ff.browser_specific_settings?.gecko?.id;
  if (typeof geckoId !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(geckoId)) {
    errors.push(`manifest.firefox.json: invalid or missing browser_specific_settings.gecko.id (${geckoId})`);
  }
  const minVer = ff.browser_specific_settings?.gecko?.strict_min_version;
  if (typeof minVer !== 'string' || !/^\d+\.\d+/.test(minVer)) {
    errors.push(`manifest.firefox.json: invalid or missing browser_specific_settings.gecko.strict_min_version (${minVer})`);
  }
  if (!Array.isArray(ff.background?.scripts) || ff.background.scripts.length === 0) {
    errors.push('manifest.firefox.json: background.scripts must be a non-empty array');
  }
  if (ff.background?.type !== 'module') {
    errors.push('manifest.firefox.json: background.type must be "module"');
  }
  if (ff.background?.service_worker !== undefined) {
    errors.push('manifest.firefox.json: must not contain Chrome-only background.service_worker');
  }
  if (ff.minimum_chrome_version !== undefined) {
    errors.push('manifest.firefox.json: must not contain Chrome-only minimum_chrome_version');
  }
  if (ff.version_name !== undefined) {
    errors.push('manifest.firefox.json: must not contain Chrome-only version_name');
  }
  firefoxRefs = collectManifestRefs(ff);
  for (const ref of firefoxRefs) {
    if (ref && !existsSync(join(root, ref))) errors.push(`manifest.firefox.json references missing file: ${ref}`);
  }
}

// popup.html references
const popupDir = join(root, 'src/popup');
const html = readFileSync(join(popupDir, 'popup.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (!existsSync(join(popupDir, m[1]))) errors.push(`popup.html references missing file: ${m[1]}`);
}

const totalRefs = chromeRefs.size + firefoxRefs.size;
console.log(`Checked ${jsCount} JS files, ${jsonCount} JSON files, ${totalRefs} manifest references (Chrome + Firefox).`);
if (errors.length) {
  console.error(errors.map((e) => `  ✗ ${e}`).join('\n'));
  process.exit(1);
}
console.log('✓ All syntax checks passed');
