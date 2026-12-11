import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const cabin = join(root, 'vendor', 'christmas-cabin');
const output = join(root, 'public', 'winter-cabin');
const vite = join(cabin, 'node_modules', 'vite', 'bin', 'vite.js');
const tsc = join(cabin, 'node_modules', 'typescript', 'bin', 'tsc');
if (!existsSync(vite) || !existsSync(tsc)) {
  throw new Error('Install the cabin dependencies with npm ci --prefix vendor/christmas-cabin.');
}

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: cabin, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Cabin build failed.');
}

function filesIn(directory) {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)));
}

function publish(build) {
  if (!existsSync(output)) {
    renameSync(build, output);
    return;
  }

  // Windows can lock the watched directory. Replace changed files in place and publish the entry last.
  const files = new Set(filesIn(build));
  for (const file of [...files].filter((name) => name !== 'index.html').concat('index.html')) {
    const source = join(build, file);
    const target = join(output, file);
    if (existsSync(target) && readFileSync(source).equals(readFileSync(target))) continue;
    mkdirSync(dirname(target), { recursive: true });
    renameSync(source, target);
  }
  for (const file of filesIn(output)) {
    if (!files.has(file)) rmSync(join(output, file));
  }
}

run(tsc, ['--noEmit']);
const staging = mkdtempSync(join(root, '.winter-cabin-'));
const build = join(staging, 'build');
try {
  run(vite, ['build', '--mode', 'papertrails', '--outDir', build]);
  copyFileSync(join(cabin, 'LICENSE'), join(build, 'LICENSE'));
  copyFileSync(join(cabin, 'README.md'), join(build, 'CREDITS.md'));
  publish(build);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
