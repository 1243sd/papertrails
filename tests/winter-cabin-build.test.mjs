import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('builds the complete public cabin under the game asset prefix', () => {
  const build = spawnSync(process.execPath, ['scripts/build-winter-cabin.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr || build.stdout);
  const output = path.join(root, 'public/winter-cabin');
  const html = fs.readFileSync(path.join(output, 'index.html'), 'utf8');
  assert.match(html, /src="\.\/assets\/app\.js"/);
  assert.match(html, /src="\.\/personal\.js"/);
  assert.match(fs.readFileSync(path.join(output, 'assets/app.js'), 'utf8'), /papertrails-cabin/);
  const resources = path.join(root, 'vendor/christmas-cabin/public');
  for (const entry of fs.readdirSync(resources, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const relative = path.relative(resources, path.join(entry.parentPath, entry.name));
    assert.deepEqual(fs.readFileSync(path.join(output, relative)), fs.readFileSync(path.join(resources, relative)), relative);
  }
  assert.ok(fs.existsSync(path.join(output, 'LICENSE')));
  assert.ok(!fs.existsSync(path.join(output, 'private')));
});

test('rebuilds while a development server watches the generated asset directory', () => {
  const output = path.join(root, 'public/winter-cabin');
  const existing = fs.statSync(output).ino;
  const removedTrack = path.join(output, 'obsolete-record.mp3');
  fs.writeFileSync(removedTrack, 'stale generated asset');
  const watcher = fs.watch(output, { recursive: true }, () => {});
  try {
    const build = spawnSync(process.execPath, ['scripts/build-winter-cabin.mjs'], { cwd: root, encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    assert.equal(fs.statSync(output).ino, existing, 'do not rename a watched asset directory');
    assert.ok(!fs.existsSync(removedTrack), 'remove stale generated files after rebuilding');
  } finally {
    watcher.close();
  }
});
