// Independently enumerate the runtime tree, then compare every archived byte.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { EXT_VERSION, RELEASE_TAG } from '../src/shared/constants.js';
import { DEFAULT_SETTINGS } from '../src/shared/settings.js';
import { MCP_SERVER_VERSION } from '../mcp/vest-mcp-server.mjs';

assert.equal(DEFAULT_SETTINGS.hudCollapsed, true);
assert.equal(MCP_SERVER_VERSION, EXT_VERSION);
const runtime = ['manifest.json', 'LICENSE'];
for (const dir of ['src', 'icons']) {
  for (const name of readdirSync(dir, { recursive: true })) {
    if (/(^|\/)\./.test(name)) continue;
    if (/\.(js|css|html|png)$/.test(name)) runtime.push(dir + '/' + name);
  }
}

for (const [suffix, prefix, manifest] of [
  ['chrome.zip', 'vest-pro-toolkit-chrome/', 'manifest.json'],
  ['cws-upload.zip', '', 'manifest.json'],
  ['firefox.xpi', '', 'manifest.firefox.json'],
]) {
  const archive = 'dist/vest-pro-toolkit-' + RELEASE_TAG + '-' + suffix;
  const expected = runtime.map((name) => prefix + name);
  const directories = new Set();
  for (const name of expected) {
    for (const match of name.matchAll(/\//g)) directories.add(name.slice(0, match.index + 1));
  }
  const names = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trimEnd().split('\n');
  assert.deepEqual(names.sort(), [...expected, ...directories].sort(), archive);
  for (const file of runtime) {
    const source = file === 'manifest.json' ? manifest : file;
    const bytes = execFileSync('unzip', ['-p', archive, prefix + file]);
    assert.ok(bytes.equals(readFileSync(source)), archive + ' differs from ' + source);
    if (file === 'manifest.json') assert.equal(JSON.parse(bytes).version, EXT_VERSION);
    if (file === 'src/shared/settings.js') assert.match(bytes.toString(), /hudCollapsed: true/);
  }
  console.log('✓', archive, 'matches all', runtime.length, 'runtime files');
}
