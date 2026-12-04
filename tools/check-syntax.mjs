// Syntax/consistency checker: parses every .json, runs `node --check` on every .js/.mjs,
// and verifies that every file referenced by manifest.json exists.
// Usage: node tools/check-syntax.mjs
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['.git', 'node_modules']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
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

// manifest references
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const refs = new Set();
refs.add(manifest.background?.service_worker);
refs.add(manifest.action?.default_popup);
for (const cs of manifest.content_scripts || []) [...(cs.js || []), ...(cs.css || [])].forEach((x) => refs.add(x));
for (const v of Object.values(manifest.icons || {})) refs.add(v);
for (const v of Object.values(manifest.action?.default_icon || {})) refs.add(v);
for (const ref of refs) if (ref && !existsSync(join(root, ref))) errors.push(`manifest.json references missing file: ${ref}`);

// popup.html references
const popupDir = join(root, 'src/popup');
const html = readFileSync(join(popupDir, 'popup.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) if (!existsSync(join(popupDir, m[1]))) errors.push(`popup.html references missing file: ${m[1]}`);

console.log(`Checked ${jsCount} JS files, ${jsonCount} JSON files, ${refs.size} manifest references.`);
if (errors.length) {
  console.error(errors.map((e) => `  ✗ ${e}`).join('\n'));
  process.exit(1);
}
console.log('✓ All syntax checks passed');
